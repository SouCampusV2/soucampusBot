import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PermissionFlagsBits } from 'discord.js';
import { setSetting } from './helpers/db.js';
import { fakeGuild, fakeMember, fakeClient, fakeInteraction, answerKind, finalText, customIds } from './helpers/fakes.js';
import { handleCreateTicket } from '../src/interactions/handlers/createTicket.js';
import { handleStaffOpenModal } from '../src/interactions/handlers/staffOpenTicket.js';
import { getTicketByClientChannelId } from '../src/modules/tickets/TicketRepository.js';
import { orderClients } from '../src/modules/clients/ClientTiers.js';

function configured(id) {
  const guild = fakeGuild({ id });
  setSetting(guild.id, 'category_active_orders', 'cat');
  return guild;
}

const submit = (guild, member, people, name = '', type = 'order') => {
  const i = fakeInteraction({
    client: fakeClient(),
    member,
    guild,
    fields: { field_ticket_name: name },
    users: { field_clients: people },
  });
  return handleStaffOpenModal(i, ['staff_open', type]).then(() => i);
};

test('a manager pressing a panel button gets the "open for a client" modal', async () => {
  const guild = configured('g-staff-modal');
  const i = fakeInteraction({ client: fakeClient(), member: fakeMember(guild, { admin: true }), guild });
  await handleCreateTicket(i, ['create_ticket', 'help']);
  assert.equal(answerKind(i), 'showModal');
  const modal = i.calls[0].payload.toJSON();
  assert.equal(modal.custom_id, 'staff_open:help');
  assert.ok(JSON.stringify(modal).includes('field_clients'));
  assert.equal(guild.createdChannels.length, 0, 'nothing is created before the submit');
});

test('a client pressing the same button still opens their own ticket', async () => {
  const guild = configured('g-staff-client');
  const i = fakeInteraction({ client: fakeClient(), member: fakeMember(guild), guild });
  await handleCreateTicket(i, ['create_ticket', 'help']);
  assert.equal(answerKind(i), 'deferReply');
});

test('staff_open refuses someone who is not a manager (the modal is its own door)', async () => {
  const guild = configured('g-staff-refuse');
  const i = await submit(guild, fakeMember(guild), [{ id: 'c1', username: 'fred' }]);
  assert.match(finalText(i), /Only managers/);
  assert.equal(guild.createdChannels.length, 0);
});

test('staff_open: first person is the client, the rest are let in, the name is the manager\'s', async () => {
  const guild = configured('g-staff-open');
  const manager = fakeMember(guild, { admin: true });
  const people = [
    { id: 'client-1', username: 'fred' },
    { id: 'friend-2', username: 'bob' },
    { id: 'bot-3', username: 'somebot', bot: true },
  ];
  const i = await submit(guild, manager, people, 'Fred Server');

  assert.equal(answerKind(i), 'deferReply');
  assert.match(finalText(i), /is ready/);
  const [channel] = guild.createdChannels;
  assert.equal(channel.name, 'order-fred-server');
  const allowed = channel.permissionOverwritesOnCreate
    .filter((o) => o.allow && (BigInt(o.allow) & PermissionFlagsBits.ViewChannel))
    .map((o) => o.id);
  assert.ok(allowed.includes('client-1') && allowed.includes('friend-2'));
  assert.ok(!allowed.includes('bot-3'), 'bots are not put in');

  const ticket = getTicketByClientChannelId(channel.id);
  assert.equal(ticket.client_id, 'client-1');
  assert.equal(ticket.type, 'order');
  assert.deepEqual(orderClients(ticket).sort(), ['client-1', 'friend-2']);

  const greeting = channel.sent.find((m) => /opened this ticket for you/.test(m.content ?? ''));
  assert.ok(greeting, 'everyone put in is pinged');
  assert.deepEqual(greeting.allowedMentions.users, ['client-1', 'friend-2']);
  assert.ok(channel.sent.some((m) => customIds(m).some((id) => id.startsWith('edit_order:'))), 'the order summary card is there to fill the brief');
});

test('staff_open without a name uses the client\'s name', async () => {
  const guild = configured('g-staff-noname');
  await submit(guild, fakeMember(guild, { admin: true }), [{ id: 'c9', username: 'Alice' }], '', 'help');
  assert.equal(guild.createdChannels[0].name, 'help-alice');
});

test('staff_open with only bots picked creates nothing', async () => {
  const guild = configured('g-staff-bots');
  const i = await submit(guild, fakeMember(guild, { admin: true }), [{ id: 'b', username: 'bot', bot: true }]);
  assert.match(finalText(i), /at least one person/);
  assert.equal(guild.createdChannels.length, 0);
});
