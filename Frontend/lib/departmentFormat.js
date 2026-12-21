// Pure display and request helpers for the department admin screens.
// No data is ever invented here: values come from the real API responses,
// and anything the API reports as unavailable is shown as unavailable.

// --- Money: one currency at a time, never combined or converted ---------------

export function formatMoney(amount, currency) {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return '—';
  const code = typeof currency === 'string' && /^[A-Z]{3}$/.test(currency) ? currency : null;
  if (!code) return amount.toLocaleString('en-IN');
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: code, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${code} ${amount.toLocaleString('en-IN')}`;
  }
}

// --- Metrics ------------------------------------------------------------------------

export function isUnavailable(metric) {
  return Boolean(metric && typeof metric === 'object' && metric.status === 'unavailable');
}

// Readable labels for data keys: known abbreviations and metric names are
// spelled out; SCREAMING_CASE section keys and camelCase keys become words.
const KEY_LABELS = Object.freeze({
  lastWindow: 'Last 30 days',
  publishesLastWindow: 'Publishes (last 30 days)',
  postsUpdatedLastWindow: 'Posts updated (last 30 days)',
  dept: 'Department',
  loc: 'Location',
  desc: 'Description',
  img: 'Image',
  url: 'URL',
  applyUrl: 'Apply URL',
  href: 'Link',
  seo: 'SEO',
  fcra: 'FCRA',
  pan: 'PAN',
  byStatus: 'By status',
  byKind: 'By type',
  byCategory: 'By category',
});

export function humanizeKey(key) {
  const raw = String(key);
  if (Object.prototype.hasOwnProperty.call(KEY_LABELS, raw)) return KEY_LABELS[raw];
  const words = /^[A-Z0-9_]+$/.test(raw)
    ? raw.toLowerCase().split('_')
    : raw.replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[-_\s]+/);
  return words
    .filter(Boolean)
    .map((w, i) => (w.toUpperCase() === 'URL' ? 'URL' : i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w.toLowerCase()))
    .join(' ');
}

export function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
}

// Groups the dashboard's daily activity rows ({ day, currency, amount,
// donations }) into one series per currency, for a per-currency chart.
export function seriesByCurrency(rows) {
  const series = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!series.has(row.currency)) series.set(row.currency, []);
    series.get(row.currency).push({ day: row.day, amount: row.amount, donations: row.donations });
  }
  return [...series.entries()].map(([currency, points]) => ({ currency, points, max: Math.max(0, ...points.map((p) => p.amount)) }));
}

// Daily activity chart layout. The server returns only the days that had
// verified donations, so drawing one bar per returned point made a single
// day stretch across the whole chart (each bar was flex-1 of however many
// points there were) at full height. The chart instead draws one fixed slot
// per calendar day of the window (India time, as the server groups them);
// days without donations are empty slots, so bar width never depends on
// how many days had activity.
const DAY_MS = 24 * 60 * 60 * 1000;
const INDIA_OFFSET_MS = 330 * 60 * 1000; // Asia/Kolkata, no daylight saving
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MAX_ACTIVITY_DAYS = 366;

function dayIndex(day) {
  if (typeof day !== 'string' || !DAY_PATTERN.test(day)) return null;
  const ms = Date.parse(`${day}T00:00:00.000Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === day ? Math.round(ms / DAY_MS) : null;
}

const dayFromIndex = (index) => new Date(index * DAY_MS).toISOString().slice(0, 10);

// The India calendar day (YYYY-MM-DD) of a timestamp, or null.
export function indiaDay(value) {
  if (value === null || value === undefined || value === '') return null;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? new Date(ms + INDIA_OFFSET_MS).toISOString().slice(0, 10) : null;
}

// One slot per calendar day from (endDay - days) to endDay inclusive: the
// server's rolling window of `days` x 24 hours touches days + 1 calendar
// days. The range widens to include any returned point outside it, so no
// returned value is ever dropped. Without a usable endDay, the latest
// returned day ends the range.
export function dailyActivitySlots(points, { days = 14, endDay } = {}) {
  const span = Number.isInteger(days) && days > 0 && days <= MAX_ACTIVITY_DAYS ? days : 14;
  const byDay = new Map();
  for (const p of Array.isArray(points) ? points : []) {
    const index = dayIndex(p?.day);
    if (index !== null) byDay.set(index, p);
  }
  const indexes = [...byDay.keys()];
  let end = dayIndex(endDay);
  if (end === null) {
    if (!indexes.length) return [];
    end = Math.max(...indexes);
  }
  let start = end - span;
  if (indexes.length) {
    start = Math.min(start, ...indexes);
    end = Math.max(end, ...indexes);
  }
  if (end - start > MAX_ACTIVITY_DAYS) start = end - MAX_ACTIVITY_DAYS;
  const slots = [];
  for (let i = start; i <= end; i += 1) {
    const p = byDay.get(i);
    slots.push({ day: dayFromIndex(i), amount: p ? p.amount : 0, donations: p ? p.donations : 0, hasData: Boolean(p) });
  }
  return slots;
}

