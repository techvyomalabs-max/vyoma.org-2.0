import { percentChange } from './analyticsQuery.js';
import { AnalyticsError } from './googleClient.js';
import { EVENT_INVENTORY, DONATION_FUNNEL_STEPS } from './analyticsEventInventory.js';

// Report definitions for the implemented analytics modules. Each module
// runs a few bounded reports through the adapters and returns one common
// payload: { sections: [cards | trend | table], unavailable, notices }.
// Every value comes from Google's response; nothing is invented, and a
// feature the initial integration cannot provide is listed in
// `unavailable` with its reason and capability category (see
// ANALYTICS_CAPABILITY_MATRIX.md).

export const IMPLEMENTED_MODULES = Object.freeze([
  'website-overview', 'real-time', 'audience', 'geographic', 'traffic-acquisition',
  'device-technology', 'page-performance', 'conversion', 'donation-funnel', 'event-tracking',
  'campaign', 'seo-search-console', 'content-blog', 'user-behaviour-retention', 'reports-export',
]);

// Report filters each module accepts (see analyticsQuery.js FILTER_KEYS).
// Real-time data cannot be filtered; Search Console supports device and page.
export const MODULE_FILTERS = Object.freeze({
  'website-overview': ['country', 'device', 'campaign', 'source', 'channel', 'page'],
  'real-time': [],
  audience: ['country', 'device', 'channel'],
  geographic: ['device', 'channel', 'campaign', 'source'],
  'traffic-acquisition': ['country', 'device', 'page'],
  'device-technology': ['country', 'channel', 'campaign', 'source'],
  'page-performance': ['country', 'device', 'channel', 'page'],
  conversion: ['country', 'device', 'channel', 'campaign', 'source', 'page', 'event'],
  'donation-funnel': ['country', 'device', 'channel', 'campaign', 'source'],
  'event-tracking': ['country', 'device', 'channel', 'page', 'event'],
  campaign: ['country', 'device', 'channel', 'source'],
  'seo-search-console': ['device', 'page'],
  'content-blog': ['country', 'device', 'channel'],
  'user-behaviour-retention': ['country', 'device', 'channel'],
  'reports-export': ['country', 'device', 'campaign', 'source', 'channel', 'page', 'event', 'focus'],
});
// Modules that need a data source besides the GA4 Data API.
export const MODULE_SOURCES = Object.freeze({ 'seo-search-console': 'search-console' });

export const MODULE_TITLES = Object.freeze({
  'website-overview': 'Website Overview',
  'real-time': 'Real-time Analytics',
  audience: 'Audience Analytics',
  geographic: 'Geographic Analytics',
  'traffic-acquisition': 'Traffic Acquisition',
  'device-technology': 'Device & Technology',
  'page-performance': 'Page Performance',
  conversion: 'Conversion Analytics',
  'donation-funnel': 'Donation Funnel',
  'event-tracking': 'Event Tracking',
  campaign: 'Campaign Analytics',
  'seo-search-console': 'SEO & Search Console',
  'content-blog': 'Content & Blog Analytics',
  'user-behaviour-retention': 'User Behaviour & Retention',
  'reports-export': 'Reports & Export',
});

const LABELS = Object.freeze({
  totalUsers: 'Total users',
  activeUsers: 'Active users',
  newUsers: 'New users',
  returningUsers: 'Returning users',
  sessions: 'Sessions',
  engagedSessions: 'Engaged sessions',
  screenPageViews: 'Page views',
  screenPageViewsPerSession: 'Views per session',
  averageEngagementTime: 'Average engagement time',
  engagementRate: 'Engagement rate',
  bounceRate: 'Bounce rate',
  keyEvents: 'Key events',
  sessionKeyEventRate: 'Session key event rate',
  userKeyEventRate: 'User key event rate',
  eventCount: 'Event count',
  eventCountPerUser: 'Events per user',
  sessionsPerUser: 'Sessions per user',
  averageSessionDuration: 'Average session duration',
  totalUsersEvent: 'Users',
  clicks: 'Clicks',
  impressions: 'Impressions',
  ctr: 'Click-through rate',
  position: 'Average position',
});
const FORMATS = Object.freeze({
  engagementRate: 'percent',
  bounceRate: 'percent',
  sessionKeyEventRate: 'percent',
  userKeyEventRate: 'percent',
  averageEngagementTime: 'duration',
  screenPageViewsPerSession: 'decimal',
  averageSessionDuration: 'duration',
  sessionsPerUser: 'decimal',
  eventCountPerUser: 'decimal',
  ctr: 'percent',
  position: 'decimal',
});
const column = (key, label) => ({ key, label: label || LABELS[key] || key, format: FORMATS[key] || 'number' });
const unavailable = (feature, reason, category) => ({ feature, reason, category });

function totalsByRange(report) {
  const out = { current: null, previous: null };
  for (const row of report.rows) out[row.range === 'previous' ? 'previous' : 'current'] = row.metrics;
  return out;
}

function card(metric, current, previous) {
  const value = current?.[metric] ?? null;
  const prior = previous?.[metric] ?? null;
  return { metric, label: LABELS[metric] || metric, format: FORMATS[metric] || 'number', value, previous: prior, changePercent: previous ? percentChange(value, prior) : null };
}

// Rows grouped by one dimension, with current and previous values side by side.
function compareTable(report, dimension, metrics, { title, key, limit = 25 }) {
  const byValue = new Map();
  for (const row of withDerived(report).rows) {
    const k = row.dimensions[dimension] ?? '(not set)';
    if (!byValue.has(k)) byValue.set(k, { [dimension]: k });
    const entry = byValue.get(k);
    for (const m of metrics) entry[row.range === 'previous' ? `${m}__previous` : m] = row.metrics[m];
  }
  const rows = [...byValue.values()]
    .sort((a, b) => (b[metrics[0]] ?? 0) - (a[metrics[0]] ?? 0))
    .slice(0, limit)
    .map((r) => ({ ...r, ...(r[`${metrics[0]}__previous`] !== undefined ? { changePercent: percentChange(r[metrics[0]], r[`${metrics[0]}__previous`]) } : {}) }));
  return { key, type: 'table', title, columns: [column(dimension, title), ...metrics.map((m) => column(m))], rows };
}

// Average engagement time per row, derived from that row's own additive
// totals (engagement duration / active users) exactly as GA4 defines it.
// Rates and averages are never summed or averaged across rows.
function deriveRow(metrics) {
  if (!metrics) return metrics;
  const out = { ...metrics };
  if (typeof metrics.userEngagementDuration === 'number' && typeof metrics.activeUsers === 'number') {
    out.averageEngagementTime = metrics.activeUsers > 0 ? metrics.userEngagementDuration / metrics.activeUsers : null;
  }
  return out;
}
function withDerived(report) {
  return { ...report, rows: report.rows.map((row) => ({ ...row, metrics: deriveRow(row.metrics) })) };
}

const compactDay = (isoDay) => isoDay.replace(/-/g, '');

// Daily series. GA4 omits rows whose metrics are all zero, so when a span is
// given every day of it is present: a day without a row is 0 (no recorded
// activity) -- unless Google applied privacy thresholds or the row limit cut
// the result, when a missing day stays null (unknown) instead of being shown
// as zero. Rows dated outside the span are never plotted.
function trend(report, metrics, { title, key, splitBy, span }) {
  const byDate = new Map();
  const first = span ? compactDay(span.startDate) : null;
  const last = span ? compactDay(span.endDate) : null;
  for (const row of withDerived(report).rows) {
    const d = row.dimensions.date;
    if (typeof d !== 'string' || !/^\d{8}$/.test(d)) continue;
    if (span && (d < first || d > last)) continue;
    if (!byDate.has(d)) byDate.set(d, {});
    const target = byDate.get(d);
    if (splitBy) target[row.dimensions[splitBy] ?? '(not set)'] = row.metrics[metrics[0]];
    else Object.assign(target, row.metrics);
  }
  const seriesKeys = splitBy ? [...new Set([...byDate.values()].flatMap((v) => Object.keys(v)))].slice(0, 6) : metrics;
  const thresholded = (report.notices || []).some((n) => n.code === 'PRIVACY_THRESHOLD');
  const truncated = Boolean(report.truncated);
  const unknownWhenMissing = thresholded || truncated;
  const additive = (m) => !FORMATS[m] || FORMATS[m] === 'number';
  if (span) {
    for (let d = new Date(`${span.startDate}T00:00:00Z`); d <= new Date(`${span.endDate}T00:00:00Z`); d = new Date(d.getTime() + 86400000)) {
      const k = d.toISOString().slice(0, 10).replace(/-/g, '');
      if (!byDate.has(k)) byDate.set(k, {});
    }
  }
  const points = [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, values]) => {
    const filled = {};
    for (const s of seriesKeys) {
      const metric = splitBy ? metrics[0] : s;
      filled[s] = values[s] ?? (span && !unknownWhenMissing && additive(metric) ? 0 : null);
    }
    return { date: `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`, values: filled };
  });
  const series = splitBy
    ? seriesKeys.map((name) => ({ key: name, label: name, format: FORMATS[metrics[0]] || 'number' }))
    : metrics.map((m) => ({ key: m, label: LABELS[m] || m, format: FORMATS[m] || 'number' }));
  return {
    key,
    type: 'trend',
    title,
    series,
    points,
    ...(splitBy ? { metric: metrics[0], metricLabel: LABELS[metrics[0]] } : {}),
    ...(truncated ? { note: 'Google returned only part of this daily report (row limit). Days without figures are left blank, not shown as zero; choose a shorter period for the full series.' } : {}),
  };
}

// Search Console daily points: one per day of the span, in order. A day
// Search Console does not return stays null (its data arrives two to three
// days late, so a missing day is unknown rather than zero).
function searchConsoleDailyPoints(report, metric, span) {
  const byDate = new Map();
  for (const row of report.rows) {
    const d = row.dimensions.date;
    if (typeof d === 'string' && d >= span.startDate && d <= span.endDate) byDate.set(d, row.metrics[metric] ?? null);
  }
  const points = [];
  for (let t = Date.parse(`${span.startDate}T00:00:00Z`); t <= Date.parse(`${span.endDate}T00:00:00Z`); t += 86400000) {
    const date = new Date(t).toISOString().slice(0, 10);
    points.push({ date, values: { [metric]: byDate.has(date) ? byDate.get(date) : null } });
  }
  return points;
}

