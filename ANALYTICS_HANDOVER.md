# Website analytics: technical handover

Consolidated handover for the Google Analytics 4 (GA4) and Google Search
Console integration in Vyoma.org 2.0: the Marketing analytics dashboard (15
approved modules), the consent-first website tracking layer, exports and
scheduled reports.

Related documents (kept as references; this document supersedes their status
summaries):

- `Backend/ANALYTICS_CAPABILITY_MATRIX.md`: data source, GA4 field names and
  category for every requirement; event inventory; proposed custom dimensions;
  live compatibility procedure.
- `Frontend/HOSTING.md` (section "Website analytics"): frontend build
  variables and the consent model.
- `Backend/.env.example` (analytics section) and
  `deploy/lightsail/frontend.env.example`: variable names, all unset.
- `ROLLBACK.md`: deployment rollback runbook.

## 1. Executive summary

**Objective.** Give Super Admin and (after approval) the Marketing team a
dashboard of website analytics read from GA4 and Search Console, with exports
and scheduled reports, and collect website analytics only with visitor
consent.

**Scope delivered.**

- Server report API for all 15 approved modules, with authentication, access
  control, caching, Google quota protection, rate limits and audit records.
- Dashboard screens for all 15 modules, CSV, Excel and PDF exports, and
  scheduled report management.
- Consent-first website tracking layer (basic consent mode) and the approved
  event inventory.
- Corrections from browser QA (December 2026): refresh, layout, charts,
  export filenames, refresh rate protection, synthetic test data.
- Migration test backup isolation (merged separately as PR #64 and #65 and
  integrated into this branch).

**Offline completion status.** Every module is built and tested against
mocked Google responses and disposable in-memory databases. Full regression
passed (section 4). Browser QA ran against an isolated local environment with
synthetic data (192 of 192 checks passed).

**Production readiness limitations.**

- Nothing has been verified against the live GA4 property or Search Console.
- Nothing is activated: no Google connection, no website tracking, no consent
  panel, no scheduled delivery and no Marketing analytics permissions.
- Several requirements need external integrations or management decisions
  (sections 2 and 7).
- Merging to `main` triggers an automatic Lightsail deployment (section 6.5).
  The code ships inactive, but the shared admin layout and API CORS change
  take effect for all users on deployment.

## 2. Functional capability matrix

### Status definitions

| Code | Status | Meaning |
|---|---|---|
| **IOV** | Implemented and offline verified | Code and automated tests exist for the full requirement; verified against mocked Google responses and in the browser QA environment |
| **PI** | Partially implemented | Part of the requirement is built; the rest is listed |
| **EXT** | External integration required | Needs a data source or service that is not connected (for example Google Ads, BigQuery, CrUX, DanaMojo) |
| **CFG** | Configuration or activation pending | Built or ready, but needs a property setting, an approval, or a switch turned on before it can show data |
| **NA** | Not obtainable from the connected APIs | No connected Google API provides it (evidence in the row); the report says so and links the official report where one exists |

**Live verification pending applies to every row.** No requirement has been
verified against the live property. An IOV row is complete in code and
offline tests only; it still needs the live verification in section 6.4.

### 1. Website Overview

| Requirement | Status | Notes |
|---|---|---|
| Total, active and new users | IOV | |
| Returning users | IOV | |
| Sessions, page views, views per session | IOV | |
| Average engagement time | IOV | Derived as engagement duration ÷ active users |
| Engagement rate, bounce rate | IOV | |
| Key events and key-event rates | CFG | Figures are meaningful only once the property's existing key events are confirmed |
| Date trends | IOV | Dates limited to the selected period; truncated reports leave days blank, never zero |
| Previous-period comparison and % change | IOV | Previous year also supported |

### 2. Real-time Analytics

