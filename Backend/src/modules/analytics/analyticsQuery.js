import { AnalyticsError } from './googleClient.js';

// Query building, validation and response normalisation for Google
// Analytics 4 (Data API v1beta and Realtime) and Search Console.
//
// Allowlists contain only standard API names. They are the first gate; on
// connection to a real property, getMetadata() and checkCompatibility()
// (see analyticsAdapters.js) confirm the property's actual schema and the
// validity of each metric/dimension combination before reports are trusted.

export const DATA_METRICS = Object.freeze([
  'activeUsers', 'newUsers', 'totalUsers', 'sessions', 'engagedSessions', 'sessionsPerUser',
  'screenPageViews', 'screenPageViewsPerSession', 'userEngagementDuration', 'averageSessionDuration',
  'engagementRate', 'bounceRate', 'keyEvents', 'sessionKeyEventRate', 'userKeyEventRate', 'eventCount',
  'eventCountPerUser',
]);
export const DATA_DIMENSIONS = Object.freeze([
  'date', 'country', 'countryId', 'region', 'city', 'language', 'deviceCategory', 'browser', 'operatingSystem', 'screenResolution',
  'sessionDefaultChannelGroup', 'sessionSource', 'sessionMedium', 'sessionSourceMedium', 'sessionCampaignName',
  'newVsReturning', 'userAgeBracket', 'userGender', 'brandingInterest', 'pagePath', 'landingPage', 'eventName',
  'pageTitle', 'sessionManualTerm', 'sessionManualAdContent', 'fileExtension', 'fileName', 'videoTitle', 'linkDomain',
  'searchTerm', 'contentGroup',
]);
// Custom dimensions PROPOSED for registration in the GA4 property (event
// parameters registered as event-scoped custom dimensions). They are queried
// only when the property's metadata confirms they exist (see
// analyticsCapabilities.js); until then the dependent sections are reported
// as unavailable (category 4). Never person-identifying.
export const PROPOSED_CUSTOM_DIMENSIONS = Object.freeze([
  'customEvent:donation_scheme', 'customEvent:content_category', 'customEvent:content_author',
  'customEvent:form_type', 'customEvent:enquiry_category', 'customEvent:course_action_type',
]);
export const COHORT_METRICS = Object.freeze(['cohortActiveUsers', 'cohortTotalUsers']);
export const COHORT_DIMENSIONS = Object.freeze(['cohort', 'cohortNthWeek']);
export const REALTIME_METRICS = Object.freeze(['activeUsers', 'screenPageViews', 'eventCount', 'keyEvents']);
export const REALTIME_DIMENSIONS = Object.freeze(['country', 'city', 'deviceCategory', 'unifiedScreenName', 'eventName', 'minutesAgo', 'platform']);
export const SEARCH_CONSOLE_DIMENSIONS = Object.freeze(['query', 'page', 'country', 'device', 'date', 'searchAppearance']);

const MAX_DIMENSIONS = 4;
const MAX_METRICS = 10;
export const MAX_ROWS = 250;

export function validateFields(api, { metrics = [], dimensions = [] }) {
  const allowed = api === 'realtime'
    ? { m: REALTIME_METRICS, d: REALTIME_DIMENSIONS }
    : api === 'cohort'
      ? { m: COHORT_METRICS, d: COHORT_DIMENSIONS }
      : { m: DATA_METRICS, d: [...DATA_DIMENSIONS, ...PROPOSED_CUSTOM_DIMENSIONS] };
  const badMetric = metrics.find((m) => !allowed.m.includes(m));
  const badDimension = dimensions.find((d) => !allowed.d.includes(d));
  if (!metrics.length || metrics.length > MAX_METRICS || dimensions.length > MAX_DIMENSIONS || badMetric || badDimension) {
    throw new AnalyticsError('ANALYTICS_FIELD_NOT_ALLOWED', 'The requested analytics fields are not allowed.', { status: 400 });
  }
}

// --- Date ranges ---------------------------------------------------------------------

