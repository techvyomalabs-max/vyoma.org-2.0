// GA4 tag set-up, page_view and consent behaviour. No Google script is ever
// loaded and no network request is made: "window" is a plain object whose
// gtag/dataLayer only record calls.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  GA4_SCRIPT_ID, ga4ScriptSrc, initialiseGtag, sendPageView, resetPageViewMemoryForTests, donationPageFromPath,
  applyConsentChoice, trackingRequested, consentInterfaceRequested, tagPlacement,
} from './gtagSetup.mjs';
import { resetTrackingMemoryForTests, trackingConfigFromEnv, environmentState } from '../../lib/analyticsTracking.js';
import { CONSENT_MODE_DEFAULTS } from '../../lib/analyticsConsent.js';

const PROD = { tracking: 'enabled', environment: 'production', productionId: 'G-PRODAAA1', testId: 'G-TESTBBB2', mockData: false };
const TEST = { ...PROD, environment: 'test' };
const ON = { enabled: true, reason: null, measurementId: 'G-PRODAAA1' };

const memoryStore = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
function fakeWindow(href = 'https://vyoma.org/', { referrer = '' } = {}) {
  const url = new URL(href);
  const win = { location: { href, hostname: url.hostname }, document: { referrer } };
  return win;
}
// Calls recorded by gtag as plain arrays (gtag pushes Arguments objects).
const calls = (win) => (win.dataLayer || []).map((a) => Array.from(a));
const sinkFor = () => {
  const sent = [];
  const sink = (...args) => sent.push(args);
  return { sent, sink };
};

const ENV_KEYS = ['NEXT_PUBLIC_ANALYTICS_TRACKING', 'NEXT_PUBLIC_ANALYTICS_ENVIRONMENT', 'NEXT_PUBLIC_GA4_MEASUREMENT_ID', 'NEXT_PUBLIC_GA4_TEST_MEASUREMENT_ID', 'NEXT_PUBLIC_USE_MOCK_DATA', 'NEXT_PUBLIC_ANALYTICS_CONSENT_UI'];
const savedEnv = {};
beforeEach(() => {
  resetPageViewMemoryForTests();
  resetTrackingMemoryForTests();
  for (const k of ENV_KEYS) {
    savedEnv[k] = process.env[k];
    delete process.env[k];
  }
});
afterEach(() => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
  delete globalThis.window;
});

test('disabled by default: with no environment configuration the tag is never requested or placed', () => {
  assert.equal(trackingRequested(), false);
  assert.equal(trackingRequested(trackingConfigFromEnv({})), false);
  assert.equal(tagPlacement(fakeWindow()).enabled, false);
  assert.equal(tagPlacement(fakeWindow()).reason, 'tracking-disabled');
  assert.equal(consentInterfaceRequested(), false, 'the consent interface is inactive by default');
  assert.equal(consentInterfaceRequested('true'), false, 'only the exact value enabled activates it');
  assert.equal(consentInterfaceRequested('enabled'), true);
});

test('the build-time configuration is read from literal NEXT_PUBLIC_* references', () => {
  process.env.NEXT_PUBLIC_ANALYTICS_TRACKING = 'enabled';
  process.env.NEXT_PUBLIC_ANALYTICS_ENVIRONMENT = 'test';
  process.env.NEXT_PUBLIC_GA4_TEST_MEASUREMENT_ID = 'G-TESTBBB2';
  assert.equal(trackingRequested(), true);
  assert.deepEqual(tagPlacement(fakeWindow('https://staging.example.org/')), { enabled: true, reason: null, measurementId: 'G-TESTBBB2' });
});

