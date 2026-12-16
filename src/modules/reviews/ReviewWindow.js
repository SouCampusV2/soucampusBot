/**
 * Review window: after Mark as Complete every client of the order (the author and the people
 * added to it — orderClients.js) may write ONE message in the reviews channel (/setup reviews)
 * for REVIEW_WINDOW_MS (2 days). The channel is read-only for everyone else; each client gets
 * a personal permission overwrite, which is removed:
 *   - as soon as that client posts (one review per client per order), or
 *   - when the window runs out (cleanup sweep; deadlines live in review_windows, so restarts
 *     do not lose them).
 *
 * The review is the client's own message (rating, stars, comment, optional screenshot), not a
 * bot embed. The rating is read from it so /stats and the builder's reputation still count it.
 */

import { query, get, run } from '../../core/Database.js';
import { getSetting } from '../../core/GuildConfig.js';
import { getReviewByTicketAndClient, createReview, updateReview } from './ReviewRepository.js';
import { getTicketById } from '../tickets/TicketRepository.js';
import { orderClientIds } from '../tickets/orderClients.js';
import { ticketEvents } from '../tickets/events.js';
import { REVIEW_WINDOW_MS } from '../../constants.js';
import { reviewRequestPayload, trustpilotPayload, trustpilotUrl } from '../../embeds/templates.js';
import { logger } from '../../utils/logger.js';

/** What a client may do in the reviews channel while their window is open. */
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
 * @returns {number | null} 1–5, or null when there is neither
 */
export function ratingFromStars(content) {
  // "5 / 5" written out wins (Damian's format); otherwise count the stars.
  const written = (content ?? '').match(/\b([1-5])\s*\/\s*5\b/);
  if (written) return Number(written[1]);
  const n = (content ?? '').match(/⭐|★/g)?.length ?? 0;
  return n ? Math.min(n, 5) : null;
}

/**
 * Give every client of the order 2 days to post in the reviews channel.
 * @param {import('discord.js').Client} client
 * @param {object} ticket
 * @param {number} [now]
 * @returns {Promise<{ channelId: string, until: number, clientIds: string[] } | null>} null when no reviews channel is set or reachable
 */
export async function openReviewWindow(client, ticket, now = Date.now()) {
  const channelId = getSetting(ticket.guild_id, 'channel_reviews');
  if (!channelId) return null;
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel) return null;
  const until = now + REVIEW_WINDOW_MS;
  const clientIds = orderClientIds(ticket);
  for (const userId of clientIds) {
    await channel.permissionOverwrites.edit(userId, WRITE, { reason: `Review window for order ${ticket.id}` });
    run('INSERT OR REPLACE INTO review_windows (ticket_id, guild_id, user_id, until) VALUES (?, ?, ?, ?)', [
      ticket.id,
      ticket.guild_id,
      userId,
      until,
    ]);
  }
  return { channelId, until, clientIds };
}

/**
 * The two messages a finished order gets — the Discord review (with the window opened for every
 * client) and Trustpilot. Used by Mark as Complete and by /askreview (asking again).
 * @param {import('discord.js').Client} client
 * @param {object} ticket
 * @param {import('discord.js').TextBasedChannel} clientChannel
 */
export async function sendReviewRequest(client, ticket, clientChannel) {
  const window = await openReviewWindow(client, ticket).catch((err) => {
    logger.warn('Could not open the review window', { ticketId: ticket.id, error: err.message });
    return null;
  });
  await clientChannel.send(reviewRequestPayload(ticket, window));
  await clientChannel.send(trustpilotPayload(ticket.guild_id, trustpilotUrl(ticket.guild_id)));
  return window;
}

/** Window id for a person allowed by hand with no order to tie it to. */
const manualWindowId = (userId) => `manual:${userId}`;

/**
 * /reviewpermission allow:true — one more message in the reviews channel for this person (e.g.
 * they made a mistake and deleted their review). Taken away again after their message, like
 * after Mark as Complete; the usual 2 days are the safety net if they never write.
 * Tied to `ticket` when given (the review then counts for that order), else to their latest
 * finished order, else to nothing (the message is posted but not counted in /stats).
 * @param {import('discord.js').Client} client
 * @param {string} guildId
 * @param {string} userId
 * @param {object | null} [ticket]
 * @param {number} [now]
 * @returns {Promise<{ channelId: string, until: number, ticketId: string | null } | null>} null when no reviews channel
 */
