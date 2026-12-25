// TEST FIXTURE ONLY -- never imported by application code.
//
// A mock of the Google endpoints used by the analytics adapters. It returns
// responses in the documented GA4 Data API (v1beta and the v1alpha funnel
// report), Realtime API and Search Console formats, generated
// deterministically from each request body, so tests exercise the real
// request building and normalisation without any network access. Values are
// synthetic test data. A mock response proves nothing about compatibility
// with a live property.

// Page titles follow their page path (a page has one title), so a report
// with both dimensions never pairs a path with another page's title.
const PAGE_TITLES = {
  '/': 'Home',
  '/donate': 'Donate',
  '/media/blog/sanskrit-grammar': 'Sanskrit grammar basics',
  '/media/blog/vedic-chanting': 'An introduction to Vedic chanting',
  '/media/resources/ebooks': 'E-books and resources',
  '/media/events/sanskrit-week': 'Sanskrit Week',
};

const DIMENSION_VALUES = {
  date: ['20261201', '20261202', '20261203'],
  country: ['India', 'United States', 'Germany'],
  countryId: ['IN', 'US', 'DE'],
  region: ['Karnataka', 'Tamil Nadu', 'California'],
  city: ['Bengaluru', 'Chennai', 'San Jose'],
  language: ['English', 'Hindi', 'Sanskrit'],
  newVsReturning: ['new', 'returning'],
  userAgeBracket: ['25-34', '35-44'],
  userGender: ['female', 'male'],
  brandingInterest: ['Education', 'Arts & Entertainment'],
  sessionDefaultChannelGroup: ['Organic Search', 'Direct', 'Organic Social', 'Referral', 'Email'],
  sessionSourceMedium: ['google / organic', '(direct) / (none)', 'facebook.com / referral'],
  sessionSource: ['google', '(direct)', 'facebook.com'],
  sessionMedium: ['organic', '(none)', 'referral'],
  sessionCampaignName: ['(organic)', 'sanskrit_month'],
  sessionManualTerm: ['(not set)'],
  sessionManualAdContent: ['(not set)'],
  minutesAgo: ['00', '01', '02'],
  unifiedScreenName: ['Home', 'Donate', 'Blog'],
  deviceCategory: ['mobile', 'desktop', 'tablet'],
  browser: ['Chrome', 'Safari'],
  operatingSystem: ['Android', 'Windows', 'iOS'],
  screenResolution: ['1920x1080', '390x844'],
  platform: ['web'],
  pagePath: Object.keys(PAGE_TITLES),
  pageTitle: Object.values(PAGE_TITLES),
  landingPage: ['/', '/donate', '/media/blog/sanskrit-grammar'],
  fileName: ['/files/annual-report.pdf'],
  fileExtension: ['pdf'],
  videoTitle: ['Introduction to Sanskrit'],
  linkDomain: ['example.org'],
  searchTerm: ['grammar'],
  contentGroup: ['blog'],
  'customEvent:donation_scheme': ['general', 'vedic'],
  'customEvent:content_category': ['grammar'],
  'customEvent:content_author': ['author-1'],
  'customEvent:enquiry_category': ['general', 'csr', 'volunteering'],
  'customEvent:course_action_type': ['view', 'enquiry', 'referral', 'registration'],
};
// Dimensions whose value is determined by another dimension of the same row.
const DERIVED_DIMENSIONS = {
  pageTitle: { from: 'pagePath', value: (path) => PAGE_TITLES[path] ?? '(not set)' },
  countryId: { from: 'country', value: (name) => DIMENSION_VALUES.countryId[DIMENSION_VALUES.country.indexOf(name)] ?? '(not set)' },
  sessionMedium: { from: 'sessionSource', value: (source) => DIMENSION_VALUES.sessionMedium[DIMENSION_VALUES.sessionSource.indexOf(source)] ?? '(not set)' },
};
const DEFAULT_EVENTS = ['page_view', 'form_submit', 'file_download', 'video_start', 'video_complete', 'click'];
const DONATION_EVENTS = ['donation_page_view', 'donation_scheme_select', 'donation_details_complete', 'begin_checkout', 'donation_success', 'payment_failed'];
const RATIO_METRICS = new Set(['engagementRate', 'bounceRate', 'sessionKeyEventRate', 'userKeyEventRate', 'screenPageViewsPerSession', 'sessionsPerUser', 'eventCountPerUser']);
const SECONDS_METRICS = new Set(['userEngagementDuration', 'averageSessionDuration']);
const metricType = (m) => (RATIO_METRICS.has(m) ? 'TYPE_FLOAT' : SECONDS_METRICS.has(m) ? 'TYPE_SECONDS' : 'TYPE_INTEGER');