export const RANGE_PRESETS = Object.freeze(['today', 'yesterday', 'last7', 'last30', 'last90', 'month', 'year', 'custom']);
export const COMPARISONS = Object.freeze(['previous_period', 'previous_year', 'none']);
const MAX_CUSTOM_DAYS = 730;
const DAY = 24 * 60 * 60 * 1000;
const iso = (d) => d.toISOString().slice(0, 10);
const parseDay = (s) => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) ? new Date(`${s}T00:00:00Z`) : null);

// "today" is the property-local calendar day supplied by the caller (tests
// pass a fixed date); ranges are inclusive calendar days.
export function resolveDateRanges({ range = 'last30', start, end, compare = 'previous_period' }, { today }) {
  if (!RANGE_PRESETS.includes(range)) throw new AnalyticsError('ANALYTICS_INVALID_RANGE', 'Unknown date range.', { status: 400 });
  if (!COMPARISONS.includes(compare)) throw new AnalyticsError('ANALYTICS_INVALID_RANGE', 'Unknown comparison.', { status: 400 });
  const t = parseDay(today);
  let from;
  let to = t;
  switch (range) {
    case 'today': from = t; break;
    case 'yesterday': from = new Date(t.getTime() - DAY); to = from; break;
    case 'last7': from = new Date(t.getTime() - 6 * DAY); break;
    case 'last30': from = new Date(t.getTime() - 29 * DAY); break;
    case 'last90': from = new Date(t.getTime() - 89 * DAY); break;
    case 'month': from = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1)); break;
    case 'year': from = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); break;
    default: {
      from = parseDay(start);
      to = parseDay(end);
      if (!from || !to) throw new AnalyticsError('ANALYTICS_INVALID_RANGE', 'Custom ranges need start and end dates (YYYY-MM-DD).', { status: 400 });
      if (from > to) throw new AnalyticsError('ANALYTICS_INVALID_RANGE', 'The start date must not be after the end date.', { status: 400 });
      if (to > t) throw new AnalyticsError('ANALYTICS_INVALID_RANGE', 'The end date cannot be in the future.', { status: 400 });
      if ((to - from) / DAY + 1 > MAX_CUSTOM_DAYS) throw new AnalyticsError('ANALYTICS_INVALID_RANGE', `Custom ranges may cover at most ${MAX_CUSTOM_DAYS} days.`, { status: 400 });
    }
  }
  const current = { name: 'current', startDate: iso(from), endDate: iso(to) };
  if (compare === 'none') return { current, previous: null };
  const days = Math.round((to - from) / DAY) + 1;
  const previous = compare === 'previous_year'
    ? { name: 'previous', startDate: iso(new Date(Date.UTC(from.getUTCFullYear() - 1, from.getUTCMonth(), from.getUTCDate()))), endDate: iso(new Date(Date.UTC(to.getUTCFullYear() - 1, to.getUTCMonth(), to.getUTCDate()))) }
    : { name: 'previous', startDate: iso(new Date(from.getTime() - days * DAY)), endDate: iso(new Date(from.getTime() - DAY)) };
  return { current, previous };
}

// --- Request bodies --------------------------------------------------------------------

export function buildRunReportBody({ metrics, dimensions = [], ranges, limit = 50, orderBy, filters = [] }) {
  validateFields('data', { metrics, dimensions });
  const dimensionFilter = buildFilterExpression(filters);
  return {
    dateRanges: [ranges.current, ...(ranges.previous ? [ranges.previous] : [])],
    dimensions: dimensions.map((name) => ({ name })),
    metrics: metrics.map((name) => ({ name })),
    limit: Math.min(MAX_ROWS, Math.max(1, limit)),
    ...(orderBy ? { orderBys: [orderBy.metric ? { metric: { metricName: orderBy.metric }, desc: orderBy.desc !== false } : { dimension: { dimensionName: orderBy.dimension } }] } : {}),
    ...(dimensionFilter ? { dimensionFilter } : {}),
    keepEmptyRows: false,
    returnPropertyQuota: true,
  };
}

