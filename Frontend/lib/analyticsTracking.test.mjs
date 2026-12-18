// Website event tracking layer: disabled by default, consent-gated,
// environment-isolated, schema-validated, personal-data-free and
// de-duplicated. No Google script is loaded and no network request is made:
// the "sink" is a test function.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  trackingState, trackEvent, trackFormSuccess, trackVerifiedDonation, validateEvent, sanitizePageLocation, looksPersonal,
  claimOnce, resetTrackingMemoryForTests, trackingConfigFromEnv,
} from './analyticsTracking.js';
import { readAnalyticsConsent, recordAnalyticsConsent, consentModeState, CONSENT_MODE_DEFAULTS } from './analyticsConsent.js';
import { EVENT_SCHEMAS } from './analyticsEvents.js';
import { EVENT_INVENTORY } from '../../Backend/src/modules/analytics/analyticsEventInventory.js';

const memoryStore = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};
const PROD = { tracking: 'enabled', environment: 'production', productionId: 'G-ABC1234', testId: 'G-TEST9999', mockData: false };
const sinkCalls = [];
const sink = (...args) => sinkCalls.push(args);
const ON = { enabled: true, reason: null, measurementId: 'G-ABC1234' };

beforeEach(() => {
  sinkCalls.length = 0;
  resetTrackingMemoryForTests();
});

test('disabled by default: no environment configuration means nothing is ever sent', () => {
  assert.equal(trackingConfigFromEnv({}).tracking, undefined);
  assert.deepEqual(trackingState({ config: trackingConfigFromEnv({}), hostname: 'vyoma.org', consent: 'granted', sink }), { enabled: false, reason: 'tracking-disabled', measurementId: null });
  assert.equal(trackEvent('newsletter_subscribe', { form_type: 'newsletter' }, { sink }).sent, false);
  assert.equal(sinkCalls.length, 0);
});

test('activation needs every gate: environment, host, separate test property, measurement ID, consent and an existing tag', () => {
  const state = (over) => trackingState({ config: PROD, hostname: 'vyoma.org', consent: 'granted', sink, ...over }).reason;
  assert.equal(state({}), null);
  assert.equal(state({ consent: 'unknown' }), 'no-consent', 'consent is never assumed');
  assert.equal(state({ consent: 'denied' }), 'no-consent');
  assert.equal(state({ hostname: 'localhost' }), 'local-environment');
  assert.equal(state({ hostname: '127.0.0.1' }), 'local-environment');
  assert.equal(state({ hostname: 'staging.example.org' }), 'not-a-production-host', 'production events only from the production site');
  assert.equal(state({ config: { ...PROD, mockData: true } }), 'mock-data-mode', 'mock mode fakes verified donations, so it never tracks');
  assert.equal(state({ config: { ...PROD, environment: 'test' } }), 'test-configuration-on-production-host');
  assert.equal(state({ config: { ...PROD, environment: 'test' }, hostname: 'staging.example.org' }), null);
  assert.equal(trackingState({ config: { ...PROD, environment: 'test' }, hostname: 'staging.example.org', consent: 'granted', sink }).measurementId, 'G-TEST9999', 'test traffic goes to the separate test property');
  assert.equal(state({ config: { ...PROD, environment: 'test', testId: 'G-ABC1234' }, hostname: 'staging.example.org' }), 'test-property-required', 'a test stream inside the production property is refused');
  assert.equal(state({ config: { ...PROD, productionId: 'UA-123' } }), 'invalid-measurement-id');
  assert.equal(state({ config: { ...PROD, environment: undefined } }), 'environment-not-set');
  assert.equal(state({ sink: null }), 'tag-not-present', 'the layer never loads a Google script itself');
});

test('consent: unknown until an approved interface records a choice; consent mode defaults are all denied', () => {
  const store = memoryStore();
  assert.equal(readAnalyticsConsent(store), 'unknown');
  assert.deepEqual(Object.values(CONSENT_MODE_DEFAULTS), ['denied', 'denied', 'denied', 'denied']);
  recordAnalyticsConsent('granted', store);
  assert.equal(readAnalyticsConsent(store), 'granted');
  assert.equal(consentModeState('granted').ad_storage, 'denied', 'advertising storage is never granted by analytics consent');
  store.setItem('vyoma-analytics-consent', JSON.stringify({ analytics: 'granted', version: '0' }));
  assert.equal(readAnalyticsConsent(store), 'unknown', 'a new policy version needs a new choice');
  assert.throws(() => recordAnalyticsConsent('yes', store));
});

test('schemas: unknown events, enhanced-measurement and automatic events, extra parameters and invalid values are refused', () => {
  assert.equal(validateEvent('purchase').reason, 'unknown-event');
  for (const name of ['file_download', 'video_start', 'video_complete', 'view_search_results', 'page_view', 'click']) assert.match(validateEvent(name).reason, /^not-sent-by-this-layer/, name);
  assert.match(validateEvent('blog_view').reason, /excluded-duplicate/);
  assert.equal(validateEvent('contact_form_submit', { form_type: 'contact', message: 'hello' }).reason, 'parameter-not-allowed:message');
  assert.equal(validateEvent('donation_scheme_select', { donation_scheme: 'General Fund!' }).reason, 'invalid-value:donation_scheme');
  assert.deepEqual(validateEvent('donation_scheme_select', { donation_scheme: 'vedic-scholarship' }), { ok: true, params: { donation_scheme: 'vedic-scholarship' } });
  assert.equal(validateEvent('__proto__').reason, 'unknown-event');
});

