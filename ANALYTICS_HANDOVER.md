# Website analytics: technical handover

Status of the Google Analytics 4 and Search Console integration for
Vyoma.org 2.0. Everything described here is implemented and verified offline
only (unit, integration and source tests against mocked Google responses and
disposable in-memory databases). Nothing has been verified against a live
Google property, and nothing is activated.

Related documents:

- `Backend/ANALYTICS_CAPABILITY_MATRIX.md`: every requirement of the 15
  approved modules, its data source and its status, plus the configuration
  and management decisions needed before activation.
- `Frontend/HOSTING.md` (section "Website analytics"): frontend build
  variables and the consent model.
- `Backend/.env.example` (analytics section): server variable names.

## 1. Activation switches (all off by default)

| Switch | Where | Effect when exactly `enabled` |
|---|---|---|
| `ANALYTICS_LIVE` | Backend | Report API calls Google (also needs `GA4_PROPERTY_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`, optional `SEARCH_CONSOLE_SITE_URL`, `ANALYTICS_TIMEZONE`) |
| `ANALYTICS_SCHEDULED_REPORTS` | Backend | Starts the scheduled-report runner; delivery uses the existing mail settings |
| `NEXT_PUBLIC_ANALYTICS_TRACKING` | Frontend build | Allows the website tracking layer (with `NEXT_PUBLIC_ANALYTICS_ENVIRONMENT` and the measurement IDs) |
| `NEXT_PUBLIC_ANALYTICS_CONSENT_UI` | Frontend build | Shows the consent panel and the footer "Analytics preferences" control |
| Marketing grant set v4 | Permissions | Gives Marketing `analytics:read`, `analytics:export`, `analytics:schedules:manage` (blocked from approval today) |

Super Admin can use the dashboard as soon as `ANALYTICS_LIVE` is configured;
Marketing access needs grant set v4.

## 2. What is implemented

**Backend (report API).** Service-account authentication without a Google
SDK; read-only scopes; bounded cache; Google quota guard; per-user rate
limits (stricter for exports) with `Retry-After`; strict filter and date
validation; 15 module report builders; CSV, Excel and PDF exports (audited,
formula-safe); scheduled reports with leases, unique run records,
auto-disable after five failures and recipient re-validation at every run.
Schedule managers need read, export and schedule permissions; recipients
need read and export. Mail failure logs never contain addresses, subjects,
report contents or provider error text.

**Dashboard (admin).** All 15 module screens with loading, error,
unavailable and not-connected states; date presets, custom ranges and
comparisons; 60-second real-time refresh (paused while hidden); country tile
map when Google returns ISO codes; closed donation funnel; retention heatmap;
exports with rate-limit messages; scheduled report management; permission-
based visibility; accessible tables and chart text alternatives.

**Website tracking.** Basic consent mode: no Google tag, gtag() call or
analytics request before a visitor accepts. Production measurement ID only
on vyoma.org hosts, a separate test ID elsewhere, never on localhost or in
mock-data mode. Sanitised page locations; single page view per navigation;
donation funnel, form-success and gallery events from the approved
inventory; pending events blocked until approved; consent withdrawal deletes
only `_ga` and `_ga_*` and opts the tag out.

## 3. Module status

Terms used:

- **Implemented**: code exists for every requirement the connected APIs can
  provide. **Partially implemented**: at least one requirement of the module
  is not implemented (listed). A screen existing does not make a module
  implemented.
- **Offline verified**: covered by automated tests against mocked Google
  responses. **Live verified**: checked against the real property (none yet).
  **Active**: switched on (none).