const collectNotices = (...reports) => {
  const seen = new Map();
  for (const r of reports) for (const n of r.notices || []) seen.set(n.code, n);
  return [...seen.values()];
};

// --- Modules --------------------------------------------------------------------------------

async function websiteOverview({ data, ranges }) {
  const [summary, rates, visitors, daily] = await Promise.all([
    data.runReport({ ranges, metrics: ['totalUsers', 'activeUsers', 'newUsers', 'sessions', 'screenPageViews', 'screenPageViewsPerSession', 'userEngagementDuration', 'engagementRate', 'bounceRate', 'keyEvents'] }),
    data.runReport({ ranges, metrics: ['sessionKeyEventRate', 'userKeyEventRate'] }),
    data.runReport({ ranges, dimensions: ['newVsReturning'], metrics: ['activeUsers'] }),
    data.runReport({ ranges: { current: ranges.current, previous: null }, dimensions: ['date'], metrics: ['activeUsers', 'sessions', 'screenPageViews', 'keyEvents'], orderBy: { dimension: 'date' }, limit: 250 }),
  ]);
  const s = totalsByRange(summary);
  const r = totalsByRange(rates);
  // Derived exactly as GA4 reports it: engagement duration / active users.
  const derive = (m) => (m && m.activeUsers ? { ...m, averageEngagementTime: m.userEngagementDuration / m.activeUsers } : m);
  const cur = { ...derive(s.current), ...r.current };
  const prev = ranges.previous ? { ...derive(s.previous), ...r.previous } : null;
  const returning = (range) => visitors.rows.find((row) => row.range === range && row.dimensions.newVsReturning === 'returning')?.metrics.activeUsers ?? null;
  cur.returningUsers = returning('current');
  if (prev) prev.returningUsers = returning('previous');
  return {
    sections: [
      {
        key: 'summary',
        type: 'cards',
        title: 'Summary',
        cards: ['totalUsers', 'activeUsers', 'newUsers', 'returningUsers', 'sessions', 'screenPageViews', 'screenPageViewsPerSession', 'averageEngagementTime', 'engagementRate', 'bounceRate', 'keyEvents', 'sessionKeyEventRate', 'userKeyEventRate'].map((m) => card(m, cur, prev)),
      },
      trend(daily, ['activeUsers', 'sessions', 'screenPageViews', 'keyEvents'], { key: 'trend', title: 'Daily trend', span: ranges.current }),
    ],
    unavailable: [],
    notices: collectNotices(summary, rates, visitors, daily),
  };
}

async function realtime({ realtime: rt }) {
  // The last three reports aggregate recent activity: totals, per-minute
  // activity and devices for all visitors combined (Realtime API aggregates;
  // never individual-level).
  const [total, minutes, pages, countries, events, activityTotals, activityMinutes, devices] = await Promise.all([
    rt.runRealtimeReport({ metrics: ['activeUsers'] }),
    rt.runRealtimeReport({ dimensions: ['minutesAgo'], metrics: ['activeUsers'], limit: 30 }),
    rt.runRealtimeReport({ dimensions: ['unifiedScreenName'], metrics: ['screenPageViews', 'activeUsers'], limit: 10 }),
    rt.runRealtimeReport({ dimensions: ['country'], metrics: ['activeUsers'], limit: 10 }),
    rt.runRealtimeReport({ dimensions: ['eventName'], metrics: ['eventCount', 'keyEvents'], limit: 15 }),
    rt.runRealtimeReport({ metrics: ['eventCount', 'screenPageViews', 'keyEvents'] }),
    rt.runRealtimeReport({ dimensions: ['minutesAgo'], metrics: ['activeUsers', 'eventCount', 'screenPageViews'], limit: 30 }),
    rt.runRealtimeReport({ dimensions: ['deviceCategory'], metrics: ['activeUsers', 'eventCount'], limit: 10 }),
  ]);
  const minuteRows = minutes.rows
    .map((row) => ({ minutesAgo: Number(row.dimensions.minutesAgo), activeUsers: row.metrics.activeUsers }))
    .sort((a, b) => b.minutesAgo - a.minutesAgo);
  const activity = activityTotals.rows[0]?.metrics ?? null;
  const activityCard = (metric, label) => ({ metric, label, format: 'number', value: activity?.[metric] ?? null, previous: null, changePercent: null });
  const activityByMinute = activityMinutes.rows
    .filter((row) => /^\d+$/.test(String(row.dimensions.minutesAgo ?? '')))
    .map((row) => ({ minutesAgo: Number(row.dimensions.minutesAgo), ...row.metrics }))
    .sort((a, b) => a.minutesAgo - b.minutesAgo)
    .map(({ minutesAgo, ...metrics }) => ({ minute: minutesAgo === 0 ? 'Current minute' : `${minutesAgo} min ago`, ...metrics }));
  return {
    sections: [
      { key: 'summary', type: 'cards', title: 'Last 30 minutes', cards: [{ ...card('activeUsers', total.rows[0]?.metrics ?? { activeUsers: 0 }, null), label: 'Active users (last 30 minutes)' }] },
      { key: 'minutes', type: 'bars', title: 'Active users per minute', metric: 'activeUsers', items: minuteRows.map((m) => ({ label: `${m.minutesAgo} min ago`, value: m.activeUsers })) },
      { key: 'pages', type: 'table', title: 'Popular pages now', columns: [column('unifiedScreenName', 'Page title'), column('screenPageViews'), column('activeUsers')], rows: pages.rows.map((row) => ({ unifiedScreenName: row.dimensions.unifiedScreenName, ...row.metrics })) },
      { key: 'countries', type: 'table', title: 'Countries now', columns: [column('country', 'Country'), column('activeUsers')], rows: countries.rows.map((row) => ({ country: row.dimensions.country, ...row.metrics })) },
      { key: 'events', type: 'table', title: 'Recent events', columns: [column('eventName', 'Event'), column('eventCount'), column('keyEvents')], rows: events.rows.map((row) => ({ eventName: row.dimensions.eventName, ...row.metrics })) },
      {
        key: 'activity',
        type: 'cards',
        title: 'Recent activity (last 30 minutes, all visitors combined)',
        cards: [activityCard('eventCount', 'Events (last 30 minutes)'), activityCard('screenPageViews', 'Page views (last 30 minutes)'), activityCard('keyEvents', 'Key events (last 30 minutes)')],
      },
      {
        key: 'activity-by-minute',
        type: 'table',
        title: 'Recent activity per minute (aggregate)',
        note: 'Combined figures for all visitors in each minute, as reported by the GA4 Realtime API. Individual visitor activity is never shown.',
        columns: [textColumn('minute', 'Minute'), column('activeUsers'), column('eventCount'), column('screenPageViews')],
        rows: activityByMinute,
      },
      { key: 'devices', type: 'table', title: 'Devices now', columns: [textColumn('deviceCategory', 'Device'), column('activeUsers'), column('eventCount')], rows: devices.rows.map((row) => ({ deviceCategory: row.dimensions.deviceCategory, ...row.metrics })) },
    ],
    unavailable: [
      unavailable('Traffic sources (real time)', 'Source dimensions in the Realtime API must be confirmed against the property before they are shown.', 8),
      unavailable('Recent individual user activity', 'GA4 reports aggregates only; individual visitor activity is not available and is never shown.', 9),
    ],
    notices: collectNotices(total, minutes, pages, countries, events, activityTotals, activityMinutes, devices),
  };
}

async function audience({ data, ranges }) {
  const [visitors, age, gender, interests, language] = await Promise.all([
    data.runReport({ ranges, dimensions: ['newVsReturning'], metrics: ['activeUsers', 'sessions', 'engagementRate', 'userEngagementDuration'] }),
    data.runReport({ ranges: { current: ranges.current, previous: null }, dimensions: ['userAgeBracket'], metrics: ['activeUsers'], limit: 20 }),
    data.runReport({ ranges: { current: ranges.current, previous: null }, dimensions: ['userGender'], metrics: ['activeUsers'], limit: 10 }),
    data.runReport({ ranges: { current: ranges.current, previous: null }, dimensions: ['brandingInterest'], metrics: ['activeUsers'], limit: 20, orderBy: { metric: 'activeUsers' } }),
    data.runReport({ ranges, dimensions: ['language'], metrics: ['activeUsers', 'sessions', 'engagementRate'], limit: 50 }),
  ]);
  const demographics = [age, gender, interests];
  const demographicsEmpty = demographics.every((r) => !r.rows.length);
  return {
    sections: [
      compareTable(visitors, 'newVsReturning', ['activeUsers', 'sessions', 'engagementRate'], { key: 'visitors', title: 'New and returning' }),
      compareTable(age, 'userAgeBracket', ['activeUsers'], { key: 'age', title: 'Age' }),
      compareTable(gender, 'userGender', ['activeUsers'], { key: 'gender', title: 'Gender' }),
      compareTable(interests, 'brandingInterest', ['activeUsers'], { key: 'interests', title: 'Interests' }),
      compareTable(language, 'language', ['activeUsers', 'sessions', 'engagementRate'], { key: 'language', title: 'Language' }),
    ],
    unavailable: [
      ...(demographicsEmpty
        ? [unavailable('Age, gender and interests', 'No demographic data was returned: it requires Google Signals and is withheld below privacy thresholds.', 9)]
        : []),
      unavailable('User retention, visit frequency and cohorts', 'Reported in the User Behaviour & Retention module (weekly cohorts).', 1),
      unavailable('Audience segments', 'Requires the GA4 audiences configured on the property to be confirmed.', 8),
    ],
    notices: collectNotices(visitors, age, gender, interests, language),
  };
}

