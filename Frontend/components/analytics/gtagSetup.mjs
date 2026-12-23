// GA4 tag set-up, consent handling and page_view sending for the public
// website. Framework-free so it can be tested with node:test;
// AnalyticsTag.jsx, AnalyticsConsentBanner.jsx and
// AnalyticsPreferencesButton.jsx are thin React wrappers around it.
//
// BASIC CONSENT MODE. Nothing Google-related happens before the visitor has
// explicitly granted analytics consent: no Google tag script is rendered, no
// gtag() function or dataLayer is created, no gtag() call is made and no
// analytics request of any kind is sent. The tag may be placed only when
// BOTH hold:
//   - the environment gates pass (environmentState(): build-time switch,
//     valid environment for this host, production ID only on production
//     hosts, a separate test ID elsewhere, never localhost, never mock mode);
//   - the stored consent choice is 'granted' (lib/analyticsConsent.js).
// Order on the page, guaranteed by initialiseGtag() (which refuses unless
// consent is 'granted'):
//   1. gtag('consent', 'default', all denied)
//   2. gtag('consent', 'update', analytics_storage granted, ad_* denied)
//   3. gtag('js', ...) and gtag('config', id, { send_page_view: false })
// The measurement ID always comes from environmentState() (environment
// variables); none is written in source. page_view is sent manually with a
// sanitised page location, at most once per distinct location, and only when
// trackingState() allows events (environment gates + granted consent + tag
// present).
//
// Changing or withdrawing consent: openAnalyticsPreferences() asks the
// consent interface to reopen; applyConsentChoice() records the new choice.
// Granting during a visit notifies the loader, which places the tag once.
// Withdrawing records 'denied', updates Google consent mode to denied and
// sets Google's documented per-property opt-out flag if the tag is already
// loaded, removes the _ga / _ga_* cookies, and from then on no event or
// page_view is sent (trackEvent() and sendPageView() both require granted
// consent). A loaded script cannot be removed from a running page; the next
// page load (reload or full navigation) does not load the tag at all.

import { environmentState, isMeasurementId, sanitizePageLocation, trackEvent, trackingConfigFromEnv, trackingState } from '../../lib/analyticsTracking.js';
import { CONSENT_MODE_DEFAULTS, clearAnalyticsCookies, consentModeState, readAnalyticsConsent, recordAnalyticsConsent } from '../../lib/analyticsConsent.js';

export const GA4_SCRIPT_ID = 'vyoma-ga4-tag';
const INIT_FLAG = '__vyomaAnalyticsTagInitialised';

// Browser events used between the consent interface, the preferences
// control and the loader (all on window; none leaves the page).
export const ANALYTICS_CONSENT_CHANGE_EVENT = 'vyoma-analytics-consent-change';
export const ANALYTICS_PREFERENCES_EVENT = 'vyoma-analytics-open-preferences';

// Build-time switch only (cheap check before any hook runs): false means
// the tag components render nothing at all.
export function trackingRequested(config = trackingConfigFromEnv()) {
  return config.tracking === 'enabled';
}

// The consent interface is a separate, inactive switch: it renders only when
// NEXT_PUBLIC_ANALYTICS_CONSENT_UI is exactly 'enabled' (set nowhere).
export function consentInterfaceRequested(value = process.env.NEXT_PUBLIC_ANALYTICS_CONSENT_UI) {
  return value === 'enabled';
}

// Where the tag may be placed: the environment gates for this page's host.
export function tagPlacement(win, config) {
  const hostname = win?.location?.hostname || '';
  return environmentState({ ...(config ? { config } : {}), hostname });
}

// Whether the Google tag may be loaded now: environment gates AND a stored
// 'granted' choice. { load, reason, measurementId }
export function tagLoadDecision(win, { config, consent } = {}) {
  const placement = tagPlacement(win, config);
  if (!placement.enabled) return { load: false, reason: placement.reason, measurementId: null };
  const stored = consent === undefined ? readAnalyticsConsent() : consent;
  if (stored !== 'granted') return { load: false, reason: stored === 'denied' ? 'consent-denied' : 'consent-not-given', measurementId: null };
  return { load: true, reason: null, measurementId: placement.measurementId };
}

// Initialises the tag when tagLoadDecision() allows it and returns the
// measurement ID to load (also when the tag was already initialised for the
// same ID earlier in this page's life), or null. Called by the loader on
// mount and on every consent change.
export function activateTag(win, options = {}) {
  const decision = tagLoadDecision(win, options);
  if (!decision.load) return null;
  if (win[INIT_FLAG]) return win[INIT_FLAG] === decision.measurementId ? decision.measurementId : null;
  return initialiseGtag(win, decision.measurementId, { consent: 'granted' }) ? decision.measurementId : null;
}

