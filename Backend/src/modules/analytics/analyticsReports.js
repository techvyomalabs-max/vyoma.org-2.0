import { ApiError } from '../../utils/apiResponse.js';
import { expectScalarQueryParam } from '../../utils/queryValidation.js';
import { resolveDateRanges, validateReportFilters, filterConditions, FILTER_KEYS } from './analyticsQuery.js';
import { resolveCapabilities } from './analyticsCapabilities.js';
import { IMPLEMENTED_MODULES, MODULE_BUILDERS, MODULE_FILTERS, MODULE_SOURCES, MODULE_TITLES, referenceSections } from './analyticsModules.js';

// One analytics report, exactly as a dashboard shows it. The module endpoint,
// the exports and the scheduled reports all call buildModuleReport, so an
// export or a scheduled report always carries the same authorised filters
// and the same figures as the corresponding dashboard.

export const PERIOD_PARAMS = Object.freeze(['range', 'start', 'end', 'compare']);
const REALTIME_TTL_MS = 60000;

// Fields that remain unverified until the live property is connected.
const VERIFICATION = Object.freeze({
  status: 'pending-live-verification',
  message: 'Metric and dimension compatibility with the live property has not been verified yet; mock responses do not prove it.',
});

export function parseReportQuery(moduleKey, rawQuery = {}) {
  const unexpected = Object.keys(rawQuery).filter((k) => !PERIOD_PARAMS.includes(k) && !FILTER_KEYS.includes(k));
  if (unexpected.length) throw new ApiError(422, 'VALIDATION_ERROR', `Unsupported query parameters: ${unexpected.sort().join(', ')}.`);
  const scalar = Object.fromEntries(Object.keys(rawQuery).map((k) => [k, expectScalarQueryParam(rawQuery[k], k)]).filter(([, v]) => v !== undefined));
  const period = Object.fromEntries(PERIOD_PARAMS.filter((k) => scalar[k] !== undefined).map((k) => [k, scalar[k]]));
  const filters = validateReportFilters(Object.fromEntries(FILTER_KEYS.filter((k) => scalar[k] !== undefined).map((k) => [k, scalar[k]])), MODULE_FILTERS[moduleKey] || []);
  return { period, filters };
}

// Every upstream call goes through the quota guard; Data API calls also carry
// the report filters (AND-ed with a module's own conditions).
function wrapData(data, quota, conditions) {
  const withFilters = (spec) => ({ ...spec, filters: [...(spec.filters || []), ...conditions] });
  return {
    runReport: (spec) => quota.run(() => data.runReport(withFilters(spec))),
    runCohortReport: (spec) => quota.run(() => data.runCohortReport(withFilters(spec))),
    runFunnelReport: (spec) => quota.run(() => data.runFunnelReport(withFilters(spec))),
  };
}
function wrapAll(adapter, quota, methods) {
  return Object.fromEntries(methods.map((m) => [m, (...args) => quota.run(() => adapter[m](...args))]));
}

function notConnected(base, deps, access, reason) {
  return {
    ...base,
    state: 'not-connected',
    reason,
    ...(access?.kind === 'admin' ? { configuration: deps.config.status } : {}),
    reference: referenceSections(base.module),
  };
}

// refresh: true skips the cached copy (the new result replaces it). Only the
// dashboard's Refresh sends it; exports and scheduled reports never do.
export async function buildModuleReport({ deps, moduleKey, rawQuery = {}, access = null, refresh = false }) {
  if (!Object.prototype.hasOwnProperty.call(MODULE_TITLES, moduleKey)) throw new ApiError(404, 'ANALYTICS_MODULE_NOT_FOUND', 'Unknown analytics module.');
  const { period, filters } = parseReportQuery(moduleKey, rawQuery);
  const base = { module: moduleKey, title: MODULE_TITLES[moduleKey] };
  if (!IMPLEMENTED_MODULES.includes(moduleKey)) return notConnected(base, deps, access, 'This module is not implemented yet.');
  if (deps.config.state !== 'ready') {
    return notConnected(base, deps, access, deps.config.state === 'misconfigured' ? 'Analytics is enabled but its configuration is incomplete.' : 'Google Analytics is not connected.');
  }
  if (MODULE_SOURCES[moduleKey] === 'search-console' && !deps.searchConsole) {
    return notConnected(base, deps, access, 'Search Console is not connected.');
  }
  const realtime = moduleKey === 'real-time';
  const ranges = realtime ? null : resolveDateRanges(period, { today: deps.today() });
  const cacheKey = [
    deps.propertyId,
    moduleKey,
    ranges ? `${ranges.current.startDate}:${ranges.current.endDate}|${ranges.previous ? `${ranges.previous.startDate}:${ranges.previous.endDate}` : '-'}` : 'realtime',
    JSON.stringify(Object.keys(filters).sort().map((k) => [k, filters[k]])),
  ].join('|');
  const cached = refresh ? undefined : deps.cache.get(cacheKey);
  if (cached) return { ...cached, cached: true };
  // A refresh starts only while the shared Google allowance has room for it
  // (ordinary report loading keeps the rest; see createQuotaGuard).
  if (refresh) deps.quota.admitRefresh?.();

  const conditions = filterConditions(filters);
  const capabilities = await resolveCapabilities({ data: deps.data && wrapAll(deps.data, deps.quota, ['getMetadata']), cache: deps.cache, propertyId: deps.propertyId });
  const payload = await MODULE_BUILDERS[moduleKey]({
    ranges,
    filters,
    capabilities,
    data: wrapData(deps.data, deps.quota, conditions),
    realtime: deps.realtime && wrapAll(deps.realtime, deps.quota, ['runRealtimeReport']),
    searchConsole: deps.searchConsole && wrapAll(deps.searchConsole, deps.quota, ['query', 'listSitemaps']),
    siteUrl: deps.searchConsoleSite || null,
    donations: deps.donations || null,
  });
  const body = {
    ...base,
    state: 'ok',
    range: ranges,
    filters,
    generatedAt: new Date().toISOString(),
    verification: VERIFICATION,
    ...payload,
  };
  deps.cache.set(cacheKey, body, realtime ? REALTIME_TTL_MS : deps.config.cacheTtlMs);
  return body;
}