test('environment isolation: localhost, mock mode, production ID off production hosts, shared test/production IDs and test settings on production are all refused', () => {
  const place = (config, href) => tagPlacement(fakeWindow(href), config).reason;
  assert.equal(place(PROD, 'https://vyoma.org/'), null);
  assert.equal(place(PROD, 'https://www.vyoma.org/'), null);
  assert.equal(place(PROD, 'http://localhost:3000/'), 'local-environment');
  assert.equal(place(TEST, 'http://localhost:3000/'), 'local-environment');
  assert.equal(place(TEST, 'http://127.0.0.1:3000/'), 'local-environment');
  assert.equal(place(PROD, 'https://staging.example.org/'), 'not-a-production-host', 'the production ID never loads on a staging host');
  assert.equal(place({ ...TEST, testId: PROD.productionId }, 'https://staging.example.org/'), 'test-property-required', 'test and production IDs must differ');
  assert.equal(place({ ...TEST, testId: undefined }, 'https://staging.example.org/'), 'test-property-required');
  assert.equal(place(TEST, 'https://vyoma.org/'), 'test-configuration-on-production-host');
  assert.equal(place({ ...PROD, mockData: true }, 'https://vyoma.org/'), 'mock-data-mode');
  assert.equal(place({ ...PROD, productionId: 'UA-1234' }, 'https://vyoma.org/'), 'invalid-measurement-id');
  assert.equal(tagPlacement(fakeWindow('https://staging.example.org/'), TEST).measurementId, 'G-TESTBBB2');
  assert.equal(environmentState({ config: PROD, hostname: 'vyoma.org' }).measurementId, 'G-PRODAAA1');
});

test('basic consent mode: without granted consent nothing is initialised -- no gtag function, no dataLayer, no call', () => {
  for (const consent of ['unknown', 'denied', undefined, 'maybe']) {
    const win = fakeWindow();
    globalThis.window = { ...win, localStorage: memoryStore() };
    assert.equal(initialiseGtag(win, 'G-PRODAAA1', consent === undefined ? {} : { consent }), false, String(consent));
    assert.equal(win.gtag, undefined, `${consent}: no gtag function`);
    assert.equal(win.dataLayer, undefined, `${consent}: no dataLayer`);
    delete globalThis.window;
  }
});

