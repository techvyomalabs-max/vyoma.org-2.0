import { ACTIVATED_PENDING_EVENTS, EVENT_SCHEMAS, PARAM_RULES, SENDABLE_STATUSES } from './analyticsEvents.js';
import { readAnalyticsConsent } from './analyticsConsent.js';

// Website event tracking layer -- built, DISABLED by default, and inert.
//
// It sends an event only when ALL of these hold:
//   1. NEXT_PUBLIC_ANALYTICS_TRACKING is exactly 'enabled' (not set anywhere);
//   2. the environment is valid: 'production' on an approved production host
//      with the production measurement ID, or 'test' on a non-production host
//      with a SEPARATE test-property measurement ID; never localhost, never
//      mock-data mode;
//   3. the visitor has granted analytics consent through an approved consent
//      interface (components/analytics/AnalyticsConsentBanner.jsx, itself
//      behind NEXT_PUBLIC_ANALYTICS_CONSENT_UI and pending approval, so
//      consent stays 'unknown');
//   4. a GA4 tag (window.gtag) is already on the page. This layer never loads
//      a Google script and makes no network request of its own; the tag is
//      placed only by components/analytics/AnalyticsTag.jsx, which applies
//      the same environment gates (environmentState below) and, in basic
//      consent mode, places it only after consent has been granted.
// Withdrawing consent stores 'denied', so every later event is refused here.
// Events with status 'pending-confirmation' are additionally refused until
// listed in ACTIVATED_PENDING_EVENTS (lib/analyticsEvents.js; empty).
// Report activation (server ANALYTICS_LIVE) is separate from this.
//
// Every event is validated against lib/analyticsEvents.js; parameters outside
// the allowlist, values failing their rule, and anything that looks like
// personal or payment data cause the event to be dropped. Successful form and
// donation events have dedicated helpers that require the server's
// confirmation, and duplicates (callbacks, retries, reloads) are ignored.

export const PRODUCTION_HOSTS = Object.freeze(['vyoma.org', 'www.vyoma.org']);
const MEASUREMENT_ID = /^G-[A-Z0-9]{4,15}$/;
const LOCAL_HOST = /^(localhost|127\.\d+\.\d+\.\d+|\[?::1\]?|0\.0\.0\.0)$/i;

// Next.js inlines NEXT_PUBLIC_* values into the browser bundle only where
// they are written literally as process.env.NAME; reading them through a
// variable that holds process.env gives undefined in the browser. Each value
// is therefore referenced literally here.
function buildTimeEnv() {
  return {
    NEXT_PUBLIC_ANALYTICS_TRACKING: process.env.NEXT_PUBLIC_ANALYTICS_TRACKING,
    NEXT_PUBLIC_ANALYTICS_ENVIRONMENT: process.env.NEXT_PUBLIC_ANALYTICS_ENVIRONMENT,
    NEXT_PUBLIC_GA4_MEASUREMENT_ID: process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID,
    NEXT_PUBLIC_GA4_TEST_MEASUREMENT_ID: process.env.NEXT_PUBLIC_GA4_TEST_MEASUREMENT_ID,
    NEXT_PUBLIC_USE_MOCK_DATA: process.env.NEXT_PUBLIC_USE_MOCK_DATA,
  };
}

export function trackingConfigFromEnv(env = buildTimeEnv()) {
  return {
    tracking: env.NEXT_PUBLIC_ANALYTICS_TRACKING,
    environment: env.NEXT_PUBLIC_ANALYTICS_ENVIRONMENT,
    productionId: env.NEXT_PUBLIC_GA4_MEASUREMENT_ID,
    testId: env.NEXT_PUBLIC_GA4_TEST_MEASUREMENT_ID,
    mockData: env.NEXT_PUBLIC_USE_MOCK_DATA === 'true',
  };
}

export function isMeasurementId(value) {
  return typeof value === 'string' && MEASUREMENT_ID.test(value);
}

function currentHostname() {
  return typeof window !== 'undefined' ? window.location.hostname : '';
}