export function ga4ScriptSrc(measurementId) {
  if (!isMeasurementId(measurementId)) return null;
  return `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
}

// Idempotent: true when it initialised now; false when already initialised
// (another mount, React strict-mode re-run, client navigation) or refused --
// an invalid ID, or consent that is not 'granted' (basic consent mode: no
// gtag() function, dataLayer or call exists before consent).
export function initialiseGtag(win, measurementId, { consent } = {}) {
  if (!win || win[INIT_FLAG] || !isMeasurementId(measurementId)) return false;
  const stored = consent === undefined ? readAnalyticsConsent() : consent;
  if (stored !== 'granted') return false;
  win.dataLayer = win.dataLayer || [];
  if (typeof win.gtag !== 'function') {
    // gtag.js reads the Arguments object itself, exactly as Google's snippet.
    win.gtag = function gtag() {
      // eslint-disable-next-line prefer-rest-params
      win.dataLayer.push(arguments);
    };
  }
  win[`ga-disable-${measurementId}`] = false;
  win.gtag('consent', 'default', { ...CONSENT_MODE_DEFAULTS });
  win.gtag('consent', 'update', consentModeState('granted'));
  win.gtag('js', new Date());
  win.gtag('config', measurementId, { send_page_view: false, page_location: sanitizePageLocation(win.location?.href) || undefined });
  win[INIT_FLAG] = measurementId;
  return true;
}

// --- page_view --------------------------------------------------------------------------------

let lastPageLocation = null;
export function resetPageViewMemoryForTests() {
  lastPageLocation = null;
}

// Donation funnel entry: /donate and /donate/<scheme>. Returns
// { scheme } (scheme null for the general page or the online-widget page)
// or null for every other path.
export function donationPageFromPath(pathname) {
  if (typeof pathname !== 'string') return null;
  const m = pathname.match(/^\/donate(?:\/([^/]+))?\/?$/);
  if (!m) return null;
  const segment = m[1] ? decodeSafe(m[1]) : null;
  return { scheme: segment && segment !== 'online' && /^[a-z0-9][a-z0-9-]{0,59}$/.test(segment) ? segment : null };
}
function decodeSafe(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return '';
  }
}

function referrerFor(win) {
  if (lastPageLocation) return lastPageLocation;
  // The document referrer may be another site: origin and path only, never
  // its query string.
  const ref = win?.document?.referrer;
  const clean = ref ? sanitizePageLocation(ref) : null;
  return clean ? clean.split('?')[0] : null;
}

// Sends one page_view for the current location. Returns { sent, reason }.
// Never throws.
export function sendPageView(win, { state, sink } = {}) {
  try {
    if (!win) return { sent: false, reason: 'no-window' };
    const send = sink || (typeof win.gtag === 'function' ? win.gtag : null);
    const current = state || trackingState({ hostname: win.location?.hostname || '', sink: send });
    if (!current.enabled) return { sent: false, reason: current.reason };
    const location = sanitizePageLocation(win.location?.href);
    if (!location) return { sent: false, reason: 'invalid-location' };
    if (location === lastPageLocation) return { sent: false, reason: 'duplicate' };
    if (typeof send !== 'function') return { sent: false, reason: 'tag-not-present' };
    const referrer = referrerFor(win);
    const params = { page_location: location, ...(referrer ? { page_referrer: referrer } : {}) };
    // Later events (including the tag's own enhanced-measurement events)
    // inherit the sanitised location instead of the raw address bar.
    send('set', params);
    send('event', 'page_view', params);
    lastPageLocation = location;
    const donation = donationPageFromPath(new URL(location).pathname);
    if (donation) trackEvent('donation_page_view', donation.scheme ? { donation_scheme: donation.scheme } : {}, { state: current, sink: send });
    return { sent: true, reason: null };
  } catch {
    return { sent: false, reason: 'error' };
  }
}

// --- consent ----------------------------------------------------------------------------------

function dispatch(win, type, detail) {
  try {
    if (!win || typeof win.dispatchEvent !== 'function') return false;
    const Ctor = typeof win.CustomEvent === 'function' ? win.CustomEvent : globalThis.CustomEvent;
    if (typeof Ctor !== 'function') return false;
    win.dispatchEvent(new Ctor(type, { detail }));
    return true;
  } catch {
    return false;
  }
}

// Asks the consent interface to reopen so the visitor can change or
// withdraw their choice. Does nothing unless the interface is mounted (it is
// mounted only when NEXT_PUBLIC_ANALYTICS_CONSENT_UI is 'enabled').
export function openAnalyticsPreferences(win = typeof window !== 'undefined' ? window : null) {
  return dispatch(win, ANALYTICS_PREFERENCES_EVENT);
}

// Records the visitor's choice from the approved interface and applies it.
// Never throws. Returns true when the choice was stored.
//   granted: if the tag is already on the page (a choice changed back during
//     the visit), lift the opt-out flag and update consent mode; otherwise
//     the change notification lets the loader place the tag now (once).
//     Then the current page_view is sent (de-duplicated).
//   denied: if the tag is on the page, update consent mode to denied and set
//     the per-property opt-out flag so the loaded script sends nothing more;
//     remove the _ga / _ga_* cookies. Events and page views stop because
//     they all require stored 'granted' consent.
export function applyConsentChoice(win, choice, { store, sink } = {}) {
  try {
    if (choice !== 'granted' && choice !== 'denied') return false;
    const stored = recordAnalyticsConsent(choice, store);
    const loadedId = win?.[INIT_FLAG] || null;
    const existing = sink || (typeof win?.gtag === 'function' ? win.gtag : null);

    if (choice === 'denied') {
      if (loadedId) win[`ga-disable-${loadedId}`] = true;
      if (typeof existing === 'function') existing('consent', 'update', consentModeState('denied'));
      clearAnalyticsCookies(win?.document, win?.location?.hostname || '');
      dispatch(win, ANALYTICS_CONSENT_CHANGE_EVENT, { choice });
      return stored;
    }

    if (loadedId) win[`ga-disable-${loadedId}`] = false;
    if (typeof existing === 'function') existing('consent', 'update', consentModeState('granted'));
    // The loader (AnalyticsTag.jsx) listens for this and places the tag if
    // it is not on the page yet.
    dispatch(win, ANALYTICS_CONSENT_CHANGE_EVENT, { choice });
    const send = sink || (typeof win?.gtag === 'function' ? win.gtag : null);
    if (typeof send === 'function') sendPageView(win, { sink: send });
    return stored;
  } catch {
    return false;
  }
}
