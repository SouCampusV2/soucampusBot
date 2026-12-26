// A manager takes over an order the client did not finish, the staff ping waits for Submit,
// /reopen undoes Close ticket, the commands card and the client roles block (owner, 12.12).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seedOrder, setSetting } from './helpers/db.js';
import { fakeGuild, fakeMember, fakeChannel, fakeInteraction, answerText, answerKind, customIds, payloadText } from './helpers/fakes.js';
import { handleSubmitOrder, handleOrderFinish } from '../src/modules/tickets/flows/OrderFlow.js';
import { handleTakeCommand } from '../src/commands/takeCommand.js';
import { handleReopenCommand } from '../src/commands/reopenCommand.js';
import { beginClose } from '../src/modules/tickets/closing.js';
import { openTicketChannel } from '../src/modules/tickets/openTicket.js';
import { getTicketById } from '../src/modules/tickets/TicketRepository.js';
import { reopenedStatus } from '../src/modules/tickets/TicketStatus.js';
import { attachClientTiers, clientStats } from '../src/modules/clients/ClientTiers.js';
import { transitionTicket } from '../src/modules/tickets/TicketStatus.js';
import { getCommandsPayload, clientRolesText, STAFF_COMMANDS, STAFF_COMMANDS_RU, STAFF_COMMANDS_ES } from '../src/embeds/templates.js';

const pings = (channel) => channel.sent.filter((m) => typeof m.content === 'string' && m.content.startsWith('🔔'));

/** A half-filled order (no version, no deadline) on a server that pings a person. */
function setup(guildId) {
  const guild = fakeGuild({ id: guildId });
  setSetting(guild.id, 'category_active_orders', 'orders-cat');
  setSetting(guild.id, 'category_quotes', 'quotes-cat');
  setSetting(guild.id, 'notify_target', 'user:123456789012345678');
  const client = fakeMember(guild, { name: 'Damian' });
  const manager = fakeMember(guild, { admin: true, name: 'Owner' });
  const stranger = fakeMember(guild, { name: 'Stranger' });
  const clientChannel = fakeChannel(guild);
  const ticketId = seedOrder({ guildId: guild.id, clientId: client.id, clientChannelId: clientChannel.id, inForm: true, fields: { size: '150x150', theme: 'Nature' } });
  // Channels the bot creates (the quote channel) can be fetched back, as in Discord.
  const discord = {
    user: { id: 'bot-user' },
    channels: { fetch: async (id) => [clientChannel, ...guild.createdChannels].find((c) => c.id === id) ?? null },
  };
  return { guild, client, manager, stranger, clientChannel, ticketId, discord };
}

const as = (s, member, extra = {}) => fakeInteraction({ client: s.discord, member, guild: s.guild, channel: s.clientChannel, ...extra });

function command(s, member, options = {}) {
  const i = as(s, member);
  i.channelId = s.clientChannel.id;
  i.options = { getString: (n) => options[n] ?? null, getUser: (n) => options[n] ?? null };
  return i;
}

// --- The ping waits for the finished order ---

test('a new order ticket does not ping staff yet; support still does', async () => {
  const guild = fakeGuild({ id: 'g-ping-open' });
  setSetting(guild.id, 'category_active_orders', 'orders-cat');
  setSetting(guild.id, 'notify_target', 'user:123456789012345678');
  const { channel: order } = await openTicketChannel(guild, { id: 'u1', username: 'a' }, 'order');
  const { channel: help } = await openTicketChannel(guild, { id: 'u1', username: 'a' }, 'help');
  assert.equal(pings(order).length, 0, 'no ping on a half-filled form');
  assert.equal(pings(help).length, 1);
});

test('the client pressing Submit order pings staff in the ticket, once', async () => {
  const s = setup('g-ping-submit');
  const { saveTicketField } = await import('../src/modules/tickets/TicketRepository.js');
  saveTicketField(s.ticketId, 'version', '1.21');
  saveTicketField(s.ticketId, 'deadline', '25.12.2026');
  await handleSubmitOrder(as(s, s.client), ['submit_order', s.ticketId]);
  const [ping] = pings(s.clientChannel);
  assert.ok(ping, 'pinged on submit');
  assert.match(ping.content, /<@123456789012345678>/);
  assert.match(ping.content, /submitted/);
  assert.equal(pings(s.guild.createdChannels[0]).length, 0, 'no second ping in the quote channel');
});

