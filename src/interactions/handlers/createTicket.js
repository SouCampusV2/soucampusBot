/**
 * Handler for create_ticket[:type].
 *   create_ticket:<type> — a button on the V2 panel: open that ticket type straight away.
 *     A manager gets the staff_open modal instead: open it for a client (staffOpenTicket.js).
 *   create_ticket        — the old one-button panel: show the type menu (still works).
 */

import { MessageFlags } from 'discord.js';
import { selectTicketTypeRow } from '../../embeds/templates.js';
import { handleConfirmTicket } from './confirmTicket.js';
import { showStaffOpenModal } from './staffOpenTicket.js';
import { isManagerOrAdmin } from '../../utils/permissions.js';
import { TICKET_TYPES } from '../../constants.js';

export async function handleCreateTicket(interaction, parts = []) {
  const type = parts[1];
  if (Object.values(TICKET_TYPES).includes(type)) {
    // A manager on the panel opens the ticket for a client: who is in it, what it is called.
    if (isManagerOrAdmin(interaction.member)) {
      await showStaffOpenModal(interaction, type);
      return;
    }
    // fresh: the click came from the public panel — answer with a new ephemeral message,
    // never by editing the panel itself.
    await handleConfirmTicket(interaction, ['confirm_ticket', type], { fresh: true });
    return;
  }
  await interaction.reply({
    content: 'Choose the type of ticket:',
    components: [selectTicketTypeRow()],
    flags: MessageFlags.Ephemeral,
  });
}