async function geographic({ data, ranges }) {
  const metrics = ['activeUsers', 'sessions', 'engagementRate', 'keyEvents', 'sessionKeyEventRate'];
  const [country, region, city, language, daily] = await Promise.all([
    data.runReport({ ranges, dimensions: ['country', 'countryId'], metrics, limit: 50, orderBy: { metric: 'activeUsers' } }),
    data.runReport({ ranges: { current: ranges.current, previous: null }, dimensions: ['region'], metrics, limit: 50, orderBy: { metric: 'activeUsers' } }),
    data.runReport({ ranges: { current: ranges.current, previous: null }, dimensions: ['city'], metrics, limit: 50, orderBy: { metric: 'activeUsers' } }),
    data.runReport({ ranges: { current: ranges.current, previous: null }, dimensions: ['language'], metrics: ['activeUsers', 'sessions'], limit: 30 }),
    data.runReport({ ranges: { current: ranges.current, previous: null }, dimensions: ['date', 'country'], metrics: ['activeUsers'], limit: 250, orderBy: { dimension: 'date' } }),
  ]);
  const countryTable = compareTable(country, 'country', metrics, { key: 'countries', title: 'Country' });
  // ISO 3166-1 alpha-2 code per country name, used by the dashboard's tile
  // map. Only genuine two-letter codes are passed on; anything else (for
  // example '(not set)') leaves the item without a code.
  const codeByCountry = new Map();
  for (const row of country.rows) {
    const code = row.dimensions.countryId;
    if (typeof code === 'string' && /^[A-Z]{2}$/.test(code) && row.dimensions.country) codeByCountry.set(row.dimensions.country, code);
  }
  const hasCodes = codeByCountry.size > 0;
  return {
    sections: [
      { key: 'top-countries', type: 'bars', title: 'Active users by country', metric: 'activeUsers', items: countryTable.rows.slice(0, 10).map((r) => ({ label: r.country, value: r.activeUsers, ...(codeByCountry.has(r.country) ? { code: codeByCountry.get(r.country) } : {}) })) },
      countryTable,
      compareTable(region, 'region', metrics, { key: 'regions', title: 'Region' }),
      compareTable(city, 'city', metrics, { key: 'cities', title: 'City' }),
      compareTable(language, 'language', ['activeUsers', 'sessions'], { key: 'languages', title: 'Language' }),
      trend(daily, ['activeUsers'], { key: 'trend', title: 'Active users by country over time', splitBy: 'country', span: ranges.current }),
    ],
    unavailable: hasCodes
      ? [unavailable('Geographic boundary map', 'Countries are shown as a tile map grouped by region, ranked bars and tables; a boundary map would need a mapping component (no new dependency added).', 7)]
      : [unavailable('Country tile map', 'No ISO country codes were returned for this period, so countries are shown as ranked bars and tables.', 8)],
    notices: collectNotices(country, region, city, language, daily),
  };
}

async function trafficAcquisition({ data, ranges }) {
  const metrics = ['sessions', 'activeUsers', 'newUsers', 'engagedSessions', 'engagementRate', 'keyEvents', 'sessionKeyEventRate'];
  const [channels, sourceMedium, campaigns, daily] = await Promise.all([
    data.runReport({ ranges, dimensions: ['sessionDefaultChannelGroup'], metrics, limit: 25 }),
    data.runReport({ ranges: { current: ranges.current, previous: null }, dimensions: ['sessionSourceMedium'], metrics, limit: 50, orderBy: { metric: 'sessions' } }),
    data.runReport({ ranges: { current: ranges.current, previous: null }, dimensions: ['sessionCampaignName'], metrics, limit: 50, orderBy: { metric: 'sessions' } }),
    data.runReport({ ranges: { current: ranges.current, previous: null }, dimensions: ['date', 'sessionDefaultChannelGroup'], metrics: ['sessions'], limit: 250, orderBy: { dimension: 'date' } }),
  ]);
  const channelTable = compareTable(channels, 'sessionDefaultChannelGroup', metrics, { key: 'channels', title: 'Channel' });
  return {
    sections: [
      { key: 'channel-bars', type: 'bars', title: 'Sessions by channel', metric: 'sessions', items: channelTable.rows.map((r) => ({ label: r.sessionDefaultChannelGroup, value: r.sessions })) },
      channelTable,
      compareTable(sourceMedium, 'sessionSourceMedium', metrics, { key: 'source-medium', title: 'Source / medium' }),
      compareTable(campaigns, 'sessionCampaignName', metrics, { key: 'campaigns', title: 'Campaign' }),
      trend(daily, ['sessions'], { key: 'trend', title: 'Sessions by channel over time', splitBy: 'sessionDefaultChannelGroup', span: ranges.current }),
    ],
    unavailable: [unavailable('Advertising cost, CPA and ROAS', 'Requires an authorised advertising-cost data source linked or imported into GA4.', 6)],
    notices: collectNotices(channels, sourceMedium, campaigns, daily),
  };
}

// --- Shared helpers for the detailed modules ----------------------------------------------------

const current = (ranges) => ({ current: ranges.current, previous: null });

// Rows with several dimensions (current period), one column per dimension.
function multiTable(report, dimensions, metrics, { title, key, labels = {}, limit = 50 }) {
  const rows = withDerived(report).rows.slice(0, limit).map((row) => ({
    ...Object.fromEntries(dimensions.map((d) => [d, row.dimensions[d] ?? '(not set)'])),
    ...Object.fromEntries(metrics.map((m) => [m, row.metrics[m] ?? null])),
  }));
  return { key, type: 'table', title, columns: [...dimensions.map((d) => ({ key: d, label: labels[d] || d, format: 'text' })), ...metrics.map((m) => column(m))], rows };
}

// Availability indicators: { label, state: available|unavailable|link-only|pending|disabled, detail }.
const statusSection = (key, title, items) => ({ key, type: 'status', title, items });
const textColumn = (k, label) => ({ key: k, label, format: 'text' });

// Approved values of the enquiry_category and course_action_type event
// parameters (the website sends only these). Anything else GA4 returns is
// grouped, labelled honestly and kept, never dropped.
export const ENQUIRY_EVENT = 'contact_form_submit';
export const ENQUIRY_CATEGORIES = Object.freeze([
  { value: 'general', label: 'General' },
  { value: 'csr', label: 'CSR' },
  { value: 'donation', label: 'Donation' },
  { value: 'volunteering', label: 'Volunteering' },
  { value: 'partnership', label: 'Partnership' },
  { value: 'media', label: 'Media' },
  { value: 'courses', label: 'Courses' },
  { value: 'other', label: 'Other (topic outside the listed categories)' },
]);
export const COURSE_ACTION_EVENT = 'course_action';
export const COURSE_ACTION_TYPES = Object.freeze([
  { value: 'view', label: 'Course views' },
  { value: 'enquiry', label: 'Course enquiries' },
  { value: 'referral', label: 'Referrals to a learning platform' },
  { value: 'registration', label: 'Verified registrations' },
]);
export const NOT_SET_LABEL = 'Not set (no value sent)';
export const UNRECOGNISED_LABEL = 'Unrecognised value (outside the approved list)';

// One row per approved value (in a fixed order, then by count), plus a
// "not set" row and an "unrecognised" row when GA4 returns such values.
// Only additive event counts are combined; no rate is summed or averaged.
function approvedCategoryTable(report, dimension, approved, { key, title, columnKey, columnLabel, comparing, note, metric = 'eventCount' }) {
  const NOT_SET = Symbol('not-set');
  const OTHER = Symbol('unrecognised');
  const known = new Set(approved.map((c) => c.value));
  const bucketOf = (raw) => {
    const v = typeof raw === 'string' ? raw.trim() : '';
    if (!v || v === '(not set)') return NOT_SET;
    return known.has(v) ? v : OTHER;
  };
  const totals = new Map();
  for (const row of report.rows) {
    const value = row.metrics[metric];
    if (typeof value !== 'number') continue;
    const bucket = bucketOf(row.dimensions[dimension]);
    const entry = totals.get(bucket) ?? { current: 0, previous: 0 };
    entry[row.range === 'previous' ? 'previous' : 'current'] += value;
    totals.set(bucket, entry);
  }
  // A category without a row had no events, unless Google withheld rows
  // (privacy thresholds) or the row limit cut the report: then it is unknown.
  const unknownWhenMissing = Boolean(report.truncated) || (report.notices || []).some((n) => n.code === 'PRIVACY_THRESHOLD');
  const make = (bucket, label) => {
    if (!totals.has(bucket) && unknownWhenMissing) {
      return { [columnKey]: label, [metric]: null, ...(comparing ? { [`${metric}__previous`]: null, changePercent: null } : {}) };
    }
    const t = totals.get(bucket) ?? { current: 0, previous: 0 };
    return { [columnKey]: label, [metric]: t.current, ...(comparing ? { [`${metric}__previous`]: t.previous, changePercent: percentChange(t.current, t.previous) } : {}) };
  };
  const rows = [
    // Known counts in descending order; unknown (null) rows last.
    ...approved.map((c) => make(c.value, c.label)).sort((a, b) => (b[metric] ?? -1) - (a[metric] ?? -1)),
    ...(totals.has(NOT_SET) ? [make(NOT_SET, NOT_SET_LABEL)] : []),
    ...(totals.has(OTHER) ? [make(OTHER, UNRECOGNISED_LABEL)] : []),
  ];
  return { key, type: 'table', title, note, columns: [textColumn(columnKey, columnLabel), column(metric)], rows };
}

// Event names that occurred in the current period (from an eventName report).
const collectedEvents = (report) => new Set(report.rows.filter((r) => r.range !== 'previous' && (r.metrics.eventCount ?? 0) > 0).map((r) => r.dimensions.eventName));

function inventoryTable(collected, keyEvents) {
  const yesNo = (v) => (v === null ? 'Not connected' : v ? 'Yes' : 'No');
  return {
    key: 'inventory',
    type: 'table',
    title: 'Event inventory and configuration status',
    columns: [textColumn('name', 'Event'), textColumn('requirement', 'Requirement'), textColumn('status', 'Plan status'), textColumn('collected', 'Collected in this period'), textColumn('keyEvent', 'Key event in the property'), textColumn('trigger', 'When it is recorded')],
    rows: EVENT_INVENTORY.map((ev) => ({
      name: ev.name,
      requirement: ev.requirement,
      status: ev.status,
      collected: yesNo(collected ? collected.has(ev.name) : null),
      keyEvent: yesNo(keyEvents ? keyEvents.includes(ev.name) : null),
      trigger: ev.trigger,
    })),
  };
}

// Static reference sections a module may show even when Google is not
// connected: plans and definitions only, never figures.
export function referenceSections(moduleKey) {
  if (moduleKey === 'event-tracking') return [inventoryTable(null, null)];
  if (moduleKey === 'donation-funnel') {
    return [{
      key: 'funnel-definition',
      type: 'table',
      title: 'Funnel definition (closed funnel, in order)',
      columns: [textColumn('step', 'Step'), textColumn('eventName', 'Event')],
      rows: DONATION_FUNNEL_STEPS.map((s, i) => ({ step: `${i + 1}. ${s.name}`, eventName: s.eventName })),
    }];
  }
  return [];
}