// --- Filters ---------------------------------------------------------------------------
//
// Report filters an administrator may apply (query parameters). Values are
// validated strictly here and sent only as GA4 string/in-list filters, never
// as regular expressions. 'focus' selects a metric group (traffic,
// engagement, conversions) for the management summary; it is not a GA4 filter.
export const DEFAULT_CHANNEL_GROUPS = Object.freeze([
  'Direct', 'Organic Search', 'Paid Search', 'Organic Social', 'Paid Social', 'Email', 'Referral', 'Affiliates',
  'Display', 'Organic Video', 'Paid Video', 'Organic Shopping', 'Paid Shopping', 'Paid Other', 'Cross-network',
  'Audio', 'SMS', 'Mobile Push Notifications', 'Unassigned',
]);
export const DEVICE_CATEGORIES = Object.freeze(['desktop', 'mobile', 'tablet']);
export const REPORT_FOCUS = Object.freeze(['traffic', 'engagement', 'conversions']);
export const EVENT_NAME_PATTERN = /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/;
export const FILTER_KEYS = Object.freeze(['country', 'device', 'campaign', 'source', 'page', 'channel', 'event', 'focus']);
const FILTER_FIELD = Object.freeze({
  country: 'country', device: 'deviceCategory', campaign: 'sessionCampaignName', source: 'sessionSource',
  page: 'pagePath', channel: 'sessionDefaultChannelGroup', event: 'eventName',
});
const FILTER_RULES = Object.freeze({
  country: (v) => /^[\p{L} .'()\-,&]{1,80}$/u.test(v),
  device: (v) => DEVICE_CATEGORIES.includes(v),
  campaign: (v) => /^[\p{L}\p{N} _.\-()/:+&]{1,100}$/u.test(v),
  source: (v) => /^[\p{L}\p{N} _.\-()/:+&]{1,100}$/u.test(v),
  page: (v) => v.length <= 200 && /^\/[A-Za-z0-9\-._~/%]*$/.test(v),
  channel: (v) => DEFAULT_CHANNEL_GROUPS.includes(v),
  event: (v) => EVENT_NAME_PATTERN.test(v),
  focus: (v) => REPORT_FOCUS.includes(v),
});

// { country: 'India', page: '/donate', ... } -> validated copy (empty values dropped).
export function validateReportFilters(input = {}, allowedKeys = FILTER_KEYS) {
  const out = {};
  for (const [key, raw] of Object.entries(input)) {
    if (raw === undefined || raw === null || raw === '') continue;
    if (!FILTER_KEYS.includes(key) || !allowedKeys.includes(key)) {
      throw new AnalyticsError('ANALYTICS_FILTER_NOT_ALLOWED', `The filter '${FILTER_KEYS.includes(key) ? key : 'unknown'}' is not available for this report.`, { status: 400 });
    }
    const value = String(raw).trim();
    if (!FILTER_RULES[key](value)) throw new AnalyticsError('ANALYTICS_INVALID_FILTER', `The ${key} filter value is not valid.`, { status: 400 });
    out[key] = value;
  }
  return out;
}

// Validated filters -> the list of field conditions the builders send.
export function filterConditions(filters = {}) {
  return Object.entries(filters)
    .filter(([key]) => FILTER_FIELD[key])
    .map(([key, value]) => ({ field: FILTER_FIELD[key], match: key === 'page' ? 'begins' : 'exact', value }));
}

const ALL_FILTER_FIELDS = new Set([...DATA_DIMENSIONS, ...PROPOSED_CUSTOM_DIMENSIONS]);
// [{ field, match: exact|begins|in, value | values }] -> GA4 FilterExpression.
export function buildFilterExpression(conditions = []) {
  if (!conditions.length) return null;
  const expressions = conditions.map((c) => {
    if (!ALL_FILTER_FIELDS.has(c.field)) throw new AnalyticsError('ANALYTICS_FIELD_NOT_ALLOWED', 'The requested analytics fields are not allowed.', { status: 400 });
    if (c.match === 'in') return { filter: { fieldName: c.field, inListFilter: { values: [...c.values], caseSensitive: true } } };
    return { filter: { fieldName: c.field, stringFilter: { matchType: c.match === 'begins' ? 'BEGINS_WITH' : 'EXACT', value: c.value, caseSensitive: c.match !== 'exact' || c.field === 'eventName' } } };
  });
  return expressions.length === 1 ? expressions[0] : { andGroup: { expressions } };
}

// Weekly acquisition cohorts (by first session date) ending on endDate:
// cohortActiveUsers per cohort and week since acquisition. Ratios within one
// cohort (week n / week 0) are valid; cohorts are never summed together.
export function buildCohortBody({ endDate, weeks = 6, filters = [] }) {
  validateFields('cohort', { metrics: ['cohortActiveUsers'], dimensions: ['cohort', 'cohortNthWeek'] });
  const end = parseDay(endDate);
  const cohorts = [];
  for (let i = weeks - 1; i >= 0; i -= 1) {
    const to = new Date(end.getTime() - i * 7 * DAY);
    const from = new Date(to.getTime() - 6 * DAY);
    cohorts.push({ name: `week_${iso(from)}`, dimension: 'firstSessionDate', dateRange: { startDate: iso(from), endDate: iso(to) } });
  }
  const dimensionFilter = buildFilterExpression(filters);
  return {
    dimensions: [{ name: 'cohort' }, { name: 'cohortNthWeek' }],
    metrics: [{ name: 'cohortActiveUsers' }],
    cohortSpec: { cohorts, cohortsRange: { granularity: 'WEEKLY', startOffset: 0, endOffset: weeks - 1 } },
    ...(dimensionFilter ? { dimensionFilter } : {}),
    limit: MAX_ROWS,
    returnPropertyQuota: true,
  };
}

// Closed (sequential) funnel through the Data API v1alpha runFunnelReport:
// a user counts at step n only after completing steps 1..n-1 in order.
export function buildFunnelBody({ ranges, steps, filters = [] }) {
  if (!Array.isArray(steps) || steps.length < 2 || steps.length > 10 || steps.some((s) => !EVENT_NAME_PATTERN.test(s.eventName))) {
    throw new AnalyticsError('ANALYTICS_FIELD_NOT_ALLOWED', 'The requested funnel steps are not allowed.', { status: 400 });
  }
  const dimensionFilter = buildFilterExpression(filters);
  return {
    dateRanges: [{ startDate: ranges.current.startDate, endDate: ranges.current.endDate }],
    funnel: { isOpenFunnel: false, steps: steps.map((s) => ({ name: s.name, filterExpression: { funnelEventFilter: { eventName: s.eventName } } })) },
    ...(dimensionFilter ? { dimensionFilter } : {}),
    returnPropertyQuota: true,
  };
}

// runFunnelReport -> { steps: [{ name, activeUsers, completionRate, abandonments, abandonmentRate }], notices }.
// Every figure is Google's; nothing is derived from unrelated event counts.
export function normalizeFunnel(response) {
  const table = response.funnelTable || {};
  const metricNames = (table.metricHeaders || []).map((h) => h.name);
  const steps = (table.rows || []).map((row) => {
    const m = Object.fromEntries(metricNames.map((name, i) => [name, parseMetric(row.metricValues?.[i]?.value, 'TYPE_FLOAT')]));
    return {
      name: String(row.dimensionValues?.[0]?.value ?? '').replace(/^\d+\.\s*/, ''),
      activeUsers: m.activeUsers ?? null,
      completionRate: m.funnelStepCompletionRate ?? null,
      abandonments: m.funnelStepAbandonments ?? null,
      abandonmentRate: m.funnelStepAbandonmentRate ?? null,
    };
  });
  const meta = response.metadata || {};
  const notices = meta.subjectToThresholding ? [{ code: 'PRIVACY_THRESHOLD', message: 'Google applied privacy thresholds: some rows with few users are withheld.' }] : [];
  return { steps, notices, quota: response.propertyQuota || null };
}

// Search Console filter groups from validated filters (device, page only).
export function searchConsoleFilterGroups(filters = {}) {
  const f = [];
  if (filters.device) f.push({ dimension: 'device', operator: 'equals', expression: filters.device.toUpperCase() });
  if (filters.page) f.push({ dimension: 'page', operator: 'contains', expression: filters.page });
  return f.length ? [{ groupType: 'and', filters: f }] : [];
}

// --- Time zones --------------------------------------------------------------------------

// The UTC instant of a wall-clock time in an IANA time zone (handles DST by
// re-checking the offset at the computed instant).
export function zonedTimeToUtc({ year, month, day, hour = 0, minute = 0 }, timeZone) {
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  const offsetAt = (instant) => {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(new Date(instant)).filter((p) => p.type !== 'literal').map((p) => [p.type, Number(p.value)]));
    return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - instant;
  };
  let guess = wall - offsetAt(wall);
  guess = wall - offsetAt(guess);
  return new Date(guess);
}

