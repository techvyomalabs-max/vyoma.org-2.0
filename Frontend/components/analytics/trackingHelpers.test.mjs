// Donation funnel, form-success and content helpers. Every check uses a
// recording sink; nothing is loaded and no request is made.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  trackSchemeSelectClick, trackHostedCheckoutClick, trackHostedSubscriptionCheckout, trackDonationDetailsComplete,
  trackBeginCheckout, trackPaymentFailed, watchCheckoutFailure, trackDonationVerified,
} from './donationFunnel.mjs';
import {
  enquiryCategoryFor, contactModalFormKind, trackContactModalSuccess, trackContactPageSuccess, trackCsrEnquirySuccess, trackNewsletterSuccess,
} from './formTracking.mjs';
import { galleryAlbumSlug, trackGalleryView, trackResourceClick, trackEbookAccess } from './contentTracking.mjs';
import { resetTrackingMemoryForTests, trackEvent, validateEvent } from '../../lib/analyticsTracking.js';
import { ACTIVATED_PENDING_EVENTS, ENQUIRY_CATEGORIES, EVENT_SCHEMAS } from '../../lib/analyticsEvents.js';

const ON = { enabled: true, reason: null, measurementId: 'G-PRODAAA1' };
const OFF = { enabled: false, reason: 'tracking-disabled', measurementId: null };
const memoryStore = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};
let sent;
let sink;
let opts;
beforeEach(() => {
  resetTrackingMemoryForTests();
  sent = [];
  sink = (...args) => sent.push(args);
  opts = { state: ON, sink, store: memoryStore() };
});
// Minimal click event: target.closest('a[href]') returns the given anchor.
const clickOn = (attrs) => {
  const anchor = attrs ? { getAttribute: (n) => (n in attrs ? attrs[n] : null) } : null;
  return { target: { closest: () => anchor } };
};

test('everything is a no-op while tracking is disabled (the default)', () => {
  const off = { state: OFF, sink };
  trackDonationDetailsComplete('vidya-danam', 'INR', off);
  trackBeginCheckout('vidya-danam', 'INR', off);
  trackDonationVerified({ status: 'paid_verified' }, { donationId: 'd1', currency: 'INR' }, 'vidya-danam', off);
  trackContactPageSuccess('General', { submissionId: 's1' }, off);
  trackGalleryView({ title: 'Awards & Recognition' }, off);
  assert.equal(sent.length, 0);
});

test('scheme selection: only the card\'s own donate link counts, with or without the amount query', () => {
  assert.equal(trackSchemeSelectClick(clickOn({ href: '/donate/vidya-danam?amount=2500' }), 'vidya-danam', '/donate/vidya-danam', opts).sent, true);
  assert.equal(trackSchemeSelectClick(clickOn({ href: '/donate/online?scheme=vidya-danam' }), 'vidya-danam', '/donate/online?scheme=vidya-danam', opts).sent, true);
  assert.equal(trackSchemeSelectClick(clickOn({ href: '/donate/vidya-danam' }), 'vidya-danam', '/donate/online?scheme=vidya-danam', opts).sent, false, 'the "Read more" link is not a selection');
  assert.equal(trackSchemeSelectClick(clickOn(null), 'vidya-danam', '/donate/vidya-danam', opts).sent, false);
  assert.deepEqual(sent[0], ['event', 'donation_scheme_select', { donation_scheme: 'vidya-danam' }]);
  assert.equal(sent.length, 2);
});

test('hosted payment pages: begin_checkout only for the payment link (target _blank), INR only for the Indian 80G page', () => {
  assert.equal(trackHostedCheckoutClick(clickOn({ href: 'https://pages.razorpay.com/x', target: '_blank' }), 'india', opts).sent, true);
  assert.equal(trackHostedCheckoutClick(clickOn({ href: 'https://pages.razorpay.com/y', target: '_blank' }), 'foreign', opts).sent, true);
  assert.equal(trackHostedCheckoutClick(clickOn({ href: '/donate#bank-transfer' }), 'india', opts).sent, false, 'bank-transfer link');
  assert.equal(trackHostedSubscriptionCheckout(opts).sent, true);
  assert.deepEqual(sent.map((x) => x[2]), [{ currency: 'INR' }, {}, {}]);
  assert.ok(sent.every((x) => x[1] === 'begin_checkout'));
});