const capabilityNote = (capabilities) =>
  capabilities.known ? [] : [{ code: 'METADATA_UNKNOWN', message: 'The property metadata could not be read, so custom dimensions and existing key events are shown as unknown.' }];

// --- 6. Device & Technology -----------------------------------------------------------------------

async function deviceTechnology({ data, ranges }) {
  const metrics = ['activeUsers', 'sessions', 'engagementRate', 'userEngagementDuration', 'keyEvents', 'sessionKeyEventRate'];
  const small = ['activeUsers', 'sessions', 'engagementRate', 'keyEvents'];
  const [device, browser, os, screen, daily] = await Promise.all([
    data.runReport({ ranges, dimensions: ['deviceCategory'], metrics }),
    data.runReport({ ranges: current(ranges), dimensions: ['browser'], metrics: small, limit: 25, orderBy: { metric: 'activeUsers' } }),
    data.runReport({ ranges: current(ranges), dimensions: ['operatingSystem'], metrics: small, limit: 25, orderBy: { metric: 'activeUsers' } }),
    data.runReport({ ranges: current(ranges), dimensions: ['screenResolution'], metrics: ['activeUsers', 'sessions'], limit: 25, orderBy: { metric: 'activeUsers' } }),
    data.runReport({ ranges: current(ranges), dimensions: ['date', 'deviceCategory'], metrics: ['activeUsers'], limit: 250, orderBy: { dimension: 'date' } }),
  ]);
  const deviceTable = compareTable(device, 'deviceCategory', ['activeUsers', 'sessions', 'engagementRate', 'averageEngagementTime', 'keyEvents', 'sessionKeyEventRate'], { key: 'devices', title: 'Device category' });
  return {
    sections: [
      { key: 'device-bars', type: 'bars', title: 'Active users by device', metric: 'activeUsers', items: deviceTable.rows.map((r) => ({ label: r.deviceCategory, value: r.activeUsers })) },
      deviceTable,
      compareTable(browser, 'browser', small, { key: 'browsers', title: 'Browser' }),
      compareTable(os, 'operatingSystem', small, { key: 'operating-systems', title: 'Operating system' }),
      compareTable(screen, 'screenResolution', ['activeUsers', 'sessions'], { key: 'screens', title: 'Screen resolution' }),
      trend(daily, ['activeUsers'], { key: 'trend', title: 'Active users by device over time', splitBy: 'deviceCategory', span: ranges.current }),
    ],
    unavailable: [],
    notices: collectNotices(device, browser, os, screen, daily),
  };
}

// --- 7. Page Performance --------------------------------------------------------------------------

async function pagePerformance({ data, ranges }) {
  const [pages, pageCompare, landing, daily] = await Promise.all([
    data.runReport({ ranges: current(ranges), dimensions: ['pagePath', 'pageTitle'], metrics: ['screenPageViews', 'activeUsers', 'userEngagementDuration', 'eventCount', 'keyEvents'], limit: 50, orderBy: { metric: 'screenPageViews' } }),
    data.runReport({ ranges, dimensions: ['pagePath'], metrics: ['screenPageViews', 'activeUsers', 'keyEvents'], limit: 50, orderBy: { metric: 'screenPageViews' } }),
    data.runReport({ ranges, dimensions: ['landingPage'], metrics: ['sessions', 'activeUsers', 'newUsers', 'engagementRate', 'keyEvents', 'sessionKeyEventRate'], limit: 50, orderBy: { metric: 'sessions' } }),
    data.runReport({ ranges: current(ranges), dimensions: ['date'], metrics: ['screenPageViews', 'activeUsers'], limit: 250, orderBy: { dimension: 'date' } }),
  ]);
  return {
    sections: [
      multiTable(pages, ['pagePath', 'pageTitle'], ['screenPageViews', 'activeUsers', 'averageEngagementTime', 'eventCount', 'keyEvents'], { key: 'pages', title: 'Popular pages', labels: { pagePath: 'Page', pageTitle: 'Title' } }),
      compareTable(pageCompare, 'pagePath', ['screenPageViews', 'activeUsers', 'keyEvents'], { key: 'page-comparison', title: 'Page views compared with the previous period' }),
      compareTable(landing, 'landingPage', ['sessions', 'activeUsers', 'newUsers', 'engagementRate', 'keyEvents', 'sessionKeyEventRate'], { key: 'landing-pages', title: 'Landing pages' }),
      trend(daily, ['screenPageViews', 'activeUsers'], { key: 'trend', title: 'Page views over time', span: ranges.current }),
    ],
    unavailable: [
      unavailable('Exit pages', 'The GA4 Data API has no exit metric or dimension; exits are available only in GA4 explorations or a BigQuery export. Pending live metadata confirmation.', 7),
      unavailable('Navigation paths', 'Path analysis is not available from aggregate reports; it needs the BigQuery export or the official GA4 path exploration. Paths are never reconstructed from aggregates.', 7),
      unavailable('Coverage of every public page', 'Depends on the GA4 tag running on every page of the new website, which is not activated yet.', 8),
    ],
    notices: collectNotices(pages, pageCompare, landing, daily),
  };
}

// --- 8. Conversion Analytics ----------------------------------------------------------------------

async function conversion({ data, ranges, filters, capabilities }) {
  const candidates = EVENT_INVENTORY.filter((ev) => ev.keyEventCandidate).map((ev) => ev.name);
  if (filters.event && capabilities.known && !capabilities.keyEvents.includes(filters.event) && !candidates.includes(filters.event)) {
    throw invalidFilter('The conversion filter must name an existing key event or an approved conversion event.');
  }
  const metrics = ['keyEvents', 'sessionKeyEventRate'];
  const [totals, byEvent, daily, page, campaignReport, source, device, country] = await Promise.all([
    data.runReport({ ranges, metrics: ['keyEvents', 'sessionKeyEventRate', 'userKeyEventRate', 'sessions', 'activeUsers'] }),
    data.runReport({ ranges, dimensions: ['eventName'], metrics: ['keyEvents', 'eventCount'], limit: 100, orderBy: { metric: 'keyEvents' } }),
    data.runReport({ ranges: current(ranges), dimensions: ['date'], metrics: ['keyEvents', 'sessions'], limit: 250, orderBy: { dimension: 'date' } }),
    data.runReport({ ranges: current(ranges), dimensions: ['pagePath'], metrics: ['keyEvents'], limit: 25, orderBy: { metric: 'keyEvents' } }),
    data.runReport({ ranges: current(ranges), dimensions: ['sessionCampaignName'], metrics, limit: 25, orderBy: { metric: 'keyEvents' } }),
    data.runReport({ ranges: current(ranges), dimensions: ['sessionSource'], metrics, limit: 25, orderBy: { metric: 'keyEvents' } }),
    data.runReport({ ranges: current(ranges), dimensions: ['deviceCategory'], metrics, limit: 10 }),
    data.runReport({ ranges: current(ranges), dimensions: ['country'], metrics, limit: 25, orderBy: { metric: 'keyEvents' } }),
  ]);
  // Contact enquiries by category (CSR is one category): queried only when the
  // property registers the enquiry_category parameter as a custom dimension,
  // and only for successful contact form submissions. The report filters are
  // AND-ed in by the adapter; an event filter naming another event would make
  // the table empty, so the query is skipped and a notice explains why.
  const hasEnquiryCategory = capabilities.customDimensions.includes('customEvent:enquiry_category');
  const enquiryFilterExcludes = Boolean(filters.event) && filters.event !== ENQUIRY_EVENT;
  const enquiries = hasEnquiryCategory && !enquiryFilterExcludes
    ? await data.runReport({ ranges, dimensions: ['customEvent:enquiry_category'], metrics: ['eventCount'], filters: [{ field: 'eventName', match: 'exact', value: ENQUIRY_EVENT }], limit: 50, orderBy: { metric: 'eventCount' } })
    : null;
  const enquiryTable = enquiries && approvedCategoryTable(enquiries, 'customEvent:enquiry_category', ENQUIRY_CATEGORIES, {
    key: 'enquiries-by-category',
    title: 'Contact enquiries by category',
    columnKey: 'enquiryCategory',
    columnLabel: 'Enquiry category',
    comparing: Boolean(ranges.previous),
    note: 'Successful contact form submissions (contact_form_submit) by enquiry category; CSR enquiries are their own row. Every approved category is listed (no GA4 row means no recorded submissions). Submissions without a category, and values outside the approved list, are grouped in their own rows and never dropped. Counts are GA4 events and depend on visitor consent.',
  });
  const t = totalsByRange(totals);
  const collected = collectedEvents(byEvent);
  const existing = new Set(capabilities.keyEvents);
  const keyEventRows = compareTable(
    { ...byEvent, rows: byEvent.rows.filter((r) => existing.has(r.dimensions.eventName) || (r.metrics.keyEvents ?? 0) > 0) },
    'eventName', ['keyEvents', 'eventCount'], { key: 'key-events', title: 'Key events by event (existing GA4 definitions)', limit: 50 }
  );
  const classification = {
    key: 'classification',
    type: 'table',
    title: 'Conversion definitions: existing GA4 key events and proposed website events',
    columns: [textColumn('event', 'Event'), textColumn('classification', 'Classification'), textColumn('collected', 'Collected in this period')],
    rows: [
      ...capabilities.keyEvents.map((name) => ({ event: name, classification: 'Existing GA4 key event (historical definition, unchanged)', collected: collected.has(name) ? 'Yes' : 'No' })),
      ...candidates.filter((name) => !existing.has(name)).map((name) => ({ event: name, classification: 'Proposed website event (not a key event; needs approval)', collected: collected.has(name) ? 'Yes' : 'Not collected yet' })),
    ],
  };
  return {
    sections: [
      { key: 'summary', type: 'cards', title: 'Key events', cards: ['keyEvents', 'sessionKeyEventRate', 'userKeyEventRate', 'sessions'].map((m) => card(m, t.current, ranges.previous ? t.previous : null)) },
      trend(daily, ['keyEvents'], { key: 'trend', title: 'Key events over time', span: ranges.current }),
      keyEventRows,
      classification,
      compareTable(page, 'pagePath', ['keyEvents'], { key: 'by-page', title: 'By page' }),
      compareTable(campaignReport, 'sessionCampaignName', metrics, { key: 'by-campaign', title: 'By campaign' }),
      compareTable(source, 'sessionSource', metrics, { key: 'by-source', title: 'By source' }),
      compareTable(device, 'deviceCategory', metrics, { key: 'by-device', title: 'By device' }),
      compareTable(country, 'country', metrics, { key: 'by-country', title: 'By country' }),
      ...(enquiryTable ? [enquiryTable] : []),
    ],
    unavailable: [
      ...(hasEnquiryCategory ? [] : [unavailable('Contact enquiries by category (including CSR)', 'Needs the enquiry_category event parameter registered as a custom dimension in the GA4 property.', 4)]),
      ...(capabilities.known && !capabilities.keyEvents.length ? [unavailable('Existing key events', 'The property reports no key events. Existing conversion definitions must be confirmed with Marketing; none are created here.', 8)] : []),
      ...(candidates.some((name) => !collected.has(name)) ? [unavailable('Proposed website conversions', 'The new website does not send its proposed events yet (tracking is not activated). No historical conversions are inferred.', 3)] : []),
    ],
    notices: [
      ...collectNotices(totals, byEvent, daily, page, campaignReport, source, device, country, ...(enquiries ? [enquiries] : [])),
      ...(hasEnquiryCategory && enquiryFilterExcludes ? [{ code: 'ENQUIRY_FILTER_NOT_APPLICABLE', message: 'Contact enquiries by category are not shown while the event filter selects another event. Select contact_form_submit or clear the event filter.' }] : []),
      ...capabilityNote(capabilities),
    ],
  };
}

