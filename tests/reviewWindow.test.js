import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seedOrder, setSetting } from './helpers/db.js';
import { fakeGuild, fakeMember, fakeRole, fakeChannel, fakeClient, fakeInteraction, payloadText, customIds, answerText } from './helpers/fakes.js';
import { handleMarkComplete } from '../src/interactions/handlers/markComplete.js';
import { handleReviewMessage, sweepReviewWindows, ratingFromStars } from '../src/modules/reviews/ReviewWindow.js';
import { getReviewByTicketId, getReviewByTicketAndClient } from '../src/modules/reviews/ReviewRepository.js';
import { getReviewWindows } from '../src/modules/reviews/ReviewWindow.js';
import { addTicketMember } from '../src/modules/clients/ClientTiers.js';
import { getTicketById } from '../src/modules/tickets/TicketRepository.js';
import { isOrderClient } from '../src/modules/tickets/orderClients.js';
import { closeRefusal } from '../src/modules/tickets/TicketStatus.js';
import { ensureTicketClient } from '../src/utils/permissions.js';
import { handleAskReviewCommand } from '../src/commands/askReviewCommand.js';
import { handleReviewPermissionCommand } from '../src/commands/reviewPermissionCommand.js';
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
  const [{ until }] = getReviewWindows(s.ticketId);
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
  assert.equal(getReviewWindows(s.ticketId).length, 0);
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
  assert.equal(getReviewWindows(s.ticketId).length, 0);
});

test('stars: counted up to 5, none → no rating', () => {
  assert.equal(ratingFromStars('⭐⭐⭐⭐⭐⭐'), 5);
  assert.equal(ratingFromStars('★★★'), 3);
  assert.equal(ratingFromStars('great job'), null);
  assert.equal(ratingFromStars('4 / 5 ⭐⭐⭐⭐⭐'), 4);
});

test('two clients in one order: both get 2 days and each leaves their own review', async () => {
  const s = setup('g-rw-two-clients');
  const bob = fakeMember(s.guild, { name: 'Bob' });
  addTicketMember(s.ticketId, bob.id, s.manager.id);
  await complete(s);
  const text = payloadText(s.clientChannel.sent[0]);
  assert.match(text, new RegExp(`<@${s.client.id}>`));
  assert.match(text, new RegExp(`<@${bob.id}>`));
  assert.match(text, /Each of you/);
  assert.equal(getReviewWindows(s.ticketId).length, 2);

  await handleReviewMessage(post(s, '5 / 5 ⭐⭐⭐⭐⭐ Loved it', s.client.id));
  assert.ok(s.reviews.overwrites.some((o) => o.target === bob.id), 'Bob still may write after Alice posted');
  await handleReviewMessage(post(s, '4 / 5 ⭐⭐⭐⭐ Good', bob.id));
  assert.equal(getReviewByTicketAndClient(s.ticketId, s.client.id).rating, 5);
  assert.equal(getReviewByTicketAndClient(s.ticketId, bob.id).rating, 4);
  assert.equal(getReviewWindows(s.ticketId).length, 0);
  assert.equal(s.reviews.overwrites.length, 0, 'nobody keeps write access');
});

test("clients of one order can press each other's buttons; a stranger cannot", async () => {
  const s = setup('g-rw-buttons');
  const bob = fakeMember(s.guild, { name: 'Bob' });
  const stranger = fakeMember(s.guild, { name: 'Eve' });
  addTicketMember(s.ticketId, bob.id, s.manager.id);
  const ticket = getTicketById(s.ticketId);
  assert.equal(isOrderClient(ticket, bob.id), true);
  assert.equal(isOrderClient(ticket, 'builder-1'), false, 'the builder is never a client');

  const asBob = fakeInteraction({ client: s.discord, member: bob, guild: s.guild });
  assert.equal(await ensureTicketClient(asBob, ticket), true);
  const asEve = fakeInteraction({ client: s.discord, member: stranger, guild: s.guild });
  assert.equal(await ensureTicketClient(asEve, ticket), false);

  const open = { ...ticket, status: 'open' };
  assert.equal(closeRefusal(open, bob.id, false), null, 'Bob may close the ticket');
  assert.ok(closeRefusal(open, stranger.id, false), 'Eve may not');
});

test('a team application stays the applicant’s alone, even with someone invited', () => {
  const app = { id: 'app-1', type: 'application', client_id: 'applicant' };
  addTicketMember('app-1', 'friend', 'manager');
  assert.equal(isOrderClient(app, 'applicant'), true);
  assert.equal(isOrderClient(app, 'friend'), false);
});