test('personal and payment data are never sent: names, email, phone, PAN, receipt numbers and gateway identifiers are dropped', () => {
  for (const v of ['someone@example.org', '+91 98765 43210', 'ABCDE1234F', 'VLLF/2026-27/00042', 'pay_Kx81LmQp2Zr', 'order_9ZQq81Lm2', '123456789012']) assert.ok(looksPersonal(v), v);
  assert.ok(!looksPersonal('vedic-scholarship'));
  assert.equal(validateEvent('donation_scheme_select', { donation_scheme: 'pay_kx81lmqp2zr' }).reason, 'personal-data:donation_scheme');
  assert.equal(trackEvent('payment_failed', { donation_scheme: 'general', failure_stage: 'order_9ZQq81Lm2' }, { state: ON, sink }).sent, false);
  assert.equal(sinkCalls.length, 0);
});

test('page locations are sanitised: no query strings or fragments except UTM parameters and a non-personal search term', () => {
  assert.equal(sanitizePageLocation('https://vyoma.org/donate?name=Asha&email=a%40b.org#top'), 'https://vyoma.org/donate');
  assert.equal(sanitizePageLocation('https://vyoma.org/?utm_source=newsletter&utm_campaign=sanskrit_month&fbclid=x'), 'https://vyoma.org/?utm_source=newsletter&utm_campaign=sanskrit_month');
  assert.equal(sanitizePageLocation('https://vyoma.org/search?q=grammar'), 'https://vyoma.org/search?q=grammar');
  assert.equal(sanitizePageLocation('https://vyoma.org/search?q=someone%40example.org'), 'https://vyoma.org/search');
  assert.equal(sanitizePageLocation('https://vyoma.org/?utm_source=a%40b.org'), 'https://vyoma.org/');
  assert.equal(sanitizePageLocation('not a url'), null);
});

test('form events only after the server confirms success; no form contents', () => {
  assert.equal(trackFormSuccess('contact', undefined, { state: ON, sink }).reason, 'not-confirmed-by-server');
  assert.equal(trackFormSuccess('contact', { success: false }, { state: ON, sink }).reason, 'not-confirmed-by-server');
  assert.equal(trackFormSuccess('contact', { error: 'x' }, { state: ON, sink }).reason, 'not-confirmed-by-server');
  assert.equal(trackFormSuccess('contact', { id: 'saved' }, { enquiryCategory: 'csr', state: ON, sink }).sent, true);
  assert.deepEqual(sinkCalls[0], ['event', 'contact_form_submit', { form_type: 'contact', enquiry_category: 'csr' }], 'CSR enquiries are a parameter of contact_form_submit');
  assert.equal(trackFormSuccess('internship', { ok: true }, { state: ON, sink }).sent, true);
  assert.equal(sinkCalls[1][1], 'internship_apply');
});

test('donation success only from a verified server result, once per donation across callbacks, retries and reloads; never with identifiers or amounts', () => {
  const store = memoryStore();
  const opts = { donationKey: 'donation-64f0c1', donationScheme: 'general', currency: 'INR', state: ON, sink, store };
  assert.equal(trackVerifiedDonation(undefined, opts).reason, 'payment-not-verified', 'a button click or payment window callback is not a result');
  assert.equal(trackVerifiedDonation({ status: 'created' }, opts).reason, 'payment-not-verified', 'payment initiation is not success');
  assert.equal(trackVerifiedDonation({ status: 'failed' }, opts).reason, 'payment-not-verified');
  assert.equal(trackVerifiedDonation({ status: 'paid_verified' }, opts).sent, true);
  assert.equal(trackVerifiedDonation({ status: 'paid_verified' }, opts).reason, 'duplicate', 'duplicate callback');
  resetTrackingMemoryForTests(); // a page reload keeps storage but not memory
  assert.equal(trackVerifiedDonation({ status: 'receipt_sent' }, opts).reason, 'duplicate', 'reload');
  assert.equal(sinkCalls.length, 1);
  assert.deepEqual(sinkCalls[0], ['event', 'donation_success', { donation_scheme: 'general', currency: 'INR' }]);
  assert.ok(!JSON.stringify(store).includes('donation-64f0c1'), 'the donation key is stored hashed only');
  assert.equal(trackVerifiedDonation({ status: 'paid_verified' }, { ...opts, donationKey: undefined }).reason, 'missing-donation-key');
});

test('de-duplication without storage still holds within the page', () => {
  const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  assert.equal(claimOnce('k', { store: broken }), true);
  assert.equal(claimOnce('k', { store: broken }), false);
});

test('frontend schemas match the backend event inventory one for one', () => {
  assert.deepEqual(Object.keys(EVENT_SCHEMAS).sort(), EVENT_INVENTORY.map((e) => e.name).sort());
  for (const ev of EVENT_INVENTORY) {
    assert.equal(EVENT_SCHEMAS[ev.name].status, ev.status, ev.name);
    assert.deepEqual([...EVENT_SCHEMAS[ev.name].params].sort(), [...ev.params].sort(), ev.name);
  }
});
