'use client';

import { useEffect, useState } from 'react';
import { consentInterfaceRequested, openAnalyticsPreferences, tagPlacement } from './gtagSetup.mjs';

// Footer control that reopens the analytics consent interface so a visitor
// can change or withdraw their choice. INACTIVE: renders nothing unless
// NEXT_PUBLIC_ANALYTICS_CONSENT_UI is exactly 'enabled' (set nowhere) AND the
// tracking environment gates pass on this host -- the same conditions under
// which AnalyticsConsentBanner.jsx is active.
//
// PENDING MANAGEMENT APPROVAL: the label is neutral placeholder text.
const PLACEHOLDER_LABEL = 'Analytics preferences';

export function AnalyticsPreferencesButton() {
  if (!consentInterfaceRequested()) return null;
  return <AnalyticsPreferencesButtonActive />;
}

function AnalyticsPreferencesButtonActive() {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    setAvailable(tagPlacement(window).enabled);
  }, []);

  if (!available) return null;
  return (
    <button
      type="button"
      onClick={() => openAnalyticsPreferences(window)}
      aria-haspopup="dialog"
      className="cursor-pointer font-sans text-xs font-medium text-white/80 underline hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
    >
      {PLACEHOLDER_LABEL}
    </button>
  );
}
