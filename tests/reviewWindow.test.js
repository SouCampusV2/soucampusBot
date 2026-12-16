import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seedOrder, setSetting } from './helpers/db.js';
import { fakeGuild, fakeMember, fakeRole, fakeChannel, fakeClient, fakeInteraction, payloadText, customIds } from './helpers/fakes.js';
import { handleMarkComplete } from '../src/interactions/handlers/markComplete.js';
import { handleReviewMessage, sweepReviewWindows, ratingFromStars } from '../src/modules/reviews/ReviewWindow.js';
import { getTicketById } from '../src/modules/tickets/TicketRepository.js';
import { getReviewByTicketId } from '../src/modules/reviews/ReviewRepository.js';
import { REVIEW_WINDOW_MS } from '../src/constants.js';

function setup(guildId, { trustpilot = 'https://www.trustpilot.com/review/soucampus.online' } = {}) {
  const staff = fakeRole('Staff');
  const guild = fakeGuild({ id: guildId, roles: [staff] });
  setSetting(guild.id, 'role_manager', staff.id);
  const manager = fakeMember(guild, { roles: [staff], name: 'Boss' });
  const client = fakeMember(guild, { name: 'Alice' });
  const clientChannel = fakeChannel(guild);
  const reviews = fakeChannel(guild);
  setSetting(guild.id, 'channel_reviews', reviews.id);
  if (trustpilot) setSetting(guild.id, 'trustpilot_url', trustpilot);
  const ticketId = seedOrder({ guildId: guild.id, clientId: client.id, clientChannelId: clientChannel.id, assignedFreelancerId: 'builder-1', paid: true });
  const discord = fakeClient([clientChannel, reviews]);
  return { guild, manager, client, clientChannel, reviews, ticketId, discord };
}

async function complete(s) {
  const i = fakeInteraction({ client: s.discord, member: s.manager, guild: s.guild, channel: s.clientChannel });
  await handleMarkComplete(i, ['mark_complete', s.ticketId]);
}

/** A message the client posts in the reviews channel. */
const post = (s, content, authorId = s.client.id) => ({
  guildId: s.guild.id,
  channelId: s.reviews.id,
  author: { id: authorId, bot: false },
  content,
  client: s.discord,
});

test('Mark as Complete sends the client exactly two messages: review in Discord + Trustpilot', async () => {
  const s = setup('g-rw-two');
  await complete(s);
  assert.equal(s.clientChannel.sent.length, 2);
  const [discordReview, trustpilot] = s.clientChannel.sent.map(payloadText);
  assert.match(discordReview, new RegExp(`<#${s.reviews.id}>`));
  assert.match(discordReview, /⭐/);
  assert.match(discordReview, /screenshot/i);
  assert.match(discordReview, /Damian/);
  assert.match(discordReview, /5 \/ 5/);
  assert.match(discordReview, /Highly recommended/);
  assert.match(trustpilot, /trustpilot\.com/);
  // No website questions any more (the owner moves reviews to the site by hand).
  const ids = s.clientChannel.sent.flatMap(customIds);
  assert.ok(!ids.some((id) => id.startsWith('site_consent')), 'no site consent buttons');
  assert.ok(ids.some((id) => id.startsWith('close_ticket')), 'close ticket stays');
});

test('Trustpilot works without /setup links — SouCampus page by default', async () => {
  const s = setup('g-rw-no-tp', { trustpilot: null });
  await complete(s);
  assert.equal(s.clientChannel.sent.length, 2);
  assert.match(payloadText(s.clientChannel.sent[1]), /trustpilot\.com\/review\/soucampus\.online/);
});

test('Mark as Complete opens the reviews channel to the client for 2 days', async () => {
  const s = setup('g-rw-open');
  const before = Date.now();
  await complete(s);
  const grant = s.reviews.overwrites.find((o) => o.target === s.client.id);
  assert.ok(grant, 'client got an overwrite in the reviews channel');
  assert.equal(grant.perms.SendMessages, true);
  assert.equal(grant.perms.AttachFiles, true);
  const until = getTicketById(s.ticketId).review_window_until;
  assert.ok(until >= before + REVIEW_WINDOW_MS && until <= Date.now() + REVIEW_WINDOW_MS);
});

test('the first message is the review: stars become the rating, then the channel closes again', async () => {
  const s = setup('g-rw-post');
  await complete(s);
  const taken = await handleReviewMessage(post(s, 'Alice\n⭐⭐⭐⭐\nGreat spawn, fast work'));
  assert.equal(taken, true);
  const review = getReviewByTicketId(s.ticketId);
  assert.equal(review.rating, 4);
  assert.match(review.comment, /Great spawn/);
  assert.ok(!s.reviews.overwrites.some((o) => o.target === s.client.id), 'write access removed');
  assert.equal(getTicketById(s.ticketId).review_window_until, null);
});

test('a stranger posting in the reviews channel is ignored', async () => {
  const s = setup('g-rw-stranger');
  await complete(s);
  assert.equal(await handleReviewMessage(post(s, '⭐⭐⭐⭐⭐', 'someone-else')), false);
  assert.equal(getReviewByTicketId(s.ticketId), undefined);
  assert.ok(s.reviews.overwrites.some((o) => o.target === s.client.id), 'client keeps their window');
});

test('the window closes by itself after 2 days', async () => {
  const s = setup('g-rw-expire');
  await complete(s);
  await sweepReviewWindows(s.discord, Date.now() + REVIEW_WINDOW_MS - 60_000);
  assert.ok(s.reviews.overwrites.some((o) => o.target === s.client.id), 'still open before the 2 days');
  await sweepReviewWindows(s.discord, Date.now() + REVIEW_WINDOW_MS + 1);
  assert.ok(!s.reviews.overwrites.some((o) => o.target === s.client.id), 'closed after');
  assert.equal(getTicketById(s.ticketId).review_window_until, null);
});

test('stars: counted up to 5, none → no rating', () => {
  assert.equal(ratingFromStars('⭐⭐⭐⭐⭐⭐'), 5);
  assert.equal(ratingFromStars('★★★'), 3);
  assert.equal(ratingFromStars('great job'), null);
  assert.equal(ratingFromStars('4 / 5 ⭐⭐⭐⭐⭐'), 4);
});
