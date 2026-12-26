/**
 * All embed builders and action components in one place.
 */

import {
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  UserSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  LabelBuilder,
  FileUploadBuilder,
} from 'discord.js';
import {
  PREFIX,
  TICKET_TYPES,
  ORDER_BUDGET_OPTIONS,
  APPLICATION_FIELDS,
  REQUIRED_ORDER_FIELDS,
  MINECRAFT_VERSIONS,
  MAX_REFERENCE_FILES,
  REFERENCE_MESSAGES_FIELD,
  MAX_STAFF_OPEN_CLIENTS,
  NOTIFY_ROLES,
} from '../constants.js';
import { getSetting } from '../core/GuildConfig.js';
import { TIERS } from '../modules/clients/ClientTiers.js';
import { estimateOrder, formatEstimate } from '../utils/pricing.js';
import { STAFF_COMMANDS_RU, STAFF_COMMANDS_RU_CARD } from './staffCommandsRu.js';
import { STAFF_COMMANDS_ES, STAFF_COMMANDS_ES_CARD } from './staffCommandsEs.js';

export { STAFF_COMMANDS_RU, STAFF_COMMANDS_ES };

const EMBED_COLOR = 0x5865f2; // Discord blurple / brand (default)

/**
 * Resolve the brand color for a guild (from /setup color), falling back to the default.
 * @param {string} [guildId]
 * @returns {number}
 */
function brandColor(guildId) {
  if (!guildId) return EMBED_COLOR;
  const hex = getSetting(guildId, 'brand_color');
  if (!hex) return EMBED_COLOR;
  const parsed = parseInt(hex.replace('#', ''), 16);
  return Number.isFinite(parsed) ? parsed : EMBED_COLOR;
}

/**
 * Select menu: Help / Team Application / Order (customId: select_ticket_type).
 * @returns {ActionRowBuilder<StringSelectMenuBuilder>}
 */
export function selectTicketTypeRow() {
  const select = new StringSelectMenuBuilder()
    .setCustomId(PREFIX.SELECT_TICKET_TYPE)
    .setPlaceholder('Choose ticket type')
    .addOptions(
      { label: 'Help', value: TICKET_TYPES.HELP, description: 'Get help from staff' },
      {
        label: 'Team Application',
        value: TICKET_TYPES.APPLICATION,
        description: 'Apply to join the team',
      },
      {
        label: 'Order',
        value: TICKET_TYPES.ORDER,
        description: 'Create a new order',
      }
    );
  return new ActionRowBuilder().addComponents(select);
}

/**
 * Confirm ticket button (customId: confirm_ticket:type).
 * @param {string} type - TICKET_TYPES.ORDER | HELP | APPLICATION
 * @returns {ActionRowBuilder<ButtonBuilder>}
 */
export function confirmTicketButtonRow(type) {
  const label = type === TICKET_TYPES.ORDER ? 'Order' : type === TICKET_TYPES.HELP ? 'Help' : 'Team Application';
  const button = new ButtonBuilder()
    .setCustomId(`${PREFIX.CONFIRM_TICKET}:${type}`)
    .setLabel(`Confirm — ${label}`)
    .setStyle(ButtonStyle.Success);
  return new ActionRowBuilder().addComponents(button);
}

/** Site links on the panel. Legal pages are settings (/setup links): until the site has its
 *  Discord terms page, the general /terms and /privacy are the honest defaults. */
const SITE_URL = 'https://soucampus.online';
const DEFAULT_TERMS_URL = `${SITE_URL}/terms`;
const DEFAULT_PRIVACY_URL = `${SITE_URL}/privacy`;
/** SouCampus on Trustpilot (owner, 16.12). /setup links trustpilot: overrides it per server. */
export const DEFAULT_TRUSTPILOT_URL = 'https://www.trustpilot.com/review/soucampus.online';

/** Trustpilot page for this server: the saved one, else SouCampus's. */
export function trustpilotUrl(guildId) {
  return getSetting(guildId, 'trustpilot_url') || DEFAULT_TRUSTPILOT_URL;
}

/** One panel section: text on the left, its own button on the right. */
function panelSection(text, customId, label, style) {
  return new SectionBuilder()
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(text))
    .setButtonAccessory(new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style));
}

/**
 * The ticket panel — a Components V2 card (like the panels of other build studios):
 * optional banner, who we are, one section per ticket type with its own button (the button
 * opens that ticket straight away), legal note, link buttons. Edited in place by /setup panel.
 * @param {string} guildId
 * @param {{ guildName?: string }} [options]
 */
export function getTicketPanelPayload(guildId, { guildName } = {}) {
  const terms = getSetting(guildId, 'terms_url') || DEFAULT_TERMS_URL;
  const privacy = getSetting(guildId, 'privacy_url') || DEFAULT_PRIVACY_URL;
  const banner = getSetting(guildId, 'panel_banner_url');

  const card = new ContainerBuilder().setAccentColor(brandColor(guildId));
  if (banner) card.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(banner)));
  card
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `# ${guildName || 'SouCampus Builds'}\n` +
          'Custom Minecraft maps for your server — spawns, hubs, arenas, RPG worlds and more.\n' +
          'Pick what you need below: a private ticket opens just for you and our team.'
      )
    )
    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Large))
    .addSectionComponents(
      panelSection(
        '### 🧱 Order a build\n' +
          'Fill a short form and get a price guide right away — about **€1.5 per block of map side** ' +
          '(150×150 ≈ €225). Builders send their quotes, you pick one.',
        `${PREFIX.CREATE_TICKET}:${TICKET_TYPES.ORDER}`,
        'Start my project',
        ButtonStyle.Success
      ),
      panelSection(
        '### ❓ Support\nQuestions about an order, a map you bought, or anything else — we answer here.',
        `${PREFIX.CREATE_TICKET}:${TICKET_TYPES.HELP}`,
        'Get support',
        ButtonStyle.Secondary
      ),
      panelSection(
        '### 📝 Join the team\nYou build? Show your portfolio and apply to take orders with us.',
        `${PREFIX.CREATE_TICKET}:${TICKET_TYPES.APPLICATION}`,
        'Apply',
        ButtonStyle.Secondary
      )
    )
    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# By opening a ticket you agree to our Terms. When a ticket closes, its conversation is saved ' +
          'as a transcript and sent to you; the channel is deleted after 48 hours.'
      )
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(SITE_URL).setLabel('Website'),
        new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(`${SITE_URL}/portfolio`).setLabel('Portfolio'),
        new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(terms).setLabel('Terms'),
        new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(privacy).setLabel('Privacy')
      )
    );
  return { components: [card], flags: MessageFlags.IsComponentsV2 };
}

/**
 * Server rules — a Components V2 card in the brand color. Posted and edited in place by
 * /setup rules; /rules shows the same card privately to whoever asks.
 * Payment and revisions follow soucampus.online/terms/discord (owner's answers 26.10).
 * @param {string} guildId
 */
export function getRulesPayload(guildId) {
  const terms = getSetting(guildId, 'terms_url') || DEFAULT_TERMS_URL;
  const privacy = getSetting(guildId, 'privacy_url') || DEFAULT_PRIVACY_URL;
  const image = getSetting(guildId, 'rules_image_url');
  const panelId = getSetting(guildId, 'channel_panel');
  const ticketsAt = panelId ? `<#${panelId}>` : 'the ticket panel';

  const card = new ContainerBuilder()
    .setAccentColor(brandColor(guildId))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '# 🌸 Rules & Terms\n' + 'Welcome to **SouCampus Builds**! Please read this before chatting or placing an order.'
      )
    )
    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Large))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '### 💬 Community\n' +
          '**1.** Be respectful. No harassment, hate speech or personal attacks.\n' +
          '**2.** No spam, flooding or unsolicited advertising — DMs to members included.\n' +
          `**3.** Keep channels on topic. Orders and questions go to ${ticketsAt}.\n` +
          '**4.** No NSFW, illegal or leaked content.\n' +
          '**5.** Don’t repost our builds or claim them as your own.\n' +
          '**6.** Follow the [Discord Terms of Service](https://discord.com/terms).'
      ),
      new TextDisplayBuilder().setContent(
        '### 🎫 Tickets\n' +
          '**7.** One ticket per request — keep talking in the one you have.\n' +
          '**8.** Fill the order form honestly: size, style, version, deadline. A clear brief = a better build.\n' +
          '**9.** Tickets left without activity are closed automatically.\n' +
          '**10.** Don’t ping staff or builders over and over — we see every ticket.'
      ),
      new TextDisplayBuilder().setContent(
        '### 🏗️ Orders\n' +
          '**11.** Every order goes **through a ticket**. Deals made in DMs aren’t covered by us.\n' +
          '**12.** Price and deadline are agreed in the ticket before work starts.\n' +
          '**13.** You pay by **PayPal** or **Wise**, against an invoice we send you. Work starts after payment.\n' +
          '**14.** Changes during the build are fine within the brief; after delivery, 1–2 rounds of revisions are included.\n' +
          '**15.** When it’s done, leave a review — it helps other clients and our builders.'
      ),
      new TextDisplayBuilder().setContent(
        '### 🛡️ Staff\n' +
          '**16.** Disagree with a decision? Open a **Support** ticket instead of arguing in chat.\n' +
          '**17.** Breaking the rules can lead to a warning, mute or ban, depending on how serious it is.'
      )
    );
  if (image) card.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(image)));
  card
    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent('-# By ordering through our tickets you agree to these rules and our Terms. 🌸')
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(SITE_URL).setLabel('Website'),
        new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(terms).setLabel('Terms'),
        new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(privacy).setLabel('Privacy')
      )
    );
  return { components: [card], flags: MessageFlags.IsComponentsV2 };
}

