/**
 * Slash command /reviewpermission user: allow: — a manager gives someone one more message in the
 * reviews channel (allow:true), or takes the right away now (allow:false).
 *
 * Why (owner, 16.12): a client made a mistake in their review and deleted it — and the bot had
 * already taken their right to write (one message per window). With allow:true they may post
 * once more; the bot keeps listening to the channel and takes the right back after that message
 * (ReviewWindow.js), with the usual 2 days as the safety net.
 *
 * Run in the order's ticket to tie the review to that order; elsewhere it goes to the person's
 * latest finished order.
 */

import { MessageFlags, SlashCommandBuilder } from 'discord.js';
import { getTicketByChannelId } from '../modules/tickets/TicketRepository.js';
import { isOrderClient } from '../modules/tickets/orderClients.js';
import { grantReviewPermission, revokeReviewPermission } from '../modules/reviews/ReviewWindow.js';
import { isManagerOrAdmin } from '../utils/permissions.js';
import { logger } from '../utils/logger.js';

export const reviewPermissionCommandData = new SlashCommandBuilder()
  .setName('reviewpermission')
  .setDescription('Let someone post one more message in the reviews channel, or take it away (managers only)')
  .setDMPermission(false)
  .addUserOption((o) => o.setName('user').setDescription('Who').setRequired(true))
  .addBooleanOption((o) =>
    o.setName('allow').setDescription('true — one more message (taken back after it), false — take the right away now').setRequired(true)
  )
  .toJSON();

const ephemeral = (content) => ({ content, flags: MessageFlags.Ephemeral });

export async function handleReviewPermissionCommand(interaction) {
  if (!isManagerOrAdmin(interaction.member)) {
    await interaction.reply(ephemeral('Only managers can change review permissions.'));
    return;
  }
  const user = interaction.options.getUser('user');
  const allow = interaction.options.getBoolean('allow');
  if (!user || user.bot) {
    await interaction.reply(ephemeral('Pick a person, not a bot.'));
    return;
  }
  // A permission edit and a fetch: answer within 3 seconds first.
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const guildId = interaction.guildId;
  if (!allow) {
    await revokeReviewPermission(interaction.client, guildId, user.id);
    await interaction.editReply({ content: `✅ <@${user.id}> can no longer write in the reviews channel.` });
    logger.info('Review permission taken away', { userId: user.id, by: interaction.user.id });
    return;
  }
  // In an order's ticket, and the person is its client: the review counts for that order.
  const here = getTicketByChannelId(interaction.channelId ?? interaction.channel?.id);
  const ticket = here?.type === 'order' && isOrderClient(here, user.id) ? here : null;
  const granted = await grantReviewPermission(interaction.client, guildId, user.id, ticket);
  if (!granted) {
    await interaction.editReply({ content: '⚠️ No reviews channel is set — run `/setup reviews` first.' });
    return;
  }
  const until = Math.floor(granted.until / 1000);
  await interaction.editReply({
    content:
      `✅ <@${user.id}> can post **one message** in <#${granted.channelId}> — the right is taken back right after it ` +
      `(or <t:${until}:R> if they never write).` +
      (granted.ticketId ? '' : '\n-# No finished order of theirs found: the message is posted but not counted in /stats.'),
  });
  logger.info('Review permission given', { userId: user.id, ticketId: granted.ticketId, by: interaction.user.id });
}
