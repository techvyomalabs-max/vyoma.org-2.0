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

// Query string for a report (period, comparison and non-empty filters).
export function analyticsQuery({ range, start, end, compare, filters = {} }) {
  if (range === 'custom') {
    if (!start || !end) return { error: 'Choose both a start and an end date.' };
    if (start > end) return { error: 'The start date must not be after the end date.' };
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
  const known = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
  const top = max ?? Math.max(...known, 0);
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  const segments = [];
  let current = [];
  values.forEach((v, i) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      if (current.length) segments.push(current);
      current = [];
      return;
    }
    current.push(`${Math.round(i * step * 10) / 10},${Math.round((height - (top > 0 ? (v / top) * height : 0)) * 10) / 10}`);
  });
  if (current.length) segments.push(current);
  return segments.map((s) => s.join(' '));
}

// Background for a retention heatmap cell (share 0..1); null for unknown.
export function heatmapShade(share) {
  if (typeof share !== 'number' || !Number.isFinite(share)) return null;
  const alpha = Math.max(0.06, Math.min(1, share)) * 0.55;
  return `rgba(11, 92, 173, ${Math.round(alpha * 100) / 100})`;
}

// --- Scheduled reports -------------------------------------------------------------------

export const SCHEDULE_RANGE_OPTIONS = Object.freeze(RANGE_OPTIONS.filter((o) => !['today', 'custom'].includes(o.value)));
export const FREQUENCY_OPTIONS = Object.freeze([
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
]);
export const WEEKDAYS = Object.freeze(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);

export function scheduleFormError(form) {
  if (!form.name?.trim()) return 'Give the schedule a name.';
  if (form.name.trim().length > 100) return 'Use a name of at most 100 characters.';
  if (!form.module || form.module === 'real-time') return 'Choose an analytics module that can be scheduled.';
  if (!SCHEDULE_RANGE_OPTIONS.some((o) => o.value === form.range)) return 'Choose a report period.';
  if (!FREQUENCY_OPTIONS.some((o) => o.value === form.frequency)) return 'Choose how often the report is sent.';
  if (form.frequency === 'weekly' && !(Number(form.dayOfWeek) >= 0 && Number(form.dayOfWeek) <= 6)) return 'Choose a day of the week.';
  if (form.frequency === 'monthly' && !(Number(form.dayOfMonth) >= 1 && Number(form.dayOfMonth) <= 28)) return 'Choose a day of the month from 1 to 28.';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(form.timeOfDay || '')) return 'Give a time as HH:MM.';
  if (!form.timeZone?.trim()) return 'Give a time zone, for example Asia/Kolkata.';
  if (!form.recipients?.length) return 'Choose at least one recipient.';
  if (form.recipients.length > 10) return 'Choose at most 10 recipients.';
  for (const [key, value] of Object.entries(form.filters || {})) {
    const problem = filterError(key, value);
    if (problem) return problem;
  }
  return null;
}
