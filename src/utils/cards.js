/**
 * Server cards the bot owns: rules, information, notifications. One of each per server,
 * edited in place. The channel and message ids are remembered in guild_config, so running the
 * /setup command again after a text change updates the same post instead of stacking copies.
 * If that post is gone or sits in another channel, a new one is posted and the old one
 * (if still there) is deleted.
 */

import { getSetting, setSetting } from '../core/GuildConfig.js';
import { logger } from './logger.js';

/**
 * @param {import('discord.js').TextChannel} channel - where the card should be
 * @param {{ payload: object, channelKey: string, messageKey: string }} card
 *   payload - the message; channelKey / messageKey - guild_config settings remembering the post
 * @returns {Promise<'updated' | 'posted'>}
 */
export async function upsertCard(channel, { payload, channelKey, messageKey }) {
  const guildId = channel.guildId;
  const oldChannelId = getSetting(guildId, channelKey);
  const oldMessageId = getSetting(guildId, messageKey);

  if (oldMessageId && oldChannelId === channel.id) {
    const existing = await channel.messages.fetch(oldMessageId).catch(() => null);
    if (existing) {
      await existing.edit(payload);
      return 'updated';
    }
  }

  const message = await channel.send(payload);
  setSetting(guildId, channelKey, channel.id);
  setSetting(guildId, messageKey, message.id);

  // Moved to another channel: take the old copy down so there is one card.
  if (oldMessageId && oldChannelId && oldChannelId !== channel.id) {
    const oldChannel = await channel.client?.channels.fetch(oldChannelId).catch(() => null);
    const old = await oldChannel?.messages.fetch(oldMessageId).catch(() => null);
    await old?.delete().catch((err) => logger.debug('Old card not deleted', { messageKey, error: err.message }));
  }
  return 'posted';
}

/**
 * The channel a card goes to: the one given in the command, else where it was posted last,
 * else the channel the command was run in.
 * @param {import('discord.js').ChatInputCommandInteraction} interaction
 * @param {string} channelKey
 */
export async function cardChannel(interaction, channelKey) {
  const savedId = getSetting(interaction.guildId, channelKey);
  return (
    interaction.options.getChannel('channel') ||
    (savedId && (await interaction.client.channels.fetch(savedId).catch(() => null))) ||
    interaction.channel
  );
}
