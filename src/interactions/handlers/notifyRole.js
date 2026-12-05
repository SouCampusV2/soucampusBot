/**
 * Handler for notify_role:kind — a button on the notifications card (/setup notifications).
 * Anyone who sees the card may press it, and that is fine: it only toggles one ping role on the
 * person who pressed, never on someone else. The role id comes from guild_config by kind, not from
 * the customId, so the button can only give a role an admin picked in /setup.
 */

import { MessageFlags } from 'discord.js';
import { NOTIFY_ROLES } from '../../constants.js';
import { getSetting } from '../../core/GuildConfig.js';
import { replyError } from '../../utils/replies.js';
import { logger } from '../../utils/logger.js';

export async function handleNotifyRole(interaction, parts) {
  const meta = NOTIFY_ROLES[parts[1]];
  const roleId = meta && interaction.guildId ? getSetting(interaction.guildId, meta.setting) : null;
  const member = interaction.member;
  if (!roleId || !member?.roles?.cache) {
    await interaction.reply({ content: 'This button is no longer set up. Ask a moderator.', flags: MessageFlags.Ephemeral });
    return;
  }

  // Changing a role is a request to Discord — answer within the 3 seconds first.
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const had = member.roles.cache.has(roleId);
  try {
    if (had) await member.roles.remove(roleId, 'Notifications card');
    else await member.roles.add(roleId, 'Notifications card');
  } catch (err) {
    // Usually the bot's role is below this role, or it lacks Manage Roles.
    logger.warn('Notify role toggle failed', { roleId, userId: member.id, error: err.message });
    await replyError(interaction, 'I could not change that role — please tell a moderator.');
    return;
  }
  await interaction.editReply({
    content: had
      ? `🔕 Removed <@&${roleId}> — no more pings about ${meta.label.toLowerCase()}.`
      : `🔔 Added <@&${roleId}> — you will be pinged when ${meta.about}.`,
    allowedMentions: { parse: [] },
  });
}