| # | Module | Status | Offline verified | Live verified | Not implemented or pending |
|---|---|---|---|---|---|
| 1 | Website Overview | Implemented | Yes | No | — |
| 2 | Real-time | Partially implemented | Yes | No | Real-time traffic sources (Realtime schema to confirm); individual activity is never shown by design |
| 3 | Audience | Partially implemented | Yes | No | Audience segments (property audiences to confirm); demographics depend on Google Signals |
| 4 | Geographic | Partially implemented | Yes | No | Geographic boundary map (needs a mapping component; tile map and ranked bars are implemented) |
| 5 | Traffic Acquisition | Partially implemented | Yes | No | Paid search and paid social cost (Google Ads link or cost import) |
| 6 | Device & Technology | Implemented | Yes | No | — |
| 7 | Page Performance | Partially implemented | Yes | No | Exit pages and navigation paths (BigQuery export); full page coverage needs the tag activated |
| 8 | Conversion | Partially implemented | Yes | No | Existing key events to confirm; new-site conversions need tracking activated |
| 9 | Donation Funnel | Partially implemented | Yes | No | GA4 donation success only in on-site checkout mode; hosted Razorpay GA4 attribution and DanaMojo not implemented (section 5); scheme dimension to register; funnel API is v1alpha |
| 10 | Event Tracking | Partially implemented | Yes | No | Pending-confirmation events blocked until approved; enhanced-measurement settings to confirm |
| 11 | Campaign | Partially implemented | Yes | No | Spend, CPA, ROAS (advertising data source); donation campaigns need tracking activated |
| 12 | SEO & Search Console | Partially implemented | Yes | No | Core Web Vitals (CrUX or PageSpeed Insights); indexing and search errors are links to the official reports only |
| 13 | Content & Blog | Partially implemented | Yes | No | Categories and authors need custom dimensions; no on-site e-book reader; gallery events need tracking activated |
| 14 | User Behaviour & Retention | Partially implemented | Yes | No | Navigation paths and journeys (BigQuery export) |
| 15 | Reports & Export | Implemented | Yes | No | Scheduled delivery verified with stub mail transports only |

External integrations and credentials the gaps depend on: a GA4 service
account (Viewer) and Search Console access; a separate GA4 test property;
Google Ads link or cost import; BigQuery export; CrUX or PageSpeed Insights
API; a GA4 Measurement Protocol secret (only if option B in section 5 is
chosen); DanaMojo reporting or callback; registered custom dimensions.

## 4. Browser QA checklist (before activation)

Status: not yet run. No browser automation was available during offline
development, and no development server was started; the items below are
covered offline only by unit, integration and source tests. Run them on a
test deployment or a local build against the disposable in-memory database.

Run on a test deployment with a separate GA4 test property and the test
measurement ID; never with the production ID.

Dashboard (Super Admin, then a Marketing account once v4 is approved):

- [ ] Analytics landing page lists 15 modules with correct availability badges.
- [ ] Each module: loading, not-connected (with setting names for Super Admin only), error and "Try again" states render.
- [ ] Date presets, custom range validation (future end date, start after end) and each comparison mode.
- [ ] Filters offered per module match the server; invalid values are refused.
- [ ] Real-time: auto-refresh every 60 s, pauses in a hidden tab, manual refresh, no overlapping requests (network panel).
- [ ] Exports: CSV, Excel and PDF download with the server filename; 409 when not connected; 429 shows a wait in seconds or minutes.
- [ ] Scheduled reports: create (disabled), edit, enable, disable, delete, conflict handling, run history, delivery-disabled banner.
- [ ] Export and schedule controls hidden without the permissions; direct API calls refused (403).
- [ ] Keyboard-only navigation, visible focus, screen-reader labels on charts, tables and buttons; narrow (mobile) widths.

Public website:

- [ ] With tracking off (default): no request to Google domains on any page (network panel), no `_ga` cookies.
- [ ] With tracking on and consent UI off: still no Google request.
- [ ] Consent panel: appears once, accept and decline equally prominent, keyboard operable, wording as approved.
- [ ] Decline: no Google request; choice persists across reloads.
- [ ] Accept: tag loads once; exactly one page view per navigation (GA4 DebugView); no duplicate on back/forward.
- [ ] Footer "Analytics preferences": reopens the panel; withdrawal removes `_ga`/`_ga_*` only and stops further hits; reload unloads the tag.
- [ ] Page locations in DebugView contain no query strings except UTM parameters (and a search term without personal data).
- [ ] Donation flows: scheme selection, details complete, begin checkout, payment failure; donation success only after server verification and only once (reload the success state).
- [ ] Forms: success events only after a successful server response; nothing on validation errors.
- [ ] Admin area and draft previews: no tag at all.

## 5. Verified donation conversions for hosted payment flows

The site has three donation paths:

1. On-site Razorpay Checkout (`NEXT_PUBLIC_DONATE_MODE=checkout`): the browser
   sends `donation_success` after `/donations/verify` confirms the payment.
