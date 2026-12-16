/**
 * Handler for contact_freelancer:ticketId:freelancerId — create discussion THREAD in client channel (client only). Thread = client + freelancer + managers.
 */

import { ChannelType, MessageFlags } from 'discord.js';
import { getTicketById } from '../../modules/tickets/TicketRepository.js';
import { findBuilderThreadId, rememberBuilderThread } from '../../modules/conversations/ConversationRepository.js';
import { closeDiscussionButtonRow, ticketLabel } from '../../embeds/templates.js';
import { replyError } from '../../utils/replies.js';
import { logger } from '../../utils/logger.js';
import { isOrderClient, orderClientIds } from '../../modules/tickets/orderClients.js';

function addBuilder(thread, freelancerId, ticketId) {
  return thread.members.add(freelancerId).catch((err) =>
    logger.warn('contact_freelancer: could not add freelancer to thread', { ticketId, error: err.message })
  );
}

export async function handleContactFreelancer(interaction, parts) {
  const ticketId = parts[1];
  const freelancerId = parts[2];
  if (!ticketId || !freelancerId) {
    await interaction.reply({ content: 'Invalid data.', flags: MessageFlags.Ephemeral });
    return;
  }
  const ticket = getTicketById(ticketId);
  if (!ticket) {
    await interaction.reply({ content: 'Ticket not found.', flags: MessageFlags.Ephemeral });
    return;
  }
  if (!isOrderClient(ticket, interaction.user.id)) {
    await interaction.reply({ content: 'Only a client of this order can use this button.', flags: MessageFlags.Ephemeral });
    return;
  }
  const clientChannel = ticket.client_channel_id
    ? await interaction.client.channels.fetch(ticket.client_channel_id).catch(() => null)
    : null;
  if (!clientChannel?.guild) {
    await interaction.reply({ content: 'Order channel not found.', flags: MessageFlags.Ephemeral });
    return;
  }
  try {
    // Thread creation + adding a member + a message: can exceed the 3-second answer window.
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    // Discord adds to a private thread only people who can see its parent channel ("Missing
    // Access" otherwise, live 26.10). So the builder may READ the ticket (owner's choice 27.10:
    // quotes and other conversations included) but writes only in threads.
    await clientChannel.permissionOverwrites.edit(freelancerId, {
      ViewChannel: true,
      ReadMessageHistory: true,
      SendMessages: false,
      SendMessagesInThreads: true,
    });
    // One thread per builder: a second press leads to the one already open.
    const threadId = findBuilderThreadId(ticketId, freelancerId);
    const existing = threadId ? await interaction.client.channels.fetch(threadId).catch(() => null) : null;
    if (existing) {
      if (existing.archived) await existing.setArchived(false);
      // Threads made before the access fix are missing the builder — add again (no-op if in).
      await addBuilder(existing, freelancerId, ticketId);
      await interaction.editReply({ content: `Your thread with this builder: <#${existing.id}>` });
      return;
    }
    const threadName = `talk-${ticket.number ?? ticketId}-${freelancerId.slice(-4)}`.slice(0, 100);
    const thread = await clientChannel.threads.create({
      name: threadName,
      type: ChannelType.PrivateThread,
      reason: 'Discussion with freelancer',
    });
    await addBuilder(thread, freelancerId, ticketId);
    const row = closeDiscussionButtonRow(ticketId, thread.id);
    await thread.send({
      content:
        // A mention adds the person to the private thread: every client of the order is in.
        `🔒 Private thread for order ${ticketLabel(ticket)}: ${orderClientIds(ticket).map((id) => `<@${id}>`).join(' ')} and <@${freelancerId}> can talk here freely. Close it when you are done.`,
      components: [row],
    });
    rememberBuilderThread(ticketId, freelancerId, thread.id);
    await interaction.editReply({ content: `Created a private thread: <#${thread.id}>` });
    logger.info('Discussion thread created', { ticketId, threadId: thread.id, clientId: ticket.client_id, freelancerId });
  } catch (err) {
    logger.error('contact_freelancer failed', { ticketId, error: err.message });
    await replyError(interaction, 'Failed to create discussion thread.');
  }
}