// --- A manager finishes the order for the client ---

test('a stranger cannot press the form buttons or submit', async () => {
  const s = setup('g-over-stranger');
  const finish = as(s, s.stranger);
  await handleOrderFinish(finish, ['order_finish', s.ticketId]);
  assert.match(answerText(finish), /only a client of this order/i);
  const submit = as(s, s.stranger);
  await handleSubmitOrder(submit, ['submit_order', s.ticketId]);
  assert.match(answerText(submit), /only a client of this order/i);
  assert.equal(getTicketById(s.ticketId).status, 'form');
});

test('a manager can open Version & deadline and submit an unfinished order, without a ping', async () => {
  const s = setup('g-over-manager');
  const finish = as(s, s.manager);
  await handleOrderFinish(finish, ['order_finish', s.ticketId]);
  assert.equal(answerKind(finish), 'showModal');

  const submit = as(s, s.manager);
  await handleSubmitOrder(submit, ['submit_order', s.ticketId]);
  assert.equal(getTicketById(s.ticketId).status, 'open', 'version and deadline missing, still submitted');
  assert.equal(s.guild.createdChannels.length, 1, 'quote channel opened');
  assert.equal(pings(s.clientChannel).length, 0, 'the manager did it themselves');
});

test('the client still cannot submit with answers missing', async () => {
  const s = setup('g-over-client-missing');
  const i = as(s, s.client);
  await handleSubmitOrder(i, ['submit_order', s.ticketId]);
  assert.match(answerText(i), /Minecraft version/);
  assert.equal(getTicketById(s.ticketId).status, 'form');
});

test('/take on an unfinished order: no quote channel, the manager buttons stay in the ticket', async () => {
  const s = setup('g-over-take');
  const i = command(s, s.manager, { price: '€159' });
  await handleTakeCommand(i);
  const ticket = getTicketById(s.ticketId);
  assert.equal(ticket.status, 'assigned');
  assert.equal(ticket.assigned_freelancer_id, s.manager.id);
  assert.equal(s.guild.createdChannels.length, 0, 'no quote channel when the manager takes it');
  assert.equal(ticket.freelancer_channel_id, null);
  const button = s.clientChannel.sent.find((m) => customIds(m).some((id) => id.startsWith('confirm_payment')));
  assert.ok(button, 'Confirm Payment is in the ticket');
  assert.match(button.content, /For the manager/);

  // The client presses it: refused, still not paid.
  const { handleConfirmPayment } = await import('../src/interactions/handlers/confirmPayment.js');
  const byClient = as(s, s.client, { message: { content: button.content } });
  await handleConfirmPayment(byClient, ['confirm_payment', s.ticketId]);
  assert.match(answerText(byClient), /only a manager/i);
  assert.equal(getTicketById(s.ticketId).status, 'assigned');

  // The manager presses it: paid, Mark as Complete appears in the ticket, no DM to themselves.
  const byManager = as(s, s.manager, { message: { content: button.content } });
  await handleConfirmPayment(byManager, ['confirm_payment', s.ticketId]);
  assert.equal(getTicketById(s.ticketId).status, 'paid');
  assert.ok(s.clientChannel.sent.some((m) => customIds(m).some((id) => id.startsWith('mark_complete'))), 'Mark as Complete in the ticket');
});

test('/take by the client of an unfinished order is refused', async () => {
  const s = setup('g-over-take-client');
  const i = command(s, s.client, { price: '€1' });
  await handleTakeCommand(i);
  assert.match(answerText(i), /only managers/i);
  assert.equal(getTicketById(s.ticketId).status, 'form');
});

// --- /reopen ---

test('/reopen: a stranger is refused; a ticket that is not closed is left alone', async () => {
  const s = setup('g-reopen-door');
  beginClose(s.ticketId);
  const byStranger = command(s, s.stranger);
  await handleReopenCommand(byStranger);
  assert.match(answerText(byStranger), /only managers/i);
  assert.equal(getTicketById(s.ticketId).status, 'closed');

  const t = setup('g-reopen-open');
  const notClosed = command(t, t.manager);
  await handleReopenCommand(notClosed);
  assert.match(answerText(notClosed), /not closed/i);
});

