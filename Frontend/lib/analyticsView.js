// Display helpers for the analytics screens. Every value shown comes from
// the backend analytics API (which reads Google Analytics and Search
// Console); nothing here creates figures. Formatting and input validation
// only -- the server validates everything again.

export const RANGE_OPTIONS = Object.freeze([
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'last7', label: 'Last 7 days' },
  { value: 'last30', label: 'Last 30 days' },
  { value: 'last90', label: 'Last 90 days' },
  { value: 'month', label: 'This month' },
  { value: 'year', label: 'This year' },
  { value: 'custom', label: 'Custom range' },
]);

export const COMPARE_OPTIONS = Object.freeze([
  { value: 'previous_period', label: 'Previous period' },
  { value: 'previous_year', label: 'Previous year' },
  { value: 'none', label: 'No comparison' },
]);

export const CHANNEL_GROUPS = Object.freeze([
  'Direct', 'Organic Search', 'Paid Search', 'Organic Social', 'Paid Social', 'Email', 'Referral', 'Affiliates',
  'Display', 'Organic Video', 'Paid Video', 'Organic Shopping', 'Paid Shopping', 'Paid Other', 'Cross-network',
  'Audio', 'SMS', 'Mobile Push Notifications', 'Unassigned',
]);

// Report filters (the server decides which a module accepts; see
// GET /admin/analytics/status modules[].filters). Rules mirror the server.
export const FILTER_FIELDS = Object.freeze({
  country: { label: 'Country', type: 'text', placeholder: 'India', test: (v) => /^[\p{L} .'()\-,&]{1,80}$/u.test(v) },
  device: { label: 'Device', type: 'select', options: [['desktop', 'Desktop'], ['mobile', 'Mobile'], ['tablet', 'Tablet']] },
  campaign: { label: 'Campaign', type: 'text', placeholder: 'campaign name', test: (v) => /^[\p{L}\p{N} _.\-()/:+&]{1,100}$/u.test(v) },
  source: { label: 'Source', type: 'text', placeholder: 'google', test: (v) => /^[\p{L}\p{N} _.\-()/:+&]{1,100}$/u.test(v) },
  page: { label: 'Page path starts with', type: 'text', placeholder: '/donate', test: (v) => v.length <= 200 && /^\/[A-Za-z0-9\-._~/%]*$/.test(v) },
  channel: { label: 'Traffic channel', type: 'select', options: CHANNEL_GROUPS.map((c) => [c, c]) },
  event: { label: 'Event name', type: 'text', placeholder: 'donation_success', test: (v) => /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(v) },
  focus: { label: 'Report focus', type: 'select', options: [['traffic', 'Traffic'], ['engagement', 'Engagement'], ['conversions', 'Conversions']] },
});

const MAX_CUSTOM_DAYS = 730;

export function filterError(key, value) {
  const field = FILTER_FIELDS[key];
  if (!field) return 'This filter is not available.';
  if (value === '' || value === undefined || value === null) return null;
  const v = String(value).trim();
  if (field.type === 'select') return field.options.some(([o]) => o === v) ? null : `Choose a ${field.label.toLowerCase()} from the list.`;
  return field.test(v) ? null : `The ${field.label.toLowerCase()} value is not valid.`;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
// A real calendar day (rejects 2026-02-30, which Date.parse would roll over).
function isCalendarDay(value) {
  if (typeof value !== 'string' || !ISO_DAY.test(value)) return false;
  const t = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === value;
}

// Today's calendar date (YYYY-MM-DD) in the browser's time zone; used as the
// latest selectable custom date. The server checks again against the
// property's own time zone.
export function localToday(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// Query string for a report (period, comparison and non-empty filters).
// `today` (optional, YYYY-MM-DD) rejects custom ranges ending in the future.
export function analyticsQuery({ range, start, end, compare, filters = {}, today }) {
  if (!RANGE_OPTIONS.some((o) => o.value === range)) return { error: 'Choose a report period.' };
  if (!COMPARE_OPTIONS.some((o) => o.value === compare)) return { error: 'Choose a comparison.' };
  if (range === 'custom') {
    if (!start || !end) return { error: 'Choose both a start and an end date.' };
    if (!isCalendarDay(start) || !isCalendarDay(end)) {
      return { error: 'Give the dates as YYYY-MM-DD.' };
    }
    if (start > end) return { error: 'The start date must not be after the end date.' };
    if (today && end > today) return { error: 'The end date cannot be in the future.' };
    const days = (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000 + 1;
    if (days > MAX_CUSTOM_DAYS) return { error: `Choose a range of at most ${MAX_CUSTOM_DAYS} days.` };
  }
  const params = new URLSearchParams({ range, compare });
  if (range === 'custom') {
    params.set('start', start);
    params.set('end', end);
  }
  for (const [key, value] of Object.entries(filters)) {
    if (value === '' || value === undefined || value === null) continue;
    const problem = filterError(key, value);
    if (problem) return { error: problem };
    params.set(key, String(value).trim());
  }
  return { query: `?${params.toString()}` };
}

export const EXPORT_FORMATS = Object.freeze([
  { value: 'csv', label: 'CSV' },
  { value: 'xlsx', label: 'Excel' },
  { value: 'pdf', label: 'PDF' },
]);

// Exports use exactly the report's query (same period, comparison, filters).
export function exportPath(moduleKey, query, format) {
  const q = query && query.startsWith('?') ? query.slice(1) : query || '';
  return `/admin/analytics/exports/${encodeURIComponent(moduleKey)}?format=${encodeURIComponent(format)}${q ? `&${q}` : ''}`;
}

export function formatAnalyticsValue(value, format) {
  if (format === 'text') return value === null || value === undefined || value === '' ? '—' : String(value);
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  if (typeof value !== 'number') return String(value);
  switch (format) {
    case 'percent':
      return `${(value * 100).toLocaleString('en-IN', { maximumFractionDigits: 1 })}%`;
    case 'duration': {
      const total = Math.round(value);
      const m = Math.floor(total / 60);
      const s = String(total % 60).padStart(2, '0');
      return `${m}m ${s}s`;
    }
    case 'decimal':
      return value.toLocaleString('en-IN', { maximumFractionDigits: 2 });
    case 'amount':
      return value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    default:
      return Math.round(value).toLocaleString('en-IN');
  }
}

// "+12.5%" / "−3.0%" / "—"; tone: up | down | flat | none. For metrics where
// a lower value is better (search position) the tone is reversed.
export function formatChange(changePercent, { lowerIsBetter = false } = {}) {
  if (typeof changePercent !== 'number' || !Number.isFinite(changePercent)) return { text: '—', tone: 'none' };
  const rounded = Math.round(changePercent * 10) / 10;
  if (rounded === 0) return { text: '0.0%', tone: 'flat' };
  const better = lowerIsBetter ? rounded < 0 : rounded > 0;
  return { text: `${rounded > 0 ? '+' : '−'}${Math.abs(rounded).toFixed(1)}%`, tone: better ? 'up' : 'down' };
}

// Points for an SVG polyline: values scaled into a width × height box.
// Unknown values count as 0 here; prefer polylineSegments, which leaves gaps.
export function polylinePoints(values, width, height) {
  const numbers = values.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0));
  if (!numbers.length) return '';
  const max = Math.max(...numbers, 0);
  const step = numbers.length > 1 ? width / (numbers.length - 1) : 0;
  return numbers.map((v, i) => `${Math.round(i * step * 10) / 10},${Math.round((height - (max > 0 ? (v / max) * height : 0)) * 10) / 10}`).join(' ');
}

// One polyline per run of known values: an unknown value (null) is a gap,
// never drawn as zero. `max` lets several series share one scale.
export function polylineSegments(values, width, height, max = null) {
  return chartMarkers(values, width, height, max).reduce((segments, m, k, all) => {
    const point = `${m.x},${m.y}`;
    if (k > 0 && all[k - 1].index === m.index - 1) segments[segments.length - 1] += ` ${point}`;
    else segments.push(point);
    return segments;
  }, []);
}

const isKnown = (v) => typeof v === 'number' && Number.isFinite(v);

// One marker per known value: { index, x, y, isolated }. A marker is isolated
// when neither neighbour is known (a one-point line would draw nothing, so
// such a value must be drawn as a dot). A single value sits in the middle.
export function chartMarkers(values, width, height, max = null) {
  const known = values.filter(isKnown);
  const top = max ?? Math.max(...known, 0);
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  const markers = [];
  values.forEach((v, i) => {
    if (!isKnown(v)) return;
    const x = values.length > 1 ? i * step : width / 2;
    markers.push({
      index: i,
      x: Math.round(x * 10) / 10,
      y: Math.round((height - (top > 0 ? (v / top) * height : 0)) * 10) / 10,
      isolated: !isKnown(values[i - 1]) && !isKnown(values[i + 1]),
    });
  });
  return markers;
}

// A rounded axis maximum at or above the largest value (1, 2, 2.5 or 5 times
// a power of ten), so the axis label is a readable number. Ratios (0..1)
// keep at most 1.
export function chartScale(max, { ratio = false } = {}) {
  if (!isKnown(max) || max <= 0) return 1;
  if (ratio && max <= 1) {
    const steps = [0.1, 0.2, 0.25, 0.5, 1];
    return steps.find((s) => s >= max) ?? 1;
  }
  const power = 10 ** Math.floor(Math.log10(max));
  const nice = [1, 2, 2.5, 5, 10].find((m) => m * power >= max);
  return nice * power;
}

// The report query with ?refresh=1 added for a manual refresh (the server
// then skips its cached copy). Exports never use it.
export function refreshQuery(query, fresh) {
  if (!fresh) return query || '';
  return query ? `${query}&refresh=1` : '?refresh=1';
}

// Background for a retention heatmap cell (share 0..1); null for unknown.
export function heatmapShade(share) {
  if (typeof share !== 'number' || !Number.isFinite(share)) return null;
  const alpha = Math.max(0.06, Math.min(1, share)) * 0.55;
  return `rgba(11, 92, 173, ${Math.round(alpha * 100) / 100})`;
}

// --- Errors ---------------------------------------------------------------------------------

// Seconds to wait before retrying, when the server says so (rate limit or
// Google quota). null when the server gave no figure.
export function retryAfterSeconds(err) {
  const raw = err?.fieldErrors?.retryAfterSeconds ?? err?.retryAfterSeconds;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.ceil(n) : null;
}

// A wait in words: seconds below two minutes, otherwise whole minutes
// (rounded up, so the user is never told to retry too early). The request
// limit window is 15 minutes, so a rate-limited wait can be several minutes.
function waitText(seconds) {
  if (seconds < 120) return `${seconds} second${seconds === 1 ? '' : 's'}`;
  return `${Math.ceil(seconds / 60)} minutes`;
}

// Analytics-specific wording for API errors; null means "use the general
// admin message" (apiErrorMessage in departmentFormat.js).
export function analyticsErrorMessage(err) {
  if (!err) return null;
  const wait = retryAfterSeconds(err);
  const retry = wait ? `Try again in ${waitText(wait)}.` : 'Try again in a minute.';
  if (err.networkError) return 'The server could not be reached. Check the connection and try again.';
  if (err.code === 'ANALYTICS_REFRESH_DEFERRED') return `Fresh figures are paused for a moment so the dashboards stay available. ${wait ? retry : 'Try again in a minute.'}`;
  if (err.code === 'RATE_LIMITED' || err.status === 429) {
    if (err.code === 'ANALYTICS_QUOTA_EXHAUSTED') return `The Google Analytics quota is used up for now. ${retry}`;
    return `Too many analytics requests in a short time. ${wait ? retry : 'Wait a few minutes and try again.'}`;
  }
  if (err.code === 'ANALYTICS_QUOTA_EXHAUSTED') return `The Google Analytics quota is used up for now. ${retry}`;
  if (err.code === 'ANALYTICS_NOT_CONNECTED' || (err.status === 409 && !err.code)) {
    return err.message && /no analytics data/i.test(err.message) ? err.message : 'There is no analytics data to export: Google Analytics is not connected.';
  }
  if (err.code === 'SCHEDULE_CONFLICT') return 'This schedule was changed by someone else. The list has been reloaded; review it and try again.';
  if (err.code === 'ANALYTICS_MODULE_NOT_FOUND') return 'This analytics module does not exist.';
  if (err.status === 403) return 'Your role does not have permission for this analytics action.';
  return null;
}

// Capability categories from Backend/ANALYTICS_CAPABILITY_MATRIX.md.
export const UNAVAILABLE_CATEGORIES = Object.freeze({
  1: 'GA4 Data API',
  2: 'GA4 Realtime API',
  3: 'Needs website event tracking',
  4: 'Needs a registered custom dimension',
  5: 'Needs Search Console',
  6: 'Needs another data source',
  7: 'Needs BigQuery export or extra infrastructure',
  8: 'Needs GA4 configuration confirmed',
  9: 'Unavailable or privacy restricted',
});

// --- Real-time refresh ----------------------------------------------------------------------

// Matches the server's 60-second real-time cache: refreshing faster would
// only return the same cached figures.
export const REALTIME_REFRESH_MS = 60000;

// Interval refresh that never overlaps requests, pauses while the page is
// hidden (catching up once it is visible again) and stops completely on
// stop(). `run` returns a promise; its errors are the caller's to show.
export function createAutoRefresh({ intervalMs, run, isHidden = () => false, now = () => Date.now(), setTimer = setTimeout, clearTimer = clearTimeout }) {
  let timer = null;
  let inFlight = false;
  let stopped = true;
  let lastRun = now();
  const clear = () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
  };
  const schedule = (delay) => {
    clear();
    if (stopped || isHidden()) return;
    timer = setTimer(() => {
      timer = null;
      refresh(false);
    }, Math.max(0, delay));
  };
  async function refresh(manual) {
    if (inFlight) return false;
    if (!manual && (stopped || isHidden())) return false;
    inFlight = true;
    clear();
    try {
      await run();
    } catch {
      // The caller's run() reports its own errors.
    } finally {
      inFlight = false;
      lastRun = now();
      if (!stopped) schedule(intervalMs);
    }
    return true;
  }
  return {
    start() {
      stopped = false;
      lastRun = now();
      schedule(intervalMs);
    },
    stop() {
      stopped = true;
      clear();
    },
    refreshNow: () => refresh(true),
    visibilityChanged() {
      if (stopped) return;
      if (isHidden()) return clear();
      if (inFlight) return;
      const elapsed = now() - lastRun;
      if (elapsed >= intervalMs) refresh(false);
      else schedule(intervalMs - elapsed);
    },
    get busy() {
      return inFlight;
    },
    get pending() {
      return timer !== null;
    },
  };
}

// --- Funnel ---------------------------------------------------------------------------------

// Step shares relative to the first step, and the overall completion, all
// computed from the step counts Google returned (closed funnel). Unknown
// counts stay unknown.
export function funnelSummary(steps = []) {
  const first = typeof steps[0]?.activeUsers === 'number' ? steps[0].activeUsers : null;
  const last = steps.length ? steps[steps.length - 1].activeUsers : null;
  return {
    steps: steps.map((step) => ({
      ...step,
      shareOfFirst: first && first > 0 && typeof step.activeUsers === 'number' ? step.activeUsers / first : null,
    })),
    overall: steps.length > 1 && first && first > 0 && typeof last === 'number' ? last / first : null,
  };
}

// --- Geography ------------------------------------------------------------------------------

// ISO 3166-1 alpha-2 codes grouped by continent (UN geoscheme, simplified).
// Used only to lay out country tiles when the report carries ISO codes.
const REGION_CODES = Object.freeze({
  Africa: 'DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU YT MA MZ NA NE NG RE RW SH ST SN SC SL SO ZA SS SD TZ TG TN UG EH ZM ZW',
  Americas: 'AI AG AR AW BS BB BZ BM BO BQ BR VG CA KY CL CO CR CU CW DM DO EC SV FK GF GL GD GP GT GY HT HN JM MQ MX MS NI PA PY PE PR BL KN LC MF PM VC SX SR TT TC US UM VI UY VE',
  Asia: 'AF AM AZ BH BD BT BN KH CN CY GE HK IN ID IR IQ IL JP JO KZ KW KG LA LB MO MY MV MN MM NP KP OM PK PS PH QA SA SG KR LK SY TW TJ TH TL TR TM AE UZ VN YE',
  Europe: 'AX AL AD AT BY BE BA BG HR CZ DK EE FO FI FR DE GI GR GG VA HU IS IE IM IT JE XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SJ SE CH UA GB',
  Oceania: 'AS AU CK FJ PF GU KI MH FM NR NC NZ NU NF MP PW PG PN WS SB TK TO TV VU WF',
});
export const COUNTRY_REGION = Object.freeze(
  Object.fromEntries(Object.entries(REGION_CODES).flatMap(([region, codes]) => codes.split(' ').map((code) => [code, region])))
);
const REGION_ORDER = [...Object.keys(REGION_CODES), 'Other or unknown'];

export function countryName(code, fallback) {
  if (fallback) return fallback;
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) || code;
  } catch {
    return code;
  }
}

