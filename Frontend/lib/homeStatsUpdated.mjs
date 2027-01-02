// Pure helpers for the homepage "Transforming Sanskrit access at scale"
// monthly update label ("Updated in December 2026" / "Updated on 31 Dec 2026").

export const DEFAULT_STATS_UPDATED_ON = 'December 2026';

// A stand-alone 1-2 digit number (a day of the month, e.g. "31 Dec 2026",
// "Dec 31, 2026", "2026-12-31") means a specific date -> "Updated on". A
// month and year alone ("December 2026", "Dec 2026") or a year alone reads
// as a period -> "Updated in". The 4-digit year itself never counts as a day.
const DAY_TOKEN = /(?<![\d\p{L}])\d{1,2}(?!\d)/u;

export function statsUpdatedPreposition(value) {
  return DAY_TOKEN.test(String(value)) ? 'on' : 'in';
}

export function formatStatsUpdatedLabel(rawValue) {
  if (rawValue === undefined) return `Updated ${statsUpdatedPreposition(DEFAULT_STATS_UPDATED_ON)} ${DEFAULT_STATS_UPDATED_ON}`;
  if (rawValue === null) return null;
  const trimmed = String(rawValue).trim();
  if (!trimmed) return null;
  if (/^updated\b/i.test(trimmed)) return trimmed;
  return `Updated ${statsUpdatedPreposition(trimmed)} ${trimmed}`;
}

export function currentMonthYearLabel(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(date);
  } catch {
    return DEFAULT_STATS_UPDATED_ON;
  }
}

export function currentFullDateLabel(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
  } catch {
    return DEFAULT_STATS_UPDATED_ON;
  }
}
