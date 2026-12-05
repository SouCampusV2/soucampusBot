/**
 * The rules card: one per server, edited in place (see utils/cards.js).
 */

import { getRulesPayload } from '../embeds/templates.js';
import { upsertCard } from './cards.js';

/**
 * @param {import('discord.js').TextChannel} channel
 * @returns {Promise<'updated' | 'posted'>}
 */
export function upsertRules(channel) {
  return upsertCard(channel, {
    payload: getRulesPayload(channel.guildId),
    channelKey: 'channel_rules',
    messageKey: 'rules_message_id',
  });
}