// --- 9. Donation Funnel ---------------------------------------------------------------------------

async function donationFunnel({ data, ranges, capabilities, donations }) {
  const funnelEvents = DONATION_FUNNEL_STEPS.map((s) => s.eventName);
  const [events, campaigns, backendCurrent, backendPrevious] = await Promise.all([
    data.runReport({ ranges: current(ranges), dimensions: ['eventName'], metrics: ['eventCount', 'totalUsers'], filters: [{ field: 'eventName', match: 'in', values: [...funnelEvents, 'payment_failed'] }], limit: 20 }),
    data.runReport({ ranges, dimensions: ['sessionCampaignName'], metrics: ['eventCount'], filters: [{ field: 'eventName', match: 'exact', value: 'donation_success' }], limit: 25, orderBy: { metric: 'eventCount' } }),
    donations ? donations.totals(ranges.current) : null,
    donations && ranges.previous ? donations.totals(ranges.previous) : null,
  ]);
  const collected = collectedEvents(events);
  // A closed funnel is requested only when every step event exists in the
  // period; a funnel is never assembled from separate event totals.
  const allStepsCollected = funnelEvents.every((name) => collected.has(name));
  const hasScheme = capabilities.customDimensions.includes('customEvent:donation_scheme');
  const [funnel, schemeReport] = await Promise.all([
    allStepsCollected ? data.runFunnelReport({ ranges, steps: DONATION_FUNNEL_STEPS }) : null,
    hasScheme && collected.size
      ? data.runReport({ ranges: current(ranges), dimensions: ['customEvent:donation_scheme', 'eventName'], metrics: ['eventCount'], filters: [{ field: 'eventName', match: 'in', values: funnelEvents }], limit: 250 })
      : null,
  ]);

  const sections = [];
  if (funnel) {
    sections.push({ key: 'funnel', type: 'funnel', title: 'Donation funnel (closed: each step counts users who completed the previous steps in order)', steps: funnel.steps });
  } else {
    sections.push(statusSection('funnel-status', 'Donation funnel steps', DONATION_FUNNEL_STEPS.map((s, i) => ({
      label: `${i + 1}. ${s.name} (${s.eventName})`,
      state: collected.has(s.eventName) ? 'available' : 'unavailable',
      detail: collected.has(s.eventName) ? 'Collected in this period.' : 'Not collected in this period.',
    }))));
  }
  const failed = events.rows.find((r) => r.dimensions.eventName === 'payment_failed');
  sections.push({
    key: 'payment-failures',
    type: 'cards',
    title: 'Payment failures (GA4 events)',
    cards: [
      { metric: 'eventCount', label: 'Payment failure events', format: 'number', value: failed ? failed.metrics.eventCount : null, previous: null, changePercent: null },
      { metric: 'totalUsers', label: 'Users with a payment failure', format: 'number', value: failed ? failed.metrics.totalUsers : null, previous: null, changePercent: null },
    ],
  });
  if (schemeReport) {
    const byScheme = new Map();
    for (const row of schemeReport.rows) {
      const scheme = row.dimensions['customEvent:donation_scheme'] ?? '(not set)';
      if (!byScheme.has(scheme)) byScheme.set(scheme, { scheme });
      byScheme.get(scheme)[row.dimensions.eventName] = row.metrics.eventCount;
    }
    sections.push({
      key: 'schemes',
      type: 'table',
      title: 'Scheme activity (event counts per scheme; not a funnel)',
      columns: [textColumn('scheme', 'Scheme'), ...funnelEvents.map((name) => ({ key: name, label: name, format: 'number' }))],
      rows: [...byScheme.values()],
    });
  }
  sections.push(compareTable(campaigns, 'sessionCampaignName', ['eventCount'], { key: 'campaigns', title: 'Verified donation events by campaign (GA4 donation_success)' }));
  if (backendCurrent) {
    const prev = new Map((backendPrevious || []).map((r) => [r.currency, r]));
    const currencies = [...new Set([...backendCurrent.map((r) => r.currency), ...(backendPrevious || []).map((r) => r.currency)])].sort();
    sections.push({
      key: 'verified-donations',
      type: 'table',
      title: 'Verified donations by currency (website records; amounts are never combined across currencies)',
      columns: [textColumn('currency', 'Currency'), { key: 'donations', label: 'Verified donations', format: 'number' }, { key: 'amount', label: 'Amount', format: 'amount' }, ...(ranges.previous ? [{ key: 'amount__previous', label: 'Previous period amount', format: 'amount' }] : [])],
      rows: currencies.map((currency) => {
        const now = backendCurrent.find((r) => r.currency === currency);
        const before = prev.get(currency);
        return {
          currency,
          donations: now?.donations ?? 0,
          amount: now?.amount ?? 0,
          ...(ranges.previous ? { amount__previous: before?.amount ?? 0, changePercent: percentChange(now?.amount ?? 0, before?.amount ?? 0) } : {}),
        };
      }),
    });
  }
  return {
    sections,
    unavailable: [
      ...(allStepsCollected ? [] : [unavailable('Funnel stage counts, completion, drop-off and abandonment', 'Shown only when every funnel step event is collected in the period; a sequential funnel is never estimated from separate event totals. The website donation events are not activated yet.', 3)]),
      ...(hasScheme ? [] : [unavailable('Scheme performance (GA4)', 'Needs the donation_scheme event parameter registered as a custom dimension.', 4)]),
      ...(backendCurrent ? [] : [unavailable('Verified donation amounts', 'Website donation records are not available to this report.', 6)]),
    ],
    notices: [
      ...collectNotices(events, campaigns, ...(funnel ? [funnel] : []), ...(schemeReport ? [schemeReport] : [])),
      ...(funnel ? [{ code: 'PENDING_VERIFICATION', message: 'Funnel figures come from the GA4 funnel report (Data API v1alpha), which is pending live verification.' }] : []),
      { code: 'SOURCES_DIFFER', message: 'GA4 event counts depend on consent and browser blocking; verified donation amounts come from the website records and are authoritative.' },
    ],
  };
}

// --- 10. Event Tracking ---------------------------------------------------------------------------

async function eventTracking({ data, ranges, filters, capabilities }) {
  const events = await data.runReport({ ranges, dimensions: ['eventName'], metrics: ['eventCount', 'totalUsers', 'eventCountPerUser', 'keyEvents'], limit: 100, orderBy: { metric: 'eventCount' } });
  const top = [...new Set(events.rows.filter((r) => r.range !== 'previous').map((r) => r.dimensions.eventName))].slice(0, 6);
  const [daily, ...breakdowns] = await Promise.all([
    top.length
      ? data.runReport({ ranges: current(ranges), dimensions: ['date', 'eventName'], metrics: ['eventCount'], filters: [{ field: 'eventName', match: 'in', values: top }], limit: 250, orderBy: { dimension: 'date' } })
      : Promise.resolve({ rows: [], notices: [] }),
    ...(filters.event
      ? [
          data.runReport({ ranges: current(ranges), dimensions: ['pagePath'], metrics: ['eventCount', 'totalUsers'], limit: 25, orderBy: { metric: 'eventCount' } }),
          data.runReport({ ranges: current(ranges), dimensions: ['deviceCategory'], metrics: ['eventCount', 'totalUsers'], limit: 10 }),
          data.runReport({ ranges: current(ranges), dimensions: ['country'], metrics: ['eventCount', 'totalUsers'], limit: 25, orderBy: { metric: 'eventCount' } }),
        ]
      : []),
  ]);
  const collected = collectedEvents(events);
  const renamed = { ...events, rows: events.rows.map((r) => ({ ...r, metrics: { ...r.metrics, totalUsersEvent: r.metrics.totalUsers } })) };
  const eventTable = compareTable(renamed, 'eventName', ['eventCount', 'totalUsersEvent', 'eventCountPerUser', 'keyEvents'], { key: 'events', title: 'Events', limit: 100 });
  eventTable.columns.push(textColumn('classification', 'Key event'));
  const existing = new Set(capabilities.keyEvents);
  for (const row of eventTable.rows) row.classification = capabilities.known ? (existing.has(row.eventName) ? 'Yes' : 'No') : 'Unknown';
  const sections = [eventTable, trend(daily, ['eventCount'], { key: 'trend', title: 'Event counts over time (most frequent events)', splitBy: 'eventName', span: ranges.current })];
  if (filters.event) {
    const [page, device, country] = breakdowns;
    sections.push(
      compareTable(page, 'pagePath', ['eventCount', 'totalUsers'], { key: 'event-pages', title: `${filters.event}: by page` }),
      compareTable(device, 'deviceCategory', ['eventCount', 'totalUsers'], { key: 'event-devices', title: `${filters.event}: by device` }),
      compareTable(country, 'country', ['eventCount', 'totalUsers'], { key: 'event-countries', title: `${filters.event}: by country` })
    );
  }
  sections.push(
    inventoryTable(collected, capabilities.known ? capabilities.keyEvents : null),
    statusSection('configuration', 'Tracking configuration', [
      { label: 'Website event tracking layer', state: 'disabled', detail: 'Built and inactive: no events are sent until the production tracking configuration and consent are approved.' },
      { label: 'Enhanced measurement settings', state: 'pending', detail: 'Must be read from the existing web stream to avoid duplicate events.' },
      {
        label: 'Registered custom dimensions',
        state: capabilities.known ? (capabilities.customDimensions.length ? 'available' : 'unavailable') : 'pending',
        detail: capabilities.known ? capabilities.customDimensions.join(', ') || 'None of the proposed custom dimensions are registered.' : 'Property metadata not read.',
      },
    ])
  );
  return {
    sections,
    unavailable: filters.event ? [] : [unavailable('Event breakdowns by page, device and country', 'Choose an event filter to see its breakdowns.', 1)],
    notices: [...collectNotices(events, daily, ...breakdowns), ...capabilityNote(capabilities)],
  };
}