export async function grantReviewPermission(client, guildId, userId, ticket = null, now = Date.now()) {
  const channelId = getSetting(guildId, 'channel_reviews');
  const channel = channelId ? await client.channels.fetch(channelId).catch(() => null) : null;
  if (!channel) return null;
  const order =
    ticket ??
    get(
      `SELECT t.id FROM tickets t
       WHERE t.guild_id = ? AND t.type = 'order' AND t.completed_at IS NOT NULL
         AND (t.client_id = ? OR EXISTS (SELECT 1 FROM ticket_members m WHERE m.ticket_id = t.id AND m.user_id = ?))
       ORDER BY t.completed_at DESC LIMIT 1`,
      [guildId, userId, userId]
    );
  const ticketId = order?.id ?? null;
  const until = now + REVIEW_WINDOW_MS;
  await channel.permissionOverwrites.edit(userId, WRITE, { reason: 'Review permission given by a manager' });
  run('INSERT OR REPLACE INTO review_windows (ticket_id, guild_id, user_id, until) VALUES (?, ?, ?, ?)', [
    ticketId ?? manualWindowId(userId),
    guildId,
    userId,
    until,
  ]);
  return { channelId, until, ticketId };
}

/**
 * /reviewpermission allow:false — take the right away now, whatever gave it.
 * @param {import('discord.js').Client} client
 * @param {string} guildId
 * @param {string} userId
 */
export async function revokeReviewPermission(client, guildId, userId) {
  run('DELETE FROM review_windows WHERE guild_id = ? AND user_id = ?', [guildId, userId]);
  const channelId = getSetting(guildId, 'channel_reviews');
  const channel = channelId ? await client.channels.fetch(channelId).catch(() => null) : null;
  await channel?.permissionOverwrites.delete(userId, 'Review permission taken away by a manager');
}

/**
 * Take one client's write access away again.
 * @param {import('discord.js').Client} client
 * @param {{ ticket_id: string, guild_id: string, user_id: string }} window
 */
export async function closeReviewWindow(client, window) {
  run('DELETE FROM review_windows WHERE ticket_id = ? AND user_id = ?', [window.ticket_id, window.user_id]);
  // The same person may still have a window from another order: keep access then.
  if (get('SELECT 1 AS open FROM review_windows WHERE guild_id = ? AND user_id = ?', [window.guild_id, window.user_id])) return;
  const channelId = getSetting(window.guild_id, 'channel_reviews');
  const channel = channelId ? await client.channels.fetch(channelId).catch(() => null) : null;
  await channel?.permissionOverwrites.delete(window.user_id, `Review window closed (order ${window.ticket_id})`);
}

/**
 * @param {string} ticketId
 * @returns {object[]} open windows of the order
 */
export function getReviewWindows(ticketId) {
  return query('SELECT * FROM review_windows WHERE ticket_id = ?', [ticketId]);
}

/**
 * Windows whose 2 days are over: close them.
 * @param {import('discord.js').Client} client
 * @param {number} [now]
 */
export async function sweepReviewWindows(client, now = Date.now()) {
  for (const window of query('SELECT * FROM review_windows WHERE until <= ?', [now])) {
    try {
      await closeReviewWindow(client, window);
      logger.info('Review window expired', { ticketId: window.ticket_id, userId: window.user_id });
    } catch (err) {
      logger.error('Could not close review window', { ticketId: window.ticket_id, error: err.message });
    }
  }
}

/**
 * A message in the reviews channel: if its author has an open window, record their review
 * (rating from the message) and close their window — one review per client per order.
 * @param {import('discord.js').Message} message
 * @returns {Promise<boolean>} true when the message was taken as a review
 */
export async function handleReviewMessage(message) {
  if (!message.guildId || message.author?.bot) return false;
  if (getSetting(message.guildId, 'channel_reviews') !== message.channelId) return false;
  const window = get('SELECT * FROM review_windows WHERE guild_id = ? AND user_id = ? ORDER BY until LIMIT 1', [
    message.guildId,
    message.author.id,
  ]);
  if (!window) return false;
  const ticket = getTicketById(window.ticket_id);
  const rating = ratingFromStars(message.content);
  // Synchronous check + insert (no await between): two quick messages cannot both count.
  if (ticket && rating) {
    const comment = message.content.replace(/⭐|★/g, '').trim();
    const earlier = getReviewByTicketAndClient(ticket.id, message.author.id);
    if (earlier) {
      // Written again after /reviewpermission (the first one was deleted): the new text wins.
      updateReview(earlier.id, { rating, comment });
    } else {
      createReview({
        ticketId: ticket.id,
        clientId: message.author.id,
        freelancerId: ticket.assigned_freelancer_id || '',
        rating,
        comment,
      });
      ticketEvents.emit('review', { ticketId: ticket.id, guildId: ticket.guild_id, rating });
    }
  }
  await closeReviewWindow(message.client, window);
  logger.info('Review posted in the reviews channel', { ticketId: window.ticket_id, rating });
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