// { enabled, reason, measurementId }
export function trackingState({ config = trackingConfigFromEnv(), hostname = currentHostname(), consent = readAnalyticsConsent(), sink = defaultSink() } = {}) {
  const env = environmentState({ config, hostname });
  if (!env.enabled) return env;
  if (consent !== 'granted') return { enabled: false, reason: 'no-consent', measurementId: null };
  if (typeof sink !== 'function') return { enabled: false, reason: 'tag-not-present', measurementId: null };
  return env;
}

// Environment gates only -- the switch, mock mode, host, property separation
// and measurement ID -- without consent or tag presence. A precondition for
// placing the GA4 tag on the page; in basic consent mode the tag is placed
// only when, in addition, the visitor has granted consent
// (components/analytics/gtagSetup.mjs tagLoadDecision), and events still
// need trackingState(). { enabled, reason, measurementId }
export function environmentState({ config = trackingConfigFromEnv(), hostname = currentHostname() } = {}) {
  const off = (reason) => ({ enabled: false, reason, measurementId: null });
  if (config.tracking !== 'enabled') return off('tracking-disabled');
  if (config.mockData) return off('mock-data-mode');
  if (!hostname || LOCAL_HOST.test(hostname)) return off('local-environment');
  let measurementId;
  if (config.environment === 'production') {
    if (!PRODUCTION_HOSTS.includes(hostname)) return off('not-a-production-host');
    measurementId = config.productionId;
  } else if (config.environment === 'test') {
    if (PRODUCTION_HOSTS.includes(hostname)) return off('test-configuration-on-production-host');
    if (!config.testId || config.testId === config.productionId) return off('test-property-required');
    measurementId = config.testId;
  } else {
    return off('environment-not-set');
  }
  if (!isMeasurementId(measurementId)) return off('invalid-measurement-id');
  return { enabled: true, reason: null, measurementId };
}

function defaultSink() {
  if (typeof window === 'undefined' || typeof window.gtag !== 'function') return null;
  return (...args) => window.gtag(...args);
}

// --- Personal-data screening --------------------------------------------------------------

const PERSONAL_DATA = [
  /[^\s@]+@[^\s@]+\.[^\s@]+/, // email address
  /\+?\d[\d\s().-]{8,}\d/, // phone number
  /\b[A-Z]{5}\d{4}[A-Z]\b/i, // PAN
  /[A-Z]{2,}\/\d{4}-\d{2}\/\d{3,}/i, // receipt number
  /\b(pay|order|rcpt|cust|plan|sub)_[A-Za-z0-9]{6,}/, // payment gateway identifiers
  /\d{6,}/, // long numbers (accounts, cards, identifiers)
];
export function looksPersonal(value) {
  return typeof value === 'string' && PERSONAL_DATA.some((re) => re.test(value));
}

// Page location for the GA4 tag: origin and path only, plus UTM parameters;
// on the search page the search term is kept only if it carries no personal
// data. Fragments and every other query parameter are removed.
export function sanitizePageLocation(href) {
  let url;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  const clean = new URL(`${url.origin}${url.pathname}`);
  for (const [k, v] of url.searchParams) {
    if (/^utm_(source|medium|campaign|term|content)$/.test(k) && v.length <= 100 && !looksPersonal(v)) clean.searchParams.set(k, v);
  }
  if (url.pathname === '/search') {
    const q = url.searchParams.get('q');
    if (q && q.length <= 100 && !looksPersonal(q)) clean.searchParams.set('q', q);
  }
  return looksPersonal(clean.pathname) ? `${url.origin}/` : clean.toString();
}

// --- Validation and de-duplication ------------------------------------------------------------

// { ok, params?, reason? }
export function validateEvent(name, params = {}) {
  const schema = Object.prototype.hasOwnProperty.call(EVENT_SCHEMAS, name) ? EVENT_SCHEMAS[name] : null;
  if (!schema) return { ok: false, reason: 'unknown-event' };
  if (!SENDABLE_STATUSES.includes(schema.status)) return { ok: false, reason: `not-sent-by-this-layer:${schema.status}` };
  if (schema.status === 'pending-confirmation' && !ACTIVATED_PENDING_EVENTS.includes(name)) return { ok: false, reason: 'pending-approval' };
  const out = {};
  for (const [key, value] of Object.entries(params || {})) {
    if (value === undefined || value === null || value === '') continue;
    if (!schema.params.includes(key)) return { ok: false, reason: `parameter-not-allowed:${key}` };
    if (looksPersonal(String(value))) return { ok: false, reason: `personal-data:${key}` };
    if (!PARAM_RULES[key](value)) return { ok: false, reason: `invalid-value:${key}` };
    out[key] = value;
  }
  return { ok: true, params: out };
}

