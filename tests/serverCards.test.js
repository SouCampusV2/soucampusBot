import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MessageFlags } from 'discord.js';
import { setSetting } from './helpers/db.js';
import { fakeGuild, fakeMember, fakeChannel, fakeClient, fakeInteraction, fakeRole, finalText } from './helpers/fakes.js';
import { handleSetupCommand } from '../src/commands/setupCommand.js';
import { handleNotifyRole } from '../src/interactions/handlers/notifyRole.js';
import { getInfoPayload, getNotificationsPayload } from '../src/embeds/templates.js';
import { getSetting } from '../src/core/GuildConfig.js';
import { PREFIX, NOTIFY_ROLES } from '../src/constants.js';

const json = (payload) => JSON.stringify(payload.components.map((c) => c.toJSON()));

async function runSetup(guild, channel, sub, opts = {}) {
  const i = fakeInteraction({ client: fakeClient([channel]), member: fakeMember(guild, { admin: true }), guild, channel });
  i.isChatInputCommand = () => true;
  i.commandName = 'setup';
  i.options = {
    getSubcommand: () => sub,
    getChannel: () => opts.channel ?? null,
    getString: (k) => opts[k] ?? null,
    getBoolean: (k) => opts[k] ?? null,
    getRole: (k) => opts[k] ?? null,
  };
  await handleSetupCommand(i);
  return i;
}

function pressNotify(guild, member, kind) {
  const i = fakeInteraction({ client: fakeClient(), member, guild });
  return handleNotifyRole(i, [PREFIX.NOTIFY_ROLE, kind]).then(() => i);
}

test('the information card links set-up channels, explains free builds and uses only footer links', () => {
  const g = 'g-info-card';
  setSetting(g, 'brand_color', '#F97316');
  setSetting(g, 'channel_free', '555');
  setSetting(g, 'channel_free_files', '666');
  const payload = getInfoPayload(g);
  assert.equal(payload.flags, MessageFlags.IsComponentsV2);
  assert.deepEqual(payload.allowedMentions, { parse: [] });
  const text = json(payload);
  assert.match(text, /<#555>/, 'a set-up channel is a link');
  assert.match(text, /<#666> opens/, 'step 3 points at the files channel');
  assert.match(text, /\*\*rules\*\*/, 'an unset channel is plain text, not a dead link');
  assert.match(text, /Connect Discord/);
  assert.match(text, /Verified/);
  assert.match(text, /soucampus\.online\/marketplace/);
  assert.match(text, /patreon\.com\/c\/SouCampus/);
  assert.match(text, /reddit\.com\/user\/SouCampus/);
  assert.match(text, /trustpilot\.com\/review\/soucampus\.online/, "Trustpilot: link in Reviews + button");
});

test('/setup info posts once, then edits the same message in place', async () => {
  const guild = fakeGuild({ id: 'g-info-upsert' });
  const channel = fakeChannel(guild);
  const first = await runSetup(guild, channel, 'info');
  assert.equal(first.calls[0].kind, 'deferReply', 'answers first (3-second rule)');
  assert.match(finalText(first), /posted/);
  const second = await runSetup(guild, channel, 'info');
  assert.match(finalText(second), /updated/);
  assert.equal(channel.sent.length, 1, 'no second copy');
  assert.equal(getSetting(guild.id, 'channel_info'), channel.id);
});

test('/setup notifications without any role posts nothing and says what to give', async () => {
  const guild = fakeGuild({ id: 'g-notify-empty' });
  const channel = fakeChannel(guild);
  const i = await runSetup(guild, channel, 'notifications');
  assert.match(finalText(i), /at least one role/);
  assert.equal(channel.sent.length, 0);
});

test('/setup notifications refuses @everyone and bot-managed roles', async () => {
  const guild = fakeGuild({ id: 'g-notify-bad' });
  const channel = fakeChannel(guild);
  const everyone = await runSetup(guild, channel, 'notifications', { new_maps: { id: guild.id, name: '@everyone' } });
  assert.match(finalText(everyone), /normal role/);
  const managed = await runSetup(guild, channel, 'notifications', { free_builds: { id: 'r-bot', managed: true } });
  assert.match(finalText(managed), /normal role/);
  assert.equal(channel.sent.length, 0);
  assert.equal(getSetting(guild.id, 'role_notify_free'), null, 'nothing saved');
});

test('/setup notifications saves roles, draws one button per role, and keeps roles given earlier', async () => {
  const guild = fakeGuild({ id: 'g-notify-ok' });
  const channel = fakeChannel(guild);
  await runSetup(guild, channel, 'notifications', { new_maps: fakeRole('New maps', 'r-maps') });
  await runSetup(guild, channel, 'notifications', { announcements: fakeRole('News', 'r-news') });
  assert.equal(channel.sent.length, 1, 'second run edits in place');
  const payload = getNotificationsPayload(guild.id);
  const text = json(payload);
  assert.match(text, /notify_role:maps/);
  assert.match(text, /notify_role:announcements/);
  assert.doesNotMatch(text, /notify_role:free/, 'no button for a role that is not set');
  assert.doesNotMatch(text, /r-maps"/, 'the role id is not in any customId');
});

test('all ping roles at once still fit one row of buttons (Discord allows 5)', () => {
  const g = 'g-notify-all';
  const kinds = Object.keys(NOTIFY_ROLES);
  assert.ok(kinds.length <= 5, 'a sixth ping role needs a second button row');
  for (const kind of kinds) setSetting(g, NOTIFY_ROLES[kind].setting, `r-${kind}`);
  const text = json(getNotificationsPayload(g)); // building it validates the row
  for (const kind of kinds) assert.match(text, new RegExp(`notify_role:${kind}"`));
  assert.match(text, /Premade builds/);
  assert.match(text, /Portfolio/);
});

test('a notify button gives the role, a second press takes it off, both answered privately', async () => {
  const guild = fakeGuild({ id: 'g-notify-toggle' });
  setSetting(guild.id, 'role_notify_free', 'r-free');
  const member = fakeMember(guild);

  const on = await pressNotify(guild, member, 'free');
  assert.ok(member.roles.cache.has('r-free'));
  assert.equal(on.calls[0].kind, 'deferReply');
  assert.ok(on.calls[0].payload.flags & MessageFlags.Ephemeral);
  assert.match(finalText(on), /Added/);

  const off = await pressNotify(guild, member, 'free');
  assert.ok(!member.roles.cache.has('r-free'));
  assert.match(finalText(off), /Removed/);
});

test('a notify button for a kind that is not set up (or unknown) changes nothing', async () => {
  const guild = fakeGuild({ id: 'g-notify-unset' });
  const member = fakeMember(guild);
  for (const kind of ['maps', 'admin']) {
    const i = await pressNotify(guild, member, kind);
    assert.match(finalText(i), /no longer set up/);
    assert.equal(member.roles.cache.size, 0);
  }
});

test('when Discord refuses the role change, the member is told and nothing breaks', async () => {
  const guild = fakeGuild({ id: 'g-notify-refused' });
  setSetting(guild.id, 'role_notify_maps', 'r-high');
  const member = fakeMember(guild);
  member.roles.add = async () => {
    throw new Error('Missing Permissions');
  };
  const i = await pressNotify(guild, member, 'maps');
  assert.match(finalText(i), /could not change/);
});
