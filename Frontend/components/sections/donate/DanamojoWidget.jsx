'use client';

import { useEffect, useRef, useState } from 'react';
import { DANAMOJO_WIDGET_SRC, resolveDanamojoNgoId } from './donationPaymentPages.mjs';

// The DanaMojo donation widget -- the same embed code the DanaMojo dashboard
// gives Vyoma (and the original vyoma.org uses):
//   <script src="https://danamojo.org/dm/js/widget.js"></script>
//   <div id="ngoContentContainer" iNGOId="1142" oDisplay="product"
//        oDisplayTab="once,monthly" oQRCode="YES">...</div>
// plus, per scheme, the iProductId list (only those products are shown),
// oQRCode and oLayout the old vyoma.org scheme pages used -- see
// danamojoProducts.mjs.
//
// How the widget script behaves (checked against widget.js):
// - It runs once when it loads: waits for the DOM, reads the attributes of
//   #ngoContentContainer and fills it with the NGO's donation products.
// - It exposes no "render again" function, so it cannot be re-run after a
//   client-side (single-page) navigation. If this component mounts after
//   the script already ran in this tab, the page is reloaded once so the
//   widget always starts fresh. Links to /donate/online are plain <a> tags
//   for the same reason.
// - DanaMojo's rule: only one copy of the widget per page.
//
// Attribute names are written in lower case: HTML attributes are
// case-insensitive, so the widget's lookups of iNGOId, oDisplay, ... still
// match, and React passes lower-case custom attributes through unchanged.
const NGO_ID = resolveDanamojoNgoId(process.env.NEXT_PUBLIC_DANAMOJO_NGO_ID);
const LOADED_FLAG = '__vyomaDanamojoLoaded';
// DanaMojo's own embed code shows its "systems are down" message after 20s
// if the widget has not rendered; same here.
const FALLBACK_AFTER_MS = 20000;

export function DanamojoWidget({ productIds = '', qrCode = 'YES', layout = 'LIST' }) {
  const containerRef = useRef(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (window[LOADED_FLAG]) {
      window.location.reload();
      return undefined;
    }

    let active = true;
    let script = null;

    // Defer script insertion by one macrotask so React StrictMode's synchronous
    // mount -> cleanup -> remount cycle in dev clears the first timer before any
    // external script runs or LOADED_FLAG flips (preventing an infinite reload loop).
    const initTimer = setTimeout(() => {
      if (!active) return;
      if (window[LOADED_FLAG]) {
        window.location.reload();
        return;
      }
      window[LOADED_FLAG] = true;

      script = document.createElement('script');
      script.src = DANAMOJO_WIDGET_SRC;
      script.async = true;
      script.onload = () => {
        if (!active) return;
        window[LOADED_FLAG] = true;
      };
      script.onerror = () => {
        if (active) setFailed(true);
      };
      document.body.appendChild(script);
    }, 0);

    const timer = setTimeout(() => {
      if (!active) return;
      const html = containerRef.current?.innerHTML || '';
      if (html.length < 40 || containerRef.current?.querySelector('[data-dm-loading]')) setFailed(true);
    }, FALLBACK_AFTER_MS);

    return () => {
      active = false;
      clearTimeout(initTimer);
      clearTimeout(timer);
      if (script && !window[LOADED_FLAG] && script.parentNode) {
        script.parentNode.removeChild(script);
      }
    };
  }, []);

  return (
    <div className="mx-auto w-full max-w-[1000px] overflow-x-auto rounded-2xl border border-vyoma-blue/12 bg-white p-3 pb-12 shadow-card sm:p-5">
      <div id="dmScriptContainer" style={{ display: 'none' }}>
        <a href="#">Donate Now</a>
      </div>
      {failed ? (
        <p role="alert" className="py-10 text-center font-sans text-[15px] text-red-600">
          We&apos;re sorry, the online donation service is not responding right now. Please try again shortly, or use the
          bank transfer details on the{' '}
          <a href="/donate#bank-transfer" className="underline">
            Donate page
          </a>
          .
        </p>
      ) : (
        <div
          id="ngoContentContainer"
          ref={containerRef}
          ingoid={NGO_ID}
          odisplay="product"
          odisplaytab="once,monthly"
          oqrcode={qrCode}
          olayout={layout}
          iproductid={productIds || undefined}
          suppressHydrationWarning
        >
          <p data-dm-loading className="py-10 text-center font-sans text-[15px] text-charcoal/70">
            Loading donation options…
          </p>
        </div>
      )}
    </div>
  );
}
