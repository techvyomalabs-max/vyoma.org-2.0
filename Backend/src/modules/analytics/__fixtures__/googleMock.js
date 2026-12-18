// TEST FIXTURE ONLY -- never imported by application code.
//
// A mock of the Google endpoints used by the analytics adapters. It returns
// responses in the documented GA4 Data API (v1beta and the v1alpha funnel
// report), Realtime API and Search Console formats, generated
// deterministically from each request body, so tests exercise the real
// request building and normalisation without any network access. Values are
// synthetic test data. A mock response proves nothing about compatibility
// with a live property.

const DIMENSION_VALUES = {
  date: ['20261201', '20261202', '20261203'],
  country: ['India', 'United States', 'Germany'],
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
  pagePath: ['/', '/donate', '/media/blog/sanskrit-grammar'],
  pageTitle: ['Home', 'Donate'],
  landingPage: ['/', '/donate'],
  fileName: ['/files/annual-report.pdf'],
  fileExtension: ['pdf'],
  videoTitle: ['Introduction to Sanskrit'],
  linkDomain: ['example.org'],
  searchTerm: ['grammar'],
  contentGroup: ['blog'],
  'customEvent:donation_scheme': ['general', 'vedic'],
  'customEvent:content_category': ['grammar'],
  'customEvent:content_author': ['author-1'],
};
const DEFAULT_EVENTS = ['page_view', 'form_submit', 'file_download', 'video_start', 'video_complete', 'click'];
const DONATION_EVENTS = ['donation_page_view', 'donation_scheme_select', 'donation_details_complete', 'begin_checkout', 'donation_success', 'payment_failed'];
const RATIO_METRICS = new Set(['engagementRate', 'bounceRate', 'sessionKeyEventRate', 'userKeyEventRate', 'screenPageViewsPerSession', 'sessionsPerUser', 'eventCountPerUser']);
const SECONDS_METRICS = new Set(['userEngagementDuration', 'averageSessionDuration']);
const metricType = (m) => (RATIO_METRICS.has(m) ? 'TYPE_FLOAT' : SECONDS_METRICS.has(m) ? 'TYPE_SECONDS' : 'TYPE_INTEGER');

function value(metric, index, rangeFactor) {
  if (RATIO_METRICS.has(metric)) return String(Math.min(0.95, 0.3 + index * 0.1) * (metric.includes('PerSession') || metric.endsWith('PerUser') ? 4 : 1));
  if (SECONDS_METRICS.has(metric)) return String(Math.round((1200 + index * 300) * rangeFactor));
  return String(Math.round((100 + index * 37 + metric.length) * rangeFactor));
}

// Evaluates a GA4 FilterExpression against one row's dimension values.
// Fields the row does not carry are treated as matching (they restrict the
// rows Google aggregates, which this mock does not model).
function matches(expr, dims) {
  if (!expr) return true;
  if (expr.andGroup) return expr.andGroup.expressions.every((e) => matches(e, dims));
  const f = expr.filter;
  if (!f || !(f.fieldName in dims)) return true;
  const v = dims[f.fieldName];
  if (f.inListFilter) return f.inListFilter.values.includes(v);
  if (f.stringFilter) return f.stringFilter.matchType === 'BEGINS_WITH' ? v.startsWith(f.stringFilter.value) : v === f.stringFilter.value;
  return true;
}

function report(body, { realtime = false, options = {} } = {}) {
  const dims = (body.dimensions || []).map((d) => d.name);
  const metrics = (body.metrics || []).map((m) => m.name);
  // Dates: the first three days of the requested range (as Google would return).
  const first = body.dateRanges?.[0]?.startDate;
  const dates = first ? [0, 1, 2].map((i) => new Date(Date.parse(`${first}T00:00:00Z`) + i * 86400000).toISOString().slice(0, 10).replace(/-/g, '')) : DIMENSION_VALUES.date;
  const values = { ...DIMENSION_VALUES, date: dates, eventName: options.events || DEFAULT_EVENTS };
  const ranges = realtime ? [{ name: null }] : body.dateRanges || [];
  const multi = ranges.length > 1;
  const emptyDims = options.emptyDimensions || [];
  const rows = [];
  const combos = dims.reduce((acc, d) => acc.flatMap((prefix) => (values[d] || ['(not set)']).map((v) => [...prefix, v])), [[]]);
  ranges.forEach((range, r) => {
    if (dims.some((d) => emptyDims.includes(d))) return;
    combos
      .filter((combo) => matches(body.dimensionFilter, Object.fromEntries(dims.map((d, i) => [d, combo[i]]))))
      .slice(0, body.limit || 250)
      .forEach((combo, i) => {
        rows.push({
          dimensionValues: [...combo.map((v) => ({ value: v })), ...(multi ? [{ value: range.name }] : [])],
          metricValues: metrics.map((m) => ({ value: value(m, i, r === 0 ? 1 : 0.8) })),
        });
      });
  });
  return {
    dimensionHeaders: [...dims.map((name) => ({ name })), ...(multi ? [{ name: 'dateRange' }] : [])],
    metricHeaders: metrics.map((name) => ({ name, type: metricType(name) })),
    rows,
    rowCount: rows.length,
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
// emptyDimensions, remainingTokens, events, keyEvents, customDimensions,
// metadataFails.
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
      if (!dims.length) return json(200, { rows: [{ keys: [], clicks: 120, impressions: 3400, ctr: 0.0353, position: 8.2 }], responseAggregationType: 'byProperty' });
      const sc = { query: ['sanskrit grammar', 'learn sanskrit'], page: ['https://example.org/', 'https://example.org/media/blog/x'], country: ['ind', 'usa'], device: ['MOBILE', 'DESKTOP'], date: ['2026-12-01', '2026-12-02'], searchAppearance: ['WEB'] };
      const rows = (sc[dims[0]] || ['x']).map((k, i) => ({ keys: [k], clicks: 12 - i, impressions: 340 - i * 10, ctr: (12 - i) / (340 - i * 10), position: 8.2 + i }));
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