// Tiles for a country tile grid, grouped by continent and shaded by value.
// Needs ISO alpha-2 codes (GA4 dimension countryId) on the items; returns
// null when no item has one, so the screen falls back to bars and a table.
export function countryTileGroups(items = []) {
  const coded = items.filter((i) => typeof i?.code === 'string' && /^[A-Z]{2}$/.test(i.code.toUpperCase()));
  if (!coded.length) return null;
  const max = Math.max(...coded.map((i) => (typeof i.value === 'number' ? i.value : 0)), 0);
  const groups = new Map(REGION_ORDER.map((r) => [r, []]));
  for (const item of coded) {
    const code = item.code.toUpperCase();
    groups.get(COUNTRY_REGION[code] || 'Other or unknown').push({
      code,
      label: countryName(code, item.label),
      value: typeof item.value === 'number' ? item.value : null,
      share: max > 0 && typeof item.value === 'number' ? item.value / max : null,
    });
  }
  return [...groups.entries()]
    .filter(([, tiles]) => tiles.length)
    .map(([region, tiles]) => ({ region, tiles: tiles.sort((a, b) => (b.value ?? -1) - (a.value ?? -1)) }));
}

// --- Module status --------------------------------------------------------------------------

const CONNECTION_TEXT = Object.freeze({
  ready: 'Google Analytics is connected. Reports are read live from Google and remain pending live verification.',
  'not-connected': 'Google Analytics is not connected. No website analytics data is available, and none is shown.',
  misconfigured: 'Google Analytics is enabled on the server but its configuration is incomplete. No data is shown.',
  unknown: 'The analytics connection status could not be read. No data is shown.',
});
export function connectionMessage(state) {
  return CONNECTION_TEXT[state] || CONNECTION_TEXT.unknown;
}

