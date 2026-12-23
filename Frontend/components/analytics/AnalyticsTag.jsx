'use client';

import { Suspense, useEffect, useState } from 'react';
import Script from 'next/script';
import { usePathname, useSearchParams } from 'next/navigation';
import { ANALYTICS_CONSENT_CHANGE_EVENT, GA4_SCRIPT_ID, activateTag, ga4ScriptSrc, sendPageView, trackingRequested } from './gtagSetup.mjs';
import { installLinkClickTracking } from './linkTracking.mjs';

// GA4 tag for the public website, in basic consent mode. Renders NOTHING
// (no script, no gtag() call, no request) unless NEXT_PUBLIC_ANALYTICS_TRACKING
// is exactly 'enabled' at build time AND, in the browser, the environment
// gates pass (valid environment for this host, production ID only on
// vyoma.org / www.vyoma.org, a separate test ID elsewhere, never localhost,
// never mock-data mode) AND the visitor's stored analytics consent is
// 'granted'. A choice granted during the visit is picked up from the consent
// change event and the tag is placed then, once. After a withdrawal the
// loaded script stays inert (opt-out flag, consent denied, no events); the
// next page load does not place it at all. See gtagSetup.mjs.
// page_view is sent manually, once per route.
export function AnalyticsTag() {
  if (!trackingRequested()) return null;
  return (
    <Suspense fallback={null}>
      <AnalyticsTagActive />
    </Suspense>
  );
}

function AnalyticsTagActive() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams ? searchParams.toString() : '';
  const [measurementId, setMeasurementId] = useState(null);

  useEffect(() => {
    // activateTag() returns an ID only for passing environment gates AND
    // stored 'granted' consent; it initialises the tag at most once.
    const activate = () => {
      const id = activateTag(window);
      if (id) setMeasurementId(id);
    };
    activate();
    window.addEventListener(ANALYTICS_CONSENT_CHANGE_EVENT, activate);
    return () => window.removeEventListener(ANALYTICS_CONSENT_CHANGE_EVENT, activate);
  }, []);

  // Learning-platform, course referral and social profile link clicks (one
  // delegated listener). Each click is still refused by the tracking layer
  // without consent.
  useEffect(() => installLinkClickTracking(document), []);

  // Initial load and every client-side navigation; sendPageView itself
  // refuses without granted consent and ignores a repeat of the same
  // location (strict-mode double effects, re-renders, filter changes that
  // only touch the query string, a page_view already sent on consent).
  useEffect(() => {
    if (!measurementId) return;
    sendPageView(window);
  }, [measurementId, pathname, search]);

  const src = measurementId ? ga4ScriptSrc(measurementId) : null;
  if (!src) return null;
  return <Script id={GA4_SCRIPT_ID} src={src} strategy="afterInteractive" />;
}
