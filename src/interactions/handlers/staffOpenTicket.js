/**
 * A manager opens a ticket for a client (owner's request 2026-12-03): a deal agreed in DMs or
 * on another server gets its ticket without asking the client to press the panel.
 *
 *   Manager presses a panel button → buildStaffOpenModal (who is in, channel name)
 *   → staff_open:type submit → the ticket, with the first person picked as its client.
 *
 * Orders get the empty summary card: the client fills the brief there (Edit order), as usual.
 */

import { MessageFlags } from 'discord.js';
import { openTicketChannel, ticketCategoryId, NOT_CONFIGURED_TEXT } from '../../modules/tickets/openTicket.js';
import { postOrderSummary } from '../../modules/tickets/flows/OrderFlow.js';
import { buildStaffOpenModal } from '../../embeds/templates.js';
import { isManagerOrAdmin } from '../../utils/permissions.js';
import { replyError } from '../../utils/replies.js';
import { logger } from '../../utils/logger.js';
import { TICKET_TYPES } from '../../constants.js';

const ephemeral = (content) => ({ content, flags: MessageFlags.Ephemeral });

/**
 * Panel button pressed by a manager: show the modal. The caller has checked the manager.
 * @param {import('discord.js').ButtonInteraction} interaction
 * @param {string} type - TICKET_TYPES value
 */
export async function showStaffOpenModal(interaction, type) {
  if (!interaction.guild || !ticketCategoryId(interaction.guild.id, type)) {
    await interaction.reply(ephemeral(NOT_CONFIGURED_TEXT));
    return;
  }
  await interaction.showModal(buildStaffOpenModal(type));
}

/**
 * staff_open:type — create the ticket.
 * @param {import('discord.js').ModalSubmitInteraction} interaction
 * @param {string[]} parts - [ 'staff_open', type ]
 */
export async function handleStaffOpenModal(interaction, parts) {
  // A modal is its own door: the check on the panel button does not carry over.
  if (!isManagerOrAdmin(interaction.member)) {
    await interaction.reply(ephemeral('Only managers can open a ticket for someone else.'));
    return;
  }
  const type = parts[1];
  const guild = interaction.guild;
  if (!Object.values(TICKET_TYPES).includes(type)) {
    await interaction.reply(ephemeral('Unknown ticket type.'));
    return;
  }
  if (!guild || !ticketCategoryId(guild.id, type)) {
    await interaction.reply(ephemeral(NOT_CONFIGURED_TEXT));
    return;
  }
  const people = [...(interaction.fields.getSelectedUsers('field_clients')?.values() ?? [])].filter((u) => !u.bot);
  if (!people.length) {
    await interaction.reply(ephemeral('Pick at least one person — a bot cannot be a client.'));
    return;
  }
  const [client, ...others] = people;
  const name = interaction.fields.getTextInputValue('field_ticket_name')?.trim() || '';

  try {
    // Channel + several posts: well over Discord's 3 seconds.
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const { channel, ticket } = await openTicketChannel(guild, { id: client.id, username: client.username }, type, {
      name,
      members: others.map((u) => u.id),
      openedBy: interaction.user.id,
    });
    if (type === TICKET_TYPES.ORDER) await postOrderSummary(channel, ticket.id);
    await interaction.editReply({ content: `✅ Ticket #${ticket.number ?? ''} for <@${client.id}> is ready: <#${channel.id}>` });
    logger.info('Ticket opened by a manager', { ticketId: ticket.id, type, clientId: client.id, members: others.length, by: interaction.user.id });
  } catch (err) {
    logger.error('staff_open failed', { type, by: interaction.user.id, error: err.message });
    await replyError(interaction, 'Failed to create the ticket. Please try again later.');
  }
}