// The approved module list with each module's availability as reported by
// the server (/admin/analytics/status). The server's `implemented` flag wins
// over the local list; a module the server does not list is not available.
export function moduleAvailability(modules, status) {
  const server = new Map((status?.modules || []).map((m) => [m.key, m]));
  const connected = status?.state === 'ready';
  return modules.map((m) => {
    const fromServer = server.get(m.key);
    const implemented = status?.modules ? Boolean(fromServer?.implemented) : m.implemented;
    const needsSearchConsole = fromServer?.source === 'search-console';
    const searchConsoleReady = status?.configuration ? status.configuration.searchConsole === 'configured' : true;
    let badge = 'Not connected';
    if (!implemented) badge = 'Not implemented';
    else if (connected && needsSearchConsole && !searchConsoleReady) badge = 'Search Console not connected';
    else if (connected) badge = 'Available';
    return { ...m, implemented, badge, available: badge === 'Available' };
  });
}

// --- Scheduled reports -------------------------------------------------------------------

export const SCHEDULE_RANGE_OPTIONS = Object.freeze(RANGE_OPTIONS.filter((o) => !['today', 'custom'].includes(o.value)));
export const FREQUENCY_OPTIONS = Object.freeze([
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
]);
export const WEEKDAYS = Object.freeze(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);
export const DEFAULT_MAX_RECIPIENTS = 10;

