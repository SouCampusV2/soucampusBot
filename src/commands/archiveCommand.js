/**
 * Slash command /archive — a manager closes the ticket in this channel and keeps the channel:
 * the same as Close ticket + Keep archived, in one step (owner, 27.12). On a ticket that is
 * already closed it only cancels the deletion. /reopen undoes it.
 */

import { MessageFlags, SlashCommandBuilder } from 'discord.js';
import { getTicketByChannelId, setChannelDeleteAt } from '../modules/tickets/TicketRepository.js';
import { STATUS } from '../modules/tickets/TicketStatus.js';
import { beginClose, archiveClosed } from '../modules/tickets/closing.js';
import { isManagerOrAdmin } from '../utils/permissions.js';
import { replyError } from '../utils/replies.js';
import { logger } from '../utils/logger.js';

export const archiveCommandData = new SlashCommandBuilder()
  .setName('archive')
  .setDescription('Close the ticket in this channel and keep it in the archive (managers only)')
  .setDMPermission(false)
  .toJSON();

const ephemeral = (content) => ({ content, flags: MessageFlags.Ephemeral });

export async function handleArchiveCommand(interaction) {
  if (!isManagerOrAdmin(interaction.member)) {
    await interaction.reply(ephemeral('Only managers can archive a ticket.'));
    return;
  }
  const ticket = getTicketByChannelId(interaction.channelId ?? interaction.channel?.id);
  if (!ticket) {
    await interaction.reply(ephemeral("Run this in a ticket's channel — there is no ticket here."));
    return;
  }
  const name = `Ticket #${ticket.number ?? ticket.id}`;
  if (ticket.status === STATUS.CLOSED) {
    setChannelDeleteAt(ticket.id, null);
    await interaction.reply(ephemeral(`📦 ${name} was already closed — it stays in the archive and will not be deleted.`));
    return;
  }
  // The transition is the real gate: two /archive at once close the ticket once.
  const closed = beginClose(ticket.id);
  if (!closed) {
    await interaction.reply(ephemeral('This ticket cannot be closed right now.'));
    return;
  }
  setChannelDeleteAt(ticket.id, null);
  try {
    // Moving and locking channels is several requests — answer within 3 seconds first.
    await interaction.reply(ephemeral(`📦 ${name} closed and moved to the archive. \`/reopen\` brings it back.`));
    await archiveClosed(interaction.client, { ticket: closed.ticket, deleteAt: null }, { closedBy: interaction.user.id });
  } catch (err) {
    logger.error('/archive failed', { ticketId: ticket.id, error: err.message });
    await replyError(interaction, 'The ticket is closed, but archiving the channel failed.');
  }
}