/** /askreview as typed in the ticket channel. */
function askReview(s, member) {
  const i = fakeInteraction({ client: s.discord, member, guild: s.guild, channel: s.clientChannel });
  i.channelId = s.clientChannel.id;
  return handleAskReviewCommand(i).then(() => i);
}

test('/askreview: a manager sends the two review messages again on a finished order', async () => {
  const s = setup('g-rw-ask');
  await complete(s);
  await handleReviewMessage(post(s, '5 / 5 ⭐⭐⭐⭐⭐', s.client.id)); // window used up
  s.clientChannel.sent.length = 0;
  const i = await askReview(s, s.manager);
  assert.equal(i.calls[0].kind, 'deferReply', 'answers first (3-second rule)');
  assert.equal(s.clientChannel.sent.length, 2);
  assert.match(payloadText(s.clientChannel.sent[1]), /trustpilot/i);
  assert.equal(getReviewWindows(s.ticketId).length, 1, 'the window is open again');
});

test('/askreview: refused to a non-manager and on an unfinished order', async () => {
  const s = setup('g-rw-ask-denied');
  const asClient = await askReview(s, s.client);
  assert.match(answerText(asClient), /Only managers/);
  const early = await askReview(s, s.manager);
  assert.match(answerText(early), /not complete yet/);
  assert.equal(s.clientChannel.sent.length, 0);
});

/** /reviewpermission user: allow: as typed in `channel`. */
async function reviewPermission(s, member, user, allow, channel = s.clientChannel) {
  const i = fakeInteraction({ client: s.discord, member, guild: s.guild, channel });
  i.channelId = channel.id;
  i.guildId = s.guild.id;
  i.options = { getUser: () => ({ id: user.id, bot: false }), getBoolean: () => allow };
  await handleReviewPermissionCommand(i);
  return i;
}

test('/reviewpermission true: one more message after a deleted review; the rewrite replaces the review', async () => {
  const s = setup('g-rw-perm');
  await complete(s);
  await handleReviewMessage(post(s, '5 / 5 ⭐⭐⭐⭐⭐ Typo in thsi'));
  assert.ok(!s.reviews.overwrites.some((o) => o.target === s.client.id), 'right taken after the first message');

  const i = await reviewPermission(s, s.manager, s.client, true);
  assert.equal(i.calls[0].kind, 'deferReply', 'answers first (3-second rule)');
  assert.ok(s.reviews.overwrites.some((o) => o.target === s.client.id), 'may write again');

  await handleReviewMessage(post(s, '5 / 5 ⭐⭐⭐⭐⭐ Fixed text'));
  assert.ok(!s.reviews.overwrites.some((o) => o.target === s.client.id), 'taken back after the second message');
  const review = getReviewByTicketAndClient(s.ticketId, s.client.id);
  assert.match(review.comment, /Fixed text/, 'the new text replaced the old one');
  // A third message is not a review any more.
  assert.equal(await handleReviewMessage(post(s, 'one more')), false);
});

test('/reviewpermission works outside the ticket too — tied to their latest finished order', async () => {
  const s = setup('g-rw-perm-away');
  await complete(s);
  await handleReviewMessage(post(s, '⭐⭐⭐ first'));
  const elsewhere = fakeChannel(s.guild);
  await reviewPermission(s, s.manager, s.client, true, elsewhere);
  await handleReviewMessage(post(s, '⭐⭐⭐⭐ second'));
  assert.equal(getReviewByTicketAndClient(s.ticketId, s.client.id).rating, 4);
});

test('/reviewpermission false takes the right away now', async () => {
  const s = setup('g-rw-perm-off');
  await complete(s);
  await reviewPermission(s, s.manager, s.client, false);
  assert.ok(!s.reviews.overwrites.some((o) => o.target === s.client.id));
  assert.equal(getReviewWindows(s.ticketId).length, 0);
  assert.equal(await handleReviewMessage(post(s, '⭐⭐⭐⭐⭐')), false);
});

test('/reviewpermission is refused to a non-manager', async () => {
  const s = setup('g-rw-perm-denied');
  const i = await reviewPermission(s, s.client, s.client, true);
  assert.match(answerText(i), /Only managers/);
  assert.ok(!s.reviews.overwrites.some((o) => o.target === s.client.id));
});