| Requirement | Status | Notes |
|---|---|---|
| Active users, last 30 minutes | IOV | 60-second refresh, paused in a hidden tab |
| Real-time chart | IOV | |
| Current popular pages | IOV | |
| Countries | IOV | |
| Recent events and key events | IOV | |
| Traffic sources | CFG | Not built until the property's Realtime schema is confirmed |
| Recent individual user activity | NA | The Realtime and Data APIs report grouped figures; user-level data is available only through the BigQuery export, and showing individual activity is excluded by the privacy design |

### 3. Audience Analytics

| Requirement | Status | Notes |
|---|---|---|
| New and returning, active users, engagement | IOV | |
| Age, gender | CFG | Needs Google Signals; Google withholds these below privacy thresholds (explained on screen) |
| Interests | CFG | Same conditions as age and gender |
| Language | IOV | |
| User retention, visit frequency | IOV | Weekly cohorts in module 14 |
| Audience segments | CFG | Property audiences must be confirmed; not built |

### 4. Geographic Analytics

| Requirement | Status | Notes |
|---|---|---|
| Country, region, city, language | IOV | |
| Geographic trends | IOV | |
| Engagement and key events by location | IOV | Key-event figures depend on key-event confirmation |
| Geographic visualisations | PI | Ranked bars and a country tile map are built; a boundary map needs a mapping component (no new dependency added) |

### 5. Traffic Acquisition

| Requirement | Status | Notes |
|---|---|---|
| Organic search, direct, organic social, referral, email, paid search, paid social | IOV | Google's default channel grouping |
| Campaign traffic | IOV | Depends on consistent UTM tagging |
| Source and medium | IOV | |
| Users, sessions, engagement, key events, conversion rate | IOV | |
| Acquisition charts | IOV | |
| Paid search and paid social cost data | EXT | Google Ads link or cost import |

### 6. Device & Technology

| Requirement | Status | Notes |
|---|---|---|
| Mobile, desktop and tablet breakdown | IOV | |
| Browser, operating system, screen resolution | IOV | |
| Users, sessions, engagement | IOV | |
| Device key events and conversion rates | IOV | Key-event figures depend on key-event confirmation |
| Comparison charts and tables | IOV | |

### 7. Page Performance

| Requirement | Status | Notes |
|---|---|---|
| Popular pages, page views, users, average engagement time | IOV | |
| Landing page performance | IOV | |
| Page engagement, key events, conversion performance | IOV | |
| Exit pages | EXT | Not in the Data API; BigQuery export or GA4 explorations |
| Navigation paths | EXT | BigQuery export; never reconstructed from aggregates |
| Coverage of all public pages | CFG | Needs the website tracking layer activated |

### 8. Conversion Analytics

| Requirement | Status | Notes |
|---|---|---|
| Key-event counts, session and user key-event rates, trends, comparisons | IOV | |
| Breakdown by page, campaign, source, device and country | IOV | |
| Approved conversion-event filter | IOV | |
| Existing versus proposed conversions | CFG | Existing key events read from the property and never changed; Marketing to confirm them |
| Verified donations and form conversions from the new site | CFG | Needs tracking activated |

### 9. Donation Funnel

| Requirement | Status | Notes |
|---|---|---|
| Funnel steps 1 to 5 (page visit, scheme selection, details completed, payment initiated, verified payment) | CFG | Reporting built; the step events are collected only after tracking is activated. Step 5 for hosted payment flows depends on supplementary items S1 and S2 |
| Stage counts, completion, drop-off, abandonment | IOV | Closed funnel via the Data API v1alpha (live verification especially important) |
| Payment failure | IOV | Unknown, not zero, when not collected |
| Scheme performance | CFG | `donation_scheme` custom dimension must be registered |
| Campaign performance | CFG | Needs `donation_success` collected |
| Aggregate donation amounts by currency | PI | Verified website records (on-site checkout and hosted Razorpay pages), never combined across currencies; DanaMojo donations are not in the website records (S2) |

### 10. Event Tracking