// [start, end) UTC instants covering calendar days startDate..endDate in a time zone.
export function zonedDayBounds(startDate, endDate, timeZone) {
  const [ys, ms, ds] = startDate.split('-').map(Number);
  const [ye, me, de] = endDate.split('-').map(Number);
  const endNext = new Date(Date.UTC(ye, me - 1, de) + DAY);
  return {
    start: zonedTimeToUtc({ year: ys, month: ms, day: ds }, timeZone),
    end: zonedTimeToUtc({ year: endNext.getUTCFullYear(), month: endNext.getUTCMonth() + 1, day: endNext.getUTCDate() }, timeZone),
  };
}

export function buildRealtimeBody({ metrics, dimensions = [], limit = 50, minutesAgo }) {
  validateFields('realtime', { metrics, dimensions });
  return {
    dimensions: dimensions.map((name) => ({ name })),
    metrics: metrics.map((name) => ({ name })),
    limit: Math.min(MAX_ROWS, Math.max(1, limit)),
    ...(minutesAgo ? { minuteRanges: [{ name: 'recent', startMinutesAgo: minutesAgo, endMinutesAgo: 0 }] } : {}),
    returnPropertyQuota: true,
  };
}

// --- Normalisation ---------------------------------------------------------------------

function parseMetric(value, type) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return type === 'TYPE_INTEGER' ? Math.round(n) : n;
}

