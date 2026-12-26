/**
 * Slash command /reopen — a manager brings back a closed ticket (owner, 12.12: a ticket was
 * closed by mistake and there was no way back).
 *
 * Run in the closed ticket's channel (or its quote channel). The ticket goes back to the stage it
 * had reached (reopenTicket), its deletion is cancelled, the channel returns to its category and
 * the client can write again. An order's quote channel is unlocked too, unless the order was
 * already completed (then quotes are over anyway).
 */

import { MessageFlags, SlashCommandBuilder } from 'discord.js';
import { getTicketByChannelId } from '../modules/tickets/TicketRepository.js';
import { reopenTicket, STATUS } from '../modules/tickets/TicketStatus.js';
import { ticketCategoryId } from '../modules/tickets/openTicket.js';
import { getSetting } from '../core/GuildConfig.js';
import { isManagerOrAdmin, getBuilderOnlyRoles } from '../utils/permissions.js';
import { setArchiveHidden } from '../utils/channels.js';
import { logger } from '../utils/logger.js';

export const reopenCommandData = new SlashCommandBuilder()
  .setName('reopen')
  .setDescription('Reopen a closed ticket in this channel — undo Close ticket (managers only)')
  .setDMPermission(false)
  .toJSON();

const ephemeral = (content) => ({ content, flags: MessageFlags.Ephemeral });

/** Each step best-effort: one missing permission must not leave the rest undone. */
async function step(what, fn, ticketId) {
  try {
    await fn();
  } catch (err) {
    logger.warn(`/reopen: ${what} failed`, { ticketId, error: err.message });
  }
}

export async function handleReopenCommand(interaction) {
  if (!isManagerOrAdmin(interaction.member)) {
    await interaction.reply(ephemeral('Only managers can reopen a ticket.'));
    return;
  }
  const ticket = getTicketByChannelId(interaction.channelId ?? interaction.channel?.id);
  if (!ticket) {
    await interaction.reply(ephemeral("Run this in the closed ticket's channel."));
    return;
  }
  if (ticket.status !== STATUS.CLOSED) {
    await interaction.reply(ephemeral('This ticket is not closed.'));
    return;
  }
  const to = reopenTicket(ticket.id);
  if (!to) {
    await interaction.reply(ephemeral('This ticket was reopened a moment ago.'));
    return;
  }
  // Reopened; moving and unlocking channels is several requests — answer within 3 seconds first.
  await interaction.reply(ephemeral(`✅ Ticket #${ticket.number ?? ticket.id} reopened — back to **${to}**, it will not be deleted.`));

  const { client } = interaction;
  const clientChannel = await client.channels.fetch(ticket.client_channel_id).catch(() => null);
  if (clientChannel?.guild) {
    const category = ticketCategoryId(clientChannel.guild.id, ticket.type);
    if (category) {
      await step('move back', () => clientChannel.setParent(category, { lockPermissions: false }), ticket.id);
    }
    await setArchiveHidden(clientChannel, false, { ticketId: ticket.id });
    for (const id of [ticket.client_id, ticket.assigned_freelancer_id].filter(Boolean)) {
      await step('unlock', () => clientChannel.permissionOverwrites.edit(id, { SendMessages: true }), ticket.id);
    }
    await step(
      'notice',
      () =>
        clientChannel.send({
          content: `🔓 <@${ticket.client_id}>, this ticket was reopened by <@${interaction.user.id}> — you can write here again.`,
          allowedMentions: { users: [ticket.client_id] },
        }),
      ticket.id
    );
  }

  // Closing a not-completed order archived its quote channel too; undo that.
  if (ticket.type === 'order' && ticket.freelancer_channel_id && to !== STATUS.COMPLETED) {
    const quoteChannel = await client.channels.fetch(ticket.freelancer_channel_id).catch(() => null);
    if (quoteChannel?.guild) {
      const category = getSetting(quoteChannel.guild.id, 'category_quotes');
      if (category) await step('move quotes back', () => quoteChannel.setParent(category, { lockPermissions: false }), ticket.id);
      await setArchiveHidden(quoteChannel, false, { ticketId: ticket.id });
      // @everyone back to no SendMessages overwrite (it never could see the channel anyway).
      await step('unlock quotes', () => quoteChannel.permissionOverwrites.edit(quoteChannel.guild.id, { SendMessages: null }), ticket.id);
      for (const role of getBuilderOnlyRoles(quoteChannel.guild)) {
        await step('unlock quotes', () => quoteChannel.permissionOverwrites.edit(role.id, { SendMessages: true }), ticket.id);
      }
      await step('quotes notice', () => quoteChannel.send('🔓 This order was reopened.'), ticket.id);
    }
  }
  logger.info('Ticket reopened by command', { ticketId: ticket.id, to, by: interaction.user.id });
}