/** Socials and stores from the website footer (FirstTry ContactFooter.tsx, 05.12) — keep in step
 *  with it, never invent one. Discord itself is left out: the reader is already here. */
const SITE_SOCIALS = [
  { label: 'Patreon', url: 'https://www.patreon.com/c/SouCampus' },
  { label: 'PlanetMinecraft', url: 'https://www.planetminecraft.com/member/soucampus/' },
  { label: 'TikTok', url: 'https://www.tiktok.com/@soucampus' },
  { label: 'Instagram', url: 'https://www.instagram.com/soucampusbuilds/' },
  { label: 'X', url: 'https://x.com/SouCampusBuilds' },
  { label: 'YouTube', url: 'https://www.youtube.com/@SouCampus' },
  { label: 'Reddit', url: 'https://www.reddit.com/user/SouCampus/' },
];

const linkButton = (label, url) => new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(url).setLabel(label);

/** "<#id>" if the channel is set up, else a plain name — the card never links to nothing. */
function channelRef(guildId, key, name) {
  const id = getSetting(guildId, key);
  return id ? `<#${id}>` : `**${name}**`;
}

/**
 * Information card — "Welcome to SouCampus Builds": who we are, where things are on the
 * server, how free builds open (site account → Connect Discord → Verified role), links.
 * Posted and edited in place by /setup info. Channel links come from the other /setup values.
 * @param {string} guildId
 */
export function getInfoPayload(guildId) {
  const ch = (key, name) => channelRef(guildId, key, name);
  const card = new ContainerBuilder()
    .setAccentColor(brandColor(guildId))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '# 🌸 Welcome to SouCampus Builds\n' +
          'We are a Minecraft build studio. We make **custom maps to order** — spawns, hubs, arenas, ' +
          'RPG worlds — sell **ready-made maps** in our shop, and give away **free builds** to our community.'
      )
    )
    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Large))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '### 🧭 Around the server\n' +
          `🎫 ${ch('channel_panel', 'tickets')} — order a build, get support or apply to join the team\n` +
          `📜 ${ch('channel_rules', 'rules')} — read before chatting or ordering\n` +
          `🖼️ ${ch('channel_showcase', 'portfolio')} — builds we have made for clients\n` +
          `🛒 ${ch('channel_premade', 'premade builds')} — ready-made maps from our shop\n` +
          `🎁 ${ch('channel_free', 'free builds')} — our free maps: screenshots, open to everyone\n` +
          `📦 ${ch('channel_free_files', 'free builds files')} — the downloads, for verified members\n` +
          `⭐ ${ch('channel_reviews', 'reviews')} — what our clients say\n` +
          `📣 ${ch('channel_announcements', 'announcements')} — studio news\n` +
          `🔔 ${ch('channel_notifications', 'notifications')} — pick what you want to be pinged about`
      ),
      new TextDisplayBuilder().setContent(
        '### 🎁 How to unlock free builds\n' +
          `**1.** Create an account on [soucampus.online](${SITE_URL}).\n` +
          `**2.** Open [Settings](${SITE_URL}/settings) → **Connect Discord**.\n` +
          `**3.** Stay on this server — you get the **Verified** role and ${ch('channel_free_files', 'the files channel')} opens ` +
          '(it can take a couple of minutes). Free maps on the site work the same way: linked and on the server.'
      ),
      new TextDisplayBuilder().setContent(clientRolesText(guildId)),
      new TextDisplayBuilder().setContent(
        '### ⭐ Reviews\n' +
          `Read what clients say in ${ch('channel_reviews', 'reviews')} and on [Trustpilot](${trustpilotUrl(guildId)}). ` +
          'Ordered from us? Leave yours on Trustpilot — in your own words, any length.'
      )
    )
    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent('-# Follow us — new builds show up there first. 🌸'))
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        linkButton('Website', SITE_URL),
        linkButton('Marketplace', `${SITE_URL}/marketplace`),
        linkButton('Trustpilot', trustpilotUrl(guildId)),
        ...SITE_SOCIALS.slice(0, 2).map((s) => linkButton(s.label, s.url))
      ),
      new ActionRowBuilder().addComponents(...SITE_SOCIALS.slice(2).map((s) => linkButton(s.label, s.url)))
    );
  return { components: [card], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } };
}

/**
 * "Client roles" block of the information card: how each tier is earned. Thresholds come from
 * ClientTiers.TIERS, so the card and the bot can't disagree. A tier without a role set shows
 * its name instead of a mention.
 * @param {string} guildId
 */
export function clientRolesText(guildId) {
  const lines = [...TIERS].reverse().map((t) => {
    const role = getSetting(guildId, t.setting);
    const name = role ? `<@&${role}>` : `**${t.label}**`;
    const how = t.total ? `${t.orders}+ paid orders and €${t.total}+ in total` : 'your first paid order';
    return `${name} — ${how}`;
  });
  return (
    '### 💎 Client roles\n' +
    'Every paid order counts. The role comes by itself once a manager confirms the payment:\n' +
    lines.join('\n') +
    '\n-# Ordered from us before the server existed? Tell a manager — your past orders count too.'
  );
}

/** Staff commands, grouped — the commands card (/setup commands). [title, [[command, what it does]]] */
export const STAFF_COMMANDS = [
  ['🧭 Two ways an order goes', [
    ['You build it yourself', '1) in the ticket: `/take price:€…` (works even if the client did not finish the form) → 2) the client pays (`/paylink` gives them a Pay button) → 3) press **Confirm Payment** — it is right in the ticket → 4) build delivered: press **Mark as Complete**, also in the ticket → 5) the bot asks the clients for a review (reviews channel + Trustpilot). No quote channel at all.'],
    ['Builders quote it', 'The client presses Submit order → a quote channel opens for builders → the client accepts a quote → Confirm Payment and Mark as Complete are in that quote channel.'],
  ]],
  ['🧱 Running an order', [
    ['/take price:', 'Take the order yourself (or give it to a builder) without waiting for quotes. Works even if the client has not finished the form. More options: deadline, note, builder, payment_link, payment_amount, payer.'],
    ['/paylink link: amount:', 'Post a "Pay" button with an invoice link in the ticket — e.g. the second half of a 50/50 payment.'],
    ['/invite user:', 'Let another person into this ticket (a partner of the client). They count as a client of the order.'],
    ['Buttons marked "For the manager"', 'Confirm Payment and Mark as Complete in a ticket you took. The client sees them but cannot press them.'],
  ]],
  ['🔒 Closing & reopening', [
    ['Close ticket (button)', 'The channel becomes read-only and is deleted in 48 hours. The client gets a transcript.'],
    ['Keep archived (button)', 'Under the "closed" message: keep the channel forever instead of deleting it.'],
    ['/archive', 'Close the ticket and keep its channel in the archive: it is not deleted.'],
    ['/reopen', 'Undo Close ticket: back to the stage it had reached, not deleted, the client can write again.'],
  ]],
  ['⭐ Reviews', [
    ['After Mark as Complete', 'Every client of the order gets 2 messages (write in the reviews channel + Trustpilot) and may post ONE message in the reviews channel for 2 days. The bot takes the right back after it.'],
    ['/askreview', 'In a finished order\'s ticket: send those 2 messages again and give every client 2 more days.'],
    ['/reviewpermission user: allow:', '`true` — one more message in the reviews channel (e.g. they deleted a review with a mistake); taken back right after it. `false` — take the right away now.'],
  ]],
  ['📊 Looking around', [
    ['/orders [status:]', 'Open tickets on this server, overdue first.'],
    ['/stats [days:]', 'Orders, conversion, prices and reviews for a period.'],
    ['/rules', 'The server rules — only you see the answer. Anyone can run it.'],
  ]],
  ['🃏 Server cards (admins)', [
    ['/setup panel', 'Post the ticket panel, or update ours in place.'],
    ['/setup info · rules · notifications', 'Post or update the Welcome card, the rules, the ping-roles card.'],
    ['/setup commands', 'This card.'],
    ['/setup links', 'Terms / Privacy / Trustpilot links and the banner on the panel.'],
  ]],
  ['⚙️ Setup (admins, rarely)', [
    ['/setup view', 'Everything that is configured right now.'],
    ['/setup notify [who:]', 'Who is pinged when a client submits an order or opens support / an application. Empty = off.'],
    ['/setup client_roles', 'Client / Notable / VIP roles given after paid orders.'],
    ['/setup manager_role · freelancer_role', 'Who counts as a manager / a builder (up to 5 roles each).'],
    ['/setup active_orders · help_category · applications_category · quotes · archived', 'Categories the ticket channels go to.'],
    ['/setup reviews · log_channel', 'Where reviews are posted; the staff log (one line per ticket event).'],
    ['/setup site_channel', 'Connect a channel the website posts to (portfolio, premade, free, announcements).'],
    ['/setup staff_channels · showcase_reactions · color', 'Staff channels, reactions under site posts, brand color.'],
  ]],
];