test('/reopen brings a closed order back to its stage, cancels deletion, unlocks the client', async () => {
  const s = setup('g-reopen-ok');
  assert.ok(beginClose(s.ticketId));
  assert.ok(getTicketById(s.ticketId).channel_delete_at);
  const i = command(s, s.manager);
  await handleReopenCommand(i);
  const ticket = getTicketById(s.ticketId);
  assert.equal(ticket.status, 'form', 'it was a form when closed');
  assert.equal(ticket.channel_delete_at, null);
  assert.equal(s.clientChannel.parentId, 'orders-cat');
  assert.ok(s.clientChannel.overwrites.some((o) => o.target === s.client.id && o.perms.SendMessages === true));

  const again = command(s, s.manager);
  await handleReopenCommand(again);
  assert.match(answerText(again), /not closed/i);
});

test('a reopened paid order is not counted as a second payment', async () => {
  const guild = fakeGuild({ id: 'g-reopen-paid' });
  const discord = { user: { id: 'bot' }, channels: { fetch: async () => null } };
  const detach = attachClientTiers(discord);
  try {
    const id = seedOrder({ guildId: guild.id, clientId: 'c-paid', clientChannelId: 'ch-paid', assignedFreelancerId: 'b1', paid: true });
    await new Promise((r) => setImmediate(r));
    assert.equal(clientStats(guild.id, 'c-paid').orders, 1);
    transitionTicket(id, 'closed');
    const { reopenTicket } = await import('../src/modules/tickets/TicketStatus.js');
    assert.equal(reopenTicket(id), 'paid');
    await new Promise((r) => setImmediate(r));
    assert.equal(clientStats(guild.id, 'c-paid').orders, 1);
  } finally {
    detach();
  }
});

test('reopenedStatus follows what the order had reached', () => {
  assert.equal(reopenedStatus({ type: 'help' }), 'open');
  assert.equal(reopenedStatus({ type: 'order' }), 'form');
  assert.equal(reopenedStatus({ type: 'order', freelancer_channel_id: 'q' }), 'open');
  assert.equal(reopenedStatus({ type: 'order', freelancer_channel_id: 'q', assigned_freelancer_id: 'b' }), 'assigned');
  assert.equal(reopenedStatus({ type: 'order', payment_confirmed: 1 }), 'paid');
  assert.equal(reopenedStatus({ type: 'order', payment_confirmed: 1, completed: 1 }), 'completed');
});

// --- Cards ---

test('the commands card lists every staff command, /reopen included', () => {
  const text = payloadText(getCommandsPayload('g-cards'));
  const ru = payloadText(getCommandsPayload('g-cards', 'ru'));
  const es = payloadText(getCommandsPayload('g-cards', 'es'));
  for (const name of ['/take', '/paylink', '/invite', '/archive', '/reopen', '/askreview', '/reviewpermission', '/orders', '/stats', '/setup commands', '/setup notify']) {
    assert.ok(text.includes(name), `${name} is on the card`);
    assert.ok(ru.includes(name), `${name} is on the Russian card`);
    assert.ok(es.includes(name), `${name} is on the Spanish card`);
  }
  assert.match(ru, /Команды бота для персонала/);
  assert.ok(STAFF_COMMANDS.length >= 4);
  // The two cards list the same commands, group by group.
  assert.equal(STAFF_COMMANDS_RU.length, STAFF_COMMANDS.length);
  assert.equal(STAFF_COMMANDS_ES.length, STAFF_COMMANDS.length);
  STAFF_COMMANDS.forEach(([, rows], n) => assert.equal(STAFF_COMMANDS_RU[n][1].length, rows.length, `group ${n}`));
  STAFF_COMMANDS.forEach(([, rows], n) => assert.equal(STAFF_COMMANDS_ES[n][1].length, rows.length, `Spanish group ${n}`));
});

test('client roles block shows the thresholds the bot uses, role mentions when set', () => {
  setSetting('g-roles-text', 'role_vip', '555555555555555555');
  const text = clientRolesText('g-roles-text');
  assert.match(text, /\*\*Client\*\* — your first paid order/);
  assert.match(text, /5\+ paid orders and €500\+/);
  assert.match(text, /<@&555555555555555555> — 10\+ paid orders and €1000\+/);
});

test('the commands card fits Discord\'s 4000-character limit for a Components V2 message', () => {
  for (const groups of [STAFF_COMMANDS, STAFF_COMMANDS_RU, STAFF_COMMANDS_ES]) {
    const total = groups.flatMap(([title, rows]) => [title, ...rows.flat()]).join('').length;
    assert.ok(total < 3600, `card text is ${total} characters`);
  }
});
