# Website analytics capability matrix

This matrix covers every frozen requirement in the 15 approved analytics
modules. Every requirement is retained, including those the first integration
cannot provide.

## Categories

| # | Category |
|---|---|
| 1 | Directly supported by the GA4 Data API (standard fields) |
| 2 | Supported by the GA4 Realtime API |
| 3 | Requires custom event tracking (the event must first be collected on the site) |
| 4 | Requires custom dimensions or metrics registered in the GA4 property |
| 5 | Requires the Search Console API |
| 6 | Requires another Google API or data source |
| 7 | Requires BigQuery export or additional infrastructure |
| 8 | Requires confirmation of the existing GA4/GTM configuration |
| 9 | Unavailable or privacy restricted |

### Field names and validation

- **Standard names:** field names are the standard GA4 API names, for example
  `activeUsers`, `sessionDefaultChannelGroup` and `keyEvents`.
- **Not trusted on their own:** before any live report is trusted, the
  property's own schema is read (`getMetadata`). Each query's field
  combination is then validated with Google (`checkCompatibility`). Both
  adapters are implemented and tested against mocks.
- **No invented names:** no custom field name in this document is assumed to
  exist. Custom definitions must be registered (category 4) and confirmed
  (category 8).

### Status column

- **Implemented:** built and tested against mocked API responses only; every
  report is marked "pending live verification" until the live property is
  checked (see the procedure below).
- **Blocked:** needs the dependency stated in the row (usually the website
  tracking layer, which is built but not activated).
- **Unavailable:** not obtainable from the connected APIs; stated in the report.

## 1. Website Overview

| Requirement | Cat. | Source / notes | Status |
|---|---|---|---|
| Total, active and new users | 1 | `totalUsers`, `activeUsers`, `newUsers` | Implemented |
| Returning users | 1 | `activeUsers` by `newVsReturning` = "returning" | Implemented |
| Sessions, page views, views per session | 1 | `sessions`, `screenPageViews`, `screenPageViewsPerSession` | Implemented |
| Average engagement time | 1 | Derived as `userEngagementDuration ÷ activeUsers` (the GA4 interface definition); labelled as derived | Implemented |
| Engagement rate, bounce rate | 1 | `engagementRate`, `bounceRate` | Implemented |
| Key events and key-event rates | 1, 8 | `keyEvents`, `sessionKeyEventRate`, `userKeyEventRate`. Meaningful only once the property's key events are confirmed | Implemented |
| Date trends | 1 | `date` dimension | Implemented |
| Previous-period comparison and % change | 1 | Two date ranges in one request; % change computed, and shown as null when the previous value is 0 | Implemented |

## 2. Real-time Analytics

| Requirement | Cat. | Source / notes | Status |
|---|---|---|---|
| Active users, last 30 minutes | 2 | Realtime `activeUsers` | Implemented |
| Real-time chart | 2 | `minutesAgo` | Implemented |
| Current popular pages | 2 | `unifiedScreenName` (page title), `screenPageViews` | Implemented |
| Countries | 2 | `country` | Implemented |
| Recent events and key events | 2 | `eventName`, `eventCount`, `keyEvents` | Implemented |
| Traffic sources | 8 | Source dimensions in the Realtime schema must be confirmed for this property before they are shown | Blocked (confirmation) |
| Recent individual user activity | 9 | GA4 returns aggregates only; individual activity is never shown | Unavailable |

## 3. Audience Analytics

| Requirement | Cat. | Source / notes | Status |
|---|---|---|---|
| New and returning, active users, engagement | 1 | `newVsReturning` × `activeUsers`, `sessions`, `engagementRate` | Implemented |
| Age, gender | 1, 8, 9 | `userAgeBracket`, `userGender`. Needs Google Signals; withheld below privacy thresholds | Implemented, with an "unavailable" explanation when empty |
| Interests | 1, 8, 9 | `brandingInterest`. Same conditions as age and gender | Implemented, as above |
| Language | 1 | `language` | Implemented |
| User retention, visit frequency | 1 | Data API cohort queries (`cohortSpec`) | Implemented (module 14) |
| Audience segments | 8 | GA4 audiences configured on the property must be confirmed | Blocked (confirmation) |

## 4. Geographic Analytics

| Requirement | Cat. | Source / notes | Status |
|---|---|---|---|
| Country, region, city, language | 1 | `country`, `region`, `city`, `language` | Implemented |
| Geographic trends | 1 | `date` × `country` | Implemented |
| Engagement and key events by location | 1, 8 | `engagementRate`, `keyEvents`, `sessionKeyEventRate` | Implemented |
| Geographic visualisations | 1, 7 | Ranked bars, tables and a dependency-free country tile map grouped by region, drawn from `countryId` (ISO 3166-1 alpha-2) when Google returns it. A boundary map needs a mapping component (no new dependency added) | Partial |

