/**
 * Server membership ↔ website — docs/DISCORD-LINK.md, task 1.
 *
 * Free maps on soucampus.online and the free builds channel here are only for people who BOTH
 * linked Discord to a site account AND are on this server (owner's rule, 23.11 / 06.12).
 * The site checks membership itself when someone links; this module keeps it current after that:
 *
 *   - full sync on start and every 2 minutes: all member ids → POST /api/discord/members
 *     (mode "full"). The site marks everyone missing from the list as gone and answers with the
 *     ids that are linked. The bot gives the Verified role to those and takes it from the rest.
 *   - join / leave events: one id at once (mode "event"), so leaving closes the site right away
 *     and a linked member who joins gets the role without waiting.
 *
 * No outbox: a lost event is healed by the next full sync (≤ 2 min), which is the source of truth.
 * Signed like the bridge (signBody, same SITE_BRIDGE_SECRET). Off until SITE_MEMBERS_URL is set.
 */

import { Events } from 'discord.js';
import { signBody, bridgeAllowsGuild } from './SiteBridge.js';
import { getSetting } from '../../core/GuildConfig.js';
import { logger } from '../../utils/logger.js';

/** 2 minutes (owner, 06.12: 15 was too slow to wait for after linking). ~30 requests an hour
 *  against the site's limit of 600. */
export const FULL_SYNC_EVERY_MS = 2 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 20_000;
/** A full answer that would strip Verified from more than half (and more than this many) is a site
 *  bug, not people unlinking at once: removals are skipped and logged. */
const MASS_REMOVAL_FLOOR = 5;

/** @returns {{ url: string, secret: string }} url is empty while the sync is off */
export function memberSyncConfig(env = process.env) {
  return { url: env.SITE_MEMBERS_URL ?? '', secret: env.SITE_BRIDGE_SECRET ?? '' };
}

/**
 * POST a signed body to the site. Returns the linked ids, or null if the answer is unusable —
 * the caller then changes nothing.
 * @returns {Promise<Set<string> | null>}
 */
export async function postMembers(body, { config = memberSyncConfig(), fetchFn = fetch, now = Date.now() } = {}) {
  const raw = JSON.stringify(body);
  const timestamp = String(Math.floor(now / 1000));
  try {
    const res = await fetchFn(config.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-bocampus-timestamp': timestamp,
        'x-bocampus-signature': signBody(config.secret, timestamp, raw),
      },
      body: raw,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) {
      logger.warn('Member sync: site refused', { mode: body.mode, status: res.status, body: (await res.text().catch(() => '')).slice(0, 200) });
      return null;
    }
    const data = await res.json().catch(() => null);
    if (data?.ok !== true || !Array.isArray(data.linked)) {
      logger.warn('Member sync: unexpected answer', { mode: body.mode });
      return null;
    }
    return new Set(data.linked.map(String));
  } catch (err) {
    logger.warn('Member sync: request failed', { mode: body.mode, error: err.message });
    return null;
  }
}

function syncTarget(guild, config) {
  if (!config.url || !config.secret) return null;
  if (!bridgeAllowsGuild(guild.id)) return null;
  const roleId = getSetting(guild.id, 'role_verified');
  return roleId ? { roleId } : null;
}

/**
 * Full sync for one server: send every member id, then make the Verified role match the answer.
 * @param {import('discord.js').Guild} guild
 * @returns {Promise<{ added: number, removed: number, skippedRemovals?: boolean } | null>} null = nothing done
 */
export async function fullSync(guild, options = {}) {
  const config = options.config ?? memberSyncConfig();
  const target = syncTarget(guild, config);
  if (!target) return null;

  const members = [...(await guild.members.fetch()).values()].filter((m) => !m.user?.bot);
  if (!members.length) return null; // the site answers 400 to an empty full list
  const linked = await postMembers({ guildId: guild.id, mode: 'full', memberIds: members.map((m) => m.id) }, { ...options, config });
  if (!linked) return null;

  const has = (m) => m.roles.cache.has(target.roleId);
  const toAdd = members.filter((m) => linked.has(m.id) && !has(m));
  const toRemove = members.filter((m) => !linked.has(m.id) && has(m));
  const verified = members.filter(has).length;
  const skippedRemovals = toRemove.length > MASS_REMOVAL_FLOOR && toRemove.length > verified / 2;
  if (skippedRemovals) {
    logger.warn('Member sync: site would unverify too many at once — removals skipped', { verified, toRemove: toRemove.length });
  }

  let added = 0;
  let removed = 0;
  for (const m of toAdd) if (await changeRole(m, target.roleId, 'add')) added++;
  if (!skippedRemovals) for (const m of toRemove) if (await changeRole(m, target.roleId, 'remove')) removed++;
  // Every 2 minutes: a line only when something changed, else the log drowns.
  logger[added || removed ? 'info' : 'debug']('Member sync: full', { members: members.length, linked: linked.size, added, removed });
  return { added, removed, ...(skippedRemovals && { skippedRemovals }) };
}

/**
 * One member joined or left. Leaving: tell the site (it closes free maps). Joining: if the site
 * says they are linked, give Verified.
 * @param {import('discord.js').GuildMember | import('discord.js').PartialGuildMember} member
 * @param {boolean} inGuild
 */
export async function memberEvent(member, inGuild, options = {}) {
  const config = options.config ?? memberSyncConfig();
  const target = syncTarget(member.guild, config);
  if (!target || member.user?.bot) return null;
  const linked = await postMembers(
    { guildId: member.guild.id, mode: 'event', members: [{ discordId: member.id, inGuild }] },
    { ...options, config }
  );
  if (!linked || !inGuild || !linked.has(member.id) || member.roles.cache.has(target.roleId)) return linked;
  await changeRole(member, target.roleId, 'add');
  return linked;
}

async function changeRole(member, roleId, action) {
  try {
    await member.roles[action](roleId, 'Website link sync');
    return true;
  } catch (err) {
    // Usually: the bot's role is below Verified, or Manage Roles was taken away.
    logger.warn('Member sync: role change failed', { userId: member.id, action, error: err.message });
    return false;
  }
}

/** Listeners + the 15-minute full sync. Does nothing while SITE_MEMBERS_URL is empty. */
export function attachMemberSync(client) {
  if (!memberSyncConfig().url) {
    logger.info('Member sync off (SITE_MEMBERS_URL not set)');
    return;
  }
  client.on(Events.GuildMemberAdd, (m) => memberEvent(m, true).catch((err) => logger.warn('Member sync: join', { error: err.message })));
  client.on(Events.GuildMemberRemove, (m) => memberEvent(m, false).catch((err) => logger.warn('Member sync: leave', { error: err.message })));

  let running = false;
  const runAll = async () => {
    if (running) return; // a slow site must not stack syncs
    running = true;
    try {
      for (const guild of client.guilds.cache.values()) await fullSync(guild);
    } catch (err) {
      logger.warn('Member sync: full sync failed', { error: err.message });
    } finally {
      running = false;
    }
  };
  client.once(Events.ClientReady, () => {
    runAll();
    setInterval(runAll, FULL_SYNC_EVERY_MS).unref();
  });
}
