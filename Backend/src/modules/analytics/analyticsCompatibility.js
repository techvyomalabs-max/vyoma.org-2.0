import { MODULE_BUILDERS, IMPLEMENTED_MODULES, MODULE_SOURCES } from './analyticsModules.js';
import { PROPOSED_CUSTOM_DIMENSIONS, resolveDateRanges } from './analyticsQuery.js';
import { EVENT_INVENTORY } from './analyticsEventInventory.js';

// Live compatibility verification procedure (prepared; never run without
// approval). Mock responses prove nothing about a real property, so before
// any report is trusted every metric/dimension combination the modules use
// must be confirmed with Google's checkCompatibility endpoint.
//
// collectReportSpecs() runs each module builder against a RECORDING adapter
// (no network) that answers every report with "all events collected" and
// every proposed custom dimension registered, so every conditional report is
// reached; it returns the unique Data API combinations, plus the Realtime,
// cohort, funnel and Search Console requests, which checkCompatibility does
// not cover and must be verified by one successful live call each.

const emptyReport = (rows = []) => ({ rows, notices: [] });

export async function collectReportSpecs() {
  const specs = new Map();
  const other = new Map();
  const allEvents = EVENT_INVENTORY.map((e) => e.name);
  const eventRows = allEvents.map((name) => ({ dimensions: { eventName: name }, metrics: { eventCount: 1 }, range: 'current' }));
  const record = (api) => async (spec) => {
    if (api === 'data') {
      const key = JSON.stringify([[...(spec.dimensions || [])].sort(), [...spec.metrics].sort()]);
      specs.set(key, { dimensions: [...(spec.dimensions || [])], metrics: [...spec.metrics] });
      const onlyEvents = (spec.dimensions || []).length === 1 && spec.dimensions[0] === 'eventName';
      return emptyReport(onlyEvents ? eventRows : []);
    }
    other.set(api, { api, note: api === 'funnel' ? 'Data API v1alpha runFunnelReport' : api === 'cohort' ? 'Data API cohortSpec report' : api });
    if (api === 'funnel') return { steps: [], notices: [] };
    return emptyReport();
  };
  const data = { runReport: record('data'), runCohortReport: record('cohort'), runFunnelReport: record('funnel') };
  const realtime = { runRealtimeReport: record('realtime') };
  const searchConsole = { query: record('search-console'), listSitemaps: async () => [] };
  const ranges = resolveDateRanges({ range: 'last30', compare: 'previous_period' }, { today: '2026-12-17' });
  const capabilities = { known: true, customDimensions: [...PROPOSED_CUSTOM_DIMENSIONS], keyEvents: ['donation_success'] };
  for (const key of IMPLEMENTED_MODULES) {
    // eslint-disable-next-line no-await-in-loop
    await MODULE_BUILDERS[key]({
      ranges: key === 'real-time' ? null : ranges,
      filters: key === 'event-tracking' ? { event: 'donation_success' } : {},
      capabilities,
      data,
      realtime,
      searchConsole: MODULE_SOURCES[key] === 'search-console' ? searchConsole : null,
      siteUrl: 'sc-domain:example.org',
      donations: { totals: async () => [] },
    });
  }
  return { dataApi: [...specs.values()], otherRequests: [...other.values()] };
}

// Live check (requires an approved, ready configuration): asks Google about
// every collected combination. Returns the incompatible ones.
export async function verifyCompatibility(dataAdapter) {
  const { dataApi, otherRequests } = await collectReportSpecs();
  const incompatible = [];
  for (const spec of dataApi) {
    // eslint-disable-next-line no-await-in-loop
    const result = await dataAdapter.checkCompatibility(spec);
    if (!result.compatible) incompatible.push({ ...spec, incompatible: result.incompatible });
  }
  return { checked: dataApi.length, incompatible, requiresOneLiveCall: otherRequests };
}