export const EMPTY_SCHEDULE = Object.freeze({
  name: '', module: 'reports-export', range: 'last7', compare: 'previous_period', format: 'pdf', frequency: 'weekly',
  dayOfWeek: 1, dayOfMonth: 1, timeOfDay: '09:00', timeZone: 'Asia/Kolkata', recipients: [], filters: {},
});

export function validTimeZone(timeZone) {
  if (typeof timeZone !== 'string' || !timeZone.trim() || timeZone.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timeZone.trim() }).format(0);
    return true;
  } catch {
    return false;
  }
}

// `allowedFilters` (optional): the filters the chosen module accepts, from
// /admin/analytics/status. Rules mirror the server, which checks again.
export function scheduleFormError(form, { maxRecipients = DEFAULT_MAX_RECIPIENTS, allowedFilters = null } = {}) {
  if (!form.name?.trim()) return 'Give the schedule a name.';
  if (form.name.trim().length > 100) return 'Use a name of at most 100 characters.';
  if (!form.module || form.module === 'real-time') return 'Choose an analytics module that can be scheduled.';
  if (!SCHEDULE_RANGE_OPTIONS.some((o) => o.value === form.range)) return 'Choose a report period.';
  if (form.compare !== undefined && !COMPARE_OPTIONS.some((o) => o.value === form.compare)) return 'Choose a comparison.';
  if (form.format !== undefined && !EXPORT_FORMATS.some((o) => o.value === form.format)) return 'Choose PDF, CSV or Excel.';
  if (!FREQUENCY_OPTIONS.some((o) => o.value === form.frequency)) return 'Choose how often the report is sent.';
  if (form.frequency === 'weekly' && !(Number.isInteger(Number(form.dayOfWeek)) && Number(form.dayOfWeek) >= 0 && Number(form.dayOfWeek) <= 6)) return 'Choose a day of the week.';
  if (form.frequency === 'monthly' && !(Number.isInteger(Number(form.dayOfMonth)) && Number(form.dayOfMonth) >= 1 && Number(form.dayOfMonth) <= 28)) return 'Choose a day of the month from 1 to 28.';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(form.timeOfDay || '')) return 'Give a time as HH:MM.';
  if (!form.timeZone?.trim()) return 'Give a time zone, for example Asia/Kolkata.';
  if (!validTimeZone(form.timeZone)) return 'Give a valid time zone, for example Asia/Kolkata.';
  if (!form.recipients?.length) return 'Choose at least one recipient.';
  if (form.recipients.length > maxRecipients) return `Choose at most ${maxRecipients} recipients.`;
  for (const [key, value] of Object.entries(form.filters || {})) {
    if (value === '' || value === undefined || value === null) continue;
    if (allowedFilters && !allowedFilters.includes(key)) return 'This filter is not available for the chosen report.';
    const problem = filterError(key, value);
    if (problem) return problem;
  }
  return null;
}