2. Hosted Razorpay Payment Pages: the donor pays on Razorpay's page. The
   backend already records these donations from the Razorpay webhook
   (`payment.captured` / `order.paid`, stored with `source: 'payment_page'`),
   so verified amounts in the Donation Funnel and summary reports include
   them. GA4 only sees `begin_checkout` on the outbound click.
3. DanaMojo: the donation completes on danamojo.org. The backend has no
   DanaMojo webhook or report import, so these donations appear neither in
   GA4 nor in the website's verified totals.

Options (none implemented; each needs approval):

| Option | Covers | Needs | Notes |
|---|---|---|---|
| A. Keep verified totals from website records only | 1, 2 | Nothing | Current behaviour; GA4 attribution of hosted payments stays incomplete |
| B. Server-side GA4 Measurement Protocol event from the Razorpay webhook | 2 | A Measurement Protocol API secret (new credential), a way to carry the visitor's GA client ID through the hosted page (for example a page field or notes, to be confirmed with Razorpay), consent evidence | New external integration; events without a client ID cannot be joined to sessions |
| C. Return page on the site after a hosted payment, confirming status with the backend before sending `donation_success` | 2 | Razorpay Payment Page redirect configuration, a backend status lookup by payment reference | Keeps all GA4 events in the browser under consent; donors who close the tab are missed |
| D. DanaMojo reporting or callback | 3 | DanaMojo's documented callback, return URL or report export, confirmed with the vendor | Required before DanaMojo donations can appear anywhere in analytics |

## 6. Privacy safeguards in logs

- Shared mailer: "not configured" and send-failure lines are fixed lines with
  a provider, action and reason code; no recipient address, subject, message
  or report content, attachment name, provider error text or credential.
- Password-reset requests: when the reset email cannot be sent, the log line
  is `[auth] password-reset email not sent. reason=<code>`; the account email,
  reset token and provider error text are never logged. The public response
  and the protection against account enumeration are unchanged.
- Scheduled report delivery logs only delivered and failed counts.
- Known remaining item outside the analytics scope: the bootstrap script
  (`Backend/scripts/bootstrapAuth.js`) prints the Super Admin email once when
  it creates that account.

## 7. Production activation prerequisites

1. Migration test isolation merged and the full backend regression repeated
   in this branch with evidence inventories unchanged.
2. Browser QA (section 4) completed on a test deployment.
3. Decisions and configuration in section 8 completed.
4. Live verification (section 9) completed and reviewed by Marketing.
5. Separate approvals for each switch in section 1, in this order: report
   access (`ANALYTICS_LIVE`), consent interface and tracking on the test
   deployment, production tracking, Marketing grant set v4, scheduled
   delivery.

## 8. Decisions and approvals still required

- Consent wording, privacy-policy link, and whether `_gid` is also deleted on withdrawal.
- Separate GA4 test property and measurement ID for staging.
- GA4 web stream: enhanced measurement "page changes based on browser history events" off; other enhanced measurement settings confirmed.
- Existing key events, Google Signals, data retention and redaction settings confirmed.
- Registration of the five proposed custom dimensions.
- Approval of the event inventory, including the pending-confirmation events.
- Service account with Viewer access to the property and user access to Search Console; credentials stored only in the server environment.
- Marketing grant set v4; scheduled delivery activation.
- Donation conversion option for hosted payment flows (section 5).

## 9. Verification steps once credentials exist

1. `node scripts/verifyAnalyticsCompatibility.js` (offline list of the Data
   API combinations) and, after approval,
   `node scripts/verifyAnalyticsCompatibility.js --live --confirm-live-google-call`.
2. One successful live call each for the Realtime, cohort, funnel (v1alpha)
   and Search Console requests.
3. Marketing review of every module against the GA4 interface for the same
   period.
4. Browser QA (section 4).

## 10. Known limitations

- Offline verification only; GA4 consent-mode behaviour, page-location
  propagation to enhanced-measurement events and real cookie deletion still
  need a test property.
- Funnel reports use the Data API v1alpha.
- The consent panel and footer control are covered by source assertions and
  logic tests, not by rendered browser tests.
- A loaded Google tag cannot be removed mid-page; after withdrawal it is
  opted out and removed on the next page load.
- Scheduled delivery has been verified with stub mail transports only.
