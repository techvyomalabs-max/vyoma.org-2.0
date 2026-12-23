// Basic consent mode, end to end, without a browser: the "window" is an
// EventTarget with a memory localStorage and a cookie-jar document, the
// loader is simulated exactly as AnalyticsTag.jsx wires it (activateTag on
// mount and on every consent change, then sendPageView), and fetch /
// createElement are recorders that must never be called. No Google script is
// loaded and no network request is made.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  ANALYTICS_CONSENT_CHANGE_EVENT, ANALYTICS_PREFERENCES_EVENT, activateTag, applyConsentChoice, consentInterfaceRequested,
  openAnalyticsPreferences, resetPageViewMemoryForTests, sendPageView, tagLoadDecision,
} from './gtagSetup.mjs';
import { resetTrackingMemoryForTests, trackEvent, trackVerifiedDonation, trackingState } from '../../lib/analyticsTracking.js';
import { CONSENT_MODE_DEFAULTS, CONSENT_POLICY_VERSION, readAnalyticsConsent } from '../../lib/analyticsConsent.js';

const PROD = { tracking: 'enabled', environment: 'production', productionId: 'G-PRODAAA1', testId: 'G-TESTBBB2', mockData: false };
const TEST = { ...PROD, environment: 'test' };
const ENV_KEYS = ['NEXT_PUBLIC_ANALYTICS_TRACKING', 'NEXT_PUBLIC_ANALYTICS_ENVIRONMENT', 'NEXT_PUBLIC_GA4_MEASUREMENT_ID', 'NEXT_PUBLIC_GA4_TEST_MEASUREMENT_ID', 'NEXT_PUBLIC_USE_MOCK_DATA', 'NEXT_PUBLIC_ANALYTICS_CONSENT_UI'];
const STORAGE_KEY = 'vyoma-analytics-consent';

const memoryStore = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

// Cookie jar that understands enough of document.cookie for these tests:
// reading returns "name=value; ..."; writing records the raw string and a
// Max-Age=0 write removes the cookie.
function cookieDocument(initial) {
  const jar = new Map(Object.entries(initial));
  const writes = [];
  const created = [];
  return {
    writes,
    created,
    jar,
    referrer: '',
    get cookie() {
      return [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    },
    set cookie(value) {
      writes.push(value);
      const name = value.split('=')[0].trim();
      if (/Max-Age=0/i.test(value)) jar.delete(name);
      else jar.set(name, value.split(';')[0].split('=').slice(1).join('='));
    },
    createElement(tag) {
      created.push(tag);
      return {};
    },
  };
}

function browserWindow(href = 'https://vyoma.org/media', { store = memoryStore(), cookies = {} } = {}) {
  const url = new URL(href);
  const win = new EventTarget();
  win.location = { href, hostname: url.hostname };
  win.localStorage = store;
  win.sessionStorage = memoryStore();
  win.document = cookieDocument(cookies);
  win.CustomEvent = CustomEvent;
  return win;
}

// Mirrors AnalyticsTag.jsx: activate on mount and on consent change; once an
// ID is known, the page_view effect runs. Records which IDs it would render.
function mountLoader(win) {
  const rendered = [];
  let measurementId = null;
  const activate = () => {
    const id = activateTag(win);
    if (id && id !== measurementId) {
      measurementId = id;
      rendered.push(id);
      sendPageView(win);
    }
  };
  activate();
  win.addEventListener(ANALYTICS_CONSENT_CHANGE_EVENT, activate);
  return {
    rendered,
    navigate(href) {
      win.location.href = href;
      if (measurementId) sendPageView(win);
    },
  };
}

const calls = (win) => (win.dataLayer || []).map((a) => Array.from(a));
const pageViews = (win) => calls(win).filter((c) => c[0] === 'event' && c[1] === 'page_view');

let fetchCalls;
const savedEnv = {};
const savedFetch = globalThis.fetch;
beforeEach(() => {
  resetPageViewMemoryForTests();
  resetTrackingMemoryForTests();
  for (const k of ENV_KEYS) {
    savedEnv[k] = process.env[k];
    delete process.env[k];
  }
  process.env.NEXT_PUBLIC_ANALYTICS_TRACKING = 'enabled';
  process.env.NEXT_PUBLIC_ANALYTICS_ENVIRONMENT = 'production';
  process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID = 'G-PRODAAA1';
  fetchCalls = [];
  globalThis.fetch = (...args) => {
    fetchCalls.push(args);
    throw new Error('network is not allowed in tests');
  };
});
afterEach(() => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
  globalThis.fetch = savedFetch;
  delete globalThis.window;
  assert.equal(fetchCalls.length, 0, 'no network request');
});

