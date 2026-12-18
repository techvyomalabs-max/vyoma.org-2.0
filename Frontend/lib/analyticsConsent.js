// Consent state for website analytics (technical foundation only).
//
// - Consent is never assumed: the state is 'unknown' until the visitor makes
//   a choice through an APPROVED consent interface. No banner exists or is
//   added here; until one is approved, analytics consent stays 'unknown' and
//   the tracking layer sends nothing.
// - Google consent mode defaults are all 'denied'.
// - The stored choice holds only 'granted' or 'denied' and a policy version;
//   a new policy version invalidates earlier choices.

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
