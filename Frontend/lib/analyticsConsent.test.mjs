// Consent storage and Google Analytics cookie removal. Plain objects stand in
// for localStorage and document; nothing is loaded or sent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CONSENT_POLICY_VERSION, analyticsCookieNames, clearAnalyticsCookies, cookieDomainsFor, isAnalyticsCookieName,
  readAnalyticsConsent, recordAnalyticsConsent,
} from './analyticsConsent.js';

const memoryStore = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};

test('consent is unknown until recorded, persists, and resets on a policy-version change or a corrupt value', () => {
  const store = memoryStore();
  assert.equal(readAnalyticsConsent(store), 'unknown');
  recordAnalyticsConsent('granted', store);
  assert.equal(readAnalyticsConsent(store), 'granted');
  recordAnalyticsConsent('denied', store);
  assert.equal(readAnalyticsConsent(store), 'denied', 'withdrawal overwrites the earlier grant');
  store.setItem('vyoma-analytics-consent', JSON.stringify({ analytics: 'granted', version: `${CONSENT_POLICY_VERSION}-old` }));
  assert.equal(readAnalyticsConsent(store), 'unknown');
  store.setItem('vyoma-analytics-consent', '{not json');
  assert.equal(readAnalyticsConsent(store), 'unknown');
  assert.throws(() => recordAnalyticsConsent('yes', store));
});

test('only _ga and _ga_* are Google Analytics cookies for removal', () => {
  for (const name of ['_ga', '_ga_ABC123XYZ', '_ga_G-1']) assert.equal(isAnalyticsCookieName(name), true, name);
  for (const name of ['_gid', '_gat', '_gac_G_X', 'ga', 'ga_x', 'my_ga', '__ga', '_ga_', '_gax', 'session', '', undefined]) {
    assert.equal(isAnalyticsCookieName(name), false, String(name));
  }
  assert.deepEqual(analyticsCookieNames('session=1; _ga=GA1.1.1; _gid=2; _ga_ABC=GS1; _ga=dup'), ['_ga', '_ga_ABC']);
  assert.deepEqual(analyticsCookieNames(''), []);
  assert.deepEqual(analyticsCookieNames(undefined), []);
});

test('cookie domains: the host and each parent domain, never a top-level domain, none for IP or single-label hosts', () => {
  assert.deepEqual(cookieDomainsFor('www.vyoma.org'), ['www.vyoma.org', 'vyoma.org']);
  assert.deepEqual(cookieDomainsFor('vyoma.org'), ['vyoma.org']);
  assert.deepEqual(cookieDomainsFor('a.staging.example.org'), ['a.staging.example.org', 'staging.example.org', 'example.org']);
  for (const host of ['localhost', '127.0.0.1', '[::1]', '::1', 'intranet', '', undefined]) assert.deepEqual(cookieDomainsFor(host), [], String(host));
});

test('clearAnalyticsCookies expires only the _ga cookies, host-only and per domain, and never throws', () => {
  const writes = [];
  const doc = {
    get cookie() {
      return 'session=1; _ga=GA1.1.1; theme=dark; _ga_ABC=GS1';
    },
    set cookie(v) {
      writes.push(v);
    },
  };
  assert.deepEqual(clearAnalyticsCookies(doc, 'www.vyoma.org'), ['_ga', '_ga_ABC']);
  const expire = 'Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/';
  assert.deepEqual(writes, [
    `_ga=; ${expire}`, `_ga=; ${expire}; Domain=.www.vyoma.org`, `_ga=; ${expire}; Domain=.vyoma.org`,
    `_ga_ABC=; ${expire}`, `_ga_ABC=; ${expire}; Domain=.www.vyoma.org`, `_ga_ABC=; ${expire}; Domain=.vyoma.org`,
  ]);
  assert.deepEqual(clearAnalyticsCookies(null, 'vyoma.org'), []);
  const throwing = { get cookie() { throw new Error('blocked'); } };
  assert.deepEqual(clearAnalyticsCookies(throwing, 'vyoma.org'), []);
});