// --- Synthetic value model ---------------------------------------------------------------
//
// One deterministic "volume" per row (sessions in the row), from which every
// metric of that row is derived, so a row is internally consistent:
// engaged sessions never exceed sessions, bounce rate = 1 - engagement rate,
// active users <= total users, key events come only from events marked as key
// events. A dimension's values split the period's volume by fixed shares, so
// the rows of a breakdown add up to the unbroken total, and a filter on a
// field the report is not broken down by scales the total by the matching
// values' share. Values are synthetic: they show behaviour, not real traffic.

const PERIOD_VOLUME = 1000;
const REALTIME_VOLUME = 40;
const PREVIOUS_FACTOR = 0.8;

const valuesFor = (dimension, eventNames, overrides = {}) => (dimension === 'eventName' ? eventNames : overrides[dimension] || DIMENSION_VALUES[dimension]);
function shareOf(dimension, valueText, eventNames, overrides) {
  const list = valuesFor(dimension, eventNames, overrides);
  if (!list) return 1;
  const index = list.indexOf(valueText);
  if (index < 0) return 0;
  const weights = list.map((_, k) => 1 / (k + 1));
  return weights[index] / weights.reduce((a, b) => a + b, 0);
}
// Small, stable variation per row (so different breakdowns do not repeat
// the same rates).
function variation(text) {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) % 997;
  return h % 7;
}

function compare(actual, expected, caseSensitive) {
  return caseSensitive ? actual === expected : String(actual).toLowerCase() === String(expected).toLowerCase();
}
function filterAccepts(filter, v) {
  if (filter.inListFilter) return filter.inListFilter.values.some((x) => compare(v, x, filter.inListFilter.caseSensitive !== false));
  if (filter.stringFilter) {
    const { matchType, value: expected, caseSensitive } = filter.stringFilter;
    if (matchType === 'BEGINS_WITH') return caseSensitive === false ? String(v).toLowerCase().startsWith(String(expected).toLowerCase()) : String(v).startsWith(expected);
    return compare(v, expected, caseSensitive === true);
  }
  return true;
}
const conditionsOf = (expr) => (!expr ? [] : expr.andGroup ? expr.andGroup.expressions.flatMap(conditionsOf) : expr.filter ? [expr.filter] : []);

// Row filter for fields the row carries; returns the volume factor for
// fields it does not carry (the share of that field's values that match).
function filterWeight(expr, dims, eventNames, overrides) {
  let weight = 1;
  for (const f of conditionsOf(expr)) {
    if (f.fieldName in dims) {
      if (!filterAccepts(f, dims[f.fieldName])) return 0;
      continue;
    }
    const list = valuesFor(f.fieldName, eventNames, overrides);
    if (!list) continue;
    weight *= list.filter((v) => filterAccepts(f, v)).reduce((sum, v) => sum + shareOf(f.fieldName, v, eventNames, overrides), 0);
  }
  return weight;
}

function metricValue(metric, { volume, vary, dims, eventNames, keyEvents }) {
  const engagementRate = 0.62 - vary * 0.03;
  const sessions = volume;
  const eventCount = volume * 6;
  const isEventRow = 'eventName' in dims;
  const keyShare = isEventRow ? (keyEvents.has(dims.eventName) ? 1 : 0) : eventNames.filter((e) => keyEvents.has(e)).reduce((s, e) => s + shareOf('eventName', e, eventNames), 0);
  const keyEventCount = eventCount * keyShare;
  const activeUsers = volume * 0.75;
  switch (metric) {
    case 'sessions': return sessions;
    case 'totalUsers': return volume * 0.8;
    case 'activeUsers': return activeUsers;
    case 'newUsers': return volume * 0.45;
    case 'engagedSessions': return sessions * engagementRate;
    case 'screenPageViews': return volume * 2.4;
    case 'eventCount': return eventCount;
    case 'keyEvents': return keyEventCount;
    case 'engagementRate': return engagementRate;
    case 'bounceRate': return 1 - engagementRate;
    case 'sessionKeyEventRate': return keyShare > 0 ? Math.min(1, 0.04 + vary * 0.005) : 0;
    case 'userKeyEventRate': return keyShare > 0 ? Math.min(1, 0.05 + vary * 0.005) : 0;
    case 'screenPageViewsPerSession': return 2.4;
    case 'sessionsPerUser': return 1 / 0.75;
    case 'eventCountPerUser': return 6 / 0.8;
    case 'userEngagementDuration': return activeUsers * (45 + vary * 5);
    case 'averageSessionDuration': return 90 + vary * 7;
    default: return volume * 0.1;
  }
}
const formatMetric = (metric, raw) => (RATIO_METRICS.has(metric) ? String(Math.round(raw * 10000) / 10000) : String(Math.max(0, Math.round(raw))));

