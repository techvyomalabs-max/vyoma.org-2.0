// Analytics module contract: the fifteen dashboard modules keep every
// title, filter, section and documented unavailable feature recorded in the
// baseline below. New filters and new sections are allowed; removals and
// renames are not. A feature may leave the unavailable list only when the
// module has gained a new section that now reports it.
// Pure unit test: in-memory Google API mock, no database, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { defaultAnalyticsDeps } from './analytics.routes.js';
import { createAnalyticsCache, createQuotaGuard } from './analyticsAdapters.js';
import { buildModuleReport } from './analyticsReports.js';
import { MODULE_TITLES, MODULE_FILTERS } from './analyticsModules.js';
import { createGoogleMock, DONATION_EVENTS } from './__fixtures__/googleMock.js';

const BASELINE = {
  "default:website-overview": {
    "title": "Website Overview",
    "filters": [
      "country",
      "device",
      "campaign",
      "source",
      "channel",
      "page"
    ],
    "sections": [
      "summary:cards",
      "trend:trend"
    ],
    "unavailable": []
  },
  "default:real-time": {
    "title": "Real-time Analytics",
    "filters": [],
    "sections": [
      "summary:cards",
      "minutes:bars",
      "pages:table",
      "countries:table",
      "events:table"
    ],
    "unavailable": [
      "Traffic sources (real time)",
      "Recent individual user activity"
    ]
  },
  "default:audience": {
    "title": "Audience Analytics",
    "filters": [
      "country",
      "device",
      "channel"
    ],
    "sections": [
      "visitors:table",
      "age:table",
      "gender:table",
      "interests:table",
      "language:table"
    ],
    "unavailable": [
      "User retention, visit frequency and cohorts",
      "Audience segments"
    ]
  },
  "default:geographic": {
    "title": "Geographic Analytics",
    "filters": [
      "device",
      "channel",
      "campaign",
      "source"
    ],
    "sections": [
      "top-countries:bars",
      "countries:table",
      "regions:table",
      "cities:table",
      "languages:table",
      "trend:trend"
    ],
    "unavailable": [
      "Geographic boundary map"
    ]
  },
  "default:traffic-acquisition": {
    "title": "Traffic Acquisition",
    "filters": [
      "country",
      "device",
      "page"
    ],
    "sections": [
      "channel-bars:bars",
      "channels:table",
      "source-medium:table",
      "campaigns:table",
      "trend:trend"
    ],
    "unavailable": [
      "Advertising cost, CPA and ROAS"
    ]
  },
  "default:device-technology": {
    "title": "Device & Technology",
    "filters": [
      "country",
      "channel",
      "campaign",
      "source"
    ],
    "sections": [
      "device-bars:bars",
      "devices:table",
      "browsers:table",
      "operating-systems:table",
      "screens:table",
      "trend:trend"
    ],
    "unavailable": []
  },
  "default:page-performance": {
    "title": "Page Performance",
    "filters": [
      "country",
      "device",
      "channel",
      "page"
    ],
    "sections": [
      "pages:table",
      "page-comparison:table",
      "landing-pages:table",
      "trend:trend"
    ],
    "unavailable": [
      "Exit pages",
      "Navigation paths",
      "Coverage of every public page"
    ]
  },
  "default:conversion": {
    "title": "Conversion Analytics",
    "filters": [
      "country",
      "device",
      "channel",
      "campaign",
      "source",
      "page",
      "event"
    ],
    "sections": [
      "summary:cards",
      "trend:trend",
      "key-events:table",
      "classification:table",
      "by-page:table",
      "by-campaign:table",
      "by-source:table",
      "by-device:table",
      "by-country:table"
    ],
    "unavailable": [
      "Existing key events",
      "Proposed website conversions"
    ]
  },
  "default:donation-funnel": {
    "title": "Donation Funnel",
    "filters": [
      "country",
      "device",
      "channel",
      "campaign",
      "source"
    ],
    "sections": [
      "funnel-status:status",
      "payment-failures:cards",
      "campaigns:table",
      "verified-donations:table"
    ],
    "unavailable": [
      "Funnel stage counts, completion, drop-off and abandonment",
      "Scheme performance (GA4)"
    ]
  },
  "default:event-tracking": {
    "title": "Event Tracking",
    "filters": [
      "country",
      "device",
      "channel",
      "page",
      "event"
    ],
    "sections": [
      "events:table",
      "trend:trend",
      "inventory:table",
      "configuration:status"
    ],
    "unavailable": [
      "Event breakdowns by page, device and country"
    ]
  },
  "default:campaign": {
    "title": "Campaign Analytics",
    "filters": [
      "country",
      "device",
      "channel",
      "source"
    ],
    "sections": [
      "campaigns:table",
      "source-medium:table",
      "utm:table",
      "email:table",
      "social:table",
      "donation-campaigns:table",
      "trend:trend"
    ],
    "unavailable": [
      "Advertising spend, CPA and ROAS",
      "Donation campaign performance"
    ]
  },
  "default:seo-search-console": {
    "title": "SEO & Search Console",
    "filters": [
      "device",
      "page"
    ],
    "sections": [
      "summary:cards",
      "clicks-trend:trend",
      "impressions-trend:trend",
      "queries:table",
      "pages:table",
      "countries:table",
      "devices:table",
      "sitemaps:table",
      "availability:status",
      "official-reports:links"
    ],
    "unavailable": [
      "Core Web Vitals figures"
    ]
  },
  "default:content-blog": {
    "title": "Content & Blog Analytics",
    "filters": [
      "country",
      "device",
      "channel"
    ],
    "sections": [
      "sections:table",
      "blog-posts:table",
      "downloads:cards",
      "resource-access:table",
      "files:table",
      "videos:table"
    ],
    "unavailable": [
      "Blog categories",
      "Author performance",
      "Gallery interactions and on-site e-book reading"
    ]
  },
  "default:user-behaviour-retention": {
    "title": "User Behaviour & Retention",
    "filters": [
      "country",
      "device",
      "channel"
    ],
    "sections": [
      "engagement:cards",
      "returning:table",
      "retention:table",
      "entry-pages:table",
      "frequent-pages:table",
      "funnels:status"
    ],
    "unavailable": [
      "Navigation paths and user journeys"
    ]
  },
  "default:reports-export": {
    "title": "Reports & Export",
    "filters": [
      "country",
      "device",
      "campaign",
      "source",
      "channel",
      "page",
      "event",
      "focus"
    ],
    "sections": [
      "traffic:cards",
      "engagement:cards",
      "conversions:cards",
      "trend:trend",
      "channels:table",
      "pages:table",
      "countries:table",
      "devices:table",
      "verified-donations:table"
    ],
    "unavailable": []
  },
  "full:website-overview": {
    "title": "Website Overview",
    "filters": [
      "country",
      "device",
      "campaign",
      "source",
      "channel",
      "page"
    ],
    "sections": [
      "summary:cards",
      "trend:trend"
    ],
    "unavailable": []
  },
  "full:real-time": {
    "title": "Real-time Analytics",
    "filters": [],
    "sections": [
      "summary:cards",
      "minutes:bars",
      "pages:table",
      "countries:table",
      "events:table"
    ],
    "unavailable": [
      "Traffic sources (real time)",
      "Recent individual user activity"
    ]
  },
  "full:audience": {
    "title": "Audience Analytics",
    "filters": [
      "country",
      "device",
      "channel"
    ],
    "sections": [
      "visitors:table",
      "age:table",
      "gender:table",
      "interests:table",
      "language:table"
    ],
    "unavailable": [
      "User retention, visit frequency and cohorts",
      "Audience segments"
    ]
  },
  "full:geographic": {
    "title": "Geographic Analytics",
    "filters": [
      "device",
      "channel",
      "campaign",
      "source"
    ],
    "sections": [
      "top-countries:bars",
      "countries:table",
      "regions:table",
      "cities:table",
      "languages:table",
      "trend:trend"
    ],
    "unavailable": [
      "Geographic boundary map"
    ]
  },
  "full:traffic-acquisition": {
    "title": "Traffic Acquisition",
    "filters": [
      "country",
      "device",
      "page"
    ],
    "sections": [
      "channel-bars:bars",
      "channels:table",
      "source-medium:table",
      "campaigns:table",
      "trend:trend"
    ],
    "unavailable": [
      "Advertising cost, CPA and ROAS"
    ]
  },
  "full:device-technology": {
    "title": "Device & Technology",
    "filters": [
      "country",
      "channel",
      "campaign",
      "source"
    ],
    "sections": [
      "device-bars:bars",
      "devices:table",
      "browsers:table",
      "operating-systems:table",
      "screens:table",
      "trend:trend"
    ],
    "unavailable": []
  },
  "full:page-performance": {
    "title": "Page Performance",
    "filters": [
      "country",
      "device",
      "channel",
      "page"
    ],
    "sections": [
      "pages:table",
      "page-comparison:table",
      "landing-pages:table",
      "trend:trend"
    ],
    "unavailable": [
      "Exit pages",
      "Navigation paths",
      "Coverage of every public page"
    ]
  },
  "full:conversion": {
    "title": "Conversion Analytics",
    "filters": [
      "country",
      "device",
      "channel",
      "campaign",
      "source",
      "page",
      "event"
    ],
    "sections": [
      "summary:cards",
      "trend:trend",
      "key-events:table",
      "classification:table",
      "by-page:table",
      "by-campaign:table",
      "by-source:table",
      "by-device:table",
      "by-country:table"
    ],
    "unavailable": [
      "Proposed website conversions"
    ]
  },
  "full:donation-funnel": {
    "title": "Donation Funnel",
    "filters": [
      "country",
      "device",
      "channel",
      "campaign",
      "source"
    ],
    "sections": [
      "funnel:funnel",
      "payment-failures:cards",
      "schemes:table",
      "campaigns:table",
      "verified-donations:table"
    ],
    "unavailable": []
  },
  "full:event-tracking": {
    "title": "Event Tracking",
    "filters": [
      "country",
      "device",
      "channel",
      "page",
      "event"
    ],
    "sections": [
      "events:table",
      "trend:trend",
      "inventory:table",
      "configuration:status"
    ],
    "unavailable": [
      "Event breakdowns by page, device and country"
    ]
  },
  "full:campaign": {
    "title": "Campaign Analytics",
    "filters": [
      "country",
      "device",
      "channel",
      "source"
    ],
    "sections": [
      "campaigns:table",
      "source-medium:table",
      "utm:table",
      "email:table",
      "social:table",
      "donation-campaigns:table",
      "trend:trend"
    ],
    "unavailable": [
      "Advertising spend, CPA and ROAS"
    ]
  },
  "full:seo-search-console": {
    "title": "SEO & Search Console",
    "filters": [
      "device",
      "page"
    ],
    "sections": [
      "summary:cards",
      "clicks-trend:trend",
      "impressions-trend:trend",
      "queries:table",
      "pages:table",
      "countries:table",
      "devices:table",
      "sitemaps:table",
      "availability:status",
      "official-reports:links"
    ],
    "unavailable": [
      "Core Web Vitals figures"
    ]
  },
  "full:content-blog": {
    "title": "Content & Blog Analytics",
    "filters": [
      "country",
      "device",
      "channel"
    ],
    "sections": [
      "sections:table",
      "blog-posts:table",
      "downloads:cards",
      "resource-access:table",
      "files:table",
      "videos:table",
      "categories:table",
      "authors:table"
    ],
    "unavailable": [
      "Gallery interactions and on-site e-book reading"
    ]
  },
  "full:user-behaviour-retention": {
    "title": "User Behaviour & Retention",
    "filters": [
      "country",
      "device",
      "channel"
    ],
    "sections": [
      "engagement:cards",
      "returning:table",
      "retention:table",
      "entry-pages:table",
      "frequent-pages:table",
      "funnels:status"
    ],
    "unavailable": [
      "Navigation paths and user journeys"
    ]
  },
  "full:reports-export": {
    "title": "Reports & Export",
    "filters": [
      "country",
      "device",
      "campaign",
      "source",
      "channel",
      "page",
      "event",
      "focus"
    ],
    "sections": [
      "traffic:cards",
      "engagement:cards",
      "conversions:cards",
      "trend:trend",
      "channels:table",
      "pages:table",
      "countries:table",
      "devices:table",
      "verified-donations:table"
    ],
    "unavailable": []
  }
};

