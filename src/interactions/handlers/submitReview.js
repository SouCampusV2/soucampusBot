/**
 * Handler for submit_review:ticketId — show review modal (STEP 10). Client only.
 */

import { MessageFlags } from 'discord.js';
import { getTicketById } from '../../modules/tickets/TicketRepository.js';
import { STATUS } from '../../modules/tickets/TicketStatus.js';
import { getReviewByTicketAndClient } from '../../modules/reviews/ReviewRepository.js';
import { buildSubmitReviewModal } from '../../embeds/templates.js';
import { isOrderClient } from '../../modules/tickets/orderClients.js';

export async function handleSubmitReview(interaction, parts) {
  const ticketId = parts[1];
  if (!ticketId) {
    await interaction.reply({ content: 'Invalid ticket.', flags: MessageFlags.Ephemeral });
    return;
  }
  const ticket = getTicketById(ticketId);
  if (!ticket) {
    await interaction.reply({ content: 'Ticket not found.', flags: MessageFlags.Ephemeral });
    return;
  }
  if (!isOrderClient(ticket, interaction.user.id)) {
    await interaction.reply({ content: 'Only a client of this order can leave a review.', flags: MessageFlags.Ephemeral });
    return;
  }
  if (ticket.status !== STATUS.COMPLETED) {
    await interaction.reply({ content: 'Order is not marked complete yet.', flags: MessageFlags.Ephemeral });
    return;
  }
  if (getReviewByTicketAndClient(ticketId, interaction.user.id)) {
    await interaction.reply({ content: 'You have already reviewed this order. Thank you!', flags: MessageFlags.Ephemeral });
    return;
  }
  const modal = buildSubmitReviewModal(ticketId);
  await interaction.showModal(modal);
}