// --- 11. Campaign Analytics -----------------------------------------------------------------------

async function campaign({ data, ranges }) {
  const metrics = ['activeUsers', 'sessions', 'engagedSessions', 'engagementRate', 'keyEvents', 'sessionKeyEventRate'];
  const brief = ['sessions', 'activeUsers', 'engagementRate', 'keyEvents'];
  const [campaigns, sourceMedium, utm, email, social, donationEvents, daily] = await Promise.all([
    data.runReport({ ranges, dimensions: ['sessionCampaignName'], metrics, limit: 50, orderBy: { metric: 'sessions' } }),
    data.runReport({ ranges: current(ranges), dimensions: ['sessionSource', 'sessionMedium'], metrics: brief, limit: 50, orderBy: { metric: 'sessions' } }),
    data.runReport({ ranges: current(ranges), dimensions: ['sessionCampaignName', 'sessionManualTerm', 'sessionManualAdContent'], metrics: ['sessions', 'keyEvents'], limit: 50, orderBy: { metric: 'sessions' } }),
    data.runReport({ ranges, dimensions: ['sessionCampaignName'], metrics, filters: [{ field: 'sessionDefaultChannelGroup', match: 'exact', value: 'Email' }], limit: 25, orderBy: { metric: 'sessions' } }),
    data.runReport({ ranges: current(ranges), dimensions: ['sessionCampaignName', 'sessionSource'], metrics: brief, filters: [{ field: 'sessionDefaultChannelGroup', match: 'in', values: ['Organic Social', 'Paid Social'] }], limit: 25, orderBy: { metric: 'sessions' } }),
    data.runReport({ ranges, dimensions: ['sessionCampaignName'], metrics: ['eventCount'], filters: [{ field: 'eventName', match: 'exact', value: 'donation_success' }], limit: 25, orderBy: { metric: 'eventCount' } }),
    data.runReport({ ranges: current(ranges), dimensions: ['date', 'sessionCampaignName'], metrics: ['sessions'], limit: 250, orderBy: { dimension: 'date' } }),
  ]);
  const donationTable = compareTable(donationEvents, 'sessionCampaignName', ['eventCount'], { key: 'donation-campaigns', title: 'Verified donation events by campaign (GA4 donation_success)' });
  return {
    sections: [
      compareTable(campaigns, 'sessionCampaignName', metrics, { key: 'campaigns', title: 'Campaigns' }),
      multiTable(sourceMedium, ['sessionSource', 'sessionMedium'], brief, { key: 'source-medium', title: 'Source and medium (utm_source / utm_medium)', labels: { sessionSource: 'Source', sessionMedium: 'Medium' } }),
      multiTable(utm, ['sessionCampaignName', 'sessionManualTerm', 'sessionManualAdContent'], ['sessions', 'keyEvents'], { key: 'utm', title: 'UTM detail (campaign, term, content)', labels: { sessionCampaignName: 'Campaign', sessionManualTerm: 'Term', sessionManualAdContent: 'Content' } }),
      compareTable(email, 'sessionCampaignName', metrics, { key: 'email', title: 'Email campaigns (Email channel)' }),
      multiTable(social, ['sessionCampaignName', 'sessionSource'], brief, { key: 'social', title: 'Social campaigns (Organic and Paid Social channels)', labels: { sessionCampaignName: 'Campaign', sessionSource: 'Source' } }),
      donationTable,
      trend(daily, ['sessions'], { key: 'trend', title: 'Sessions by campaign over time', splitBy: 'sessionCampaignName', span: ranges.current }),
    ],
    unavailable: [
      unavailable('Advertising spend, CPA and ROAS', 'Unavailable until an authorised advertising data source is linked or cost data is imported into GA4.', 6),
      ...(donationTable.rows.length ? [] : [unavailable('Donation campaign performance', 'No donation_success events in this period; the website donation events are not activated yet.', 3)]),
    ],
    notices: collectNotices(campaigns, sourceMedium, utm, email, social, donationEvents, daily),
  };
}

// --- 12. SEO & Search Console ---------------------------------------------------------------------

const searchConsoleLink = (path, siteUrl) => `https://search.google.com/search-console/${path}?resource_id=${encodeURIComponent(siteUrl)}`;

// Search Console returns query rows ordered by clicks.
const SEARCH_QUERY_ROW_LIMIT = 50;

async function seoSearchConsole({ searchConsole, ranges, filters, siteUrl }) {
  const span = (r) => ({ startDate: r.startDate, endDate: r.endDate, filters });
  const [totals, previousTotals, daily, queries, pages, countries, devices, sitemaps] = await Promise.all([
    searchConsole.query({ ...span(ranges.current), dimensions: [] }),
    ranges.previous ? searchConsole.query({ ...span(ranges.previous), dimensions: [] }) : null,
    searchConsole.query({ ...span(ranges.current), dimensions: ['date'], rowLimit: 250 }),
    searchConsole.query({ ...span(ranges.current), dimensions: ['query'], rowLimit: SEARCH_QUERY_ROW_LIMIT }),
    searchConsole.query({ ...span(ranges.current), dimensions: ['page'], rowLimit: 50 }),
    searchConsole.query({ ...span(ranges.current), dimensions: ['country'], rowLimit: 25 }),
    searchConsole.query({ ...span(ranges.current), dimensions: ['device'], rowLimit: 10 }),
    searchConsole.listSitemaps(),
  ]);
  // Totals come from Google's own no-dimension query: CTR and position are
  // never averaged from rows.
  const cur = totals.rows[0]?.metrics ?? null;
  const prev = previousTotals ? previousTotals.rows[0]?.metrics ?? null : null;
  const scCard = (m) => ({ ...card(m, cur, prev), ...(m === 'position' ? { lowerIsBetter: true } : {}) });
  const scTable = (report, dim, title, key, label, transform = (v) => v) => ({
    key,
    type: 'table',
    title,
    columns: [textColumn(dim, label), column('clicks'), column('impressions'), column('ctr'), column('position')],
    rows: report.rows.map((r) => ({ [dim]: transform(r.dimensions[dim]), ...r.metrics })),
  });
  const dailyPoints = (metric) => searchConsoleDailyPoints(daily, metric, ranges.current);
  // Search visibility (approved definition): impressions, clicks, CTR and
  // average position, all from Google's own no-dimension totals for the
  // period and the comparison period. Nothing is derived from query rows.
  const visibility = {
    key: 'search-visibility',
    type: 'cards',
    title: 'Search visibility',
    note: 'Impressions, clicks, click-through rate and average position are Google Search Console totals for the whole period (and the comparison period, where selected). Click-through rate and average position are never averaged from individual queries or pages.',
    cards: ['impressions', 'clicks', 'ctr', 'position'].map(scCard),
  };
  return {
    sections: [
      { key: 'summary', type: 'cards', title: 'Search performance', cards: ['clicks', 'impressions', 'ctr', 'position'].map(scCard) },
      { key: 'clicks-trend', type: 'trend', title: 'Clicks over time', series: [{ key: 'clicks', label: 'Clicks' }], points: dailyPoints('clicks') },
      { key: 'impressions-trend', type: 'trend', title: 'Impressions over time', series: [{ key: 'impressions', label: 'Impressions' }], points: dailyPoints('impressions') },
      scTable(queries, 'query', 'Search queries', 'queries', 'Query'),
      visibility,
      scTable(pages, 'page', 'Landing pages', 'pages', 'Page'),
      scTable(countries, 'country', 'Countries', 'countries', 'Country (ISO code)', (v) => (v ? String(v).toUpperCase() : v)),
      scTable(devices, 'device', 'Devices', 'devices', 'Device', (v) => (v ? String(v).toLowerCase() : v)),
      {
        key: 'sitemaps',
        type: 'table',
        title: 'Sitemaps',
        columns: [textColumn('path', 'Sitemap'), textColumn('lastSubmitted', 'Last submitted'), textColumn('lastDownloaded', 'Last read by Google'), textColumn('pending', 'Pending'), { key: 'warnings', label: 'Warnings', format: 'number' }, { key: 'errors', label: 'Errors', format: 'number' }, { key: 'submittedPages', label: 'Submitted pages', format: 'number' }],
        rows: sitemaps.map((s) => ({ path: s.path, lastSubmitted: s.lastSubmitted, lastDownloaded: s.lastDownloaded, pending: s.isPending ? 'Yes' : 'No', warnings: s.warnings, errors: s.errors, submittedPages: s.submittedPages })),
      },
      statusSection('availability', 'SEO data availability', [
        { label: 'Search performance (clicks, impressions, CTR, position)', state: 'available', detail: 'Search Console Search Analytics API.' },
        { label: 'Sitemap information', state: 'available', detail: 'Search Console Sitemaps API.' },
        { label: 'Indexing', state: 'link-only', detail: 'Bulk indexing status is not available from the API; the URL Inspection API checks one URL at a time (quota-limited) and is not run automatically. Use the official Page indexing report.' },
        { label: 'Search errors', state: 'link-only', detail: 'Not exposed by the API. Use the official Page indexing report.' },
        { label: 'Core Web Vitals', state: 'unavailable', detail: 'Needs the Chrome UX Report or PageSpeed Insights API (not GA4 or Search Console), which is not connected. The official report is linked.' },
      ]),
      {
        key: 'official-reports',
        type: 'links',
        title: 'Official Search Console reports',
        items: [
          { label: 'Performance', href: searchConsoleLink('performance/search-analytics', siteUrl) },
          { label: 'Page indexing', href: searchConsoleLink('index', siteUrl) },
          { label: 'Sitemaps', href: searchConsoleLink('sitemaps', siteUrl) },
          { label: 'Core Web Vitals', href: searchConsoleLink('core-web-vitals', siteUrl) },
          { label: 'URL inspection', href: searchConsoleLink('inspect', siteUrl) },
        ],
      },
    ],
    unavailable: [unavailable('Core Web Vitals figures', 'Requires the Chrome UX Report or PageSpeed Insights API, which is not connected.', 6)],
    notices: [{ code: 'SEARCH_CONSOLE_TIMING', message: 'Search Console dates follow Pacific Time and its data arrives two to three days late; only final data is shown.' }],
  };
}