// GA4 runReport / runRealtimeReport -> { rows: [{ dimensions, metrics, range }],
// notices }. A response with two date ranges carries the range name in an
// automatic 'dateRange' dimension, moved to row.range here.
export function normalizeReport(response) {
  const dimensionNames = (response.dimensionHeaders || []).map((h) => h.name);
  const metricHeaders = response.metricHeaders || [];
  const rows = (response.rows || []).map((row) => {
    const dims = {};
    dimensionNames.forEach((name, i) => { dims[name] = row.dimensionValues?.[i]?.value ?? null; });
    const metrics = {};
    metricHeaders.forEach((h, i) => { metrics[h.name] = parseMetric(row.metricValues?.[i]?.value, h.type); });
    const { dateRange, ...dimensions } = dims;
    return { dimensions, metrics, range: dateRange ?? 'current' };
  });
  const meta = response.metadata || {};
  const notices = [];
  if (meta.subjectToThresholding) notices.push({ code: 'PRIVACY_THRESHOLD', message: 'Google applied privacy thresholds: some rows with few users are withheld.' });
  if (meta.dataLossFromOtherRow) notices.push({ code: 'OTHER_ROW', message: 'Some values are grouped into "(other)" by Google because of high cardinality.' });
  if (Array.isArray(meta.samplingMetadatas) && meta.samplingMetadatas.length) notices.push({ code: 'SAMPLED', message: 'Google sampled this report; figures are estimates.' });
  // rowCount is the size of the whole result, before the row limit. A daily
  // series cut by the limit must not show its missing days as zero.
  const truncated = typeof response.rowCount === 'number' && response.rowCount > rows.length;
  return { rows, notices, quota: response.propertyQuota || null, ...(truncated ? { truncated: true } : {}) };
}

// Search Console rows. A metric Google omits stays null (unknown), never 0;
// CTR and position are Google's own per-row values and are never averaged.
export function normalizeSearchConsole(response, dimensions) {
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  return {
    rows: (response.rows || []).map((row) => ({
      dimensions: Object.fromEntries(dimensions.map((d, i) => [d, row.keys?.[i] ?? null])),
      metrics: { clicks: num(row.clicks), impressions: num(row.impressions), ctr: num(row.ctr), position: num(row.position) },
    })),
    notices: [],
  };
}

// Percentage change; null when the previous value is zero or missing (never infinite).
export function percentChange(current, previous) {
  if (typeof current !== 'number' || typeof previous !== 'number' || previous === 0) return null;
  return ((current - previous) / previous) * 100;
}