| Requirement | Status | Notes |
|---|---|---|
| Event names, counts, users, events per user, key-event classification | IOV | |
| Event trends | IOV | |
| Breakdowns by page, device and country | IOV | With an event filter |
| Event availability and configuration status | IOV | |
| Inventory reconciliation | CFG | Documented in the capability matrix; needs Marketing approval of the inventory, including the pending-confirmation events (S3), and confirmation of enhanced measurement settings (S4) |

### 11. Campaign Analytics

| Requirement | Status | Notes |
|---|---|---|
| Campaign names, source and medium, UTM detail (term, content), visitors, sessions, engagement, key events, conversion rates, comparisons | IOV | |
| Email campaigns (Email channel) and social campaigns (Organic and Paid Social channels) | IOV | Depends on UTM tagging |
| Donation campaign performance | CFG | Needs `donation_success` collected |
| Spend, CPA and ROAS | EXT | Advertising data source or cost import |

### 12. SEO & Search Console

| Requirement | Status | Notes |
|---|---|---|
| Clicks, impressions, CTR, average position, queries, landing pages, date trends, country and device | IOV | Daily points cover the period; days Search Console has not finalised stay blank |
| Sitemap information | IOV | |
| Indexing | PI | Official report link; the URL Inspection API checks one URL at a time and is not run automatically |
| Search errors | NA | The Search Console API offers Search Analytics, Sitemaps, Sites and URL Inspection only; Google deprecated the crawl errors API in 2019 without a replacement. Official report linked |
| Core Web Vitals | EXT | Chrome UX Report or PageSpeed Insights API |

### 13. Content & Blog Analytics

| Requirement | Status | Notes |
|---|---|---|
| Content and blog views, reading engagement, content comparison | IOV | |
| Content grouping | CFG | Grouping by URL path proposed; Marketing to confirm |
| Blog categories, authors | CFG | Custom dimensions must be registered |
| Resource, e-book and PDF access | IOV | |
| Video engagement | CFG | Depends on enhanced measurement settings |
| Event engagement; newsletter views and downloads | IOV | |
| Gallery interactions | CFG | `gallery_view` collected only after tracking is activated |

### 14. User Behaviour & Retention

| Requirement | Status | Notes |
|---|---|---|
| Returning users, engagement, entry pages, frequently visited pages | IOV | |
| Retention and cohorts | IOV | Six weekly cohorts ending on the period end, labelled with their dates |
| Supported funnel reports | IOV | Donation funnel (module 9) |
| Behaviour visualisations | IOV | Retention heatmap, trends |
| Navigation paths, user journeys | EXT | BigQuery export |

### 15. Reports & Export

| Requirement | Status | Notes |
|---|---|---|
| Today, yesterday, last 7/30/90 days, this month, this year, custom; previous period and previous year | IOV | |
| Filters: country, device, campaign, source, page, traffic channel, event; report focus (traffic, engagement, conversions) | IOV | |
| CSV, Excel and PDF exports; management summary; report charts | IOV | Files carry the server filename |
| Permission-protected exports | IOV | Audited without contents |
| Scheduled reports | CFG | Management verified; delivery is off and has been tested with stub mail transports only |

### Supplementary items (dependencies and additions; not frozen requirements)

| # | Item | Status | Relates to |
|---|---|---|---|
| S1 | Hosted Razorpay Payment Page attribution in GA4 | EXT | Module 9, step 5 (options in section 7.3) |
| S2 | DanaMojo donations in GA4 and website totals | EXT | Module 9 |
| S3 | Pending-confirmation events (blocked until approved) | CFG | Module 10 |
| S4 | Enhanced measurement settings of the existing web stream | CFG | Modules 10 and 13 |
| S5 | Refresh with fresh figures (added during browser QA) | IOV | All report modules |

### Summary

