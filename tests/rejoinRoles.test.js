import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setSetting } from './helpers/db.js';
import { fakeGuild, fakeMember, fakeRole } from './helpers/fakes.js';
import { rememberRoles, restoreRoles } from '../src/modules/members/RejoinRoles.js';
import { get, run } from '../src/core/Database.js';

function server(id) {
  const roles = {
    client: fakeRole('Client', `${id}-client`),
    free: fakeRole('Free Builds', `${id}-free`),
    news: fakeRole('Announcements', `${id}-news`),
    mod: fakeRole('Moderator', `${id}-mod`),
  };
  const guild = fakeGuild({ id, roles: Object.values(roles) });
  setSetting(id, 'role_client', roles.client.id);
  setSetting(id, 'role_notify_free', roles.free.id);
  setSetting(id, 'role_notify_announcements', roles.news.id);
  return { guild, roles };
}

/** The same person leaving and coming back: a fresh member object with no roles, like Discord. */
const rejoin = (guild, id) => fakeMember(guild, { id });

test('a paying client who rejoins gets the Client role back; someone who never paid does not', async () => {
  const { guild, roles } = server('g-rejoin-client');
  run('INSERT INTO client_payments (guild_id, user_id, ticket_id, amount) VALUES (?, ?, ?, ?)', [guild.id, 'u-paid', 't-1', 480]);
  const paid = rejoin(guild, 'u-paid');
  const stranger = rejoin(guild, 'u-new');
  await restoreRoles(paid);
  await restoreRoles(stranger);
  assert.ok(paid.roles.cache.has(roles.client.id));
  assert.equal(stranger.roles.cache.size, 0);
});

test('ping roles are remembered on leave and given back on join — staff roles are not', async () => {
  const { guild, roles } = server('g-rejoin-ping');
  const before = fakeMember(guild, { id: 'u-sub', roles: [roles.free, roles.news, roles.mod] });
  rememberRoles(before);

  const after = rejoin(guild, 'u-sub');
  const given = await restoreRoles(after);
  assert.deepEqual(new Set(given), new Set([roles.free.id, roles.news.id]));
  assert.ok(!after.roles.cache.has(roles.mod.id), 'leaving and coming back never hands out staff roles');
  assert.equal(get('SELECT 1 AS x FROM rejoin_roles WHERE user_id = ?', ['u-sub']), undefined, 'used once, then forgotten');
});

test('a saved role that is no longer a ping role is not given', async () => {
  const { guild, roles } = server('g-rejoin-changed');
  rememberRoles(fakeMember(guild, { id: 'u-old', roles: [roles.free] }));
  setSetting(guild.id, 'role_notify_free', 'some-other-role'); // admin moved the ping to another role
  const after = rejoin(guild, 'u-old');
  await restoreRoles(after);
  assert.ok(!after.roles.cache.has(roles.free.id));
});

test('nothing is saved for a member without ping roles, or for a bot', async () => {
  const { guild, roles } = server('g-rejoin-none');
  rememberRoles(fakeMember(guild, { id: 'u-plain', roles: [roles.mod] }));
  const bot = fakeMember(guild, { id: 'u-bot', roles: [roles.free] });
  bot.user.bot = true;
  rememberRoles(bot);
  assert.equal(get('SELECT COUNT(*) AS n FROM rejoin_roles WHERE guild_id = ?', [guild.id]).n, 0);
});

test('a role Discord refuses is skipped, the others still come back', async () => {
  const { guild, roles } = server('g-rejoin-refused');
  rememberRoles(fakeMember(guild, { id: 'u-x', roles: [roles.free, roles.news] }));
  const after = rejoin(guild, 'u-x');
  const add = after.roles.add;
  after.roles.add = async (id) => {
    if (id === roles.free.id) throw new Error('Missing Permissions');
    return add(id);
  };
  const given = await restoreRoles(after);
  assert.deepEqual(given, [roles.news.id]);
});