## 5. Traffic Acquisition

| Requirement | Cat. | Source / notes | Status |
|---|---|---|---|
| Organic search, direct, organic social, referral, email, paid search, paid social | 1 | `sessionDefaultChannelGroup` (Google's default channel grouping) | Implemented |
| Campaign traffic | 1, 8 | `sessionCampaignName`. Depends on consistent UTM tagging | Implemented |
| Source and medium | 1 | `sessionSourceMedium` | Implemented |
| Users, sessions, engagement, key events, conversion rate | 1, 8 | Standard metrics | Implemented |
| Acquisition charts | 1 | `date` × channel | Implemented |
| Paid search and paid social cost data | 6 | Requires linked Google Ads or imported cost data | Blocked |

## 6. Device & Technology

| Requirement | Cat. | Source / notes | Status |
|---|---|---|---|
| Mobile, desktop and tablet breakdown | 1 | `deviceCategory` | Implemented |
| Browser, operating system, screen resolution | 1 | `browser`, `operatingSystem`, `screenResolution` | Implemented |
| Users, sessions, engagement | 1 | Average engagement time derived per row (duration ÷ active users) | Implemented |
| Device key events and conversion rates | 1, 8 | `keyEvents`, `sessionKeyEventRate` | Implemented |
| Comparison charts and tables | 1 | Previous-period columns; daily trend by device | Implemented |

## 7. Page Performance

| Requirement | Cat. | Source / notes | Status |
|---|---|---|---|
| Popular pages, page views, users, average engagement time | 1 | `pagePath`, `pageTitle` | Implemented |
| Landing page performance | 1 | `landingPage` | Implemented |
| Page engagement, key events, conversion performance | 1, 8 | `keyEvents` by page | Implemented |
| Exit pages | 7, 8 | The Data API has no exit metric or dimension; only GA4 explorations or BigQuery | Unavailable (stated in the report; pending live metadata confirmation) |
| Navigation paths | 7 | BigQuery export or the official GA4 path exploration; never reconstructed from aggregates | Unavailable (stated) |
| Coverage of all public pages | 8 | Needs the GA4 tag on the new site | Blocked (tracking not activated) |

## 8. Conversion Analytics

| Requirement | Cat. | Notes | Status |
|---|---|---|---|
| Key-event counts, session and user key-event rates, trends, comparisons | 1, 8 | Standard metrics | Implemented |
| Breakdown by page, campaign, source, device and country | 1 | — | Implemented |
| Approved conversion-event filter | 1 | `event` filter limited to existing key events (from property metadata) or approved candidates | Implemented |
| Existing versus proposed conversions | 8 | Existing key events read from metadata (`keyEvents:<name>`) and never changed; proposed website events listed separately and never given figures until collected | Implemented |
| Verified donations and form conversions from the new site | 3, 8 | Need the tracking layer to be activated | Blocked (tracking) |

## 9. Donation Funnel

| Requirement | Cat. | Notes | Status |
|---|---|---|---|
| Funnel steps 1 to 5 (page visit, scheme selection, details completed, payment initiated, verified payment) | 3 | Events `donation_page_view`, `donation_scheme_select`, `donation_details_complete`, `begin_checkout`, `donation_success` | Reporting implemented; data blocked until tracking is activated |
| Stage counts, completion, drop-off, abandonment | 1 (after 3) | Closed funnel from the Data API v1alpha `runFunnelReport`; requested only when every step event exists in the period; never assembled from separate event totals | Implemented (pending live verification of v1alpha) |
| Payment failure | 3 | `payment_failed` event count and users; unknown (not zero) when not collected | Implemented |
| Scheme performance | 4 | `customEvent:donation_scheme`, used only once registered | Implemented (conditional) |
| Campaign performance | 1 | `donation_success` by campaign | Implemented |
| Aggregate donation amounts by currency | 6 | Verified website records (`paid_verified`, `receipt_sent`), calendar days in the property time zone, one row per currency, never combined; no donor detail | Implemented |

## 10. Event Tracking

| Requirement | Cat. | Notes | Status |
|---|---|---|---|
| Event names, counts, users, events per user, key-event classification | 1, 8 | — | Implemented |
| Event trends | 1 | Daily counts of the six most frequent events | Implemented |
| Breakdowns by page, device and country | 1 | With the event filter | Implemented |
| Event availability and configuration status | 8 | Inventory with plan status, "collected in this period" and "key event in the property"; tracking layer state; registered custom dimensions | Implemented (shown even when not connected, without figures) |
| Inventory reconciliation | 3, 8 | See "Event inventory reconciliation" below | Documented |

## 11. Campaign Analytics

| Requirement | Cat. | Status |
|---|---|---|
| Campaign names, source and medium, UTM detail (term, content), visitors, sessions, engagement, key events, conversion rates, comparisons | 1 | Implemented |
| Email campaigns (Email channel) and social campaigns (Organic and Paid Social channels) | 1, 8 | Implemented; depends on consistent UTM tagging |
| Donation campaign performance | 3, 1 | Implemented; data blocked until `donation_success` is collected |
| Spend, CPA and ROAS | 6 | Unavailable until an authorised advertising data source is linked or imported |

## 12. SEO & Search Console

| Requirement | Cat. | Notes | Status |
|---|---|---|---|
| Clicks, impressions, CTR, average position, queries, landing pages, date trends, country and device | 5 | Search Analytics API; totals from Google's own no-dimension query (CTR and position never averaged); `dataState: final`; device and page filters | Implemented |
| Sitemap information | 5 | Sitemaps API (web pages counted separately from images) | Implemented |
| Indexing | 6 | URL Inspection API is per URL and quota-limited; not run automatically | Official report link |
| Search errors | 9, 6 | Not exposed by the APIs | Official report link |
| Core Web Vitals | 6 | Chrome UX Report or PageSpeed Insights API, not connected | Unavailable; official report linked |

## 13. Content & Blog Analytics

| Requirement | Cat. | Notes | Status |
|---|---|---|---|
| Content and blog views, reading engagement, content comparison | 1 | One filtered query per section (users are not additive across pages) | Implemented |
| Content grouping | 8 | Proposed by path: blog, resources and e-books, What is Sanskrit, Where IKS, events, newsletter, gallery, press | Implemented; grouping needs Marketing confirmation |
| Blog categories, authors | 4 | `customEvent:content_category`, `customEvent:content_author` (identifier, not a name) | Implemented (conditional on registration) |
| Resource, e-book and PDF access | 3, 8 | `file_download` (with `fileExtension = pdf`), `resource_click`, `ebook_access` | Implemented |
| Video engagement | 8 | Enhanced measurement (embedded YouTube): starts, progress, completions | Implemented |
| Event engagement; newsletter views and downloads | 1, 3 | Section views; `event_register`; downloads from newsletter pages | Implemented |
| Gallery interactions | 3 | `gallery_view` (proposed) | Blocked (tracking) |

## 14. User Behaviour & Retention

| Requirement | Cat. | Notes | Status |
|---|---|---|---|
| Returning users, engagement, entry pages, frequently visited pages | 1 | — | Implemented |
| Retention and cohorts | 1 | Six weekly acquisition cohorts (`cohortSpec`); each cohort compared only with its own week 0 | Implemented |
| Supported funnel reports | 1, 3 | Donation funnel (module 9) | Implemented |
| Behaviour visualisations | 1 | Retention heatmap table, trends | Implemented |
| Navigation paths, user journeys | 7 | Never reconstructed from aggregates | Unavailable (stated) |

## 15. Reports & Export

| Requirement | Cat. | Notes | Status |
|---|---|---|---|
| Today, yesterday, last 7/30/90 days, this month, this year, custom; previous period and previous year | 1 | Server-side resolver in the property time zone | Implemented |
| Filters: country, device, campaign, source, page, traffic channel, event; report focus (traffic, engagement, conversions) | 1 | Allowlisted values; GA4 string and in-list filters only; each module accepts the filters it supports | Implemented |
| CSV, Excel and PDF exports; management summary; report charts | 7 | Rendered from the same report body as the dashboard; CSV formula protection; dependency-free .xlsx (inline strings, no formulas); PDF with charts (built-in font) | Implemented |
| Permission-protected exports | — | `analytics:export` or Super Admin; audited without contents; per-user rate limits on all analytics requests and a stricter limit on exports; a rate-limited response carries `Retry-After` and the same wait in the response body | Implemented |
| Scheduled reports | 7 | Daily, weekly, monthly in an explicit time zone; managers need read, export and schedule permissions; recipients need read and export (re-checked at every run); delivered through the existing mailer, one message per recipient; disabled by default | Implemented (delivery off; not verified with a live mailer) |

## Configuration that must be confirmed before live integration

1. **Existing GA4 property:**
   - property ID (numeric, not the `G-` measurement ID);
   - measurement ID and data streams;
   - whether Google Signals is enabled;
   - data retention.
2. **Existing GTM container,** if any, and where the old site loads its tags.
   The WPCode review found none active. Divi Theme Options → Integration,
   Google plugins (Site Kit or MonsterInsights) and Cloudflare (Zaraz or Web
   Analytics) have **not** been reviewed.
3. **Existing key events and conversions** (Marketing reports conversion tracking
   exists), and their exact event names.
4. **Enhanced measurement settings,** to avoid duplicate events.
5. **Consent requirements** (consent mode or a banner). None exists on the new
   site today.
6. **Search Console property** (domain or URL prefix) and service-account access.
7. **Service account** with Viewer access to the property, stored only in the
   server environment.

## Historical data preservation

- **No new property:** do not create a replacement property. The new site must
  send to the **existing** property (same measurement ID), so history continues.
- **No duplicate collection:** do not run two tags (old site plus new site, or
  `gtag` plus GTM) during cut-over without a plan to prevent double counting.
- **Keep test traffic out:**
  - use a separate test property or data stream;
  - only production deployments load the production measurement ID;
  - `ANALYTICS_LIVE` stays off in development.
- **No historical changes:** no existing definitions, events or conversions are
  changed without Marketing's approval.

## Event inventory reconciliation

The code is the single source: `src/modules/analytics/analyticsEventInventory.js`
(backend) and `Frontend/lib/analyticsEvents.js` (tracking layer); a test keeps
them identical. The earlier figure of 16 proposed events excluded the three
enhanced-measurement events in the frozen list; all 19 named events and the
additional interactions are reconciled here.

| Event | Requirement | Status | Note |
|---|---|---|---|
| donation_page_view | named | Proposed custom | Funnel step 1; overlaps page_view on /donate paths |
| donation_scheme_select | named | Proposed custom | Funnel step 2 |
| donation_details_complete | additional | Proposed custom | Funnel step 3; no field values |
| begin_checkout | named | Proposed custom | Payment initiation; never a success |
| donation_success | named | Proposed custom, key-event candidate | Only after `/donations/verify` returns a verified status; once per donation; no amount or identifiers |
| payment_failed | named | Proposed custom | No gateway codes |
| contact_form_submit | named | Proposed custom, key-event candidate | After a successful server response |
| CSR enquiries | additional | Excluded as a separate event | `contact_form_submit` with `enquiry_category = csr` |
| volunteer_apply, internship_apply, job_apply, newsletter_subscribe | named | Proposed custom, key-event candidates | After a successful server response; one of newsletter_subscribe or sign_up, never both |
| event_register | named | Pending confirmation | No on-site registration form exists |
| blog_view | named | Excluded as a duplicate | Measured by page_view with content group "blog" |
| resource_click, ebook_access | named | Pending confirmation | Sent only where file_download and outbound clicks do not already count them |
| file_download, video_start, view_search_results | named | Enhanced measurement | Never sent by the tracking layer |
| video_progress, video_complete | additional | Enhanced measurement | YouTube embeds |
| gallery_view | additional | Proposed custom | Album opened |
| learning_platform_click, social_link_click | named | Pending confirmation | Duplicates enhanced outbound clicks unless a reporting rule is approved |
| course_action | additional | Pending confirmation | Needs a definition |
| page_view, click | reference | Automatic / enhanced measurement | Page location sanitised |

"Already collected" cannot be determined offline: the Event Tracking module
reports it per event from live data once the property is connected.

## Proposed custom dimensions (register in the GA4 property, after approval)

`donation_scheme`, `content_category`, `content_author` (an identifier, not a
name), `form_type`, `enquiry_category` (all event-scoped). Reports query a
custom dimension only when the property metadata lists it.

## Google settings that affect reports

- **Google Signals:** age, gender and interests need it, and are withheld
  below privacy thresholds.
- **Advertising data:** spend, CPA and ROAS need a linked advertising account
  or imported cost data.
- **BigQuery export:** needed for navigation paths, user journeys and exit
  pages.
- **Data redaction:** GA4 web-stream redaction of email addresses and of the
  `q` search parameter is recommended; the tracking layer already strips query
  strings except UTM parameters and a search term without personal data.

## Live compatibility verification procedure

1. List: `node scripts/verifyAnalyticsCompatibility.js` (no network) prints
   every Data API metric/dimension combination the 15 modules use (66 at
   this checkpoint) and the request types checkCompatibility cannot cover
   (cohort, v1alpha funnel, Realtime, Search Console).
2. After the live connection is approved: `node scripts/verifyAnalyticsCompatibility.js --live --confirm-live-google-call`
   (read-only checkCompatibility calls; credentials only in the server
   environment).
3. Make one successful live call per uncovered request type.
4. Until then every report states "pending live verification"; mock
   responses do not prove compatibility.

## Consent and tracking activation (decisions for management)

1. Consent model: whether analytics needs opt-in consent (recommended), and
   the wording, placement and design of a consent interface. A banner is
   implemented behind `NEXT_PUBLIC_ANALYTICS_CONSENT_UI` (off by default) with
   placeholder wording pending approval; until it is enabled consent stays
   "unknown" and nothing is sent. The site implements Google's basic consent
   mode: the Google tag is not loaded, and no gtag() call or analytics
   request is made, until a visitor accepts. Visitors can reopen their choice
   from a footer "Analytics preferences" control (shown only with the same
   switch); declining or withdrawing stores the choice, opts any loaded tag
   out and deletes only the `_ga` and `_ga_*` cookies, and the tag is fully
   unloaded on the next page load. Changing `CONSENT_POLICY_VERSION` asks
   every visitor again. Pending: the wording, a privacy-policy link, and
   whether `_gid` should also be deleted on withdrawal.
2. Google consent mode: defaults are all "denied"; advertising storage is
   never granted by analytics consent.
3. Privacy policy update describing the analytics events and retention.
4. Test property: a separate GA4 test property (not only a stream in the
   production property) for staging; production events only from vyoma.org.
5. Data retention period and GA4 data redaction settings.
6. Whether `donation_success` may carry a value (currently no amount is sent).
7. Activation sequence: confirm the existing property, key events and
   enhanced measurement; approve consent; then set
   `NEXT_PUBLIC_ANALYTICS_TRACKING=enabled` with the environment and
   measurement IDs. Report access (`ANALYTICS_LIVE`) is a separate switch.
   Public build variables are fixed at build time, so activation needs a
   rebuild.
8. Web stream setting: enhanced measurement's "page changes based on browser
   history events" must be off; the site sends page views itself on client
   navigation, and both together would double count.
9. Donation success in the default donation modes: hosted Razorpay Payment
   Pages and the DanaMojo widget complete outside the site, so
   `donation_success` is sent only by the on-site checkout mode
   (`NEXT_PUBLIC_DONATE_MODE=checkout`) after server verification. Other
   modes record `begin_checkout` on the outbound click only; verified amounts
   still come from the website's own payment records.

## Overall status

Every requirement above is implemented in code and verified offline only;
none is live verified or active. Modules 1, 6 and 15 have no unimplemented
requirement; the other twelve are partially implemented because at least one
requirement depends on an unconnected data source, on property configuration
to be confirmed, or on tracking that is not activated. Hosted Razorpay
payments are counted in verified totals from the website's own records but
are not attributed in GA4; DanaMojo donations are recorded neither in GA4 nor
in the website's records. See `ANALYTICS_HANDOVER.md` for the per-module
summary, the browser QA checklist and the activation prerequisites.

## Scheduled reports

Created disabled; delivery only with `ANALYTICS_SCHEDULED_REPORTS=enabled`
(the server starts the scheduler only then, and stops it during graceful
shutdown). Recipients are active administrator accounts with analytics read
and export access (checked when saved, when enabled and at each run, under the
department permission cap and rollout switch); Marketing schedules reach
Marketing accounts only; no free-text addresses. Reports are sent through the
existing mail settings; when mail is not configured a run fails with a safe
code and nothing is sent. One delivery per occurrence across retries,
restarts and instances (unique run records, leases). Failures are recorded
with a safe code; five consecutive failures disable a schedule. Report
contents are never stored or logged.

## Activation settings (names only; all unset by default)

- Server (report API): `ANALYTICS_LIVE`, `GA4_PROPERTY_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`,
  `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`, `SEARCH_CONSOLE_SITE_URL`, `ANALYTICS_TIMEZONE`,
  `ANALYTICS_SCHEDULED_REPORTS`.
- Website (tracking layer, public build variables, contain no secrets):
  `NEXT_PUBLIC_ANALYTICS_TRACKING` (must be exactly `enabled`),
  `NEXT_PUBLIC_ANALYTICS_ENVIRONMENT` (`production` or `test`),
  `NEXT_PUBLIC_GA4_MEASUREMENT_ID`, `NEXT_PUBLIC_GA4_TEST_MEASUREMENT_ID`
  (must differ from the production ID), `NEXT_PUBLIC_ANALYTICS_CONSENT_UI`
  (must be exactly `enabled` to show the consent banner).
