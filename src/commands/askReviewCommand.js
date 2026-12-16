/**
 * Slash command /askreview — a manager asks the clients of a finished order for a review again:
 * the same two messages as Mark as Complete (Discord review + Trustpilot), and every client's
 * 2 days in the reviews channel start over.
 *
 * Why (owner, 16.12): an order was marked complete by the old bot, which sent the old messages,
 * and Mark as Complete cannot be pressed twice. Also handy when a client missed the message.
 * Run in the ticket's channel. The order must be complete (closed after completion is fine too).
 */

import { MessageFlags, SlashCommandBuilder } from 'discord.js';
import { getTicketByChannelId } from '../modules/tickets/TicketRepository.js';
import { STATUS } from '../modules/tickets/TicketStatus.js';
import { sendReviewRequest } from '../modules/reviews/ReviewWindow.js';
import { isManagerOrAdmin } from '../utils/permissions.js';
import { logger } from '../utils/logger.js';

export const askReviewCommandData = new SlashCommandBuilder()
  .setName('askreview')
  .setDescription('Ask the clients of this finished order for a review again (managers only)')
  .setDMPermission(false)
  .toJSON();

const ephemeral = (content) => ({ content, flags: MessageFlags.Ephemeral });

export async function handleAskReviewCommand(interaction) {
  if (!isManagerOrAdmin(interaction.member)) {
    await interaction.reply(ephemeral('Only managers can ask for a review.'));
    return;
  }
  const ticket = getTicketByChannelId(interaction.channelId ?? interaction.channel?.id);
  if (!ticket || ticket.type !== 'order') {
    await interaction.reply(ephemeral("Run this in the order's ticket channel."));
    return;
  }
  const finished = ticket.status === STATUS.COMPLETED || (ticket.status === STATUS.CLOSED && ticket.completed_at);
  if (!finished) {
    await interaction.reply(ephemeral('This order is not complete yet — press **Mark as Complete** first.'));
    return;
  }
  // Permission edits and two messages: answer within 3 seconds first.
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const channel = await interaction.client.channels.fetch(ticket.client_channel_id).catch(() => null);
  if (!channel) {
    await interaction.editReply({ content: 'Ticket channel not found.' });
    return;
  }
  const window = await sendReviewRequest(interaction.client, ticket, channel);
  await interaction.editReply({
    content: window
      ? `✅ Review asked again — ${window.clientIds.length} client(s) can post in <#${window.channelId}> for 2 days.`
      : '✅ Review asked again. ⚠️ No reviews channel is set (`/setup reviews`), so only Trustpilot works.',
  });
  logger.info('Review asked again', { ticketId: ticket.id, by: interaction.user.id });
}