test('consent mode on grant: default (all denied) first, then analytics_storage granted (ad_* denied), then js and config without automatic page_view', () => {
  const granted = fakeWindow();
  assert.equal(initialiseGtag(granted, 'G-PRODAAA1', { consent: 'granted' }), true);
  const g = calls(granted);
  assert.deepEqual(g[0], ['consent', 'default', { ...CONSENT_MODE_DEFAULTS }]);
  assert.deepEqual(g[1], ['consent', 'update', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' }]);
  assert.equal(g[2][0], 'js');
  assert.deepEqual(g[3], ['config', 'G-PRODAAA1', { send_page_view: false, page_location: 'https://vyoma.org/' }]);
  assert.equal(g.length, 4);
  assert.equal(granted['ga-disable-G-PRODAAA1'], false);
});

test('the tag is initialised only once per page (strict-mode re-runs, remounts) and never with an invalid ID', () => {
  const win = fakeWindow();
  assert.equal(initialiseGtag(win, 'G-PRODAAA1', { consent: 'granted' }), true);
  assert.equal(initialiseGtag(win, 'G-PRODAAA1', { consent: 'granted' }), false);
  assert.equal(calls(win).filter((x) => x[0] === 'config').length, 1);
  assert.equal(initialiseGtag(fakeWindow(), 'UA-123', { consent: 'granted' }), false);
  assert.equal(initialiseGtag(fakeWindow(), undefined, { consent: 'granted' }), false);
  assert.equal(GA4_SCRIPT_ID, 'vyoma-ga4-tag', 'a single, fixed script id lets next/script de-duplicate the tag');
  assert.equal(ga4ScriptSrc('G-PRODAAA1'), 'https://www.googletagmanager.com/gtag/js?id=G-PRODAAA1');
  assert.equal(ga4ScriptSrc(''), null);
  assert.equal(ga4ScriptSrc('G-1"><script>'), null);
});

test('page_view: sent manually with a sanitised location, once per location; strict-mode double effects and query-only changes do not double count', () => {
  const win = fakeWindow('https://vyoma.org/donate?name=Asha&email=a%40b.org#x', { referrer: 'https://www.google.com/search?q=private' });
  const { sent, sink } = sinkFor();
  assert.equal(sendPageView(win, { state: ON, sink }).sent, true);
  assert.equal(sendPageView(win, { state: ON, sink }).reason, 'duplicate', 'second effect run in strict mode');
  const pageViews = sent.filter((x) => x[0] === 'event' && x[1] === 'page_view');
  assert.equal(pageViews.length, 1);
  assert.deepEqual(pageViews[0][2], { page_location: 'https://vyoma.org/donate', page_referrer: 'https://www.google.com/search' });
  assert.deepEqual(sent[0], ['set', { page_location: 'https://vyoma.org/donate', page_referrer: 'https://www.google.com/search' }]);

  win.location.href = 'https://vyoma.org/donate?amount=5000';
  assert.equal(sendPageView(win, { state: ON, sink }).reason, 'duplicate', 'a query-only change is not a new page');
  win.location.href = 'https://vyoma.org/about-us';
  assert.equal(sendPageView(win, { state: ON, sink }).sent, true, 'client-side navigation');
  const last = sent.filter((x) => x[1] === 'page_view').at(-1)[2];
  assert.deepEqual(last, { page_location: 'https://vyoma.org/about-us', page_referrer: 'https://vyoma.org/donate' });
  assert.ok(!JSON.stringify(sent).includes('Asha') && !JSON.stringify(sent).includes('private'));
});

test('page_view is never sent without granted consent, on a disabled environment, or without the tag', () => {
  const win = fakeWindow();
  const { sent, sink } = sinkFor();
  assert.equal(sendPageView(win, { sink }).reason, 'tracking-disabled');
  assert.equal(sendPageView(win, { state: { enabled: false, reason: 'no-consent' }, sink }).reason, 'no-consent');
  assert.equal(sendPageView(win, { state: ON }).reason, 'tag-not-present');
  assert.equal(sent.length, 0);
});

test('donation_page_view accompanies the page_view of /donate and /donate/<scheme> only', () => {
  assert.deepEqual(donationPageFromPath('/donate'), { scheme: null });
  assert.deepEqual(donationPageFromPath('/donate/vidya-danam'), { scheme: 'vidya-danam' });
  assert.deepEqual(donationPageFromPath('/donate/online'), { scheme: null });
  assert.equal(donationPageFromPath('/donations-report'), null);
  assert.equal(donationPageFromPath('/about-us'), null);
  assert.deepEqual(donationPageFromPath('/donate/Not A Slug'), { scheme: null });

  const win = fakeWindow('https://vyoma.org/donate/vidya-danam?amount=2500');
  const { sent, sink } = sinkFor();
  sendPageView(win, { state: ON, sink });
  sendPageView(win, { state: ON, sink });
  const donationViews = sent.filter((x) => x[1] === 'donation_page_view');
  assert.equal(donationViews.length, 1, 'no duplicate on a repeated effect');
  assert.deepEqual(donationViews[0], ['event', 'donation_page_view', { donation_scheme: 'vidya-danam' }]);
  win.location.href = 'https://vyoma.org/media/gallery';
  sendPageView(win, { state: ON, sink });
  assert.equal(sent.filter((x) => x[1] === 'donation_page_view').length, 1);
});

test('consent interface: a granted choice is stored, consent mode is updated and the pending page_view is sent; a denied choice sends nothing', () => {
  process.env.NEXT_PUBLIC_ANALYTICS_TRACKING = 'enabled';
  process.env.NEXT_PUBLIC_ANALYTICS_ENVIRONMENT = 'production';
  process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID = 'G-PRODAAA1';
  const store = memoryStore();
  const win = fakeWindow('https://vyoma.org/media');
  globalThis.window = { ...win, localStorage: store };

  const denied = sinkFor();
  assert.equal(applyConsentChoice(win, 'denied', { sink: denied.sink }), true);
  assert.deepEqual(denied.sent, [['consent', 'update', { ...CONSENT_MODE_DEFAULTS }]]);

  const granted = sinkFor();
  assert.equal(applyConsentChoice(win, 'granted', { sink: granted.sink }), true);
  assert.deepEqual(granted.sent[0], ['consent', 'update', { ...CONSENT_MODE_DEFAULTS, analytics_storage: 'granted' }]);
  assert.deepEqual(granted.sent.filter((x) => x[1] === 'page_view').map((x) => x[2].page_location), ['https://vyoma.org/media']);

  assert.equal(applyConsentChoice(win, 'maybe', { sink: granted.sink }), false, 'only granted or denied');
});

test('consent interface never throws, even when storage is blocked', () => {
  const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  assert.equal(applyConsentChoice(fakeWindow(), 'granted', { store: blocked, sink: () => {} }), false);
});
