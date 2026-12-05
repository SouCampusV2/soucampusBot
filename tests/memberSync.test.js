import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Collection } from 'discord.js';
import { setSetting } from './helpers/db.js';
import { fullSync, memberEvent } from '../src/modules/site/MemberSync.js';
import { signBody } from '../src/modules/site/SiteBridge.js';

const HOME = 'g-home';
process.env.SITE_BRIDGE_GUILDS = `${HOME},g-norole`;
const ROLE = 'r-verified';
const config = { url: 'https://site.test/api/discord/members', secret: 's3cret' };
setSetting(HOME, 'role_verified', ROLE);

function guildWith(specs, id = HOME) {
  const guild = { id };
  const members = specs.map(({ id: mid, verified = false, bot = false }) => {
    const roles = new Collection(verified ? [[ROLE, { id: ROLE }]] : []);
    return {
      id: mid,
      guild,
      user: { id: mid, bot },
      roles: {
        cache: roles,
        add: async (r) => roles.set(r, { id: r }),
        remove: async (r) => roles.delete(r),
      },
    };
  });
  guild.members = { fetch: async () => new Collection(members.map((m) => [m.id, m])) };
  guild.byId = (mid) => members.find((m) => m.id === mid);
  return guild;
}

/** Fake site: records requests, answers { ok, linked } (or whatever `answer` returns). */
function site(answer) {
  const calls = [];
  const fetchFn = async (url, init) => {
    calls.push({ url, ...init, json: JSON.parse(init.body) });
    const out = answer(JSON.parse(init.body));
    if (out.status) return { ok: false, status: out.status, text: async () => 'no' };
    return { ok: true, status: 200, json: async () => out };
  };
  return { calls, fetchFn };
}

const linkedOf = (ids) => () => ({ ok: true, linked: ids });

test('full sync sends every human id, signed like the bridge', async () => {
  const guild = guildWith([{ id: '111' }, { id: '222' }, { id: '999', bot: true }]);
  const s = site(linkedOf([]));
  await fullSync(guild, { config, fetchFn: s.fetchFn, now: 1_700_000_000_000 });
  const call = s.calls[0];
  assert.deepEqual(call.json, { guildId: HOME, mode: 'full', memberIds: ['111', '222'] }, 'bots are left out');
  assert.equal(call.headers['x-bocampus-timestamp'], '1700000000');
  assert.equal(call.headers['x-bocampus-signature'], signBody('s3cret', '1700000000', call.body));
});

test('full sync gives Verified to linked members and takes it from the unlinked', async () => {
  const guild = guildWith([{ id: '111' }, { id: '222', verified: true }, { id: '333', verified: true }]);
  const s = site(linkedOf(['111', '333']));
  const result = await fullSync(guild, { config, fetchFn: s.fetchFn });
  assert.deepEqual(result, { added: 1, removed: 1 });
  assert.ok(guild.byId('111').roles.cache.has(ROLE), 'linked → gets the role');
  assert.ok(!guild.byId('222').roles.cache.has(ROLE), 'unlinked → loses it');
  assert.ok(guild.byId('333').roles.cache.has(ROLE), 'linked and verified → kept');
});

test('a broken or refused answer changes no roles', async () => {
  for (const answer of [() => ({ status: 404 }), () => ({ ok: true }), () => ({ linked: [] })]) {
    const guild = guildWith([{ id: '111', verified: true }]);
    const result = await fullSync(guild, { config, fetchFn: site(answer).fetchFn });
    assert.equal(result, null);
    assert.ok(guild.byId('111').roles.cache.has(ROLE));
  }
});

test('an answer that would unverify more than half at once is treated as a site bug', async () => {
  const specs = Array.from({ length: 10 }, (_, n) => ({ id: String(100 + n), verified: true }));
  const guild = guildWith(specs);
  const result = await fullSync(guild, { config, fetchFn: site(linkedOf(['100'])).fetchFn });
  assert.equal(result.skippedRemovals, true);
  assert.equal(result.removed, 0);
  assert.ok(guild.byId('105').roles.cache.has(ROLE));
});

test('nothing is sent while the sync is off, for a foreign server, or without a Verified role', async () => {
  const s = site(linkedOf([]));
  assert.equal(await fullSync(guildWith([{ id: '111' }]), { config: { url: '', secret: 's' }, fetchFn: s.fetchFn }), null);
  assert.equal(await fullSync(guildWith([{ id: '111' }], 'g-stranger'), { config, fetchFn: s.fetchFn }), null);
  assert.equal(await fullSync(guildWith([{ id: '111' }], 'g-norole'), { config, fetchFn: s.fetchFn }), null);
  assert.equal(s.calls.length, 0);
});

test('a linked member who joins gets Verified at once; an unlinked one does not', async () => {
  const guild = guildWith([{ id: '111' }, { id: '222' }]);
  const s = site((body) => ({ ok: true, linked: body.members[0].discordId === '111' ? ['111'] : [] }));
  await memberEvent(guild.byId('111'), true, { config, fetchFn: s.fetchFn });
  await memberEvent(guild.byId('222'), true, { config, fetchFn: s.fetchFn });
  assert.deepEqual(s.calls[0].json, { guildId: HOME, mode: 'event', members: [{ discordId: '111', inGuild: true }] });
  assert.ok(guild.byId('111').roles.cache.has(ROLE));
  assert.ok(!guild.byId('222').roles.cache.has(ROLE));
});

test('leaving is reported to the site; bots are not', async () => {
  const guild = guildWith([{ id: '111' }, { id: '999', bot: true }]);
  const s = site(linkedOf(['111']));
  await memberEvent(guild.byId('111'), false, { config, fetchFn: s.fetchFn });
  await memberEvent(guild.byId('999'), false, { config, fetchFn: s.fetchFn });
  assert.equal(s.calls.length, 1);
  assert.deepEqual(s.calls[0].json.members, [{ discordId: '111', inGuild: false }]);
  assert.ok(!guild.byId('111').roles.cache.has(ROLE), 'leaving never gives a role');
});

test('a refused role change is logged, the rest of the sync goes on', async () => {
  const guild = guildWith([{ id: '111' }, { id: '222' }]);
  guild.byId('111').roles.add = async () => {
    throw new Error('Missing Permissions');
  };
  const result = await fullSync(guild, { config, fetchFn: site(linkedOf(['111', '222'])).fetchFn });
  assert.equal(result.added, 1);
  assert.ok(guild.byId('222').roles.cache.has(ROLE));
});