const COMMANDS_CARD_TEXT = {
  en: {
    head: '# 🛠️ Bot commands for staff\nType `/` in a channel and pick the command. Only managers can run them — anyone else gets a refusal.',
    foot: "-# Run order commands inside the order's ticket (or its quote channel).",
    groups: STAFF_COMMANDS,
  },
  ru: STAFF_COMMANDS_RU_CARD,
  es: STAFF_COMMANDS_ES_CARD,
};

/**
 * Commands card for a staff channel: every staff command, grouped, in plain words (owner, 12.12).
 * /setup commands posts it three times: English, Russian, Spanish.
 * @param {string} guildId
 * @param {'en' | 'ru' | 'es'} [lang]
 */
export function getCommandsPayload(guildId, lang = 'en') {
  const { head, foot, groups } = COMMANDS_CARD_TEXT[lang] ?? COMMANDS_CARD_TEXT.en;
  const card = new ContainerBuilder()
    .setAccentColor(brandColor(guildId))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(head));
  for (const [title, commands] of groups) {
    card
      .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small))
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(`### ${title}\n` + commands.map(([cmd, what]) => `**\`${cmd}\`** — ${what}`).join('\n'))
      );
  }
  card
    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(foot));
  return { components: [card], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } };
}

/**
 * The ping roles set up for this server, in NOTIFY_ROLES order: [{ kind, roleId, ...meta }].
 * @param {string} guildId
 */
export function configuredNotifyRoles(guildId) {
  return Object.entries(NOTIFY_ROLES)
    .map(([kind, meta]) => ({ kind, roleId: getSetting(guildId, meta.setting), ...meta }))
    .filter((r) => r.roleId);
}

/**
 * Notifications card — "Pick what you want to hear about": one toggle button per ping role
 * set up with /setup notifications. Pressing gives the role, pressing again takes it off.
 * @param {string} guildId
 */
export function getNotificationsPayload(guildId) {
  const roles = configuredNotifyRoles(guildId);
  const card = new ContainerBuilder()
    .setAccentColor(brandColor(guildId))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '# 🔔 Pick what you want to hear about\n' +
          'Press a button to get pinged when something new comes out. Press it again to stop.'
      )
    )
    .addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(roles.map((r) => `${r.emoji} <@&${r.roleId}> — ${r.about}`).join('\n'))
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        ...roles.map((r) =>
          new ButtonBuilder()
            .setCustomId(`${PREFIX.NOTIFY_ROLE}:${r.kind}`)
            .setLabel(r.label)
            .setEmoji(r.emoji)
            .setStyle(ButtonStyle.Secondary)
        )
      )
    )
    .addTextDisplayComponents(new TextDisplayBuilder().setContent('-# Only you see the answer. You can change it any time.'));
  return { components: [card], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } };
}

// --- Components V2 building blocks (ticket cards) ---

const text = (content) => new TextDisplayBuilder().setContent(content);
const divider = (spacing = SeparatorSpacingSize.Small) => new SeparatorBuilder().setSpacing(spacing);
/** A V2 message is ONLY components: no content, no embeds (Discord rejects the mix). */
const v2 = (card) => ({ components: [card], flags: MessageFlags.IsComponentsV2 });
/** V2 caps the text of a whole message at 4000 characters — long answers are clipped for display. */
const clip = (value, max) => (value.length > max ? `${value.slice(0, max - 1)}…` : value);

/**
 * How people call a ticket: '#42' — the per-server number (owner's decision 2026-10-26).
 * Tickets without one (only in tests or a broken row) fall back to the internal id.
 * @param {{ id: string, number?: number | null }} ticket
 */
export function ticketLabel(ticket) {
  return ticket.number ? `#${ticket.number}` : `\`${ticket.id}\``;
}

// --- Ticket welcome cards (first message of every ticket) ---

const WELCOME = {
  [TICKET_TYPES.ORDER]: (userId) =>
    '# 🧱 Your order\n' +
    `Hi <@${userId}>, thanks for choosing us! This channel is private — only you and our team can see it.`,
  [TICKET_TYPES.HELP]: (userId) =>
    '# ❓ Support\n' + `Hi <@${userId}>! Tell us what is going on and a team member will answer right here.`,
  [TICKET_TYPES.APPLICATION]: (userId) =>
    '# 📝 Join the team\n' + `Hi <@${userId}>! We are always looking for builders who love detail.`,
};

const WELCOME_BODY = {
  [TICKET_TYPES.ORDER]:
    '### How it works\n' +
    '**1 · Finish the details** — Minecraft version and deadline, on the card below.\n' +
    '**2 · Submit** — builders get your request and send their quotes right here.\n' +
    '**3 · Pick a builder** — compare price, deadline and reviews. Questions first? Press **Contact freelancer**.\n' +
    '**4 · Pay, then relax** — a manager confirms the payment and the builder gets to work.\n' +
    '**5 · Get your build** — and tell others how it went with a review.',
  [TICKET_TYPES.HELP]:
    '### Help us help you faster\n' +
    '• which order or map it is about\n' +
    '• what you expected, and what happened instead\n' +
    '• screenshots or a short video, if you have them',
  [TICKET_TYPES.APPLICATION]:
    '### What we look at\n' +
    '• **Portfolio** — screenshots, Planet Minecraft, a website\n' +
    '• **Styles** you are strongest in\n' +
    '• **Time** — how many hours a week you can build\n' +
    '### Next step\n' +
    'Press **Fill application** — a manager reviews it here and answers in this channel.',
};

/**
 * The first message of a ticket: who it is for, what happens next, and the ticket's buttons.
 * Rebuilt with `closed` when the ticket closes — a V2 message cannot just drop its components,
 * they ARE its content.
 * @param {{ id: string, type: string, client_id: string, guild_id?: string }} ticket
 * @param {{ closed?: boolean }} [options]
 */
export function ticketWelcomePayload(ticket, { closed = false } = {}) {
  const card = new ContainerBuilder()
    .setAccentColor(brandColor(ticket.guild_id))
    .addTextDisplayComponents(text(WELCOME[ticket.type](ticket.client_id)))
    .addSeparatorComponents(divider())
    .addTextDisplayComponents(text(WELCOME_BODY[ticket.type]))
    .addSeparatorComponents(divider());
  if (closed) return v2(card.addTextDisplayComponents(text(`-# Ticket ${ticketLabel(ticket)} · 🔒 Closed`)));

  card.addTextDisplayComponents(
    text(`-# Ticket ${ticketLabel(ticket)} · Anything unclear? Just write in this channel — a manager will answer.`)
  );
  const row = new ActionRowBuilder();
  if (ticket.type === TICKET_TYPES.APPLICATION) {
    row.addComponents(
      new ButtonBuilder().setCustomId(`${PREFIX.START_APPLICATION}:${ticket.id}`).setLabel('Fill application').setStyle(ButtonStyle.Primary)
    );
  }
  row.addComponents(
    new ButtonBuilder().setCustomId(`${PREFIX.CLOSE_TICKET}:${ticket.id}`).setLabel('Close ticket').setStyle(ButtonStyle.Secondary)
  );
  return v2(card.addActionRowComponents(row));
}

// --- Order form (STEP 2 & 3) ---

/** Human-readable labels of order answers (summary, order card, freelancer brief). */
export const ORDER_FIELD_LABELS = {
  need: 'What to build',
  size: 'Size',
  theme: 'Style',
  budget: 'Budget',
  version: 'Minecraft version',
  deadline: 'Deadline',
  extra_details: 'Extra details',
  reference_urls: 'References',
};

/** Max length of each answer — keeps a whole summary under the 4000-character V2 limit. */
const ORDER_MAX_LENGTH = { need: 1500, size: 100, theme: 100, budget: 200, deadline: 100, extra_details: 800 };

/** '100-500' -> '€100–€500' for budgets from the old menu; free text (the modal) stays as typed. */
export function budgetLabel(value) {
  return ORDER_BUDGET_OPTIONS.find((o) => o.value === value)?.label ?? value;
}