test('on-site checkout funnel: details complete, begin checkout, then success ONLY from a verified server result, once per donation', () => {
  const order = { orderId: 'order_ABCDEF123', donationId: '64f0c1aa', currency: 'INR' };
  trackDonationDetailsComplete('vidya-danam', 'INR', opts);
  trackBeginCheckout('vidya-danam', order.currency, opts);
  assert.equal(trackDonationVerified(undefined, order, 'vidya-danam', opts).reason, 'payment-not-verified', 'the checkout callback alone is not success');
  assert.equal(trackDonationVerified({ status: 'verification_failed' }, order, 'vidya-danam', opts).reason, 'payment-not-verified');
  assert.equal(trackDonationVerified({ status: 'paid_verified' }, order, 'vidya-danam', opts).sent, true);
  assert.equal(trackDonationVerified({ status: 'paid_verified' }, order, 'vidya-danam', opts).reason, 'duplicate', 'duplicate handler call');
  resetTrackingMemoryForTests();
  assert.equal(trackDonationVerified({ status: 'receipt_sent' }, order, 'vidya-danam', opts).reason, 'duplicate', 'reload keeps the stored key');
  assert.equal(trackDonationVerified({ status: 'paid_verified' }, {}, 'vidya-danam', opts).reason, 'missing-donation-key');
  assert.deepEqual(sent.map((x) => x[1]), ['donation_details_complete', 'begin_checkout', 'donation_success']);
  assert.deepEqual(sent[2][2], { donation_scheme: 'vidya-danam', currency: 'INR' });
  const all = JSON.stringify(sent);
  assert.ok(!all.includes('64f0c1aa') && !all.includes('order_ABCDEF123'), 'no order or donation identifier is sent');
});

test('payment_failed carries only the scheme and failure stage, once per attempt and stage', () => {
  trackPaymentFailed('vidya-danam', 'checkout', 'd1', opts);
  trackPaymentFailed('vidya-danam', 'checkout', 'd1', opts);
  trackPaymentFailed('vidya-danam', 'verification', 'd1', opts);
  assert.equal(trackPaymentFailed('vidya-danam', 'declined-card', 'd2', opts).reason, 'invalid-value:failure_stage');
  assert.deepEqual(sent, [
    ['event', 'payment_failed', { donation_scheme: 'vidya-danam', failure_stage: 'checkout' }],
    ['event', 'payment_failed', { donation_scheme: 'vidya-danam', failure_stage: 'verification' }],
  ]);
  const handlers = {};
  watchCheckoutFailure({ on: (name, fn) => { handlers[name] = fn; } }, 'vidya-danam', 'd3', opts);
  handlers['payment.failed']({ error: { description: 'Card declined for someone@example.org' } });
  assert.deepEqual(sent.at(-1), ['event', 'payment_failed', { donation_scheme: 'vidya-danam', failure_stage: 'checkout' }]);
  assert.equal(watchCheckoutFailure({}, 'vidya-danam', 'd4', opts).reason, 'unsupported');
});

test('forms: contact modal subjects map to the right event, enquiry categories come only from the allowed list', () => {
  assert.equal(contactModalFormKind('Internships - Developer'), 'internship');
  assert.equal(contactModalFormKind('Careers: Backend Engineer'), 'job');
  assert.equal(contactModalFormKind('Volunteering'), 'volunteer');
  assert.equal(contactModalFormKind('Institutional partnership'), 'contact');
  for (const [topic, category] of [['General inquiry', 'general'], ['General', 'general'], ['CSR partnership', 'csr'], ['Institutional partnership', 'partnership'], ['Corpus fund', 'donation'], ['Donation query', 'donation'], ['Press & media', 'media'], ['Media & Press', 'media'], ['Volunteering', 'volunteering'], ['Testimonial submission', 'other'], ['Asha Sharma asha@example.org', 'other']]) {
    assert.equal(enquiryCategoryFor(topic), category, topic);
    assert.ok(ENQUIRY_CATEGORIES.includes(enquiryCategoryFor(topic)));
  }
});