const SCENARIOS = {
  default: {},
  full: {
    keyEvents: ['form_submit', 'donation_success'],
    events: ['page_view', 'form_submit', 'file_download', ...DONATION_EVENTS],
    customDimensions: [
      'customEvent:donation_scheme',
      'customEvent:content_category',
      'customEvent:content_author',
      'customEvent:form_type',
      'customEvent:enquiry_category',
    ],
  },
};

const { privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const env = {
  ANALYTICS_LIVE: 'enabled',
  GA4_PROPERTY_ID: '123456789',
  GOOGLE_SERVICE_ACCOUNT_EMAIL: 'reporting@example-project.iam.gserviceaccount.com',
  GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: privateKey.replace(/\n/g, '\\n'),
  SEARCH_CONSOLE_SITE_URL: 'sc-domain:example.org',
};

async function buildReport(scenario, moduleKey) {
  const mock = createGoogleMock(typeof scenario === 'string' ? SCENARIOS[scenario] : scenario);
  const deps = {
    ...defaultAnalyticsDeps({ env, transport: mock.transport }),
    cache: createAnalyticsCache(),
    quota: createQuotaGuard({ maxPerMinute: 10000 }),
    today: () => '2026-12-17',
    donations: { totals: async () => [{ currency: 'INR', amount: 100, donations: 1 }] },
  };
  return buildModuleReport({ deps, moduleKey, rawQuery: { range: 'last30', compare: 'previous_period' } });
}

const baselineModules = [...new Set(Object.keys(BASELINE).map((k) => k.split(':')[1]))];

test('all fifteen baseline modules are still registered', () => {
  assert.equal(baselineModules.length, 15);
  for (const key of baselineModules) {
    assert.ok(Object.hasOwn(MODULE_TITLES, key), `module ${key} is missing from MODULE_TITLES`);
  }
});

for (const [entryKey, expected] of Object.entries(BASELINE)) {
  const [scenario, moduleKey] = entryKey.split(':');

  test(`${moduleKey} (${scenario} property) keeps its baseline contract`, async (t) => {
    assert.equal(MODULE_TITLES[moduleKey], expected.title, 'module title changed');

    const filters = MODULE_FILTERS[moduleKey] || [];
    for (const filter of expected.filters) {
      assert.ok(filters.includes(filter), `filter ${filter} is no longer accepted`);
    }

    const body = await buildReport(scenario, moduleKey);
    const sections = body.sections.map((s) => `${s.key}:${s.type}`);
    for (const section of expected.sections) {
      assert.ok(sections.includes(section), `section ${section} was removed or renamed`);
    }

    const addedSections = sections.filter((s) => !expected.sections.includes(s));
    if (addedSections.length) t.diagnostic(`new sections: ${addedSections.join(', ')}`);

    const unavailable = (body.unavailable || []).map((u) => u.feature);
    for (const feature of expected.unavailable) {
      if (unavailable.includes(feature)) continue;
      assert.ok(
        addedSections.length > 0,
        `unavailable feature "${feature}" was dropped without a new section reporting it`,
      );
      t.diagnostic(`feature "${feature}" no longer listed as unavailable; new sections: ${addedSections.join(', ')}`);
    }
  });
}

// --- Approved requirement interpretations (additive checks) ---------------------------------
// Each check reads the report the dashboard renders. The frontend formats
// values with formatAnalyticsValue (Frontend/lib/analyticsView.js), which
// knows exactly these formats.
const DISPLAY_FORMATS = ['number', 'percent', 'duration', 'decimal', 'amount', 'text'];
const IDENTIFIER_KEYS = /clientid|client_id|userid|user_id|pseudo|sessionid|session_id|ipaddress|^ip$/i;
const sectionByKey = (body, key) => body.sections.find((s) => s.key === key);
// The full property, also collecting the events the approved sections read.
const APPROVED = { ...SCENARIOS.full, events: [...SCENARIOS.full.events, 'contact_form_submit', 'course_action'] };

test('every section of every module uses a format the dashboard can display', async () => {
  for (const scenario of [...Object.keys(SCENARIOS), APPROVED]) {
    for (const moduleKey of baselineModules) {
      const body = await buildReport(scenario, moduleKey);
      for (const s of body.sections) {
        const formats = [
          ...(s.cards || []).map((c) => c.format),
          ...(s.columns || []).map((c) => c.format),
          ...(s.series || []).map((c) => c.format).filter(Boolean),
        ];
        for (const f of formats) assert.ok(DISPLAY_FORMATS.includes(f), `${scenario}:${moduleKey}:${s.key} uses unknown format ${f}`);
      }
    }
  }
});

test('real-time recent activity is aggregate only: no visitor identifiers in any column or row', async () => {
  const body = await buildReport('full', 'real-time');
  for (const s of body.sections) {
    for (const c of s.columns || []) assert.doesNotMatch(c.key, IDENTIFIER_KEYS, `${s.key} column ${c.key}`);
    for (const row of s.rows || []) for (const k of Object.keys(row)) assert.doesNotMatch(k, IDENTIFIER_KEYS, `${s.key} row key ${k}`);
    for (const c of s.cards || []) assert.doesNotMatch(c.metric, IDENTIFIER_KEYS, `${s.key} card ${c.metric}`);
  }
  assert.ok(body.unavailable.some((u) => u.feature === 'Recent individual user activity'), 'individual activity stays listed as unavailable');
  const added = body.sections.filter((s) => !BASELINE['full:real-time'].sections.includes(`${s.key}:${s.type}`));
  assert.ok(added.length > 0, 'aggregate recent-activity sections are present');
});

test('search visibility shows exactly impressions, clicks, CTR and average position from Google totals', async () => {
  const body = await buildReport('full', 'seo-search-console');
  const visibility = sectionByKey(body, 'search-visibility');
  assert.ok(visibility, 'search-visibility section present');
  assert.equal(visibility.type, 'cards');
  const cards = Object.fromEntries(visibility.cards.map((c) => [c.metric, c]));
  assert.deepEqual(Object.keys(cards).sort(), ['clicks', 'ctr', 'impressions', 'position']);
  assert.equal(cards.ctr.format, 'percent');
  assert.equal(cards.position.format, 'decimal');
  assert.equal(cards.position.lowerIsBetter, true);
  assert.equal(cards.impressions.format, 'number');
  assert.equal(cards.clicks.format, 'number');
  const summary = Object.fromEntries(sectionByKey(body, 'summary').cards.map((c) => [c.metric, c.value]));
  for (const m of Object.keys(cards)) assert.equal(cards[m].value, summary[m], `${m} is Google's total for the period`);
});

test('contact enquiries by category: CSR is its own row; listed as unavailable without the custom dimension', async () => {
  const full = await buildReport(APPROVED, 'conversion');
  const table = sectionByKey(full, 'enquiries-by-category');
  assert.ok(table, 'enquiries-by-category section present');
  assert.equal(table.type, 'table');
  assert.equal(table.columns[0].format, 'text');
  assert.ok(table.rows.some((r) => String(r[table.columns[0].key]).toLowerCase() === 'csr'), 'CSR row');
  assert.ok(table.note, 'the section explains what is counted');
  const plain = await buildReport('default', 'conversion');
  assert.equal(sectionByKey(plain, 'enquiries-by-category'), undefined);
  assert.ok(plain.unavailable.some((u) => /enquiries by category/i.test(u.feature)));
});

test('course-related actions: views, enquiries, referrals and verified registrations are distinct rows when the action type is registered', async () => {
  const withType = { ...APPROVED, customDimensions: [...APPROVED.customDimensions, 'customEvent:course_action_type'] };
  const body = await buildReport(withType, 'content-blog');
  const table = sectionByKey(body, 'course-actions');
  assert.ok(table, 'course-actions section present');
  assert.equal(table.type, 'table');
  assert.equal(table.title, 'Course-related actions');
  assert.equal(table.columns[0].format, 'text');
  assert.ok(table.note, 'the section explains what is counted');
  const labels = table.rows.map((r) => r[table.columns[0].key]);
  for (const label of ['Course views', 'Course enquiries', 'Referrals to a learning platform', 'Verified registrations']) {
    assert.equal(labels.filter((l) => l === label).length, 1, `${label} is its own row`);
  }
  const withoutType = await buildReport(APPROVED, 'content-blog');
  assert.equal(sectionByKey(withoutType, 'course-actions'), undefined, 'no breakdown without the custom dimension');
});