test('before consent: no tag, no gtag function, no dataLayer, no call, no script element and no request -- even with every environment gate passing', () => {
  for (const stored of [null, 'denied']) {
    resetPageViewMemoryForTests();
    const win = browserWindow();
    if (stored) win.localStorage.setItem(STORAGE_KEY, JSON.stringify({ analytics: stored, version: CONSENT_POLICY_VERSION }));
    globalThis.window = win;
    assert.equal(tagLoadDecision(win).load, false);
    assert.equal(tagLoadDecision(win).reason, stored ? 'consent-denied' : 'consent-not-given');
    const loader = mountLoader(win);
    loader.navigate('https://vyoma.org/donate/vidya-danam');
    assert.deepEqual(loader.rendered, [], 'the loader renders no script');
    assert.equal(win.gtag, undefined);
    assert.equal(win.dataLayer, undefined);
    assert.deepEqual(win.document.created, []);
    assert.equal(trackEvent('donation_page_view', {}).reason, 'no-consent');
    assert.equal(trackingState().reason, 'no-consent');
    assert.equal(sendPageView(win).reason, 'no-consent');
    delete globalThis.window;
  }
});

test('granting during the visit places the tag once, in the required order, and sends exactly one page_view', () => {
  const win = browserWindow('https://vyoma.org/media?email=a%40b.org');
  globalThis.window = win;
  const loader = mountLoader(win);
  assert.deepEqual(loader.rendered, []);

  assert.equal(applyConsentChoice(win, 'granted'), true);
  assert.equal(readAnalyticsConsent(), 'granted');
  assert.deepEqual(loader.rendered, ['G-PRODAAA1'], 'script rendered once');
  const c = calls(win);
  assert.deepEqual(c[0], ['consent', 'default', { ...CONSENT_MODE_DEFAULTS }]);
  assert.deepEqual(c[1], ['consent', 'update', { ...CONSENT_MODE_DEFAULTS, analytics_storage: 'granted' }]);
  assert.equal(c[2][0], 'js');
  assert.deepEqual(c[3], ['config', 'G-PRODAAA1', { send_page_view: false, page_location: 'https://vyoma.org/media' }]);
  assert.equal(c.filter((x) => x[1] === 'update').length, 1, 'one consent update only');
  assert.equal(pageViews(win).length, 1, 'exactly one page_view');
  assert.equal(pageViews(win)[0][2].page_location, 'https://vyoma.org/media');

  // Clicking Accept again, re-mount, strict-mode re-run: nothing doubles.
  applyConsentChoice(win, 'granted');
  win.dispatchEvent(new CustomEvent(ANALYTICS_CONSENT_CHANGE_EVENT));
  assert.equal(activateTag(win), 'G-PRODAAA1');
  assert.equal(calls(win).filter((x) => x[0] === 'config').length, 1, 'initialised once');
  assert.equal(pageViews(win).length, 1, 'page_view not repeated');
  assert.deepEqual(loader.rendered, ['G-PRODAAA1']);

  loader.navigate('https://vyoma.org/about-us');
  assert.equal(pageViews(win).length, 2, 'navigation after consent is counted');
  assert.deepEqual(win.document.created, [], 'no script element created by this code; next/script places the single tag');
});