// --- 13. Content & Blog Analytics -----------------------------------------------------------------

// Proposed content grouping by public URL path (Marketing to confirm).
export const CONTENT_SECTIONS = Object.freeze([
  Object.freeze({ key: 'blog', label: 'Blog', prefix: '/media/blog' }),
  Object.freeze({ key: 'resources', label: 'Resources and e-books', prefix: '/media/resources' }),
  Object.freeze({ key: 'what-sanskrit', label: 'Sanskrit education: What is Sanskrit', prefix: '/media/what-sanskrit' }),
  Object.freeze({ key: 'where-iks', label: 'Sanskrit education: Indian Knowledge Systems', prefix: '/media/where-iks' }),
  Object.freeze({ key: 'events', label: 'Events', prefix: '/media/events' }),
  Object.freeze({ key: 'newsletter', label: 'Newsletter', prefix: '/media/newsletter' }),
  Object.freeze({ key: 'gallery', label: 'Gallery', prefix: '/media/gallery' }),
  Object.freeze({ key: 'press', label: 'Press', prefix: '/media/press' }),
]);

async function contentBlog({ data, ranges, capabilities }) {
  const sectionMetrics = ['screenPageViews', 'activeUsers', 'userEngagementDuration'];
  const hasCategory = capabilities.customDimensions.includes('customEvent:content_category');
  const hasAuthor = capabilities.customDimensions.includes('customEvent:content_author');
  const fileDownload = { field: 'eventName', match: 'exact', value: 'file_download' };
  const courseAction = { field: 'eventName', match: 'exact', value: COURSE_ACTION_EVENT };
  const [sectionReports, posts, resources, files, pdfs, videos, newsletterDownloads, eventRegistrations, categories, authors, courseTotals] = await Promise.all([
    // One filtered query per section: users are not additive across pages,
    // so section totals are never summed from page rows.
    Promise.all(CONTENT_SECTIONS.map((s) => data.runReport({ ranges, metrics: sectionMetrics, filters: [{ field: 'pagePath', match: 'begins', value: s.prefix }] }))),
    data.runReport({ ranges: current(ranges), dimensions: ['pagePath', 'pageTitle'], metrics: sectionMetrics, filters: [{ field: 'pagePath', match: 'begins', value: '/media/blog/' }], limit: 50, orderBy: { metric: 'screenPageViews' } }),
    data.runReport({ ranges, dimensions: ['eventName'], metrics: ['eventCount', 'totalUsers'], filters: [{ field: 'eventName', match: 'in', values: ['resource_click', 'ebook_access', 'file_download'] }], limit: 10 }),
    data.runReport({ ranges: current(ranges), dimensions: ['fileName', 'fileExtension'], metrics: ['eventCount', 'totalUsers'], filters: [fileDownload], limit: 50, orderBy: { metric: 'eventCount' } }),
    data.runReport({ ranges, metrics: ['eventCount', 'totalUsers'], filters: [fileDownload, { field: 'fileExtension', match: 'exact', value: 'pdf' }] }),
    data.runReport({ ranges: current(ranges), dimensions: ['videoTitle', 'eventName'], metrics: ['eventCount'], filters: [{ field: 'eventName', match: 'in', values: ['video_start', 'video_progress', 'video_complete'] }], limit: 150 }),
    data.runReport({ ranges: current(ranges), metrics: ['eventCount'], filters: [fileDownload, { field: 'pagePath', match: 'begins', value: '/media/newsletter' }] }),
    data.runReport({ ranges: current(ranges), metrics: ['eventCount', 'totalUsers'], filters: [{ field: 'eventName', match: 'exact', value: 'event_register' }] }),
    hasCategory ? data.runReport({ ranges, dimensions: ['customEvent:content_category'], metrics: sectionMetrics, limit: 50, orderBy: { metric: 'screenPageViews' } }) : null,
    hasAuthor ? data.runReport({ ranges, dimensions: ['customEvent:content_author'], metrics: sectionMetrics, limit: 50, orderBy: { metric: 'screenPageViews' } }) : null,
    data.runReport({ ranges, metrics: ['eventCount', 'totalUsers'], filters: [courseAction] }),
  ]);
  // Course-related actions: the course_action total comes from the event
  // itself (no custom dimension needed); the breakdown by course_action_type
  // is queried only when that parameter is registered as a custom dimension
  // and the event was collected in the period.
  const hasCourseType = capabilities.customDimensions.includes('customEvent:course_action_type');
  const courseT = totalsByRange(courseTotals);
  const courseCollected = (courseT.current?.eventCount ?? 0) > 0 || (courseT.previous?.eventCount ?? 0) > 0;
  const courseTypes = hasCourseType && courseCollected
    ? await data.runReport({ ranges, dimensions: ['customEvent:course_action_type'], metrics: ['eventCount'], filters: [courseAction], limit: 50, orderBy: { metric: 'eventCount' } })
    : null;
  const courseSections = courseCollected
    ? [
      {
        key: 'course-actions-total',
        type: 'cards',
        title: 'Course-related actions (all types)',
        cards: [
          { ...card('eventCount', { eventCount: courseT.current?.eventCount ?? 0 }, ranges.previous ? { eventCount: courseT.previous?.eventCount ?? 0 } : null), metric: 'courseActions', label: 'Course-related actions (course_action)' },
          { ...card('totalUsers', { totalUsers: courseT.current?.totalUsers ?? 0 }, ranges.previous ? { totalUsers: courseT.previous?.totalUsers ?? 0 } : null), metric: 'courseActionUsers', label: 'Users with a course-related action' },
        ],
      },
      ...(courseTypes ? [approvedCategoryTable(courseTypes, 'customEvent:course_action_type', COURSE_ACTION_TYPES, {
        key: 'course-actions',
        title: 'Course-related actions',
        columnKey: 'courseActionType',
        columnLabel: 'Action',
        comparing: Boolean(ranges.previous),
        note: 'course_action events by action type (view, enquiry, referral, verified registration), sent only where an existing website flow supports the action. Actions without a type, and values outside the approved list, are grouped in their own rows and never dropped. Counts are GA4 events and depend on visitor consent.',
      })] : []),
    ]
    : [];
  const sectionRows = CONTENT_SECTIONS.map((s, i) => {
    const t = totalsByRange(withDerived(sectionReports[i]));
    // No row = no recorded views (GA4 omits all-zero rows).
    const views = t.current?.screenPageViews ?? 0;
    return {
      section: s.label,
      screenPageViews: views,
      activeUsers: t.current?.activeUsers ?? 0,
      averageEngagementTime: t.current?.averageEngagementTime ?? null,
      ...(ranges.previous ? { screenPageViews__previous: t.previous?.screenPageViews ?? 0, changePercent: percentChange(views, t.previous?.screenPageViews ?? 0) } : {}),
    };
  });
  const byVideo = new Map();
  for (const row of videos.rows) {
    const title = row.dimensions.videoTitle ?? '(not set)';
    if (!byVideo.has(title)) byVideo.set(title, { videoTitle: title, video_start: null, video_progress: null, video_complete: null });
    byVideo.get(title)[row.dimensions.eventName] = row.metrics.eventCount;
  }
  const one = (report, metric) => totalsByRange(report).current?.[metric] ?? 0;
  const pdf = totalsByRange(pdfs);
  const pdfCurrent = { eventCount: pdf.current?.eventCount ?? 0 };
  const pdfPrevious = ranges.previous ? { eventCount: pdf.previous?.eventCount ?? 0 } : null;
  return {
    sections: [
      {
        key: 'sections',
        type: 'table',
        title: 'Content sections (proposed grouping by page path)',
        columns: [textColumn('section', 'Section'), column('screenPageViews'), column('activeUsers'), column('averageEngagementTime')],
        rows: sectionRows,
      },
      multiTable(posts, ['pagePath', 'pageTitle'], ['screenPageViews', 'activeUsers', 'averageEngagementTime'], { key: 'blog-posts', title: 'Blog posts (reading engagement)', labels: { pagePath: 'Page', pageTitle: 'Title' } }),
      {
        key: 'downloads',
        type: 'cards',
        title: 'Downloads, newsletter and events',
        cards: [
          { ...card('eventCount', pdfCurrent, pdfPrevious), metric: 'pdfDownloads', label: 'PDF downloads' },
          { metric: 'newsletterDownloads', label: 'Downloads from newsletter pages', format: 'number', value: one(newsletterDownloads, 'eventCount'), previous: null, changePercent: null },
          { metric: 'eventRegistrations', label: 'Event registrations (event_register)', format: 'number', value: one(eventRegistrations, 'eventCount'), previous: null, changePercent: null },
        ],
      },
      compareTable(resources, 'eventName', ['eventCount', 'totalUsers'], { key: 'resource-access', title: 'Resource and e-book access (events)' }),
      multiTable(files, ['fileName', 'fileExtension'], ['eventCount', 'totalUsers'], { key: 'files', title: 'File downloads (enhanced measurement)', labels: { fileName: 'File', fileExtension: 'Type' } }),
      {
        key: 'videos',
        type: 'table',
        title: 'Video engagement (embedded YouTube, enhanced measurement)',
        columns: [textColumn('videoTitle', 'Video'), { key: 'video_start', label: 'Starts', format: 'number' }, { key: 'video_progress', label: 'Progress events', format: 'number' }, { key: 'video_complete', label: 'Completions', format: 'number' }],
        rows: [...byVideo.values()].slice(0, 50),
      },
      ...(categories ? [compareTable(categories, 'customEvent:content_category', ['screenPageViews', 'activeUsers', 'averageEngagementTime'], { key: 'categories', title: 'Blog categories' })] : []),
      ...(authors ? [compareTable(authors, 'customEvent:content_author', ['screenPageViews', 'activeUsers', 'averageEngagementTime'], { key: 'authors', title: 'Authors' })] : []),
      ...courseSections,
    ],
    unavailable: [
      ...(hasCategory ? [] : [unavailable('Blog categories', 'Needs the content_category page parameter registered as a custom dimension.', 4)]),
      ...(hasAuthor ? [] : [unavailable('Author performance', 'Needs the content_author parameter (an author identifier, not a name) registered as a custom dimension.', 4)]),
      unavailable('Gallery interactions and on-site e-book reading', 'Need the proposed gallery_view and ebook_access events, which are not activated.', 3),
      ...(courseCollected ? [] : [unavailable('Course-related actions', 'No course_action events in this period. The website sends course_action only where an existing flow supports the action (view, enquiry, referral or verified registration), and tracking is not activated yet.', 3)]),
      ...(hasCourseType ? [] : [unavailable('Course-related actions by type', 'Needs the course_action_type event parameter registered as a custom dimension in the GA4 property.', 4)]),
    ],
    notices: [
      ...collectNotices(...sectionReports, posts, resources, files, pdfs, videos, newsletterDownloads, eventRegistrations, ...(categories ? [categories] : []), ...(authors ? [authors] : []), courseTotals, ...(courseTypes ? [courseTypes] : [])),
      ...capabilityNote(capabilities),
    ],
  };
}