// Every day of the requested range, oldest first (the range is never exceeded).
function daysOf(range) {
  if (!range?.startDate || !range?.endDate) return DIMENSION_VALUES.date;
  const out = [];
  for (let t = Date.parse(`${range.startDate}T00:00:00Z`); t <= Date.parse(`${range.endDate}T00:00:00Z`); t += 86400000) {
    out.push(new Date(t).toISOString().slice(0, 10).replace(/-/g, ''));
  }
  return out;
}
const dayWave = (i) => 0.75 + 0.05 * ((i * 7) % 11);

function report(body, { realtime = false, options = {} } = {}) {
  const dims = (body.dimensions || []).map((d) => d.name);
  const metrics = (body.metrics || []).map((m) => m.name);
  const eventNames = options.events || DEFAULT_EVENTS;
  const keyEvents = new Set(options.keyEvents || []);
  const ranges = realtime ? [{ name: null }] : body.dateRanges || [];
  const multi = ranges.length > 1;
  const emptyDims = options.emptyDimensions || [];
  // options.dimensionValues replaces the values of the named dimensions.
  const overrides = options.dimensionValues || {};
  const independent = dims.filter((d) => !(DERIVED_DIMENSIONS[d] && dims.includes(DERIVED_DIMENSIONS[d].from)));
  const rows = [];
  let rowCount = 0;
  // Days without any row (GA4 omits days whose metrics are all zero).
  const missingDates = new Set(options.missingDates || []);
  ranges.forEach((range, r) => {
    if (dims.some((d) => emptyDims.includes(d))) return;
    const days = daysOf(realtime ? null : range).filter((d) => !dims.includes('date') || !missingDates.has(d));
    const values = { ...DIMENSION_VALUES, ...overrides, date: days, eventName: eventNames };
    const combos = independent.reduce((acc, d) => acc.flatMap((prefix) => (values[d] || ['(not set)']).map((v) => [...prefix, v])), [[]]);
    const matching = [];
    for (const combo of combos) {
      const byName = Object.fromEntries(independent.map((d, i) => [d, combo[i]]));
      for (const d of dims) if (!(d in byName)) byName[d] = DERIVED_DIMENSIONS[d].value(byName[DERIVED_DIMENSIONS[d].from]);
      const weight = filterWeight(body.dimensionFilter, byName, eventNames, overrides);
      if (weight <= 0) continue;
      let volume = (realtime ? REALTIME_VOLUME : PERIOD_VOLUME) * weight * (r === 0 ? 1 : PREVIOUS_FACTOR);
      for (const d of independent) {
        if (d === 'date') volume *= dayWave(days.indexOf(byName.date)) / days.length;
        else volume *= shareOf(d, byName[d], eventNames, overrides);
      }
      if (volume <= 0) continue;
      matching.push({ byName, volume });
    }
    rowCount += matching.length;
    matching.slice(0, body.limit || 250).forEach(({ byName, volume }) => {
      const vary = variation(dims.map((d) => byName[d]).join('|'));
      rows.push({
        dimensionValues: [...dims.map((d) => ({ value: byName[d] })), ...(multi ? [{ value: range.name }] : [])],
        metricValues: metrics.map((m) => ({ value: formatMetric(m, metricValue(m, { volume, vary, dims: byName, eventNames, keyEvents })) })),
      });
    });
  });
  return {
    dimensionHeaders: [...dims.map((name) => ({ name })), ...(multi ? [{ name: 'dateRange' }] : [])],
    metricHeaders: metrics.map((name) => ({ name, type: metricType(name) })),
    rows,
    rowCount,
    metadata: { currencyCode: 'INR', timeZone: 'Asia/Kolkata', ...(options.thresholded ? { subjectToThresholding: true } : {}), ...(options.otherRow ? { dataLossFromOtherRow: true } : {}) },
    propertyQuota: { tokensPerHour: { consumed: 10, remaining: options.remainingTokens ?? 39000 } },
  };
}