// The request body for create/update: numbers as numbers, only non-empty
// filters the module accepts.
export function scheduleRequestBody(form, allowedFilters = null) {
  const filters = Object.fromEntries(
    Object.entries(form.filters || {})
      .filter(([key, value]) => value !== '' && value !== undefined && value !== null && (!allowedFilters || allowedFilters.includes(key)))
      .map(([key, value]) => [key, String(value).trim()])
  );
  return {
    name: form.name.trim(),
    module: form.module,
    range: form.range,
    compare: form.compare,
    format: form.format,
    frequency: form.frequency,
    dayOfWeek: Number(form.dayOfWeek),
    dayOfMonth: Number(form.dayOfMonth),
    timeOfDay: form.timeOfDay,
    timeZone: form.timeZone.trim(),
    recipients: [...new Set(form.recipients.map(String))],
    filters,
  };
}

// A saved schedule as an editable form.
export function scheduleToForm(s) {
  return {
    name: s.name || '',
    module: s.module,
    range: s.range,
    compare: s.compare || 'previous_period',
    format: s.format || 'pdf',
    frequency: s.frequency,
    dayOfWeek: s.dayOfWeek ?? 1,
    dayOfMonth: s.dayOfMonth ?? 1,
    timeOfDay: s.timeOfDay || '09:00',
    timeZone: s.timeZone || 'Asia/Kolkata',
    recipients: (s.recipients || []).map((r) => String(r.id ?? r)),
    filters: { ...(s.filters || {}) },
  };
}