| Status | Frozen requirements |
|---|---|
| Implemented and offline verified (IOV) | 55 |
| Partially implemented (PI) | 3 |
| External integration required (EXT) | 6 |
| Configuration or activation pending (CFG) | 18 |
| Not obtainable from the connected APIs (NA) | 2 |
| **Total** | **84** |

The 84 rows are the frozen requirements exactly as worded in
`Backend/ANALYTICS_CAPABILITY_MATRIX.md`, unchanged since that matrix was
first committed. All 84 are pending live verification.

| Module | Overall |
|---|---|
| Website Overview, Device & Technology | Implemented; key-event figures need confirmation |
| Reports & Export | Implemented; scheduled delivery not activated |
| All other 12 modules | Partially implemented (rows above) |

## 3. Access control (department-wise)

| Account | Analytics navigation and routes | Reports and refresh | Export | Scheduled reports |
|---|---|---|---|---|
| Super Admin | Shown | Allowed | Allowed | Allowed |
| Marketing with `analytics:read`, `analytics:export`, `analytics:schedules:manage` | Shown | Allowed | Allowed | Allowed (Marketing recipients only) |
| Marketing with read and export | Shown | Allowed | Allowed | Refused |
| Marketing with read only | Shown | Allowed | Refused | Refused |
| Marketing with schedules but no export | Shown | Allowed | Refused | Refused |
| Marketing, dashboard only (the approved cap today) | Hidden | Refused | Refused | Refused |
| Admin, Finance Admin, HR Admin, Blog Editor (even holding analytics permissions) | Hidden | Refused | Refused | Refused |

- The three Marketing analytics permissions exist only in grant set v4, which
  is **proposed, not approved**. Under the approved cap no Marketing session
  holds them, so today only Super Admin can use analytics.
- The server enforces every row (403); the dashboard hides what the server
  refuses. A refused request never reaches Google.
- A Marketing schedule manager may address only Marketing administrators who
  can read and export; recipients are re-checked at every run.

## 4. Testing summary

### Automated regression (disposable in-memory databases, mocked Google)

Local run (Windows 11, Node 22.18.0):

| Suite | Total | Passed | Failed | Skipped |
|---|---|---|---|---|
| Backend | 2,918 | 2,883 | 0 | 35 |
| Frontend | 1,968 | 1,968 | 0 | 0 |
| **Combined** | **4,886** | **4,851** | **0** | **35** |

The 35 skips are documented and unrelated to analytics: 14 need the real
WordPress export, 20 need the blog image manifest (both absent from this
checkout), and 1 needs Windows file-link privileges.