test('consent persists across a reload; a policy-version change resets it to unknown and nothing loads', () => {
  const store = memoryStore();
  const first = browserWindow('https://vyoma.org/', { store });
  globalThis.window = first;
  mountLoader(first);
  applyConsentChoice(first, 'granted');

  // Reload: a fresh window (and module page memory) with the same storage.
  resetPageViewMemoryForTests();
  const second = browserWindow('https://vyoma.org/', { store });
  globalThis.window = second;
  const loader = mountLoader(second);
  assert.deepEqual(loader.rendered, ['G-PRODAAA1'], 'the stored choice is honoured on load');
  assert.equal(pageViews(second).length, 1);

  // Stored denied: nothing on reload.
  store.setItem(STORAGE_KEY, JSON.stringify({ analytics: 'denied', version: CONSENT_POLICY_VERSION }));
  const third = browserWindow('https://vyoma.org/', { store });
  globalThis.window = third;
  assert.deepEqual(mountLoader(third).rendered, []);
  assert.equal(third.gtag, undefined);

  // A choice made under another policy version no longer counts.
  store.setItem(STORAGE_KEY, JSON.stringify({ analytics: 'granted', version: `${CONSENT_POLICY_VERSION}-previous` }));
  const fourth = browserWindow('https://vyoma.org/', { store });
  globalThis.window = fourth;
  assert.equal(readAnalyticsConsent(), 'unknown');
  assert.deepEqual(mountLoader(fourth).rendered, []);
  assert.equal(fourth.gtag, undefined);
});