// Bar height as a percentage of the series maximum: 0 for no activity, at
// least 4 so a small non-zero day stays visible.
export function barHeightPercent(amount, max) {
  if (!(typeof amount === 'number' && amount > 0) || !(typeof max === 'number' && max > 0)) return 0;
  return Math.min(100, Math.max(4, Math.round((amount / max) * 100)));
}

// --- Requests -------------------------------------------------------------------------

// Builds a query string from filters, omitting empty values (never sends
// "undefined" or blank parameters the server would refuse).
export function buildQuery(params) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params || {})) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

// A date input value (YYYY-MM-DD) as an inclusive ISO range bound.
export function dayStartIso(day) {
  return day ? new Date(`${day}T00:00:00.000+05:30`).toISOString() : undefined;
}
export function dayEndIso(day) {
  return day ? new Date(`${day}T23:59:59.999+05:30`).toISOString() : undefined;
}

export const EXPORT_MAX_RANGE_DAYS = 366;

// Mirrors the server's export bounds so the user gets an immediate,
// specific message; the server still enforces them.
export function validateExportRange(fromDay, toDay) {
  if (!fromDay || !toDay) return 'Choose both a start and an end date.';
  const from = new Date(dayStartIso(fromDay));
  const to = new Date(dayEndIso(toDay));
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return 'Enter valid dates.';
  if (from > to) return 'The start date must not be after the end date.';
  if (to.getTime() - from.getTime() > EXPORT_MAX_RANGE_DAYS * 24 * 60 * 60 * 1000) return `Choose a range of at most ${EXPORT_MAX_RANGE_DAYS} days.`;
  return null;
}

// User-facing message for a structured API error (falls back to the
// server's own message). Never includes request data.
export function apiErrorMessage(err) {
  switch (err?.code) {
    case 'EXPORT_TOO_LARGE':
      return `This export matches ${err.fieldErrors?.matched ?? 'too many'} records (limit ${err.fieldErrors?.maxRows ?? 5000}). Choose a shorter date range.`;
    case 'CONTENT_CONFLICT':
      return 'This content was changed by someone else since you loaded it. Your edits are kept on screen; review the latest version before saving again.';
    case 'PRECONDITION_REQUIRED':
      return 'This page needs to be reloaded before saving (the edit token is missing). Your edits are kept on screen.';
    case 'APPROVAL_REQUIRED':
      return 'These sections can only change through an approved change request.';
    case 'SECTION_FORBIDDEN':
      return 'The change includes sections your role cannot edit.';
    case 'DEPARTMENT_DRAFT_PENDING':
      return 'A department has pending changes in sections you changed or removed. Reload the latest draft and review them first.';
    case 'RECEIPT_ORIGINAL_NOT_STORED':
    case 'RECEIPT_NOT_AVAILABLE':
      return err.message;
    case 'APPROVAL_APPLY_UNRESOLVED':
      return 'The result of this approval could not be confirmed. It will be settled automatically — do not approve again. Reload the request later.';
    case 'FINGERPRINT_MISMATCH':
      return 'This request no longer matches what you reviewed. Reload it before deciding.';
    case 'APPROVAL_STALE':
      return 'The target changed since this request was made, so it can no longer be applied. A new request is needed.';
    case 'DEPARTMENT_ACCESS_INACTIVE':
      return 'Department administrator access is not active.';
    case 'FORBIDDEN':
      return 'Your role does not have permission for this action.';
    case 'ANALYTICS_QUOTA_EXHAUSTED':
      return `The Google Analytics quota is used up for now. Try again in ${err.fieldErrors?.retryAfterSeconds ?? 60} seconds.`;
    case 'ANALYTICS_TIMEOUT':
      return 'Google Analytics did not respond in time. Try again shortly.';
    case 'ANALYTICS_UPSTREAM_ERROR':
    case 'ANALYTICS_UNAVAILABLE':
      return 'Google Analytics returned an error. Try again later.';
    case 'ANALYTICS_INVALID_FILTER':
    case 'ANALYTICS_FILTER_NOT_ALLOWED':
    case 'ANALYTICS_INVALID_RANGE':
      return err?.message || 'Check the report filters and try again.';
    case 'ANALYTICS_NOT_CONNECTED':
      return 'There is no analytics data to export: Google Analytics is not connected.';
    case 'RECIPIENT_NOT_AUTHORISED':
      return 'Every recipient must be an active administrator with analytics access.';
    case 'SCHEDULE_CONFLICT':
      return 'This schedule was changed by someone else. Reload it and try again.';
    case 'ANALYTICS_PERMISSION_DENIED':
      return 'The analytics connection does not have access to the Google Analytics property. A Super Admin must check the configuration.';
    default:
      return err?.message || 'Something went wrong. Please try again.';
  }
}

// Triggers a browser download for a Blob without leaving a long-lived URL.
export function saveBlob({ blob, filename }) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