// Weekly cohorts: later cohorts have fewer elapsed weeks.
function cohortReport(body) {
  const cohorts = body.cohortSpec.cohorts;
  const rows = [];
  cohorts.forEach((c, i) => {
    const weeks = cohorts.length - i;
    for (let w = 0; w < weeks; w += 1) {
      rows.push({ dimensionValues: [{ value: c.name }, { value: String(w).padStart(4, '0') }], metricValues: [{ value: String(Math.round(200 / (w + 1)) + i) }] });
    }
  });
  return { dimensionHeaders: [{ name: 'cohort' }, { name: 'cohortNthWeek' }], metricHeaders: [{ name: 'cohortActiveUsers', type: 'TYPE_INTEGER' }], rows, metadata: {}, propertyQuota: { tokensPerHour: { consumed: 10, remaining: 39000 } } };
}

// Closed funnel: each step keeps a share of the previous step's users.
function funnelReport(body) {
  const steps = body.funnel.steps;
  let users = 1000;
  const rows = steps.map((s, i) => {
    const next = i < steps.length - 1 ? Math.round(users * 0.6) : null;
    const row = {
      dimensionValues: [{ value: `${i + 1}. ${s.name}` }],
      metricValues: [
        { value: String(users) },
        { value: String(next === null ? 0 : next / users) },
        { value: String(next === null ? 0 : users - next) },
        { value: String(next === null ? 0 : (users - next) / users) },
      ],
    };
    users = next ?? users;
    return row;
  });
  return {
    funnelTable: {
      dimensionHeaders: [{ name: 'funnelStepName' }],
      metricHeaders: [{ name: 'activeUsers' }, { name: 'funnelStepCompletionRate' }, { name: 'funnelStepAbandonments' }, { name: 'funnelStepAbandonmentRate' }],
      rows,
    },
    propertyQuota: { tokensPerHour: { consumed: 20, remaining: 39000 } },
    kind: 'analyticsData#runFunnelReport',
  };
}

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// Returns { transport, calls, options }. `options` can be changed between
// requests: failStatus, failTimes, hang, thresholded, otherRow,
// emptyDimensions, missingDates (YYYYMMDD days without rows), remainingTokens,
// events, keyEvents, customDimensions, metadataFails, searchQueries.
export function createGoogleMock(initial = {}) {
  const calls = [];
  const options = { ...initial };
  async function transport(url, init = {}) {
    const u = String(url);
    calls.push({ url: u, method: init.method || 'GET', body: init.body ? (u.includes('oauth2') ? 'form' : JSON.parse(init.body)) : undefined, headers: init.headers });
    if (!u.startsWith('https://oauth2.googleapis.com/') && !u.startsWith('https://analyticsdata.googleapis.com/') && !u.startsWith('https://www.googleapis.com/webmasters/')) {
      throw new Error(`unexpected URL in analytics test: ${u}`);
    }
    if (options.hang) {
      return new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
    }
    if (u.startsWith('https://oauth2.googleapis.com/token')) return json(200, { access_token: 'mock-access-token-secret', expires_in: 3600 });
    if (options.failStatus && (options.failTimes ?? Infinity) > 0) {
      options.failTimes = (options.failTimes ?? Infinity) - 1;
      return json(options.failStatus, { error: { message: 'upstream detail that must never be shown, key=SHOULD-NOT-LEAK' } });
    }
    const body = init.body ? JSON.parse(init.body) : {};
    if (u.endsWith(':runFunnelReport')) return json(200, funnelReport(body));
    if (u.endsWith(':runReport')) return json(200, body.cohortSpec ? cohortReport(body) : report(body, { options }));
    if (u.endsWith(':runRealtimeReport')) return json(200, report(body, { realtime: true, options }));
    if (u.endsWith('/metadata')) {
      if (options.metadataFails) return json(500, { error: { message: 'metadata unavailable SHOULD-NOT-LEAK' } });
      return json(200, {
        metrics: [{ apiName: 'activeUsers' }, ...(options.keyEvents || []).map((e) => ({ apiName: `keyEvents:${e}` }))],
        dimensions: [{ apiName: 'country' }, ...(options.customDimensions || []).map((d) => ({ apiName: d }))],
      });
    }
    if (u.endsWith(':checkCompatibility')) {
      return json(200, {
        dimensionCompatibilities: (body.dimensions || []).map((d) => ({ dimensionMetadata: { apiName: d.name }, compatibility: d.name === 'userGender' && body.metrics.some((m) => m.name === 'sessionKeyEventRate') ? 'INCOMPATIBLE' : 'COMPATIBLE' })),
        metricCompatibilities: (body.metrics || []).map((m) => ({ metricMetadata: { apiName: m.name }, compatibility: 'COMPATIBLE' })),
      });
    }
    if (u.includes('/searchAnalytics/query')) {
      const dims = body.dimensions || [];
      // Device and page filters: rows of the filtered dimension are kept or
      // dropped; other reports are scaled by the matching share.
      const scFilters = (body.dimensionFilterGroups || []).flatMap((g) => g.filters || []);
      const deviceShare = { MOBILE: 0.6, DESKTOP: 0.35, TABLET: 0.05 };
      const keep = (dim, key) => scFilters.every((f) => f.dimension !== dim || (f.operator === 'contains' ? String(key).includes(f.expression) : String(key).toUpperCase() === String(f.expression).toUpperCase()));
      const scale = scFilters.reduce((s, f) => (dims.includes(f.dimension) ? s : s * (f.dimension === 'device' ? deviceShare[String(f.expression).toUpperCase()] ?? 0 : 0.3)), 1);
      if (!dims.length) {
        const clicks = Math.round(120 * scale);
        const impressions = Math.round(3400 * scale);
        // CTR and position are Google's own totals (fixed here), never derived from rows.
        // options.noSearchTotals: Google returns no totals row (no data for the period).
        return json(200, { rows: scale > 0 && !options.noSearchTotals ? [{ keys: [], clicks, impressions, ctr: 0.0353, position: 8.2 }] : [], responseAggregationType: 'byProperty' });
      }
      // Daily rows: every day of the range except the last two days before
      // today, which Search Console has not finalised yet.
      const lagLimit = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
      const days = [];
      if (body.startDate && body.endDate) {
        for (let t = Date.parse(`${body.startDate}T00:00:00Z`); t <= Date.parse(`${body.endDate}T00:00:00Z`); t += 86400000) {
          const d = new Date(t).toISOString().slice(0, 10);
          if (d < lagLimit) days.push(d);
        }
      }
      const sc = { query: ['sanskrit grammar', 'learn sanskrit'], page: ['https://example.org/', 'https://example.org/media/blog/x'], country: ['ind', 'usa'], device: ['MOBILE', 'DESKTOP'], date: days, searchAppearance: ['WEB'] };
      // options.searchQueries replaces the default query rows ([{ query, clicks, impressions, position }]).
      if (dims[0] === 'query' && Array.isArray(options.searchQueries)) {
        const rows = scale > 0 ? options.searchQueries.map((q) => ({ keys: [q.query], clicks: q.clicks, impressions: q.impressions, ctr: q.impressions ? q.clicks / q.impressions : 0, position: q.position })) : [];
        return json(200, { rows, responseAggregationType: 'byPage' });
      }
      const rows = (sc[dims[0]] || ['x'])
        .filter((k) => keep(dims[0], k))
        .map((k, i) => {
          const c = Math.max(0, Math.round((12 - (i % 5)) * scale));
          const imp = Math.max(1, Math.round((340 - (i % 5) * 10) * scale));
          return { keys: [k], clicks: c, impressions: imp, ctr: c / imp, position: 8.2 + (i % 5) };
        })
        .filter(() => scale > 0);
      return json(200, { rows, responseAggregationType: 'byPage' });
    }
    if (u.endsWith('/sitemaps')) {
      return json(200, { sitemap: [{ path: 'https://example.org/sitemap.xml', lastSubmitted: '2026-12-01T00:00:00Z', lastDownloaded: '2026-12-02T00:00:00Z', isPending: false, warnings: '0', errors: '0', contents: [{ type: 'web', submitted: '120' }, { type: 'image', submitted: '40' }] }] });
    }
    throw new Error(`unhandled mock URL: ${u}`);
  }
  return { transport, calls, options };
}

export { DONATION_EVENTS };
