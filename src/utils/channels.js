/**
 * Channel helpers shared by "Mark as Complete" and "Close ticket".
 */

import { OverwriteType, PermissionFlagsBits } from 'discord.js';
import { getSetting } from '../core/GuildConfig.js';
import { getBuilderOnlyRoles } from './permissions.js';
import { logger } from './logger.js';

/**
 * Archive a quote channel read-only. Read-only means for every overwrite that allowed writing:
 * @everyone AND every builder role (their overwrite explicitly allow SendMessages, so locking
 * @everyone alone is not enough).
 * @param {import('discord.js').TextChannel} channel
 * @param {object} [logContext]
 */
export async function archiveQuoteChannel(channel, logContext = {}) {
  await archiveChannel(channel, [channel.guild.id, ...getBuilderOnlyRoles(channel.guild).map((r) => r.id)], logContext);
}

/**
 * Hide a channel from the roles that may not see the archive, or show it to them again (/reopen).
 * Which roles: those denied "View Channel" on the archived category itself in Discord (e.g.
 * Co-founder, owner 2026-12-27). A channel keeps its own overwrites when it is archived, so the
 * category's deny alone would not hide it. Only roles that already have an overwrite in the
 * channel are touched: the rest never saw it, and /reopen must not let them in.
 * @param {import('discord.js').TextChannel} channel
 * @param {boolean} hidden
 * @param {object} [logContext]
 */
export async function setArchiveHidden(channel, hidden, logContext = {}) {
  const { guild } = channel;
  const categoryId = getSetting(guild.id, 'category_archived');
  if (!categoryId) return;
  try {
    const category = await guild.channels.fetch(categoryId);
    const roles = [...(category?.permissionOverwrites.cache.values() ?? [])].filter(
      (o) => o.type === OverwriteType.Role && o.id !== guild.id && o.deny.has(PermissionFlagsBits.ViewChannel)
    );
    for (const { id } of roles) {
      if (channel.permissionOverwrites.cache.has(id)) {
        await channel.permissionOverwrites.edit(id, { ViewChannel: !hidden });
      }
    }
  } catch (err) {
    logger.warn('Could not change who sees an archived channel', { ...logContext, channelId: channel.id, hidden, error: err.message });
  }
}

/**
 * Move a channel to the archived category (if configured) and take away SendMessages from
 * every given overwrite target. Each step is best-effort and logged on failure, so one missing
 * permission does not leave the rest undone.
 * @param {import('discord.js').TextChannel} channel
 * @param {string[]} lockTargets - role/user ids whose overwrites must become read-only
 * @param {object} [logContext]
 */
export async function archiveChannel(channel, lockTargets, logContext = {}) {
  const archiveCategory = getSetting(channel.guild.id, 'category_archived');
  // Before the move, so the channel is never in the archive while still visible to these roles.
  await setArchiveHidden(channel, true, logContext);
  if (archiveCategory) {
    // lockPermissions: false — keep this channel's own overwrites instead of syncing to the category.
    await channel.setParent(archiveCategory, { lockPermissions: false }).catch((err) =>
      logger.warn('Could not move channel to archive', { ...logContext, channelId: channel.id, error: err.message })
    );
  }
  for (const target of lockTargets.filter(Boolean)) {
    await channel.permissionOverwrites.edit(target, { SendMessages: false }).catch((err) =>
      logger.warn('Could not lock channel', { ...logContext, channelId: channel.id, target, error: err.message })
    );
  }
}
