// Source-level checks of where tracking is wired (this project has no
// component-rendering harness for JSX; see Header.a11y.test.mjs for the same
// convention): the tag renders nothing unless enabled, is mounted on the
// public layout only, success events sit after the awaited server call, no
// measurement ID is written in source, and no Google script URL is used
// anywhere except the gated loader.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const bodyOf = (source, start, end) => {
  const i = source.indexOf(start);
  assert.notEqual(i, -1, `${start} not found`);
  return source.slice(i, source.indexOf(end, i + start.length));
};

const tag = read('components/analytics/AnalyticsTag.jsx');
const banner = read('components/analytics/AnalyticsConsentBanner.jsx');
const setup = read('components/analytics/gtagSetup.mjs');

test('the loader renders nothing unless tracking is requested, the environment gates pass and consent is granted (basic consent mode)', () => {
  assert.match(tag, /export function AnalyticsTag\(\) \{\s*if \(!trackingRequested\(\)\) return null;/);
  // The only path to a measurement ID (and so to the script) is activateTag(),
  // which requires environment gates AND stored granted consent.
  assert.match(tag, /const id = activateTag\(window\);\s*if \(id\) setMeasurementId\(id\);/);
  assert.equal((tag.match(/setMeasurementId\(/g) || []).length, 1, 'no other way to set the measurement ID');
  assert.match(tag, /window\.addEventListener\(ANALYTICS_CONSENT_CHANGE_EVENT, activate\);/, 'a grant during the visit places the tag then');
  assert.match(tag, /return \(\) => window\.removeEventListener\(ANALYTICS_CONSENT_CHANGE_EVENT, activate\);/);
  assert.match(tag, /const src = measurementId \? ga4ScriptSrc\(measurementId\) : null;\s*if \(!src\) return null;/);
  assert.match(tag, /<Script id=\{GA4_SCRIPT_ID\} src=\{src\} strategy="afterInteractive" \/>/);
  assert.equal((tag.match(/<Script/g) || []).length, 1, 'one script element only');
  assert.doesNotMatch(tag, /initialiseGtag|tagPlacement|window\.gtag/, 'no direct initialisation that could bypass the consent check');
  const activate = bodyOf(setup, 'export function activateTag(', '\n}\n');
  assert.match(activate, /const decision = tagLoadDecision\(win, options\);\s*if \(!decision\.load\) return null;/);
  const decision = bodyOf(setup, 'export function tagLoadDecision(', '\n}\n');
  assert.match(decision, /if \(!placement\.enabled\) return \{ load: false/);
  assert.match(decision, /if \(stored !== 'granted'\) return \{ load: false/);
  const init = bodyOf(setup, 'export function initialiseGtag(', '\n}\n');
  assert.ok(init.indexOf("if (stored !== 'granted') return false;") < init.indexOf('win.dataLayer ='), 'consent is checked before anything is created');
});

test('page views follow client-side navigation through pathname and search parameters', () => {
  assert.match(tag, /usePathname\(\)/);
  assert.match(tag, /useSearchParams\(\)/);
  assert.match(tag, /<Suspense fallback=\{null\}>/);
  assert.match(tag, /\}, \[measurementId, pathname, search\]\);/);
});

test('the consent interface is inactive by default and carries placeholder wording pending approval', () => {
  assert.match(banner, /export function AnalyticsConsentBanner\(\) \{\s*if \(!consentInterfaceRequested\(\)\) return null;/);
  assert.match(setup, /value = process\.env\.NEXT_PUBLIC_ANALYTICS_CONSENT_UI\) \{\s*return value === 'enabled';/);
  assert.match(banner, /PENDING MANAGEMENT APPROVAL/);
  assert.match(banner, /if \(!tagPlacement\(window\)\.enabled\) return undefined;/, 'also requires the tracking environment gates');
  assert.match(banner, /const stored = readAnalyticsConsent\(\);\s*setCurrent\(stored\);\s*if \(stored === 'unknown'\) setOpen\(true\);/);
  assert.match(banner, /choose\('granted'\)/);
  assert.match(banner, /choose\('denied'\)/);
});

test('the consent interface can be reopened to change or withdraw a choice, and is accessible', () => {
  assert.match(banner, /window\.addEventListener\(ANALYTICS_PREFERENCES_EVENT, onOpenPreferences\);/);
  assert.match(banner, /role="dialog"/);
  assert.match(banner, /aria-modal="false"/);
  assert.match(banner, /aria-labelledby=\{TITLE_ID\}/);
  assert.match(banner, /aria-describedby=\{TEXT_ID\}/);
  assert.match(banner, /<h2 id=\{TITLE_ID\}/);
  assert.match(banner, /<p id=\{TEXT_ID\}/);
  assert.match(banner, /if \(e\.key === 'Escape' && reopened\) close\(\);/);
  assert.match(banner, /if \(open && reopened && panelRef\.current\) panelRef\.current\.focus\(\);/, 'focus moves only when the visitor asked');
  assert.match(banner, /previous\.focus\(\)/, 'focus returns to the opening control');
  // Equal prominence: Accept and Decline share one style.
  assert.match(banner, /onClick=\{\(\) => choose\('denied'\)\} className=\{BUTTON_CLASS\}>\s*Decline analytics/);
  assert.match(banner, /onClick=\{\(\) => choose\('granted'\)\} className=\{BUTTON_CLASS\}>\s*Accept analytics/);
  assert.equal((banner.match(/type="button"/g) || []).length, 3, 'native buttons: keyboard operable');
});

test('the footer preferences control is gated exactly like the consent interface and only opens it', () => {
  const button = read('components/analytics/AnalyticsPreferencesButton.jsx');
  const footer = read('components/layout/Footer.jsx');
  assert.match(button, /export function AnalyticsPreferencesButton\(\) \{\s*if \(!consentInterfaceRequested\(\)\) return null;/);
  assert.match(button, /setAvailable\(tagPlacement\(window\)\.enabled\);/);
  assert.match(button, /if \(!available\) return null;/);
  assert.match(button, /onClick=\{\(\) => openAnalyticsPreferences\(window\)\}/);
  assert.match(button, /PENDING MANAGEMENT APPROVAL/);
  assert.doesNotMatch(button, /applyConsentChoice|recordAnalyticsConsent|activateTag|initialiseGtag|gtag\(|\.gtag\b|<Script|googletagmanager/, 'it never changes consent or loads anything itself');
  assert.match(footer, /import \{ AnalyticsPreferencesButton \} from '@\/components\/analytics\/AnalyticsPreferencesButton';/);
  assert.equal((footer.match(/<AnalyticsPreferencesButton \/>/g) || []).length, 1);
  assert.doesNotMatch(footer, /NEXT_PUBLIC_|gtag|analyticsConsent/, 'the footer itself holds no analytics logic');
});

test('mounted on the public layout only (never the admin area or draft previews), not on the root layout', () => {
  const pub = read('app/(public)/layout.js');
  assert.match(pub, /import \{ AnalyticsTag \} from '@\/components\/analytics\/AnalyticsTag';/);
  assert.match(pub, /\{!isEnabled && <AnalyticsTag \/>\}/);
  assert.match(pub, /\{!isEnabled && <AnalyticsConsentBanner \/>\}/);
  assert.doesNotMatch(read('app/layout.js'), /Analytics(Tag|ConsentBanner)/);
});

test('no measurement ID is written in source and the Google tag URL appears only in the gated loader set-up', () => {
  const files = [
    'components/analytics/AnalyticsTag.jsx', 'components/analytics/AnalyticsConsentBanner.jsx', 'components/analytics/gtagSetup.mjs',
    'components/analytics/donationFunnel.mjs', 'components/analytics/formTracking.mjs', 'components/analytics/contentTracking.mjs',
    'lib/analyticsTracking.js', 'lib/analyticsConsent.js', 'lib/analyticsEvents.js', 'app/layout.js', 'app/(public)/layout.js',
    'components/analytics/AnalyticsPreferencesButton.jsx', 'components/layout/Footer.jsx',
  ];
  for (const f of files) {
    assert.doesNotMatch(read(f), /\bG-[A-Z0-9]{4,15}\b/, `${f} must not contain a measurement ID`);
    if (f !== 'components/analytics/gtagSetup.mjs') assert.doesNotMatch(read(f), /googletagmanager\.com/, f);
  }
  assert.match(setup, /send_page_view: false/);
});

test('donation_success is sent only from the verified server result, after the awaited verification', () => {
  const qd = read('components/sections/donate/QuickDonate.jsx');
  const handler = bodyOf(qd, 'handler: async (response) => {', 'modal: {');
  assert.match(handler, /const verification = await verifyDonation\(\{[\s\S]*?\}\);[\s\S]*?trackDonationVerified\(verification, order, schemeSlug\);\s*setStage\('verified'\);/);
  assert.match(handler, /catch \(err\) \{\s*trackPaymentFailed\(schemeSlug, 'verification', order\.donationId \|\| order\.orderId\);/);
  assert.equal((qd.match(/trackDonationVerified\(/g) || []).length, 1, 'no other success call site');
  assert.match(qd, /trackDonationDetailsComplete\(schemeSlug, 'INR'\);\s*\n\s*setStage\('creating_order'\);/);
  assert.match(qd, /trackBeginCheckout\(schemeSlug, order\.currency\);\s*\n\s*checkout\.open\(\);/);
  assert.match(qd, /onClickCapture=\{\(e\) => trackHostedCheckoutClick\(e, path\)\}/);
  assert.match(qd, /onClick=\{\(\) => trackHostedSubscriptionCheckout\(\)\}/);
  for (const f of ['components/sections/donate/SchemesGrid.jsx', 'components/sections/donate/DanamojoWidget.jsx', 'app/(public)/donate/page.js', 'app/(public)/donate/[schemeSlug]/page.js', 'app/(public)/donate/online/page.js']) {
    assert.doesNotMatch(read(f), /donation_success|trackDonationVerified|trackVerifiedDonation/, `${f}: no success without on-site verification`);
  }
  assert.match(read('components/sections/donate/SchemesGrid.jsx'), /onClickCapture=\{\(e\) => trackSchemeSelectClick\(e, s\.slug, DIRECT_TO_DANAMOJO \? danamojoHref\(s\.slug\) : `\/donate\/\$\{s\.slug\}`\)\}/);
});

test('form events follow the awaited, successful server response and receive no form values', () => {
  const cases = [
    ['components/forms/ContactForm.jsx', /const result = await submitForm\('contact', \{ values: \{ \.\.\.values, subject \} \}\);[\s\S]{0,200}?trackContactModalSuccess\(subject, result\);\s*setSubmitted\(true\);/],
    ['components/sections/contact/ContactPageForm.jsx', /const result = await submitForm\('contact', \{ values, sourceUrl: '\/contact' \}\);[\s\S]{0,200}?trackContactPageSuccess\(values\.reason, result\);\s*setSentReason/],
    ['components/sections/media/NewsletterSubscribeForm.jsx', /const result = await submitForm\('newsletter', \{[\s\S]*?\}\);[\s\S]{0,200}?trackNewsletterSuccess\(result\);\s*setStatus\('done'\);/],
    ['components/sections/joinUs/CSRProjectsBoard.jsx', /const result = await submitForm\('csr-enquiry', \{[\s\S]*?\}\);[\s\S]{0,200}?trackCsrEnquirySuccess\(result\);\s*setStatus\('sent'\);/],
  ];
  for (const [file, re] of cases) {
    const src = read(file);
    assert.match(src, re, file);
    const catchBlock = bodyOf(src, '} catch', '}');
    assert.doesNotMatch(catchBlock, /track[A-Z]/, `${file}: nothing is tracked on failure`);
  }
});

test('content events: gallery album open and resource link click', () => {
  assert.match(read('components/sections/media/GalleryLightbox.jsx'), /onClick=\{\(\) => \{\s*setOpenAlbum\(album\);\s*trackGalleryView\(album\);\s*\}\}/);
  assert.match(read('components/sections/media/ResourcesTable.jsx'), /<td className="p-3" onClick=\{\(e\) => trackResourceClick\(e\)\}>/);
});
