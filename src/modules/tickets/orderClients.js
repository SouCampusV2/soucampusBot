/**
 * Who counts as a client of a ticket. An order can have several: the author plus the people
 * added to it (ticket_members — /invite, /take payer:, a ticket a manager opened for clients).
 * They are equal (owner, 16.12): any of them may press the client's buttons and each may leave
 * their own review. The assigned builder is never a client. Help and Application tickets: only
 * the author — an invited person must not fill someone else's application.
 *
 * Only Database here (no other ticket modules), so anything can import it without a cycle.
 */

import { query } from '../../core/Database.js';

/**
 * @param {{ id: string, type?: string, client_id: string, assigned_freelancer_id?: string | null }} ticket
 * @returns {string[]} the author first
 */
export function orderClientIds(ticket) {
  if (!ticket) return [];
  const invited =
    ticket.type && ticket.type !== 'order'
      ? []
      : query('SELECT user_id FROM ticket_members WHERE ticket_id = ? ORDER BY created_at', [ticket.id]).map((r) => r.user_id);
  return [...new Set([ticket.client_id, ...invited])].filter((id) => id && id !== ticket.assigned_freelancer_id);
}

/**
 * @param {object | undefined} ticket
 * @param {string} userId
 */
export function isOrderClient(ticket, userId) {
  if (!ticket || !userId) return false;
  if (ticket.client_id === userId) return true;
  return orderClientIds(ticket).includes(userId);
}