/** '1.16-1.19' -> 'Java 1.16 – 1.19'; versions typed in the old form stay as typed. */
export function versionLabel(value) {
  return MINECRAFT_VERSIONS.find((o) => o.value === value)?.label ?? value;
}

/** A modal question: label + hint above an input (Discord's Label component). */
function question(label, description, component) {
  const item = new LabelBuilder().setLabel(label).setDescription(description);
  if (component instanceof TextInputBuilder) return item.setTextInputComponent(component);
  if (component instanceof StringSelectMenuBuilder) return item.setStringSelectMenuComponent(component);
  if (component instanceof UserSelectMenuBuilder) return item.setUserSelectMenuComponent(component);
  return item.setFileUploadComponent(component);
}

/**
 * First line in a ticket a manager opened for someone: pings everyone who was put in.
 * @param {string} managerId
 * @param {string[]} userIds - the client first, then the others
 */
export function staffOpenedPayload(managerId, userIds) {
  const people = userIds.map((id) => `<@${id}>`).join(', ');
  return {
    content: `👋 ${people} — <@${managerId}> opened this ticket for you. Write here any time.`,
    allowedMentions: { users: userIds },
  };
}

const STAFF_OPEN_TITLE = { order: 'Open an order for a client', help: 'Open a support ticket', application: 'Open an application' };

/**
 * Manager pressed a panel button: who goes into the new ticket and what the channel is called.
 * The first person picked is the ticket's client; the rest are added like with /invite.
 * customId staff_open:type
 * @param {string} type - TICKET_TYPES value
 */
export function buildStaffOpenModal(type) {
  const people = new UserSelectMenuBuilder()
    .setCustomId('field_clients')
    .setPlaceholder('Pick the client (yourself, to open it for you)')
    .setMinValues(1)
    .setMaxValues(MAX_STAFF_OPEN_CLIENTS)
    .setRequired(true);
  const name = new TextInputBuilder()
    .setCustomId('field_ticket_name')
    .setStyle(TextInputStyle.Short)
    .setMaxLength(80)
    .setRequired(false)
    .setPlaceholder('e.g. fred');
  return new ModalBuilder()
    .setCustomId(`${PREFIX.STAFF_OPEN_MODAL}:${type}`)
    .setTitle(STAFF_OPEN_TITLE[type] ?? 'Open a ticket')
    .addLabelComponents(
      question('Who is in the ticket', 'The first one picked is the client; the others are added to the channel.', people),
      question('Ticket name', `Leave empty to use the client's name. The channel becomes ${type === 'application' ? 'apply' : type}-<name>.`, name)
    );
}

function answerInput(key, value, { paragraph = false, placeholder } = {}) {
  const input = new TextInputBuilder()
    .setCustomId(`field_${key}`)
    .setStyle(paragraph ? TextInputStyle.Paragraph : TextInputStyle.Short)
    .setMaxLength(ORDER_MAX_LENGTH[key])
    .setRequired(REQUIRED_ORDER_FIELDS.includes(key));
  if (placeholder) input.setPlaceholder(placeholder);
  if (value) input.setValue(value.slice(0, ORDER_MAX_LENGTH[key]));
  return input;
}

/**
 * The order modal — the whole brief in one window, like the commission forms of other studios.
 * From the panel (no ticketId): customId order_new, submitting it creates the ticket.
 * In a ticket: Edit order, prefilled; customId edit_order_modal:ticketId. Files cannot be
 * prefilled — on edit the upload adds more references.
 * @param {string | null} ticketId
 * @param {{ field_name: string, field_value: string }[]} [fields]
 */
export function buildOrderModal(ticketId, fields = []) {
  const value = Object.fromEntries(fields.map((f) => [f.field_name, f.field_value || '']));
  const modal = new ModalBuilder()
    .setCustomId(ticketId ? `${PREFIX.EDIT_ORDER_MODAL}:${ticketId}` : PREFIX.ORDER_NEW_MODAL)
    .setTitle(ticketId ? 'Edit your order' : 'Start your order');
  return modal.addLabelComponents(
    question(
      'What should we build?',
      'Spawn, hub, lobby, arena, RPG map… The more detail, the better the quotes.',
      answerInput('need', value.need, { paragraph: true, placeholder: 'e.g. A medieval spawn: castle, market and 4 portals to game modes' })
    ),
    question(
      'Build size',
      'In blocks. Guide: about €1.5 per block of side (150×150 ≈ €225).',
      answerInput('size', value.size, { placeholder: 'e.g. 150x150' })
    ),
    question('Style / theme', 'The look you are after.', answerInput('theme', value.theme, { placeholder: 'e.g. Medieval, Japanese, Fantasy, Modern' })),
    question(
      'Budget',
      'Roughly how much you want to spend. Leave empty if you do not know yet.',
      answerInput('budget', value.budget ? budgetLabel(value.budget) : '', { placeholder: 'e.g. €300' })
    ),
    question(
      ticketId ? 'Add more references' : 'References',
      `Screenshots, sketches or schematics you like (up to ${MAX_REFERENCE_FILES} files).`,
      new FileUploadBuilder().setCustomId('field_references').setMinValues(0).setMaxValues(MAX_REFERENCE_FILES).setRequired(false)
    )
  );
}

/**
 * Version & deadline modal (in the ticket, after the order modal). customId order_finish_modal:ticketId
 * @param {string} ticketId
 * @param {{ field_name: string, field_value: string }[]} [fields]
 */
export function buildOrderFinishModal(ticketId, fields = []) {
  const value = Object.fromEntries(fields.map((f) => [f.field_name, f.field_value || '']));
  const versions = new StringSelectMenuBuilder()
    .setCustomId('field_version')
    .setPlaceholder('Choose a version')
    .setRequired(true)
    .addOptions(MINECRAFT_VERSIONS.map((o) => ({ ...o, default: o.value === value.version })));
  return new ModalBuilder()
    .setCustomId(`${PREFIX.ORDER_FINISH_MODAL}:${ticketId}`)
    .setTitle('Version & deadline')
    .addLabelComponents(
      question('Minecraft version', 'The version your server runs.', versions),
      question(
        'Deadline',
        'A date, e.g. 25.12.2026 or "in 3 weeks". The builder gets reminders before it.',
        answerInput('deadline', value.deadline, { placeholder: 'e.g. 25.12.2026' })
      ),
      question(
        'Anything else?',
        'Plugins, links (Pinterest, YouTube), must-haves, things to avoid…',
        answerInput('extra_details', value.extra_details, { paragraph: true })
      )
    );
}

/**
 * The answers as card sections (drawn with dividers between them): what to build · the specs,
 * one per line · references and extras · the rough estimate. Plain labels, no emoji — the
 * answers are the content. `references` says where the files are for this reader.
 * @param {{ field_name: string, field_value: string }[]} fields
 * @param {string | null} references - e.g. 'posted in this channel', null = none
 * @returns {string[]}
 */
function orderDetailsSections(fields, references) {
  const value = Object.fromEntries(fields.map((f) => [f.field_name, (f.field_value ?? '').trim()]));
  const notSet = '❗ _not set yet_';
  const sections = [
    `**${ORDER_FIELD_LABELS.need}**\n${clip(value.need || notSet, 1500)}`,
    [
      `**${ORDER_FIELD_LABELS.size}:** ${clip(value.size || notSet, 100)}`,
      `**${ORDER_FIELD_LABELS.theme}:** ${clip(value.theme || notSet, 100)}`,
      `**${ORDER_FIELD_LABELS.version}:** ${value.version ? versionLabel(value.version) : notSet}`,
      `**${ORDER_FIELD_LABELS.deadline}:** ${clip(value.deadline || notSet, 100)}`,
      `**${ORDER_FIELD_LABELS.budget}:** ${value.budget ? clip(budgetLabel(value.budget), 300) : '_not given — open to suggestions_'}`,
    ].join('\n'),
  ];
  const extras = [];
  if (references) extras.push(`**${ORDER_FIELD_LABELS.reference_urls}:** ${references}`);
  if (value.reference_urls) extras.push(`**Reference links**\n${clip(value.reference_urls, 300)}`);
  if (value.extra_details) extras.push(`**${ORDER_FIELD_LABELS.extra_details}**\n${clip(value.extra_details, 800)}`);
  if (extras.length) sections.push(extras.join('\n\n'));
  const estimate = estimateOrder(value.size);
  if (estimate) {
    sections.push(
      `**Rough estimate:** ${formatEstimate(estimate)}\n` +
        "-# Approximate, from the size alone. The builder's quote sets the real price and time."
    );
  }
  return sections;
}

/** Add sections to a card with a divider between each. */
function addSections(card, sections) {
  sections.forEach((section, n) => {
    if (n) card.addSeparatorComponents(divider());
    card.addTextDisplayComponents(text(section));
  });
  return card;
}

