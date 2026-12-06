/**
 * Roles come back when someone leaves the server and joins again (owner's request 07.12: a client
 * who left to test free builds lost the Client role).
 *
 *   - Client / Notable / VIP: recomputed from client_payments (applyTierRole) — the payments are
 *     the source of truth, so nothing has to be remembered. No congratulation card the second time.
 *   - Ping roles (notifications card): Discord forgets them on leave and the bot has no other record,
 *     so the ones a member had are saved on leave (rejoin_roles) and given back on join.
 *   - Verified: the website sync gives it (MemberSync.js).
 *   - Staff and builder roles are NOT restored on purpose: leaving and coming back must not hand
 *     out permissions — a removed moderator or a stolen account would get them back.
 */

import { Events } from 'discord.js';
import { get, run } from '../../core/Database.js';
import { getSetting } from '../../core/GuildConfig.js';
import { NOTIFY_ROLES } from '../../constants.js';
import { applyTierRole } from '../clients/ClientTiers.js';
import { logger } from '../../utils/logger.js';

/** Ping role ids set up on this server. */
function notifyRoleIds(guildId) {
  return Object.values(NOTIFY_ROLES)
    .map((meta) => getSetting(guildId, meta.setting))
    .filter(Boolean);
}

/**
 * On leave: remember the ping roles the member had (nothing else).
 * @param {import('discord.js').GuildMember | import('discord.js').PartialGuildMember} member
 */
export function rememberRoles(member) {
  if (member.user?.bot) return;
  const kept = notifyRoleIds(member.guild.id).filter((id) => member.roles?.cache?.has(id));
  if (!kept.length) return;
  run(
    `INSERT INTO rejoin_roles (guild_id, user_id, role_ids, left_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(guild_id, user_id) DO UPDATE SET role_ids = excluded.role_ids, left_at = excluded.left_at`,
    [member.guild.id, member.id, kept.join(','), Date.now()]
  );
}

/**
 * On join: client tier from payments, then the remembered ping roles.
 * @param {import('discord.js').GuildMember} member
 * @returns {Promise<string[]>} role ids given
 */
export async function restoreRoles(member) {
  if (member.user?.bot) return [];
  const guildId = member.guild.id;
  const given = [];

  try {
    const tier = await applyTierRole(member);
    if (tier) given.push(getSetting(guildId, tier.setting));
  } catch (err) {
    logger.warn('Rejoin: client tier role failed', { userId: member.id, error: err.message });
  }

  const row = get('SELECT role_ids FROM rejoin_roles WHERE guild_id = ? AND user_id = ?', [guildId, member.id]);
  if (row) {
    // Only roles that are still ping roles today: a role id saved earlier never grants anything else.
    const allowed = new Set(notifyRoleIds(guildId));
    for (const roleId of row.role_ids.split(',')) {
      if (!allowed.has(roleId) || member.roles.cache.has(roleId)) continue;
      try {
        await member.roles.add(roleId, 'Rejoined: ping role restored');
        given.push(roleId);
      } catch (err) {
        logger.warn('Rejoin: ping role failed', { userId: member.id, roleId, error: err.message });
      }
    }
    run('DELETE FROM rejoin_roles WHERE guild_id = ? AND user_id = ?', [guildId, member.id]);
  }
  if (given.length) logger.info('Rejoin: roles restored', { userId: member.id, count: given.length });
  return given;
}

/** @param {import('discord.js').Client} client */
export function attachRejoinRoles(client) {
  client.on(Events.GuildMemberRemove, (m) => {
    try {
      rememberRoles(m);
    } catch (err) {
      logger.warn('Rejoin: remember failed', { error: err.message });
    }
  });
  client.on(Events.GuildMemberAdd, (m) => restoreRoles(m).catch((err) => logger.warn('Rejoin: restore failed', { error: err.message })));
}