// --- 14. User Behaviour & Retention ---------------------------------------------------------------

async function userBehaviourRetention({ data, ranges }) {
  const [visitors, engagement, cohorts, entry, frequent] = await Promise.all([
    data.runReport({ ranges, dimensions: ['newVsReturning'], metrics: ['activeUsers', 'sessions', 'engagementRate', 'userEngagementDuration', 'sessionsPerUser'] }),
    data.runReport({ ranges, metrics: ['activeUsers', 'userEngagementDuration', 'sessionsPerUser', 'averageSessionDuration', 'engagementRate', 'screenPageViewsPerSession'] }),
    data.runCohortReport({ endDate: ranges.current.endDate, weeks: 6 }),
    data.runReport({ ranges, dimensions: ['landingPage'], metrics: ['sessions', 'activeUsers', 'engagementRate', 'keyEvents'], limit: 25, orderBy: { metric: 'sessions' } }),
    data.runReport({ ranges: current(ranges), dimensions: ['pagePath'], metrics: ['screenPageViews', 'activeUsers'], limit: 25, orderBy: { metric: 'screenPageViews' } }),
  ]);
  const e = totalsByRange(withDerived(engagement));
  // Retention: each cohort's active users in week n divided by the same
  // cohort's week-0 users. Cohorts are never added together.
  const byCohort = new Map();
  for (const row of cohorts.rows) {
    const name = row.dimensions.cohort;
    if (!byCohort.has(name)) byCohort.set(name, {});
    byCohort.get(name)[Number(row.dimensions.cohortNthWeek)] = row.metrics.cohortActiveUsers;
  }
  const weeks = [1, 2, 3, 4, 5];
  // Each cohort is the seven days named by its start date (week_YYYY-MM-DD).
  const cohortLabel = (name) => {
    const start = name.replace(/^week_/, '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return name;
    const end = new Date(Date.parse(`${start}T00:00:00Z`) + 6 * 86400000).toISOString().slice(0, 10);
    return `${start} to ${end}`;
  };
  const retentionRows = [...byCohort.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([name, values]) => {
    const base = values[0];
    return {
      cohort: cohortLabel(name),
      week0: base ?? null,
      ...Object.fromEntries(weeks.map((w) => [`week${w}`, typeof base === 'number' && base > 0 && typeof values[w] === 'number' ? values[w] / base : null])),
    };
  });
  return {
    sections: [
      { key: 'engagement', type: 'cards', title: 'Engagement', cards: ['activeUsers', 'averageEngagementTime', 'sessionsPerUser', 'averageSessionDuration', 'engagementRate', 'screenPageViewsPerSession'].map((m) => card(m, e.current, ranges.previous ? e.previous : null)) },
      compareTable(visitors, 'newVsReturning', ['activeUsers', 'sessions', 'engagementRate', 'averageEngagementTime', 'sessionsPerUser'], { key: 'returning', title: 'New and returning users' }),
      {
        key: 'retention',
        type: 'table',
        heatmap: true,
        title: 'Weekly retention by acquisition cohort (share of each cohort active in later weeks)',
        note: `Six weekly cohorts ending on ${ranges.current.endDate}, by first visit date. Retention needs earlier weeks, so cohorts can start before the selected period; the comparison period does not apply.`,
        columns: [textColumn('cohort', 'Cohort (first visit)'), { key: 'week0', label: 'Users in week 0', format: 'number' }, ...weeks.map((w) => ({ key: `week${w}`, label: `Week ${w}`, format: 'percent' }))],
        rows: retentionRows,
      },
      compareTable(entry, 'landingPage', ['sessions', 'activeUsers', 'engagementRate', 'keyEvents'], { key: 'entry-pages', title: 'Entry pages' }),
      compareTable(frequent, 'pagePath', ['screenPageViews', 'activeUsers'], { key: 'frequent-pages', title: 'Frequently visited pages' }),
      statusSection('funnels', 'Funnel reports', [{ label: 'Donation funnel', state: 'available', detail: 'Closed funnel report in the Donation Funnel module, shown once the website donation events are collected.' }]),
    ],
    unavailable: [
      unavailable('Navigation paths and user journeys', 'Not available from aggregate reports; needs the BigQuery export or official GA4 path explorations. Journeys are never reconstructed from aggregates.', 7),
    ],
    notices: collectNotices(visitors, engagement, cohorts, entry, frequent),
  };
}

// --- 15. Reports & Export (management summary) ----------------------------------------------------

const FOCUS = Object.freeze({
  traffic: { trend: ['activeUsers', 'sessions'], table: ['sessions', 'activeUsers', 'newUsers'] },
  engagement: { trend: ['engagementRate'], table: ['sessions', 'engagementRate', 'userEngagementDuration', 'activeUsers'] },
  conversions: { trend: ['keyEvents'], table: ['keyEvents', 'sessionKeyEventRate', 'sessions'] },
});

async function reportsExport({ data, ranges, filters, donations }) {
  const focusKey = filters.focus || 'traffic';
  const focus = FOCUS[focusKey];
  const shown = focus.table.map((m) => (m === 'userEngagementDuration' ? 'averageEngagementTime' : m));
  const conversionsFocus = focusKey === 'conversions';
  const pageMetrics = conversionsFocus ? ['keyEvents', 'screenPageViews'] : ['screenPageViews', 'activeUsers'];
  const [totals, rates, daily, channels, pages, countries, devices, verified] = await Promise.all([
    data.runReport({ ranges, metrics: ['activeUsers', 'newUsers', 'sessions', 'screenPageViews', 'engagementRate', 'userEngagementDuration', 'screenPageViewsPerSession', 'bounceRate', 'keyEvents', 'sessionKeyEventRate'] }),
    data.runReport({ ranges, metrics: ['userKeyEventRate'] }),
    data.runReport({ ranges: current(ranges), dimensions: ['date'], metrics: focus.trend, limit: 250, orderBy: { dimension: 'date' } }),
    data.runReport({ ranges, dimensions: ['sessionDefaultChannelGroup'], metrics: focus.table, limit: 10 }),
    data.runReport({ ranges, dimensions: ['pagePath'], metrics: pageMetrics, limit: 10, orderBy: { metric: pageMetrics[0] } }),
    data.runReport({ ranges, dimensions: ['country'], metrics: focus.table, limit: 10, orderBy: { metric: focus.table[0] } }),
    data.runReport({ ranges, dimensions: ['deviceCategory'], metrics: focus.table, limit: 5 }),
    donations ? donations.totals(ranges.current) : null,
  ]);
  const t = totalsByRange(withDerived(totals));
  const r = totalsByRange(rates);
  const cur = { ...t.current, ...r.current };
  const prev = ranges.previous ? { ...t.previous, ...r.previous } : null;
  const cards = (title, key, metrics) => ({ key, type: 'cards', title, cards: metrics.map((m) => card(m, cur, prev)) });
  return {
    sections: [
      cards('Traffic', 'traffic', ['activeUsers', 'newUsers', 'sessions', 'screenPageViews']),
      cards('Engagement', 'engagement', ['engagementRate', 'averageEngagementTime', 'screenPageViewsPerSession', 'bounceRate']),
      cards('Conversions', 'conversions', ['keyEvents', 'sessionKeyEventRate', 'userKeyEventRate']),
      trend(daily, focus.trend, { key: 'trend', title: `Daily ${focusKey} trend`, span: ranges.current }),
      compareTable(channels, 'sessionDefaultChannelGroup', shown, { key: 'channels', title: 'Top channels', limit: 10 }),
      compareTable(pages, 'pagePath', pageMetrics, { key: 'pages', title: 'Top pages', limit: 10 }),
      compareTable(countries, 'country', shown, { key: 'countries', title: 'Top countries', limit: 10 }),
      compareTable(devices, 'deviceCategory', shown, { key: 'devices', title: 'Devices', limit: 5 }),
      ...(verified
        ? [{
            key: 'verified-donations',
            type: 'table',
            title: 'Verified donations by currency (website records; never combined across currencies)',
            columns: [textColumn('currency', 'Currency'), { key: 'donations', label: 'Verified donations', format: 'number' }, { key: 'amount', label: 'Amount', format: 'amount' }],
            rows: verified.map((v) => ({ currency: v.currency, donations: v.donations, amount: v.amount })),
          }]
        : []),
    ],
    unavailable: [],
    notices: collectNotices(totals, rates, daily, channels, pages, countries, devices),
  };
}

function invalidFilter(message) {
  return new AnalyticsError('ANALYTICS_INVALID_FILTER', message, { status: 400 });
}

export const MODULE_BUILDERS = Object.freeze({
  'website-overview': websiteOverview,
  'real-time': realtime,
  audience,
  geographic,
  'traffic-acquisition': trafficAcquisition,
  'device-technology': deviceTechnology,
  'page-performance': pagePerformance,
  conversion,
  'donation-funnel': donationFunnel,
  'event-tracking': eventTracking,
  campaign,
  'seo-search-console': seoSearchConsole,
  'content-blog': contentBlog,
  'user-behaviour-retention': userBehaviourRetention,
  'reports-export': reportsExport,
});