// Only the fields that changed (PATCH). Timing fields travel together so the
// server can validate the day against the frequency.
export function schedulePatch(original, body) {
  const before = scheduleRequestBody(scheduleToForm(original));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const out = {};
  for (const key of ['name', 'module', 'range', 'compare', 'format', 'timeOfDay', 'timeZone']) if (!same(before[key], body[key])) out[key] = body[key];
  if (['frequency', 'dayOfWeek', 'dayOfMonth'].some((k) => !same(before[k], body[k]))) Object.assign(out, { frequency: body.frequency, dayOfWeek: body.dayOfWeek, dayOfMonth: body.dayOfMonth });
  if (!same([...before.recipients].sort(), [...body.recipients].sort())) out.recipients = body.recipients;
  if (!same(before.filters, body.filters) || out.module) out.filters = body.filters;
  return out;
}

export function describeSchedule(s) {
  const when = s.frequency === 'weekly' ? `every ${WEEKDAYS[s.dayOfWeek] ?? '?'}` : s.frequency === 'monthly' ? `monthly on day ${s.dayOfMonth}` : 'daily';
  return `${when} at ${s.timeOfDay} (${s.timeZone})`;
}

export const RUN_STATUS_LABEL = Object.freeze({ running: 'Running', succeeded: 'Delivered', failed: 'Failed', skipped: 'Skipped' });

export function formatDateTime(value, timeZone) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    return d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', ...(timeZone && validTimeZone(timeZone) ? { timeZone } : {}) });
  } catch {
    return d.toISOString();
  }
}