Linux CI (GitHub Actions, PR #66, commit `5dae335`, run 51255681530):

| Attempt | Backend | Frontend | Production build |
|---|---|---|---|
| 1 | 2,918 total, 2,883 passed, **1 failed**, 34 skipped | 1,968 / 1,968 passed | Passed |
| 2 (re-run of the failed job, no code change) | 2,918 total, 2,884 passed, 0 failed, 34 skipped | 1,968 / 1,968 passed | Passed |

On Linux the Windows file-link test runs and passes, so there are 34 skips.

**Intermittent CI failure (disclosed).** Attempt 1 failed one test outside
this work: `concurrent first reads still produce exactly one settings
document` (`Backend/src/modules/settings/settings.publicRead.test.js`), which
found two settings documents instead of one. The suspected cause, not proven,
is a race in the existing settings first-read upsert, which has no unique key.
This branch does not modify the settings implementation or the test. The test
passed in 20 of 20 local repetitions and in the CI re-run. It is recommended
for a separate investigation and fix; details are posted on PR #66.

### Browser validation (isolated local environment, 192 of 192 passed)

| Suite | Checks |
|---|---|
| Core: all 15 modules, filters, comparisons, refresh, reset, chart dates, CSV/Excel/PDF exports and filenames, schedules (create, edit, enable, disable, history, cancel, delete), before-and-after evidence | 88 |
| Responsive: all 15 modules at desktop 1440×900, laptop 1280×720, tablet 768×1024 and mobile 390×844 | 62 |
| Roles: Super Admin positive; Admin, Finance, HR, Blog Editor and dashboard-only Marketing refused in navigation, routes and API | 34 |
| Refresh protection: burst limit, deferral, messages, retry, figures kept | 8 |

Environment: loopback-only servers, a network guard refusing every external
host and MongoDB ports 27017 to 27019, an in-memory database, synthetic Google
responses and disposable accounts. No request left the machine.

### Defect resolution (browser QA, December 2026)

| Defect | Cause | Resolution |
|---|---|---|
| Refresh returned the same figures | Reports cached for 10 minutes with no bypass | `refresh=1` skips the cached copy; filters and period kept; success and failure feedback; duplicate requests blocked |
| Blank space and a second scrollbar | Screen-reader-only content positioned against the document | Admin content area positioned; badges and table regions contain their own content; dynamic viewport height on mobile |
| Chart dates outside the selected day | Mock data plus no date check in the chart builder | Dates outside the period dropped; single days drawn as markers; axis labels |
| Missing days shown as zero | Row limit cut long daily reports | Truncated reports leave days blank with a note |
| Search Console trend | No range check or gap handling | One point per day; unfinalised days blank |
| Invisible "Confirm delete" | Two background colours on one button | One background per button; 5.17:1 contrast |
| Downloads named `download` | CORS did not expose `Content-Disposition` | Header exposed for allowed origins only; all departments benefit |
| Refreshes could exhaust the shared Google allowance | One quota for all users | Per-user burst limit and a reserve for ordinary loading (section 5.3) |
| Unrealistic synthetic figures | Mock values not derived from each other | Test fixture rebuilt: consistent metrics, paired page titles, filters applied |

`/analytics/events` is not a module (the canonical route is
`/analytics/event-tracking`); the unknown-module page now links back to the
module list.

## 5. Security and data integrity

### 5.1 Access and data minimisation

- Access is checked on every analytics endpoint before configuration, cache or
  any Google call (section 3).
- Reports carry aggregate figures only. Configuration setting names (never
  values) are shown to Super Admin only.
- Google credentials stay in the server environment; read-only scopes; no
  Google SDK; responses never echo credentials or upstream error text.

### 5.2 Consent and privacy

- Basic consent mode: no Google tag, `gtag()` call or analytics request before
  a visitor accepts.
- Production measurement ID only on vyoma.org hosts; a separate test ID
  elsewhere; never on localhost or in mock-data mode; admin pages never tagged.
- Page locations stripped of query strings except UTM parameters.
- Withdrawal opts the tag out and deletes only `_ga` and `_ga_*` cookies.
- Logs never contain recipient addresses, subjects, report contents, reset
  tokens or provider error text.

### 5.3 Rate limits and Google quota protection

| Limit | Value |
|---|---|
| Analytics requests per administrator | 300 per 15 minutes |
| Exports per administrator | 20 per 15 minutes |
| Refreshes per administrator | 30 per 15 minutes and 5 per minute |
| Refresh admission | Only while less than half of the minute's Google requests are used; ordinary report loading keeps the other half |
| Google requests (whole property) | 8 concurrent, 120 per minute; 5-minute cool-down when Google reports a low hourly allowance |

Refused requests return 429 with `Retry-After` and the same wait in the body;
the dashboard keeps the figures on screen and says when to retry.

### 5.4 Exports and scheduled reports

- Export needs `analytics:export` (or Super Admin) and is audited with module,
  format, period, filters and size, never the contents.
- Managing schedules needs read, export and schedule permissions; recipients
  need read and export, re-checked at every run. A schedule is created
  disabled; delivery runs only when `ANALYTICS_SCHEDULED_REPORTS=enabled`.
- Runs use leases and unique run records; a schedule disables itself after
  five consecutive failures.

### 5.5 Backup isolation and evidence integrity

- Migration tests can no longer write backups into persistent directories
  (`migrationBackupIsolation.mjs`, PR #64 and #65, commit `c0738bc`).
- Before and after the full regression, the protected evidence directories
  were inventoried by SHA-256: `E:\vyoma-migration-backups` 3,799 files and
  `C:\Users\Dell\vyoma-migration-backups` 581 files, **4,380 files with zero
  changed, missing or added**.
- Known residue (outside protected locations): older media and team test
  files leave folders in the operating-system temporary directory. Clean-up
  is part of migration safety Phase 2.

### 5.6 Synthetic data isolation

The offline Google mock (`Backend/src/modules/analytics/__fixtures__/googleMock.js`)
is imported only by test files. No application, deployment or CI file
references it; the browser QA harness, network guard and QA accounts are kept
outside the repository.

## 6. Configuration and activation guide

Never commit or share credentials. All variables below are unset by default.

### 6.1 Server variables (Backend)

| Variable | Purpose |
|---|---|
| `ANALYTICS_LIVE` | `enabled` lets the report API call Google (all other required values must be present) |
| `GA4_PROPERTY_ID` | Numeric GA4 property ID |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | Service account address |
| `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` | Service account private key (server secret store only) |
| `SEARCH_CONSOLE_SITE_URL` | Search Console property, for example `sc-domain:vyoma.org` (optional; module 12 shows "not connected" without it) |
| `ANALYTICS_TIMEZONE` | IANA time zone of the property (defaults safely when invalid) |
| `ANALYTICS_TIMEOUT_MS`, `ANALYTICS_CACHE_TTL_SECONDS` | Optional tuning (bounded) |
| `ANALYTICS_SCHEDULED_REPORTS` | `enabled` starts the scheduled delivery runner (uses the existing mail settings) |
| `DEPARTMENT_PERMISSION_ENVIRONMENT` | Department permission environment used when activating an approved grant set (`Backend/scripts/activateDepartmentPermissions.js`; reversed by `deactivateDepartmentPermissions.js`) |

### 6.2 Frontend build variables

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_ANALYTICS_TRACKING` | `enabled` allows the website tracking layer |
| `NEXT_PUBLIC_ANALYTICS_ENVIRONMENT` | `production` (approved production host and ID) or `test` |
| `NEXT_PUBLIC_GA4_MEASUREMENT_ID` | Production measurement ID |
| `NEXT_PUBLIC_GA4_TEST_MEASUREMENT_ID` | Test property measurement ID |
| `NEXT_PUBLIC_ANALYTICS_CONSENT_UI` | `enabled` shows the consent panel and footer preferences control (wording pending approval) |

Frontend variables are compiled into the build: changing them needs a rebuild
and redeployment.

### 6.3 Google and property configuration

1. Create a service account; grant it **Viewer** on the GA4 property and
   restricted user access in Search Console. Store the key only in the server
   environment.
2. Create a separate GA4 **test property** and measurement ID for test
   deployments.
3. Web stream: turn off enhanced measurement "page changes based on browser
   history events"; confirm the other enhanced measurement settings.
4. Confirm existing key events, Google Signals, data retention and redaction.
5. Register the five proposed custom dimensions (capability matrix), after
   approval.
6. Approve the event inventory, including the pending-confirmation events.

### 6.4 Verification sequence

1. Offline compatibility list: `node scripts/verifyAnalyticsCompatibility.js`.
2. After approval, live compatibility:
   `node scripts/verifyAnalyticsCompatibility.js --live --confirm-live-google-call`.
3. One successful live call each for Realtime, cohort, funnel (v1alpha) and
   Search Console requests.
4. Marketing compares every module with the GA4 interface for the same period.
5. Tracking on a test deployment with the test property: consent, page views
   in DebugView, donation and form events, withdrawal.
6. Positive Marketing browser acceptance testing after grant set v4 is approved.
7. Scheduled delivery to an internal address before enabling it generally.

### 6.5 Activation order and deployment notes

Each switch needs its own approval, in this order: report access
(`ANALYTICS_LIVE`); consent interface and tracking on a test deployment;
production tracking; Marketing grant set v4; scheduled delivery.

Deployment triggers to keep in mind:

- A push to `main` runs CI and then **deploys automatically to Lightsail**.
- Commits on `Staging` produce Vercel deployments labelled "Production".
- Every pushed branch produces a Vercel Preview deployment.
- With all switches unset the analytics code ships inactive, but the admin
  layout and the API CORS exposed header apply to every administrator once
  deployed.

### 6.6 Rollback

| Situation | Action |
|---|---|
| Live reports wrong or quota problems | Unset `ANALYTICS_LIVE` and restart the backend: every module shows "not connected" |
| Tracking or consent problem | Unset `NEXT_PUBLIC_ANALYTICS_TRACKING` (and the consent variable), rebuild and redeploy the frontend |
| Scheduled delivery problem | Unset `ANALYTICS_SCHEDULED_REPORTS` and restart; schedules and history are kept |
| Marketing access problem | Return Marketing to the approved dashboard-only cap with `Backend/scripts/deactivateDepartmentPermissions.js` |
| Code regression | Follow `ROLLBACK.md` (frontend and backend sections) |

This feature adds two collections (analytics report schedules and run records)
and no data migrations; rolling back code leaves them unused and harmless.

## 7. Outstanding requirements and limitations

### 7.1 Before or at activation

- **Live GA4 and Search Console verification** (section 6.4).
- **Approved Marketing permissions** (grant set v4) and positive Marketing
  browser acceptance testing.
- **Pending event collection**: tracking activation and approval of pending
  events; until then donation, form and gallery figures are empty.
- **Audience segments and custom dimensions**: property audiences confirmed;
  five custom dimensions registered.
- **Scheduled email delivery verification** with a real mailer.

### 7.2 External integrations

- **Hosted Razorpay GA4 attribution** (options below).
- **DanaMojo integration**.
- **Geographic boundary map** (mapping component).
- **Advertising cost, CPA and ROAS** (Google Ads link or cost import).
- **BigQuery** for navigation paths, exit pages and user journeys.
- **Core Web Vitals** (Chrome UX Report or PageSpeed Insights API).

### 7.3 Donation attribution options (none implemented; each needs approval)

| Option | Covers | Needs |
|---|---|---|
| A. Verified totals from website records only | On-site checkout and hosted Razorpay pages | Nothing (current behaviour) |
| B. Server-side Measurement Protocol event from the Razorpay webhook | Hosted Razorpay pages | Measurement Protocol secret, client ID carried through the hosted page, consent evidence |
| C. Return page after hosted payment, confirmed with the backend | Hosted Razorpay pages | Payment Page redirect configuration, backend status lookup |
| D. DanaMojo callback or report import | DanaMojo | Vendor-confirmed callback or export |

### 7.4 Other observations

- **Super Admin bootstrap email logging**: `Backend/scripts/bootstrapAuth.js`
  prints the Super Admin email once when it creates that account (outside the
  analytics scope).
- **Dependency advisories**: 14 existing advisories (4 critical, 7 high,
  3 moderate; priority `mongoose`/`mongodb`); no dependency was changed in
  this work.
- **Migration safety Phase 2** and clean-up of historical temporary test
  folders.
- The shared Google allowance is per server process; several backend
  instances would each apply their own guard.
- Funnel reports use the Data API v1alpha.
- The consent panel and footer control are covered by logic and source tests;
  the consent flow still needs the test-property check in section 6.4.
- A loaded Google tag cannot be removed mid-page; after withdrawal it is opted
  out and removed on the next page load.

The Credibility Audit Reports navigation correction is a separate task and is
not part of this work.
