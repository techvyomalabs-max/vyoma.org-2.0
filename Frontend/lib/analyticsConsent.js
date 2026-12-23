// Consent state for website analytics.
//
// - Consent is never assumed: the state is 'unknown' until the visitor makes
//   a choice through the approved consent interface
//   (components/analytics/AnalyticsConsentBanner.jsx, itself behind
//   NEXT_PUBLIC_ANALYTICS_CONSENT_UI and pending management approval). Until
//   then analytics consent stays 'unknown' and nothing is loaded or sent.
// - Basic consent mode: the Google tag is not loaded at all, and no gtag()
//   call is made, unless the stored choice is 'granted'. When the tag is
//   loaded, the consent-mode defaults below (all 'denied') are still set
//   first and then updated to analytics_storage 'granted'; advertising
//   storage and signals always stay 'denied'.
// - The stored choice holds only 'granted' or 'denied' and a policy version;
//   a new policy version invalidates earlier choices (back to 'unknown').
// - Withdrawal removes the first-party Google Analytics cookies (_ga and
//   _ga_*) and nothing else; see clearAnalyticsCookies().

export const CONSENT_POLICY_VERSION = '1';
const STORAGE_KEY = 'vyoma-analytics-consent';

export const CONSENT_MODE_DEFAULTS = Object.freeze({
  analytics_storage: 'denied',
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
});

function storage(store) {
  if (store) return store;
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

// 'granted' | 'denied' | 'unknown'
export function readAnalyticsConsent(store) {
  const s = storage(store);
  if (!s) return 'unknown';
  try {
    const parsed = JSON.parse(s.getItem(STORAGE_KEY) || 'null');
    if (!parsed || parsed.version !== CONSENT_POLICY_VERSION) return 'unknown';
    return parsed.analytics === 'granted' || parsed.analytics === 'denied' ? parsed.analytics : 'unknown';
  } catch {
    return 'unknown';
  }
}

// Called only by an approved consent interface.
export function recordAnalyticsConsent(choice, store) {
  if (choice !== 'granted' && choice !== 'denied') throw new Error('Consent must be granted or denied.');
  const s = storage(store);
  if (!s) return false;
  s.setItem(STORAGE_KEY, JSON.stringify({ analytics: choice, version: CONSENT_POLICY_VERSION }));
  return true;
}

export function consentModeState(consent) {
  return { ...CONSENT_MODE_DEFAULTS, analytics_storage: consent === 'granted' ? 'granted' : 'denied' };
}

// --- Google Analytics cookies -------------------------------------------------------------

// Only the first-party Google Analytics cookies: _ga and _ga_<stream>. Every
// other cookie (sessions, preferences, _gid, _gat, _gac_*, ...) is left alone.
const GA_COOKIE_NAME = /^_ga(?:_[A-Za-z0-9-]+)?$/;
const IP_OR_LOCAL_HOST = /^(localhost|\d+\.\d+\.\d+\.\d+|\[?[0-9a-f:]*:[0-9a-f:]*\]?)$/i;

export function isAnalyticsCookieName(name) {
  return typeof name === 'string' && GA_COOKIE_NAME.test(name);
}

// Names of the Google Analytics cookies present in a document.cookie string.
export function analyticsCookieNames(cookieString) {
  if (typeof cookieString !== 'string' || !cookieString) return [];
  const names = cookieString.split(';').map((part) => part.split('=')[0].trim());
  return [...new Set(names.filter(isAnalyticsCookieName))];
}

// The current host and each parent domain above it, never a bare top-level
// domain: 'www.vyoma.org' -> ['www.vyoma.org', 'vyoma.org']. Empty for IP
// addresses and single-label hosts (cookies there are host-only).
export function cookieDomainsFor(hostname) {
  if (typeof hostname !== 'string' || !hostname || IP_OR_LOCAL_HOST.test(hostname)) return [];
  const labels = hostname.toLowerCase().replace(/\.$/, '').split('.');
  if (labels.length < 2) return [];
  const domains = [];
  for (let i = 0; i <= labels.length - 2; i += 1) domains.push(labels.slice(i).join('.'));
  return domains;
}

// Expires every _ga / _ga_* cookie for the current host (host-only cookie)
// and for the host and each parent domain (domain cookies, which is where
// the Google tag places them). Returns the cookie names removed. Never throws.
export function clearAnalyticsCookies(doc, hostname) {
  try {
    if (!doc) return [];
    const names = analyticsCookieNames(doc.cookie);
    const expire = 'Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/';
    for (const name of names) {
      doc.cookie = `${name}=; ${expire}`;
      for (const domain of cookieDomainsFor(hostname)) doc.cookie = `${name}=; ${expire}; Domain=.${domain}`;
    }
    return names;
  } catch {
    return [];
  }
}