/** Labels of the required answers asked in the order modal (the rest are in Version & deadline). */
const BRIEF_LABELS = ['need', 'size', 'theme'].map((k) => ORDER_FIELD_LABELS[k]);

/** True when the order has reference files posted in its channel. */
function hasReferenceFiles(fields) {
  return Boolean(fields.find((f) => f.field_name === REFERENCE_MESSAGES_FIELD)?.field_value);
}

/**
 * The order summary card in the client's channel — edited in place by Version & deadline,
 * Edit order and Submit order. Before submitting: what is still missing + Submit (disabled
 * until complete). After: "submitted"; the edit buttons stay while the order is open.
 * @param {{ id: string, status: string, guild_id?: string }} ticket
 * @param {{ field_name: string, field_value: string }[]} fields
 */
export function getOrderSummaryPayload(ticket, fields) {
  const submitted = ticket.status !== 'form';
  const missing = missingOrderFields(fields);
  const card = new ContainerBuilder()
    .setAccentColor(brandColor(ticket.guild_id))
    .addTextDisplayComponents(text(`## Order ${ticketLabel(ticket)}\n-# Your order summary — check it before you submit`))
    .addSeparatorComponents(divider());
  addSections(card, orderDetailsSections(fields, hasReferenceFiles(fields) ? 'posted in this channel' : null));
  card.addSeparatorComponents(divider());

  let status;
  if (submitted) status = '📨 **Submitted** — builders are looking at it. Their quotes will appear in this channel.';
  else if (missing.length) {
    // Point at the button whose modal asks the missing answer (an order from the old type menu has none yet).
    const where = missing.some((m) => BRIEF_LABELS.includes(m)) ? 'Edit order' : 'Version & deadline';
    status = `⬇️ **Almost there!** Still needed: **${missing.join('**, **')}** — press **${where}**.`;
  }
  else status = '✅ **Ready to go.** Check everything, then press **Submit order** — builders only see your order after that.';
  card.addTextDisplayComponents(text(status));

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${PREFIX.ORDER_FINISH}:${ticket.id}`)
      .setLabel('Version & deadline')
      .setStyle(!submitted && missing.length ? ButtonStyle.Primary : ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`${PREFIX.EDIT_ORDER}:${ticket.id}`).setLabel('Edit order').setStyle(ButtonStyle.Secondary)
  );
  if (!submitted) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`${PREFIX.SUBMIT_ORDER}:${ticket.id}`)
        .setLabel('Submit order')
        .setStyle(ButtonStyle.Success)
        .setDisabled(missing.length > 0)
    );
  }
  return v2(card.addActionRowComponents(row));
}

/**
 * Required answers still empty, as human labels — for the summary and the Submit refusal.
 * @param {{ field_name: string, field_value: string }[]} fields
 * @returns {string[]}
 */
export function missingOrderFields(fields) {
  const filled = new Set(fields.filter((f) => (f.field_value ?? '').trim()).map((f) => f.field_name));
  return REQUIRED_ORDER_FIELDS.filter((k) => !filled.has(k)).map((k) => ORDER_FIELD_LABELS[k] ?? k);
}

/** Refusal when the client tries to edit an order that a freelancer already priced and took. */
export const EDIT_CLOSED_TEXT =
  'This order can no longer be edited — a freelancer has already taken it. Talk to them or a manager about changes.';

/** Caption of the message that carries the client's reference files. */
export function referencesCaption(clientId, { forFreelancers = false } = {}) {
  return forFreelancers ? '🖼️ **References from the client**' : `🖼️ **References** from <@${clientId}>`;
}

// --- Freelancer channel (STEP 4) ---

/**
 * The order as freelancers see it in the quote channel: the brief + Submit Quote / Send Message /
 * Not Interested. `updated`: the client edited the order — same brief, no buttons (the first
 * post keeps them).
 * @param {{ id: string, client_id: string, guild_id?: string }} ticket
 * @param {{ field_name: string, field_value: string }[]} fields
 * @param {{ updated?: boolean }} [options]
 */
export function orderBriefPayload(ticket, fields, { updated = false } = {}) {
  // The client is shown on purpose (owner's decision 2026-10-27): the quote channel is named
  // after them anyway, and on one server everyone sees each other — pretending otherwise misleads.
  const card = new ContainerBuilder()
    .setAccentColor(brandColor(ticket.guild_id))
    .addTextDisplayComponents(
      text(
        (updated ? `## Order ${ticketLabel(ticket)} — updated by the client` : `## New order ${ticketLabel(ticket)} — request for quote`) +
          `\nClient: <@${ticket.client_id}>`
      )
    )
    .addSeparatorComponents(divider());
  addSections(card, orderDetailsSections(fields, hasReferenceFiles(fields) ? 'files below' : null));
  if (updated) return v2(card);
  return v2(
    card
      .addSeparatorComponents(divider())
      .addTextDisplayComponents(
        text(
          '-# **Submit Quote** — your price and deadline; the client sees it with your rating. ' +
            '**Send Message** — ask the client first. **Not Interested** — hides this channel for you.'
        )
      )
      .addActionRowComponents(...freelancerActionButtonRows(ticket.id))
  );
}

/**
 * Three buttons for freelancer channel: Submit Quote, Send Message, Not Interested.
 * @param {string} ticketId
 * @returns {ActionRowBuilder<ButtonBuilder>[]}
 */
export function freelancerActionButtonRows(ticketId) {
  const submitQuote = new ButtonBuilder()
    .setCustomId(`${PREFIX.SUBMIT_QUOTE}:${ticketId}`)
    .setLabel('Submit Quote')
    .setStyle(ButtonStyle.Success);
  const sendMessage = new ButtonBuilder()
    .setCustomId(`${PREFIX.SEND_MESSAGE}:${ticketId}`)
    .setLabel('Send Message')
    .setStyle(ButtonStyle.Primary);
  const notInterested = new ButtonBuilder()
    .setCustomId(`${PREFIX.DECLINE_ORDER}:${ticketId}`)
    .setLabel('Not Interested')
    .setStyle(ButtonStyle.Danger);
  return [new ActionRowBuilder().addComponents(submitQuote, sendMessage, notInterested)];
}

// --- Submit Quote (STEP 5) ---

/**
 * Build Submit Quote modal: Deadline, Price, Short message. Modal customId: submit_quote_modal:ticketId.
 * @param {string} ticketId
 * @returns {ModalBuilder}
 */
export function buildSubmitQuoteModal(ticketId) {
  const modal = new ModalBuilder()
    .setCustomId(`${PREFIX.SUBMIT_QUOTE_MODAL}:${ticketId}`)
    .setTitle('Submit Quote');
  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('quote_deadline')
        .setLabel('Your deadline for this order')
        .setStyle(TextInputStyle.Short)
        .setPlaceholder('e.g. 25.12.2026 or in 2 weeks')
        .setRequired(true)
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('quote_price')
        .setLabel('Your price')
        .setStyle(TextInputStyle.Short)
        .setPlaceholder('e.g. €150')
        .setRequired(true)
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('quote_message')
        .setLabel('Short message to the client')
        .setStyle(TextInputStyle.Paragraph)
        .setPlaceholder('Optional')
        .setRequired(false)
    )
  );
  return modal;
}

/**
 * Quote embed (author: freelancer username, price, deadline, message). Shown in freelancer channel and client channel.
 * @param {{ price: string, deadline: string, message: string }} data
 * @param {string} freelancerUsername
 * @returns {EmbedBuilder}
 */
export function quoteEmbed(data, freelancerUsername, stats) {
  const embed = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setAuthor({ name: freelancerUsername })
    .setTitle('💰 Quote');
  if (stats) embed.setDescription(trackRecordText(stats));
  return embed
    .addFields(
      { name: 'Price', value: data.price || '-', inline: true },
      { name: 'Deadline', value: data.deadline || '-', inline: true },
      { name: 'Message', value: (data.message || '-').slice(0, 1024), inline: false }
    )
    .setTimestamp();
}

/**
 * All client quote action buttons (only order creator can use). One row, 5 buttons.
 * Accept | Contact freelancer | Decline: price | portfolio | deadline
 * @param {string} ticketId
 * @param {string} freelancerId
 * @param {string} proposalId
 * @returns {ActionRowBuilder<ButtonBuilder>[]}
 */
export function clientQuoteActionRows(ticketId, freelancerId, proposalId) {
  const accept = new ButtonBuilder()
    .setCustomId(`${PREFIX.SELECT_FREELANCER}:${ticketId}:${freelancerId}`)
    .setLabel('Accept')
    .setStyle(ButtonStyle.Success);
  const contact = new ButtonBuilder()
    .setCustomId(`${PREFIX.CONTACT_FREELANCER}:${ticketId}:${freelancerId}`)
    .setLabel('Contact freelancer')
    .setStyle(ButtonStyle.Primary);
  const declineButtons = Object.entries(DECLINE_REASON_LABELS).map(([reason, label]) =>
    new ButtonBuilder()
      .setCustomId(`${PREFIX.DECLINE_QUOTE}:${ticketId}:${proposalId}:${reason}`)
      .setLabel(`Decline: ${label}`)
      .setStyle(ButtonStyle.Secondary)
  );
  return [new ActionRowBuilder().addComponents(accept, contact, ...declineButtons)];
}