test('withdrawal: stores denied, updates consent mode, opts the loaded tag out, removes only _ga/_ga_* cookies and blocks every further event', () => {
  const others = { session_id: 's1', csrf: 'c1', _gid: 'GA1.2.3', _gat: '1', _gac_G_X: 'x', my_ga: 'm', ga_x: 'g', 'vyoma-pref': 'p' };
  const win = browserWindow('https://www.vyoma.org/media', { cookies: { _ga: 'GA1.1.123', _ga_ABC123XYZ: 'GS1.1.1', ...others } });
  globalThis.window = win;
  const loader = mountLoader(win);
  applyConsentChoice(win, 'granted');
  const before = calls(win).length;

  assert.equal(applyConsentChoice(win, 'denied'), true);
  assert.equal(readAnalyticsConsent(), 'denied');
  const after = calls(win).slice(before);
  assert.deepEqual(after, [['consent', 'update', { ...CONSENT_MODE_DEFAULTS }]], 'exactly one consent update to denied, nothing else');
  assert.equal(win['ga-disable-G-PRODAAA1'], true, "Google's per-property opt-out flag is set");

  // Cookies: only _ga and _ga_*, host-only plus every parent domain.
  const written = win.document.writes.map((w) => w.split('=')[0]);
  assert.deepEqual([...new Set(written)].sort(), ['_ga', '_ga_ABC123XYZ']);
  for (const name of ['_ga', '_ga_ABC123XYZ']) {
    const mine = win.document.writes.filter((w) => w.startsWith(`${name}=`));
    assert.equal(mine.length, 3);
    assert.ok(mine.every((w) => /Max-Age=0/.test(w) && /Path=\//.test(w)));
    assert.ok(mine.some((w) => !/Domain=/.test(w)), 'host-only cookie');
    assert.ok(mine.some((w) => /Domain=\.www\.vyoma\.org$/.test(w)));
    assert.ok(mine.some((w) => /Domain=\.vyoma\.org$/.test(w)));
    assert.ok(!mine.some((w) => /Domain=\.org$/.test(w)), 'never a top-level domain');
  }
  assert.deepEqual(Object.fromEntries(win.document.jar), others, 'every other cookie untouched');

  // Nothing more is sent.
  const frozen = calls(win).length;
  loader.navigate('https://www.vyoma.org/donate/vidya-danam');
  assert.equal(sendPageView(win).reason, 'no-consent');
  assert.equal(trackEvent('donation_page_view', {}).reason, 'no-consent');
  assert.equal(trackVerifiedDonation({ status: 'paid_verified' }, { donationKey: 'd-1', donationScheme: 'vidya-danam', currency: 'INR' }).reason, 'no-consent');
  assert.equal(calls(win).length, frozen, 'no event, page_view or command after withdrawal');

  // Changing back during the visit: opt-out lifted, consent updated, no second tag.
  applyConsentChoice(win, 'granted');
  assert.equal(win['ga-disable-G-PRODAAA1'], false);
  assert.deepEqual(calls(win)[frozen], ['consent', 'update', { ...CONSENT_MODE_DEFAULTS, analytics_storage: 'granted' }]);
  assert.equal(calls(win).filter((x) => x[0] === 'config').length, 1);
  assert.deepEqual(loader.rendered, ['G-PRODAAA1']);
});

test('declining before the tag was ever loaded records denied and makes no Google call at all', () => {
  const win = browserWindow('https://vyoma.org/', { cookies: { session_id: 's1' } });
  globalThis.window = win;
  const loader = mountLoader(win);
  assert.equal(applyConsentChoice(win, 'denied'), true);
  assert.equal(readAnalyticsConsent(), 'denied');
  assert.equal(win.gtag, undefined);
  assert.equal(win.dataLayer, undefined);
  assert.deepEqual(loader.rendered, []);
  assert.deepEqual(win.document.writes, [], 'no cookie written when there is no _ga cookie');
});

test('environment isolation still blocks everything even with granted consent', () => {
  const cases = [
    [PROD, 'http://localhost:3000/', 'local-environment'],
    [TEST, 'http://127.0.0.1:3000/', 'local-environment'],
    [{ ...PROD, mockData: true }, 'https://vyoma.org/', 'mock-data-mode'],
    [PROD, 'https://staging.example.org/', 'not-a-production-host'],
    [{ ...TEST, testId: PROD.productionId }, 'https://staging.example.org/', 'test-property-required'],
    [TEST, 'https://vyoma.org/', 'test-configuration-on-production-host'],
    [{ ...PROD, tracking: undefined }, 'https://vyoma.org/', 'tracking-disabled'],
  ];
  for (const [config, href, reason] of cases) {
    const win = browserWindow(href);
    assert.deepEqual(tagLoadDecision(win, { config, consent: 'granted' }), { load: false, reason, measurementId: null }, href);
    assert.equal(activateTag(win, { config, consent: 'granted' }), null);
    assert.equal(win.gtag, undefined);
    assert.equal(win.dataLayer, undefined);
  }
  const staging = browserWindow('https://staging.example.org/');
  assert.equal(activateTag(staging, { config: TEST, consent: 'granted' }), 'G-TESTBBB2', 'the separate test property on a test host');
});

test('duplicate prevention still holds: page_view per location, and donation_success once per donation across withdrawal and re-grant', () => {
  const win = browserWindow('https://vyoma.org/donate');
  globalThis.window = win;
  mountLoader(win);
  applyConsentChoice(win, 'granted');
  assert.equal(sendPageView(win).reason, 'duplicate');
  assert.equal(pageViews(win).length, 1);

  const donation = () => trackVerifiedDonation({ status: 'paid_verified' }, { donationKey: 'donation-42', donationScheme: 'vidya-danam', currency: 'INR' });
  assert.equal(donation().sent, true);
  assert.equal(donation().reason, 'duplicate');
  applyConsentChoice(win, 'denied');
  applyConsentChoice(win, 'granted');
  assert.equal(donation().reason, 'duplicate', 'a consent change does not reset de-duplication');
  assert.equal(calls(win).filter((x) => x[1] === 'donation_success').length, 1);
});

test('the consent interface and preferences control are off by default; opening preferences only dispatches an in-page event', () => {
  assert.equal(consentInterfaceRequested(), false);
  process.env.NEXT_PUBLIC_ANALYTICS_CONSENT_UI = 'true';
  assert.equal(consentInterfaceRequested(), false, 'only the exact value enabled');
  const win = browserWindow();
  const opened = [];
  win.addEventListener(ANALYTICS_PREFERENCES_EVENT, (e) => opened.push(e.type));
  assert.equal(openAnalyticsPreferences(win), true);
  assert.deepEqual(opened, [ANALYTICS_PREFERENCES_EVENT]);
  assert.equal(openAnalyticsPreferences({}), false, 'no event support: nothing happens');
  assert.equal(openAnalyticsPreferences(null), false);
  assert.equal(win.gtag, undefined);
  assert.equal(readAnalyticsConsent(win.localStorage), 'unknown', 'opening preferences changes nothing');
});
