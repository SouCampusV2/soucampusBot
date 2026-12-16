/**
 * Review window: after Mark as Complete the client may write ONE message in the reviews
 * channel (/setup reviews) for REVIEW_WINDOW_MS (2 days). The channel is read-only for
 * everyone else; the client gets a personal permission overwrite, which is removed:
 *   - as soon as they post (one review per order), or
 *   - when the window runs out (cleanup sweep, survives restarts — the deadline is in the DB).
 *
 * The review is the client's own message (name, stars, comment, optional screenshot), not a
 * bot embed. The stars are counted so /stats and the builder's reputation still get a rating.
 */

import { query, get, run } from '../../core/Database.js';
import { getSetting } from '../../core/GuildConfig.js';
import { getReviewByTicketId, createReview } from './ReviewRepository.js';
import { ticketEvents } from '../tickets/events.js';
import { REVIEW_WINDOW_MS } from '../../constants.js';
import { logger } from '../../utils/logger.js';

/** What the client may do in the reviews channel while the window is open. */
const WRITE = {
  ViewChannel: true,
  SendMessages: true,
  AttachFiles: true,
  EmbedLinks: true,
  ReadMessageHistory: true,
};

/**
 * Rating from a review: "4 / 5" → 4, else the stars: "⭐⭐⭐⭐⭐" → 5 (":star:" arrives as ⭐).
 * @param {string} content
 * @returns {number | null} 1–5, or null when there are no stars
 */
export function ratingFromStars(content) {
  // "5 / 5" written out wins (Damian's format); otherwise count the stars.
  const written = (content ?? '').match(/\b([1-5])\s*\/\s*5\b/);
  if (written) return Number(written[1]);
  const n = (content ?? '').match(/⭐|★/g)?.length ?? 0;
  return n ? Math.min(n, 5) : null;
}

/**
 * Give the client 2 days to post in the reviews channel.
 * @param {import('discord.js').Client} client
 * @param {{ id: string, guild_id: string, client_id: string }} ticket
 * @param {number} [now]
 * @returns {Promise<{ channelId: string, until: number } | null>} null when no reviews channel is set or reachable
 */
export async function openReviewWindow(client, ticket, now = Date.now()) {
  const channelId = getSetting(ticket.guild_id, 'channel_reviews');
  if (!channelId) return null;
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel) return null;
  await channel.permissionOverwrites.edit(ticket.client_id, WRITE, { reason: `Review window for order ${ticket.id}` });
  const until = now + REVIEW_WINDOW_MS;
  run('UPDATE tickets SET review_window_until = ? WHERE id = ?', [until, ticket.id]);
  return { channelId, until };
}

/**
 * Take the client's write access away again and clear the deadline.
 * @param {import('discord.js').Client} client
 * @param {{ id: string, guild_id: string, client_id: string }} ticket
 */
export async function closeReviewWindow(client, ticket) {
  run('UPDATE tickets SET review_window_until = NULL WHERE id = ?', [ticket.id]);
  // Another order of the same client may still have its own window open: keep access then.
  const other = get(
    'SELECT id FROM tickets WHERE guild_id = ? AND client_id = ? AND review_window_until IS NOT NULL',
    [ticket.guild_id, ticket.client_id]
  );
  if (other) return;
  const channelId = getSetting(ticket.guild_id, 'channel_reviews');
  const channel = channelId ? await client.channels.fetch(channelId).catch(() => null) : null;
  await channel?.permissionOverwrites.delete(ticket.client_id, `Review window closed (order ${ticket.id})`);
}

/**
 * Windows whose 2 days are over: close them.
 * @param {import('discord.js').Client} client
 * @param {number} [now]
 */
export async function sweepReviewWindows(client, now = Date.now()) {
  for (const ticket of query('SELECT * FROM tickets WHERE review_window_until IS NOT NULL AND review_window_until <= ?', [now])) {
    try {
      await closeReviewWindow(client, ticket);
      logger.info('Review window expired', { ticketId: ticket.id });
    } catch (err) {
      logger.error('Could not close review window', { ticketId: ticket.id, error: err.message });
    }
  }
}

/**
 * A message in the reviews channel: if its author has an open window, record the review
 * (rating from the stars) and close the window — one review per order.
 * @param {import('discord.js').Message} message
 * @returns {Promise<boolean>} true when the message was taken as a review
 */
export async function handleReviewMessage(message) {
  if (!message.guildId || message.author?.bot) return false;
  if (getSetting(message.guildId, 'channel_reviews') !== message.channelId) return false;
  const ticket = get(
    'SELECT * FROM tickets WHERE guild_id = ? AND client_id = ? AND review_window_until IS NOT NULL ORDER BY review_window_until LIMIT 1',
    [message.guildId, message.author.id]
  );
  if (!ticket) return false;
  const rating = ratingFromStars(message.content);
  // Synchronous check + insert (no await between): two quick messages cannot both count.
  if (rating && !getReviewByTicketId(ticket.id)) {
    createReview({
      ticketId: ticket.id,
      clientId: ticket.client_id,
      freelancerId: ticket.assigned_freelancer_id || '',
      rating,
      comment: message.content.replace(/⭐|★/g, '').trim(),
    });
    ticketEvents.emit('review', { ticketId: ticket.id, guildId: ticket.guild_id, rating });
  }
  await closeReviewWindow(message.client, ticket);
  logger.info('Review posted in the reviews channel', { ticketId: ticket.id, rating });
  return true;
}

/**
 * @param {import('discord.js').Client} client
 */
export function attachReviewWindow(client) {
  client.on('messageCreate', (message) => {
    handleReviewMessage(message).catch((err) => logger.warn('Review message handling failed', { error: err.message }));
  });
}