/** Reasons a client can decline a quote with: customId value -> label. */
export const DECLINE_REASON_LABELS = { price: 'price', portfolio: 'portfolio', deadline: 'deadline' };

/**
 * Embed posted in the quote channel when the client declines a quote.
 * @param {{ price?: string, deadline?: string, message?: string }} proposal
 * @param {string} freelancerName
 * @param {string} reasonLabel
 * @returns {EmbedBuilder}
 */
export function quoteDeclinedEmbed(proposal, freelancerName, reasonLabel) {
  return new EmbedBuilder()
    .setColor(0xe74c3c)
    .setTitle('Quote declined by the client')
    .setDescription(`The client declined ${freelancerName}'s quote. Reason: **${reasonLabel}**.`)
    .addFields(
      { name: 'Price', value: (proposal.price || '-').slice(0, 1024), inline: true },
      { name: 'Deadline', value: (proposal.deadline || '-').slice(0, 1024), inline: true },
      { name: 'Message / portfolio', value: (proposal.message || '-').slice(0, 1024), inline: false }
    )
    .setTimestamp();
}

// --- Send Message: builder ↔ client conversation (STEP 6) ---

/** A conversation message modal (one paragraph). */
function messageModal(customId, title, label, placeholder) {
  return new ModalBuilder()
    .setCustomId(customId)
    .setTitle(title)
    .addLabelComponents(
      question(
        label,
        placeholder,
        new TextInputBuilder().setCustomId('message').setStyle(TextInputStyle.Paragraph).setMaxLength(1000).setRequired(true)
      )
    );
}

/** Builder's first (or next) message to the client. customId: send_message_modal:ticketId */
export function buildSendMessageModal(ticketId) {
  return messageModal(
    `${PREFIX.SEND_MESSAGE_MODAL}:${ticketId}`,
    'Message the client',
    'Your message',
    'The client and the other builders of this order see it.'
  );
}

/** Reply in a conversation (its client or its builder). customId: reply_relay_modal:conversationId */
export function buildReplyRelayModal(conversationId) {
  return messageModal(`${PREFIX.REPLY_RELAY_MODAL}:${conversationId}`, 'Reply', 'Your reply', 'Added to the same conversation card.');
}

/** Character budget for messages on one card — the rest of the card stays under the V2 limit. */
const CONVERSATION_TEXT_BUDGET = 3000;

/**
 * One conversation as a card: every message in order, newest at the bottom; when it no longer
 * fits, the oldest are hidden and the card suggests a thread. Two sides:
 *   client — in the client's channel: Reply + Open private thread (the client only);
 *   quote  — the copy in the quote channel: Reply (the builder who asked).
 * @param {{ id: string, number?: number, client_id: string, guild_id?: string }} ticket
 * @param {{ id: number, ticket_id: string, freelancer_id: string }} conversation
 * @param {{ author_name: string, author_role: string, content: string, created_at: number }[]} messages
 * @param {'client' | 'quote'} side
 */
export function conversationCardPayload(ticket, conversation, messages, side) {
  const builder = messages.find((m) => m.author_role === 'builder')?.author_name ?? 'A builder';
  const lines = [];
  let used = 0;
  for (const m of [...messages].reverse()) {
    const who = { client: ' (client)', team: ' (team)' }[m.author_role] ?? '';
    const line = `**${m.author_name}${who}** · <t:${Math.floor(m.created_at / 1000)}:R>\n${m.content}`;
    if (lines.length && used + line.length > CONVERSATION_TEXT_BUDGET) break;
    lines.unshift(line);
    used += line.length;
  }
  const hidden = messages.length - lines.length;

  const header =
    side === 'client'
      ? `### 💬 ${builder} has a question\n-# Order ${ticketLabel(ticket)} · for <@${ticket.client_id}> · the builders of this order see this conversation too`
      : `### 💬 ${builder} ↔ the client\n-# Order ${ticketLabel(ticket)} · visible to all builders of this order · only ${builder} and the client reply here`;
  const card = new ContainerBuilder()
    .setAccentColor(brandColor(ticket.guild_id))
    .addTextDisplayComponents(text(header))
    .addSeparatorComponents(divider())
    .addTextDisplayComponents(text(lines.join('\n\n')));
  if (hidden) {
    card.addTextDisplayComponents(text(`-# ${hidden} earlier message${hidden === 1 ? '' : 's'} not shown — for a longer talk, open a private thread.`));
  }
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${PREFIX.REPLY_RELAY}:${conversation.id}`).setLabel('Reply').setStyle(ButtonStyle.Primary)
  );
  if (side === 'client') {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`${PREFIX.CONTACT_FREELANCER}:${ticket.id}:${conversation.freelancer_id}`)
        .setLabel('Open private thread')
        .setStyle(ButtonStyle.Secondary)
    );
  }
  return v2(card.addSeparatorComponents(divider()).addActionRowComponents(row));
}

/** "Close discussion" button in discussion thread. customId: close_discussion:ticketId:threadId */
export function closeDiscussionButtonRow(ticketId, threadId) {
  const button = new ButtonBuilder()
    .setCustomId(`${PREFIX.CLOSE_DISCUSSION}:${ticketId}:${threadId}`)
    .setLabel('Close discussion')
    .setStyle(ButtonStyle.Danger);
  return new ActionRowBuilder().addComponents(button);
}

// --- Mark Complete & Review (STEP 10) ---

/** "Mark as Complete" button (manager). customId: mark_complete:ticketId */
export function markCompleteButtonRow(ticketId) {
  const button = new ButtonBuilder()
    .setCustomId(`${PREFIX.MARK_COMPLETE}:${ticketId}`)
    .setLabel('Mark as Complete')
    .setStyle(ButtonStyle.Primary);
  return new ActionRowBuilder().addComponents(button);
}

/** "Leave Review" button (client). customId: submit_review:ticketId */
export function leaveReviewButtonRow(ticketId) {
  const button = new ButtonBuilder()
    .setCustomId(`${PREFIX.SUBMIT_REVIEW}:${ticketId}`)
    .setLabel('Leave Review')
    .setStyle(ButtonStyle.Success);
  return new ActionRowBuilder().addComponents(button);
}

/**
 * The example review shown to clients — the format of a real review in the reviews channel.
 * Replace with Damian's review word for word (name, stars, comment) once the owner gives it.
 */
export const REVIEW_EXAMPLE = {
  name: 'Damian',
  stars: 5,
  comment:
    'Really happy with my purchase! Everything went smoothly from start to finish, and the communication was great. ' +
    'You can tell he really cares about what he does. I\'m very pleased with the result and will definitely be ' +
    'coming back to him. Highly recommended! 😄',
};

/** The example as it looks in the channel (Damian, 14.12): author, "5 / 5 ⭐⭐⭐⭐⭐", comment. */
function reviewExampleText() {
  const { name, stars, comment } = REVIEW_EXAMPLE;
  return [`**${name}**`, `${stars} / 5 ${'⭐'.repeat(stars)}`, '', comment].map((l) => `> ${l}`).join('\n');
}

/**
 * Message 1 of 2 after Mark as Complete: the build is ready, write your review in the reviews
 * channel within 2 days — name, stars, comment, screenshot optional. With Close ticket.
 * @param {{ id: string, guild_id: string, client_id: string }} ticket
 * @param {{ channelId: string, until: number, clientIds?: string[] } | null} window - null when no reviews channel is set
 */
export function reviewRequestPayload(ticket, window) {
  const clientIds = window?.clientIds?.length ? window.clientIds : [ticket.client_id];
  const several = clientIds.length > 1;
  const who = clientIds.map((id) => `<@${id}>`).join(', ');
  const card = new ContainerBuilder().setAccentColor(brandColor(ticket.guild_id));
  card.addTextDisplayComponents(text(`🎉 **Your build is ready, ${who}!** Thanks for ordering with SouCampus.`));
  if (window) {
    const until = Math.floor(window.until / 1000);
    card.addSeparatorComponents(divider());
    card.addTextDisplayComponents(
      text(
        `**⭐ Leave a review in <#${window.channelId}>** — the channel is open for you until <t:${until}:f> (<t:${until}:R>).\n` +
          (several ? '**Each of you** can leave your own review. ' : '') +
          'Write **one message**:\n' +
          '1. Your rating and stars — e.g. `5 / 5` and `:star:` five times → 5 / 5 ⭐⭐⭐⭐⭐\n' +
          '2. A few words about the build and how it went\n' +
          '3. *Optional:* a screenshot of the build — with shaders if you have them\n\n' +
          `**Example:**\n${reviewExampleText()}`
      )
    );
  }
  card.addSeparatorComponents(divider());
  card.addTextDisplayComponents(text('-# When you are done, you can close the ticket.'));
  card.addActionRowComponents(closeTicketButtonRow(ticket.id));
  return { ...v2(card), allowedMentions: { users: clientIds } };
}