test('forms: events only for a resolved server result, with the form type and category only', () => {
  assert.equal(trackContactModalSuccess('Press & media', undefined, opts).reason, 'not-confirmed-by-server');
  assert.equal(trackContactModalSuccess('Press & media', { success: false }, opts).reason, 'not-confirmed-by-server');
  trackContactModalSuccess('Press & media', { submissionId: 'a1' }, opts);
  trackContactModalSuccess('Press & media', { submissionId: 'a1' }, opts);
  trackContactModalSuccess('Internships - Developer', { submissionId: 'a2' }, opts);
  trackContactModalSuccess('Careers: Backend Engineer', { submissionId: 'a3' }, opts);
  trackContactModalSuccess('Volunteering', { submissionId: 'a4' }, opts);
  trackContactPageSuccess('Donation query', { submissionId: 'a5' }, opts);
  trackCsrEnquirySuccess({ submissionId: 'a6' }, opts);
  trackNewsletterSuccess({ submissionId: 'a7' }, opts);
  assert.deepEqual(sent, [
    ['event', 'contact_form_submit', { form_type: 'contact', enquiry_category: 'media' }],
    ['event', 'internship_apply', { form_type: 'internship' }],
    ['event', 'job_apply', { form_type: 'job' }],
    ['event', 'volunteer_apply', { form_type: 'volunteer' }],
    ['event', 'contact_form_submit', { form_type: 'contact', enquiry_category: 'donation' }],
    ['event', 'contact_form_submit', { form_type: 'contact', enquiry_category: 'csr' }],
    ['event', 'newsletter_subscribe', { form_type: 'newsletter' }],
  ], 'the duplicate a1 submission is sent once');
});

test('gallery_view: the album is identified by a slug of its public title only', () => {
  assert.equal(galleryAlbumSlug({ title: 'Awards & Recognition', images: [{ caption: 'x' }] }), 'awards-and-recognition');
  assert.equal(galleryAlbumSlug({ title: 'Paper Presentations & Invited Lectures' }), 'paper-presentations-and-invited-lectures');
  assert.equal(galleryAlbumSlug({ slug: 'csr-activities', title: 'CSR Activities' }), 'csr-activities');
  assert.equal(galleryAlbumSlug({ title: '' }), null);
  assert.ok(galleryAlbumSlug({ title: 'x'.repeat(200) }).length <= 60);
  trackGalleryView({ title: 'Awards & Recognition' }, opts);
  assert.equal(trackGalleryView({}, opts).reason, 'no-album');
  assert.deepEqual(sent, [['event', 'gallery_view', { gallery_album: 'awards-and-recognition' }]]);
});

test('pending events (resource_click, ebook_access and every other pending-confirmation event) are gated off until approved', () => {
  assert.deepEqual([...ACTIVATED_PENDING_EVENTS], []);
  assert.equal(trackResourceClick(clickOn({ href: 'https://example.org' }), opts).reason, 'pending-approval');
  assert.equal(trackEbookAccess(opts).reason, 'pending-approval');
  for (const [name, schema] of Object.entries(EVENT_SCHEMAS)) {
    if (schema.status === 'pending-confirmation') assert.equal(validateEvent(name).reason, 'pending-approval', name);
  }
  assert.equal(sent.length, 0);
});

test('enhanced-measurement and automatic events are never sent by this layer', () => {
  for (const name of ['file_download', 'video_start', 'video_progress', 'video_complete', 'view_search_results', 'click', 'page_view']) {
    assert.equal(trackEvent(name, {}, opts).sent, false, name);
  }
  assert.equal(sent.length, 0);
});

test('helpers never throw, even with broken input', () => {
  const broken = { target: { closest: () => { throw new Error('x'); } } };
  assert.equal(trackSchemeSelectClick(broken, 'a', '/donate/a', opts).sent, false);
  assert.equal(trackHostedCheckoutClick(null, 'india', opts).sent, false);
  assert.equal(trackResourceClick(undefined, opts).sent, false);
  assert.equal(trackDonationVerified(null, null, null, opts).sent, false);
  assert.equal(trackContactModalSuccess(undefined, null, opts).sent, false);
  assert.equal(watchCheckoutFailure({ on: () => { throw new Error('x'); } }, 'a', 'k', opts).sent, false);
});