// FNV-1a: local de-duplication keys are stored hashed, never raw.
export function hashKey(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

const memorySeen = new Set();
function browserStore(kind) {
  try {
    return typeof window !== 'undefined' ? window[kind] : null;
  } catch {
    return null;
  }
}
// true the first time a key is claimed; false for any repeat (same page,
// another tab for persistent keys, or after a reload).
export function claimOnce(key, { persistent = false, store = browserStore(persistent ? 'localStorage' : 'sessionStorage') } = {}) {
  const hashed = `vyoma-analytics-sent:${hashKey(key)}`;
  if (memorySeen.has(hashed)) return false;
  try {
    if (store?.getItem(hashed)) {
      memorySeen.add(hashed);
      return false;
    }
    store?.setItem(hashed, '1');
  } catch {
    /* storage unavailable: in-memory de-duplication still applies */
  }
  memorySeen.add(hashed);
  return true;
}
export function resetTrackingMemoryForTests() {
  memorySeen.clear();
}

// --- Sending ---------------------------------------------------------------------------------

// Returns { sent, reason }. Never throws.
export function trackEvent(name, params = {}, { dedupeKey, persistentDedupe = false, state, sink, store } = {}) {
  try {
    const current = state || trackingState({ ...(sink ? { sink } : {}) });
    if (!current.enabled) return { sent: false, reason: current.reason };
    const checked = validateEvent(name, params);
    if (!checked.ok) return { sent: false, reason: checked.reason };
    if (dedupeKey && !claimOnce(`${name}:${dedupeKey}`, { persistent: persistentDedupe, ...(store ? { store } : {}) })) return { sent: false, reason: 'duplicate' };
    const send = sink || defaultSink();
    if (typeof send !== 'function') return { sent: false, reason: 'tag-not-present' };
    send('event', name, checked.params);
    return { sent: true, reason: null };
  } catch {
    return { sent: false, reason: 'error' };
  }
}

const FORM_EVENTS = Object.freeze({ contact: 'contact_form_submit', volunteer: 'volunteer_apply', internship: 'internship_apply', job: 'job_apply', newsletter: 'newsletter_subscribe', event: 'event_register' });

// Successful form submission: call ONLY after the awaited server request
// resolved. `serverResult` is the resolved response; an absent result or one
// reporting failure sends nothing. Form contents are never sent.
export function trackFormSuccess(kind, serverResult, { enquiryCategory, submissionKey, ...options } = {}) {
  const name = FORM_EVENTS[kind];
  if (!name) return { sent: false, reason: 'unknown-form' };
  if (!serverResult || serverResult.success === false || serverResult.error) return { sent: false, reason: 'not-confirmed-by-server' };
  const params = { form_type: kind, ...(kind === 'contact' && enquiryCategory ? { enquiry_category: enquiryCategory } : {}) };
  return trackEvent(name, params, { dedupeKey: submissionKey || null, ...options });
}

const VERIFIED_PAYMENT_STATUSES = Object.freeze(['paid_verified', 'receipt_sent']);

// Successful donation: ONLY with the server's verification result
// (POST /donations/verify) reporting a verified payment. A button click,
// payment initiation or the payment window's own callback never qualifies.
// At most one event per donation, across callbacks, retries, reloads and
// tabs. The donation key is used only locally (hashed) and never sent.
export function trackVerifiedDonation(verifyResult, { donationKey, donationScheme, currency, ...options } = {}) {
  if (!verifyResult || !VERIFIED_PAYMENT_STATUSES.includes(verifyResult.status)) return { sent: false, reason: 'payment-not-verified' };
  if (!donationKey) return { sent: false, reason: 'missing-donation-key' };
  return trackEvent('donation_success', { donation_scheme: donationScheme, currency }, { dedupeKey: String(donationKey), persistentDedupe: true, ...options });
}
