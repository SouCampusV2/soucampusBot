// /archive closes a ticket and keeps its channel; roles denied on the archive category
// (Co-founder) lose the channel when it is archived and get it back on /reopen (owner, 27.12).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OverwriteType, PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { seedOrder, setSetting } from './helpers/db.js';
import { fakeGuild, fakeMember, fakeRole, fakeChannel, fakeClient, fakeInteraction, answerText, customIds } from './helpers/fakes.js';
import { handleArchiveCommand } from '../src/commands/archiveCommand.js';
import { handleReopenCommand } from '../src/commands/reopenCommand.js';
import { beginClose } from '../src/modules/tickets/closing.js';
import { getTicketById } from '../src/modules/tickets/TicketRepository.js';

function setup(guildId) {
  const staff = fakeRole('Moderator');
  const cofounder = fakeRole('Co-founder');
  const guild = fakeGuild({ id: guildId, roles: [staff, cofounder] });
  const archive = fakeChannel(guild);
  const overwrite = (id, deny) => archive.permissionOverwrites.cache.set(id, { id, type: OverwriteType.Role, deny: new PermissionsBitField(deny) });
  overwrite(guild.id, PermissionFlagsBits.ViewChannel);
  overwrite(cofounder.id, PermissionFlagsBits.ViewChannel);
  overwrite(staff.id, 0n);
  guild.createdChannels.push(archive);
  setSetting(guild.id, 'role_manager', `${staff.id},${cofounder.id}`);
  setSetting(guild.id, 'category_archived', archive.id);
  setSetting(guild.id, 'category_active_orders', 'orders-cat');
  const client = fakeMember(guild, { name: 'Alice' });
  const manager = fakeMember(guild, { roles: [staff], name: 'Boss' });
  const clientChannel = fakeChannel(guild);
  for (const id of [guild.id, staff.id, cofounder.id]) clientChannel.permissionOverwrites.cache.set(id, { id });
  const ticketId = seedOrder({ guildId: guild.id, clientId: client.id, clientChannelId: clientChannel.id });
  return { guild, archive, staff, cofounder, client, manager, clientChannel, ticketId, discord: fakeClient([clientChannel]) };
}

async function run(s, member, handler, channelId = s.clientChannel.id) {
  const i = fakeInteraction({ client: s.discord, member, guild: s.guild, channel: s.clientChannel });
  i.channelId = channelId;
  await handler(i);
  return i;
}

const viewEdits = (s) => s.clientChannel.overwrites.filter((o) => 'ViewChannel' in o.perms);

test('/archive: the client is refused, and outside a ticket nothing happens', async () => {
  const s = setup('g-archive-door');
  assert.match(answerText(await run(s, s.client, handleArchiveCommand)), /only managers/i);
  assert.equal(getTicketById(s.ticketId).status, 'open');
  assert.match(answerText(await run(s, s.manager, handleArchiveCommand, 'some-chat')), /no ticket here/i);
});

test('/archive closes the ticket, archives the channel read-only and never deletes it', async () => {
  const s = setup('g-archive-ok');
  await run(s, s.manager, handleArchiveCommand);
  const ticket = getTicketById(s.ticketId);
  assert.equal(ticket.status, 'closed');
  assert.equal(ticket.channel_delete_at, null);
  assert.equal(s.clientChannel.parentId, s.archive.id);
  assert.ok(s.clientChannel.overwrites.some((o) => o.target === s.client.id && o.perms.SendMessages === false));
  const notice = s.clientChannel.sent.at(-1);
  assert.match(notice.content, /will not be deleted/);
  assert.deepEqual(customIds(notice), []);
});

test('/archive on a closed ticket cancels its deletion', async () => {
  const s = setup('g-archive-closed');
  beginClose(s.ticketId);
  assert.ok(getTicketById(s.ticketId).channel_delete_at);
  await run(s, s.manager, handleArchiveCommand);
  assert.equal(getTicketById(s.ticketId).channel_delete_at, null);
});

test('a role denied on the archive category loses the archived channel; /reopen gives it back', async () => {
  const s = setup('g-archive-hidden');
  await run(s, s.manager, handleArchiveCommand);
  assert.deepEqual(viewEdits(s), [{ target: s.cofounder.id, perms: { ViewChannel: false } }], 'only Co-founder, not Moderator');
  s.clientChannel.overwrites = [];
  await run(s, s.manager, handleReopenCommand);
  assert.deepEqual(viewEdits(s), [{ target: s.cofounder.id, perms: { ViewChannel: true } }]);
});

test('a role that never had the channel is not let in by /reopen', async () => {
  const s = setup('g-archive-never');
  s.clientChannel.permissionOverwrites.cache.delete(s.cofounder.id);
  await run(s, s.manager, handleArchiveCommand);
  await run(s, s.manager, handleReopenCommand);
  assert.deepEqual(viewEdits(s), []);
});