/**
 * Message 2 of 2 after Mark as Complete: a Trustpilot review, free form. Link button only.
 * @param {string} guildId
 * @param {string} url
 */
export function trustpilotPayload(guildId, url) {
  const card = new ContainerBuilder()
    .setAccentColor(brandColor(guildId))
    .addTextDisplayComponents(
      text(
        '💚 **One more favour — a review on Trustpilot?**\n' +
          'Write it however you like, in your own words. It takes a minute and helps other server owners find us.'
      )
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Review us on Trustpilot').setURL(url))
    );
  return v2(card);
}

/**
 * Build Submit Review modal. Rating (1-5) + Comment. customId: submit_review_modal:ticketId
 * @param {string} ticketId
 * @returns {ModalBuilder}
 */
export function buildSubmitReviewModal(ticketId) {
  const modal = new ModalBuilder()
    .setCustomId(`${PREFIX.SUBMIT_REVIEW_MODAL}:${ticketId}`)
    .setTitle('Leave a Review');
  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('review_rating')
        .setLabel('Rating (1 to 5)')
        .setStyle(TextInputStyle.Short)
        .setPlaceholder('1')
        .setMinLength(1)
        .setMaxLength(1)
        .setRequired(true)
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('review_comment')
        .setLabel('Comment')
        .setStyle(TextInputStyle.Paragraph)
        .setPlaceholder('Optional')
        .setRequired(false)
    )
  );
  return modal;
}

/**
 * Review embed for #reviews channel.
 * @param {{ rating: number, comment: string }} data
 * @param {string} clientName
 * @param {string} freelancerName
 * @param {string} ticketId
 * @returns {EmbedBuilder}
 */
export function reviewEmbed(data, clientName, freelancerName, ticketId) {
  return new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setTitle(`Review — Order ${ticketId}`)
    .addFields(
      { name: 'Rating', value: `${data.rating}/5`, inline: true },
      { name: 'Client', value: clientName, inline: true },
      { name: 'Freelancer', value: freelancerName, inline: true },
      { name: 'Comment', value: (data.comment || '-').slice(0, 1024), inline: false }
    )
    .setTimestamp();
}

/**
 * Warning appended to a form reply when the client's deadline is not a readable date.
 * The form still saves (the text is shown in the summary) — but reminders need a date.
 * @param {string} text - what the client typed
 * @param {string | null} date - parse result
 * @returns {string} '' when there is nothing to warn about
 */
export function deadlineWarning(text, date) {
  if (!text || date) return '';
  return (
    `\n⚠️ We could not read "${text.slice(0, 50)}" as a date, so there will be no deadline reminders. ` +
    'Use e.g. `25.12.2026` or `in 2 weeks` (Edit Order) if you want them.'
  );
}

/**
 * "⭐ 4.5 · 2 reviews · 3 orders delivered" — or "New on this server" instead of a bare 0.
 * @param {{ delivered: number, reviews: number, avgRating: number | null }} stats
 */
export function trackRecordText({ delivered, reviews, avgRating }) {
  if (!delivered && !reviews) return '🆕 New on this server — no delivered orders yet';
  const parts = [];
  if (reviews) parts.push(`⭐ ${avgRating} · ${reviews} ${reviews === 1 ? 'review' : 'reviews'}`);
  parts.push(`${delivered} ${delivered === 1 ? 'order' : 'orders'} delivered`);
  return parts.join(' · ');
}

// --- Order card (one live message per order in the client channel) ---

/** Milestones shown on the card, in order; a milestone is done once the status reaches it. */
const CARD_MILESTONES = [
  ['open', 'Order form'],
  ['assigned', 'Freelancer picked'],
  ['paid', 'Paid'],
  ['completed', 'Delivered'],
];
const CARD_STATUS_TEXT = {
  open: 'Collecting quotes',
  assigned: 'Waiting for payment',
  paid: 'In progress',
  completed: 'Delivered — please leave a review',
  closed: 'Closed',
};

/**
 * @param {{ id: string, status: string, guild_id?: string, assigned_freelancer_id?: string, deadline?: string }} ticket
 * @param {{ field_name: string, field_value: string }[]} fields
 * @param {{ quotes: number, declined: number, agreedPrice?: string }} info
 */
export function orderCardEmbed(ticket, fields, { quotes, declined, agreedPrice }) {
  const order = ['form', ...CARD_MILESTONES.map(([s]) => s)];
  const reached = ticket.status === 'closed' ? -1 : order.indexOf(ticket.status);
  let nextMarked = false;
  const timeline = CARD_MILESTONES.map(([status, label]) => {
    if (order.indexOf(status) <= reached) return `✅ ${label}`;
    if (!nextMarked && ticket.status !== 'closed') {
      nextMarked = true;
      return `▶️ **${label}**`;
    }
    return `⬜ ${label}`;
  }).join('\n');

  const valueOf = (name) => fields.find((f) => f.field_name === name)?.field_value;
  const embed = new EmbedBuilder()
    .setColor(brandColor(ticket.guild_id))
    .setTitle(`Order ${ticketLabel(ticket)}`)
    .setDescription(`**${CARD_STATUS_TEXT[ticket.status] ?? ticket.status}**\n\n${timeline}`)
    .setTimestamp();
  if (ticket.status === 'open') {
    embed.addFields({ name: 'Quotes', value: `${quotes} received · ${declined} not interested`, inline: true });
  }
  if (ticket.assigned_freelancer_id) {
    embed.addFields({ name: 'Freelancer', value: `<@${ticket.assigned_freelancer_id}>`, inline: true });
  }
  if (agreedPrice) embed.addFields({ name: 'Agreed price', value: agreedPrice.slice(0, 100), inline: true });
  if (ticket.deadline) {
    const unix = Math.floor(Date.parse(`${ticket.deadline}T12:00:00Z`) / 1000);
    embed.addFields({ name: 'Deadline', value: `${ticket.deadline} (<t:${unix}:R>)`, inline: true });
  }
  const estimate = estimateOrder(valueOf('size'));
  if (estimate) embed.addFields({ name: 'Rough estimate', value: `${formatEstimate(estimate)} (approx.)`, inline: true });
  if (valueOf('budget')) embed.addFields({ name: 'Budget', value: budgetLabel(valueOf('budget')), inline: true });
  return embed;
}

// --- Manager reports (/orders, /stats) ---

const TYPE_ICON = { order: '🧱', help: '❓', application: '📝' };

/**
 * /orders: one line per open ticket, overdue first. Capped to fit an embed; the count is exact.
 * @param {(object & { overdue: boolean })[]} tickets
 * @param {string | null} status
 * @param {string} guildId
 */
export function ordersOverviewEmbed(tickets, status, guildId) {
  const lines = tickets.map((t) => {
    const deadline = t.deadline ? ` · due ${t.deadline}` : '';
    const flag = t.overdue ? '⚠️ **OVERDUE** ' : '';
    return `${flag}${TYPE_ICON[t.type] ?? '🎫'} <#${t.client_channel_id}> · ${t.status} · <@${t.client_id}>${deadline}`;
  });
  let description = '';
  let shown = 0;
  for (const line of lines) {
    if (description.length + line.length + 1 > 3900) break;
    description += `${line}\n`;
    shown++;
  }
  if (shown < lines.length) description += `…and ${lines.length - shown} more — filter with \`status\`.`;
  const overdue = tickets.filter((t) => t.overdue).length;
  return new EmbedBuilder()
    .setColor(brandColor(guildId))
    .setTitle(`Open tickets${status ? ` · ${status}` : ''}: ${tickets.length}${overdue ? ` (${overdue} overdue)` : ''}`)
    .setDescription(description || 'Nothing open. 🎉')
    .setTimestamp();
}

/**
 * /stats embed.
 * @param {ReturnType<import('../modules/tickets/Reports.js').computeStats>} s
 * @param {number} days
 * @param {string} guildId
 */
