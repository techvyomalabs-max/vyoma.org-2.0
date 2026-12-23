'use client';

import { useEffect, useRef, useState } from 'react';
import { readAnalyticsConsent } from '@/lib/analyticsConsent';
import { ANALYTICS_PREFERENCES_EVENT, applyConsentChoice, consentInterfaceRequested, tagPlacement } from './gtagSetup.mjs';

// Analytics consent interface. INACTIVE: renders nothing unless
// NEXT_PUBLIC_ANALYTICS_CONSENT_UI is exactly 'enabled' (set nowhere) AND the
// tracking environment gates pass on this host (see AnalyticsTag.jsx). When
// active it opens by itself only while no choice is stored for the current
// consent policy version, and reopens whenever the visitor asks to change or
// withdraw their choice (openAnalyticsPreferences(), e.g. from the footer's
// AnalyticsPreferencesButton).
//
// Accept and Decline have equal prominence (same style, same size). The
// panel is a non-modal dialog: it never traps focus or blocks the page. When
// reopened by the visitor, focus moves to the panel and returns to the
// control that opened it; Escape closes it without changing the choice.
//
// PENDING MANAGEMENT APPROVAL: all visible wording below is neutral
// placeholder text. The approved text (and a privacy-policy link, if
// required) must replace it before NEXT_PUBLIC_ANALYTICS_CONSENT_UI is
// enabled anywhere.
const PLACEHOLDER_TITLE = 'Analytics preferences';
const PLACEHOLDER_TEXT = 'We would like to use analytics cookies to understand how visitors use this website. You can accept or decline, and change your choice at any time.';
const PLACEHOLDER_CURRENT = { granted: 'Your current choice: analytics accepted.', denied: 'Your current choice: analytics declined.' };

const TITLE_ID = 'vyoma-analytics-consent-title';
const TEXT_ID = 'vyoma-analytics-consent-text';
const BUTTON_CLASS =
  'cursor-pointer rounded-lg border border-vyoma-blue bg-vyoma-blue px-4 py-2 font-sans text-sm font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue';

export function AnalyticsConsentBanner() {
  if (!consentInterfaceRequested()) return null;
  return <AnalyticsConsentBannerActive />;
}

function AnalyticsConsentBannerActive() {
  const [open, setOpen] = useState(false);
  const [reopened, setReopened] = useState(false);
  const [current, setCurrent] = useState('unknown');
  const panelRef = useRef(null);
  const returnFocusRef = useRef(null);

  useEffect(() => {
    if (!tagPlacement(window).enabled) return undefined;
    const stored = readAnalyticsConsent();
    setCurrent(stored);
    if (stored === 'unknown') setOpen(true);
    const onOpenPreferences = () => {
      returnFocusRef.current = document.activeElement;
      setCurrent(readAnalyticsConsent());
      setReopened(true);
      setOpen(true);
    };
    window.addEventListener(ANALYTICS_PREFERENCES_EVENT, onOpenPreferences);
    return () => window.removeEventListener(ANALYTICS_PREFERENCES_EVENT, onOpenPreferences);
  }, []);

  // Move focus only when the visitor asked for the panel; the first,
  // automatic appearance does not take focus away from the page.
  useEffect(() => {
    if (open && reopened && panelRef.current) panelRef.current.focus();
  }, [open, reopened]);

  if (!open) return null;

  const close = () => {
    setOpen(false);
    setReopened(false);
    const previous = returnFocusRef.current;
    returnFocusRef.current = null;
    if (previous && typeof previous.focus === 'function') previous.focus();
  };

  const choose = (choice) => {
    applyConsentChoice(window, choice);
    setCurrent(readAnalyticsConsent());
    close();
  };

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="false"
      aria-labelledby={TITLE_ID}
      aria-describedby={TEXT_ID}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && reopened) close();
      }}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border-subtle)] bg-white px-4 py-4 shadow-card focus:outline-none"
    >
      <div className="mx-auto flex max-w-[1100px] flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id={TITLE_ID} className="font-sans text-sm font-semibold text-charcoal">
            {PLACEHOLDER_TITLE}
          </h2>
          <p id={TEXT_ID} className="font-sans text-sm text-charcoal">
            {PLACEHOLDER_TEXT}
            {current !== 'unknown' && <span className="block pt-1">{PLACEHOLDER_CURRENT[current]}</span>}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button type="button" onClick={() => choose('denied')} className={BUTTON_CLASS}>
            Decline analytics
          </button>
          <button type="button" onClick={() => choose('granted')} className={BUTTON_CLASS}>
            Accept analytics
          </button>
          {reopened && (
            <button
              type="button"
              onClick={close}
              className="cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-white px-4 py-2 font-sans text-sm font-semibold text-charcoal focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
            >
              Close without changes
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
