/**
 * Handler for mark_complete:ticketId — manager marks order complete (STEP 10). The client gets two
 * messages: write a review in the reviews channel within 2 days (ReviewWindow.js), and Trustpilot.
 */

import { MessageFlags } from 'discord.js';
import { getTicketById } from '../../modules/tickets/TicketRepository.js';
import { STATUS, transitionTicket } from '../../modules/tickets/TicketStatus.js';
import { isManagerOrAdmin } from '../../utils/permissions.js';
import { archiveQuoteChannel } from '../../utils/channels.js';
import { reviewRequestPayload, trustpilotPayload } from '../../embeds/templates.js';
import { openReviewWindow } from '../../modules/reviews/ReviewWindow.js';
import { getSetting } from '../../core/GuildConfig.js';
import { replyError } from '../../utils/replies.js';
import { logger } from '../../utils/logger.js';

export async function handleMarkComplete(interaction, parts) {
  const ticketId = parts[1];
  if (!ticketId) {
    await interaction.reply({ content: 'Invalid ticket.', flags: MessageFlags.Ephemeral });
    return;
  }
  const member = interaction.member;
  if (!member || !isManagerOrAdmin(member)) {
    await interaction.reply({ content: 'Only a manager or admin can mark the order complete.', flags: MessageFlags.Ephemeral });
    return;
  }
  const ticket = getTicketById(ticketId);
  if (!ticket?.client_channel_id) {
    await interaction.reply({ content: 'Ticket or channel not found.', flags: MessageFlags.Ephemeral });
    return;
  }
  // paid → completed; refused if already complete or payment not confirmed yet.
  if (!transitionTicket(ticketId, STATUS.COMPLETED)) {
    await interaction.reply({ content: 'Order is already complete, or payment has not been confirmed yet.', flags: MessageFlags.Ephemeral });
    return;
  }
  try {
    // Answer first, then do the slow channel work (see confirmPayment.js for why).
    await interaction.update({
      content: (interaction.message.content || '') + '\n\n✅ Marked complete.',
      components: [],
    });
    const clientChannel = await interaction.client.channels.fetch(ticket.client_channel_id).catch(() => null);
    if (clientChannel) {
      // Exactly two messages for the client: the Discord review (2 days in the reviews channel)
      // and Trustpilot. Nothing about the website — the owner moves reviews there by hand.
      const window = await openReviewWindow(interaction.client, ticket).catch((err) => {
        logger.warn('Could not open the review window', { ticketId, error: err.message });
        return null;
      });
      await clientChannel.send(reviewRequestPayload(ticket, window));
      const trustpilot = getSetting(ticket.guild_id, 'trustpilot_url');
      if (trustpilot) await clientChannel.send(trustpilotPayload(ticket.guild_id, trustpilot));
    }
    if (ticket.freelancer_channel_id) {
      const fc = await interaction.client.channels.fetch(ticket.freelancer_channel_id).catch(() => null);
      if (fc) {
        await fc.send('This order has been marked complete. The client will be asked to leave a review.');
        await archiveQuoteChannel(fc, { ticketId });
      }
    }
    logger.info('Order marked complete', { ticketId });
  } catch (err) {
    logger.error('mark_complete failed', { ticketId, error: err.message });
    await replyError(interaction, 'Something went wrong.');
  }
}