export function statsEmbed(s, days, guildId) {
  const money = s.avgPrice != null ? `€${s.avgPrice}` : '—';
  const rating = s.avgRating != null ? `⭐ ${s.avgRating} (${s.reviews})` : '—';
  return new EmbedBuilder()
    .setColor(brandColor(guildId))
    .setTitle(`Last ${days} days`)
    .addFields(
      { name: 'Orders opened', value: String(s.orders), inline: true },
      { name: 'Paid', value: `${s.paid} (${s.conversion}%)`, inline: true },
      { name: 'Delivered', value: String(s.delivered), inline: true },
      { name: 'Avg agreed price', value: money, inline: true },
      { name: 'Reviews', value: rating, inline: true },
      { name: 'Help tickets', value: String(s.help), inline: true },
      { name: 'Team applications', value: `${s.applications} (${s.accepted} accepted)`, inline: true }
    )
    .setFooter({ text: 'Counted by when the ticket was opened. Paid = payment confirmed by a manager.' })
    .setTimestamp();
}

// --- Team application ---

/** "Fill application" / "Edit application" button (applicant). customId: start_application:ticketId */
export function startApplicationButtonRow(ticketId, label = 'Fill application') {
  const button = new ButtonBuilder()
    .setCustomId(`${PREFIX.START_APPLICATION}:${ticketId}`)
    .setLabel(label)
    .setStyle(ButtonStyle.Primary);
  return new ActionRowBuilder().addComponents(button);
}

/**
 * Team application modal, prefilled when editing. customId: application_modal:ticketId
 * @param {string} ticketId
 * @param {{ field_name: string, field_value: string }[]} fields
 * @returns {ModalBuilder}
 */
export function buildApplicationModal(ticketId, fields = []) {
  const valueByKey = Object.fromEntries(fields.map((f) => [f.field_name, f.field_value || '']));
  const modal = new ModalBuilder().setCustomId(`${PREFIX.APPLICATION_MODAL}:${ticketId}`).setTitle('Team application');
  const paragraphs = new Set(['about', 'experience', 'portfolio']);
  const required = new Set(['about', 'portfolio']);
  for (const [key, label] of Object.entries(APPLICATION_FIELDS)) {
    const input = new TextInputBuilder()
      .setCustomId(`field_${key}`)
      .setLabel(label)
      .setStyle(paragraphs.has(key) ? TextInputStyle.Paragraph : TextInputStyle.Short)
      .setValue((valueByKey[`app_${key}`] || '').slice(0, 4000))
      .setRequired(required.has(key));
    if (key === 'portfolio') input.setPlaceholder('Links to screenshots, Planet Minecraft, a website…');
    if (key === 'timezone') input.setPlaceholder('e.g. UTC+2');
    modal.addComponents(new ActionRowBuilder().addComponents(input));
  }
  return modal;
}

/**
 * Application summary: embed + applicant's Edit button + managers' Accept / Reject.
 * @param {{ field_name: string, field_value: string }[]} fields
 * @param {string} ticketId
 * @param {string} applicantId
 * @param {string} [guildId]
 */
export function getApplicationSummaryPayload(fields, ticketId, applicantId, guildId) {
  const valueByKey = Object.fromEntries(fields.map((f) => [f.field_name, f.field_value || '']));
  const embed = new EmbedBuilder()
    .setColor(brandColor(guildId))
    .setTitle('Team application')
    .setDescription(`Applicant: <@${applicantId}>`)
    .setTimestamp();
  for (const [key, label] of Object.entries(APPLICATION_FIELDS)) {
    embed.addFields({ name: label, value: (valueByKey[`app_${key}`] || '-').slice(0, 1024), inline: false });
  }
  const decision = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${PREFIX.ACCEPT_APPLICATION}:${ticketId}`).setLabel('Accept').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`${PREFIX.REJECT_APPLICATION}:${ticketId}`).setLabel('Reject').setStyle(ButtonStyle.Danger)
  );
  return {
    content: '📝 **New team application** — managers, review it below. The applicant can still edit it until you decide.',
    embeds: [embed],
    components: [startApplicationButtonRow(ticketId, 'Edit application'), decision],
  };
}

/** Reason modal for rejecting an application. customId: reject_application_modal:ticketId */
export function buildRejectApplicationModal(ticketId) {
  return new ModalBuilder()
    .setCustomId(`${PREFIX.REJECT_APPLICATION_MODAL}:${ticketId}`)
    .setTitle('Reject application')
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('reject_reason')
          .setLabel('Reason (sent to the applicant)')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
      )
    );
}

// --- Website consent (phase 4) ---

const CONSENT_QUESTION = {
  portfolio:
    '🖼️ **May we show this build in the SouCampus portfolio** (soucampus.online)? ' +
    'Screenshots and build facts only — never your name. The team reviews it before anything is published.',
  review: '💬 **May we show your review on soucampus.online**, signed with your Discord display name?',
};

/**
 * Yes / No question to the client. customId: site_consent:ticketId:portfolio|review:yes|no
 * @param {string} ticketId
 * @param {'portfolio' | 'review'} what
 */
export function siteConsentPayload(ticketId, what) {
  const button = (answer, label, style) =>
    new ButtonBuilder().setCustomId(`${PREFIX.SITE_CONSENT}:${ticketId}:${what}:${answer}`).setLabel(label).setStyle(style);
  return {
    content: CONSENT_QUESTION[what],
    components: [
      new ActionRowBuilder().addComponents(
        button('yes', 'Yes, show it', ButtonStyle.Success),
        button('no', 'No, keep it private', ButtonStyle.Secondary)
      ),
    ],
  };
}

// --- Closing tickets ---

/** "Close ticket" button (client or manager, see closeRefusal). customId: close_ticket:ticketId */
export function closeTicketButtonRow(ticketId) {
  const button = new ButtonBuilder()
    .setCustomId(`${PREFIX.CLOSE_TICKET}:${ticketId}`)
    .setLabel('Close ticket')
    .setStyle(ButtonStyle.Danger);
  return new ActionRowBuilder().addComponents(button);
}

/** "Keep archived" button (manager) under the closed-ticket notice. customId: keep_channel:ticketId */
export function keepChannelButtonRow(ticketId) {
  const button = new ButtonBuilder()
    .setCustomId(`${PREFIX.KEEP_CHANNEL}:${ticketId}`)
    .setLabel('Keep archived')
    .setStyle(ButtonStyle.Secondary);
  return new ActionRowBuilder().addComponents(button);
}

/**
 * Notice posted in a ticket channel when it is closed.
 * @param {string} closedById
 * @param {number | null} deleteAtMs - null: the channel is kept (/archive)
 * @returns {string}
 */
export function ticketClosedText(closedById, deleteAtMs) {
  if (!deleteAtMs) {
    return `📦 Ticket closed and archived by <@${closedById}>. This channel is now read-only and will not be deleted. A manager can bring it back with \`/reopen\`.`;
  }
  const at = Math.floor(deleteAtMs / 1000);
  return (
    `🔒 Ticket closed by <@${closedById}>. This channel is now read-only and will be deleted <t:${at}:R>.\n` +
    'A manager can keep it archived instead, or bring it back with `/reopen`.'
  );
}

// --- Payment (STEP 8) ---

/** "Confirm Payment Received" button (manager only, in freelancer channel). customId: confirm_payment:ticketId */
/**
 * A manager's button posted in the client's ticket (an order a manager took with /take, no quote
 * channel). The client sees it too; the handler refuses anyone but a manager.
 * @param {string} what - e.g. "press when the payment has arrived."
 * @param {import('discord.js').ActionRowBuilder} row
 */
export function staffButtonPayload(what, row) {
  return { content: `-# 🔒 For the manager — ${what}`, components: [row], allowedMentions: { parse: [] } };
}

export function confirmPaymentButtonRow(ticketId) {
  const button = new ButtonBuilder()
    .setCustomId(`${PREFIX.CONFIRM_PAYMENT}:${ticketId}`)
    .setLabel('Confirm Payment Received')
    .setStyle(ButtonStyle.Success);
  return new ActionRowBuilder().addComponents(button);
}

// --- Extend Deadline (STEP 9) ---

/** "Extend Deadline" button (manager). customId: extend_deadline:ticketId */
export function extendDeadlineButtonRow(ticketId) {
  const button = new ButtonBuilder()
    .setCustomId(`${PREFIX.EXTEND_DEADLINE}:${ticketId}`)
    .setLabel('Extend Deadline')
    .setStyle(ButtonStyle.Secondary);
  return new ActionRowBuilder().addComponents(button);
}

/**
 * Build Extend Deadline modal. customId: extend_deadline_modal:ticketId
 * @param {string} ticketId
 * @param {string} [currentDeadline]
 * @returns {ModalBuilder}
 */
export function buildExtendDeadlineModal(ticketId, currentDeadline = '') {
  const modal = new ModalBuilder()
    .setCustomId(`${PREFIX.EXTEND_DEADLINE_MODAL}:${ticketId}`)
    .setTitle('Extend Deadline');
  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('new_deadline')
        .setLabel('New deadline date')
        .setStyle(TextInputStyle.Short)
        .setPlaceholder('e.g. 25.12.2026 or in 2 weeks')
        .setValue(currentDeadline.slice(0, 4000))
        .setRequired(true)
    )
  );
  return modal;
}
