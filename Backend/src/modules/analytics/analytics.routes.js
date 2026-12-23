import { Router } from 'express';
import { sendSuccess, ApiError } from '../../utils/apiResponse.js';
import { expectScalarQueryParam } from '../../utils/queryValidation.js';
import { recordAudit } from '../audit/audit.service.js';
import { makeRetryAfterRateLimiter } from '../../middleware/rateLimit.js';
import { readAnalyticsConfig } from './analyticsConfig.js';
import { AnalyticsError, createGoogleClient, createServiceAccountTokenProvider } from './googleClient.js';
import { createGa4DataAdapter, createGa4RealtimeAdapter, createSearchConsoleAdapter, createAnalyticsCache, createQuotaGuard } from './analyticsAdapters.js';
import { IMPLEMENTED_MODULES, MODULE_FILTERS, MODULE_SOURCES, MODULE_TITLES } from './analyticsModules.js';
import { analyticsAccessFor } from './analyticsAccess.js';
import { buildModuleReport } from './analyticsReports.js';
import { EXPORT_FORMATS, renderCsv, renderPdf, renderXlsx } from './analyticsExport.js';
import { createDonationTotals } from './analyticsDonations.js';
import { createScheduleRouter } from './analyticsSchedules.routes.js';
import { scheduledReportsEnabled, auditActor } from './analyticsSchedules.js';

// /api/v1/admin/analytics
//   GET  /status                       modules, the caller's capabilities; configuration names for Super Admin
//   GET  /modules/:module?range&start&end&compare&<filters>
//   GET  /exports/:module?format=csv|xlsx|pdf&<same parameters>   (export capability; audited)
//   /schedules ...                     scheduled reports (schedules capability; see analyticsSchedules.routes.js)
//
// Access is checked on every endpoint before configuration, cache or any
// upstream call (analyticsAccess.js). Responses and exports carry aggregate
// figures only; nothing is fabricated: without a ready configuration every
// module reports 'not-connected'.

export { analyticsAccessFor };

export function requireAnalyticsAccess(req, _res, next) {
  const access = analyticsAccessFor(req.user);
  if (!access) return next(new ApiError(403, 'FORBIDDEN', 'You do not have access to analytics.'));
  req.analyticsAccess = access;
  return next();
}

function todayIn(timeZone, now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

// Default dependencies: built from the server environment. Live transports
// are used only when the configuration state is 'ready' (ANALYTICS_LIVE =
// enabled + complete credentials).
const shared = { cache: createAnalyticsCache(), quota: createQuotaGuard() };
export function defaultAnalyticsDeps({ env = process.env, transport = globalThis.fetch } = {}) {
  const config = readAnalyticsConfig(env);
  // Always a valid IANA zone: an invalid ANALYTICS_TIMEZONE is reported by
  // name in the configuration status and the default zone is used.
  const { timeZone } = config;
  const deps = {
    env,
    config,
    cache: shared.cache,
    quota: shared.quota,
    today: () => todayIn(timeZone),
    donations: createDonationTotals({ timeZone }),
  };
  if (config.state !== 'ready') return deps;
  const { propertyId, clientEmail, privateKey, searchConsoleSite } = config.secrets;
  const getAccessToken = createServiceAccountTokenProvider({ clientEmail, privateKey, transport, timeoutMs: config.timeoutMs });
  const client = createGoogleClient({ transport, getAccessToken, timeoutMs: config.timeoutMs });
  return {
    ...deps,
    propertyId,
    data: createGa4DataAdapter({ client, propertyId }),
    realtime: createGa4RealtimeAdapter({ client, propertyId }),
    ...(searchConsoleSite ? { searchConsole: createSearchConsoleAdapter({ client, siteUrl: searchConsoleSite }), searchConsoleSite } : {}),
  };
}

function toApiError(err) {
  if (err instanceof AnalyticsError) {
    return new ApiError(err.status === 200 ? 503 : err.status, err.code, err.message, err.retryAfterMs ? { retryAfterSeconds: Math.ceil(err.retryAfterMs / 1000) } : undefined);
  }
  return err;
}

// Per-administrator request limits (on top of, never instead of, the Google
// quota guard in analyticsAdapters.js). Keyed by the authenticated user id,
// because every analytics endpoint sits behind authentication and several
// administrators may share one office IP. Exports are limited more strictly:
// building a file (PDF in particular) is CPU-bound on this server.
export const ANALYTICS_RATE_LIMITS = Object.freeze({
  windowMs: 15 * 60 * 1000,
  requests: 300,
  exports: 20,
  // A refresh skips the report cache, so every one reaches Google: at most
  // 30 per 15 minutes, and at most 5 within any one minute (a burst from one
  // administrator never takes the shared Google allowance from the others).
  refreshes: 30,
  refreshBurstWindowMs: 60 * 1000,
  refreshBurst: 5,
});

// ?refresh=1 asks for a fresh report instead of the cached copy. It is read
// (and removed) here, so it never reaches the report query, an export or a
// scheduled report.
function takeRefreshParam(req) {
  const { refresh, ...rawQuery } = req.query || {};
  if (refresh === undefined) return { refresh: false, rawQuery };
  if (expectScalarQueryParam(refresh, 'refresh') !== '1') throw new ApiError(422, 'VALIDATION_ERROR', 'The refresh parameter must be 1.', { refresh: 'Invalid.' });
  return { refresh: true, rawQuery };
}

function analyticsRateLimitKey(req) {
  const userId = req.user?.id;
  // requireAnalyticsAccess runs first, so this is unreachable; refuse rather
  // than collapse every caller into one shared bucket.
  if (!userId) throw new ApiError(403, 'FORBIDDEN', 'You do not have access to analytics.');
  return `analytics:${String(userId)}`;
}

export function createAnalyticsRouter({ resolveDeps = () => defaultAnalyticsDeps(), rateLimits = ANALYTICS_RATE_LIMITS } = {}) {
  const router = Router();
  const limits = { ...ANALYTICS_RATE_LIMITS, ...rateLimits };
  // A 429 carries a Retry-After header and the same whole
  // number of seconds in fieldErrors.retryAfterSeconds, which the dashboard
  // turns into a "try again in ..." message.
  const requestLimiter = makeRetryAfterRateLimiter({ windowMs: limits.windowMs, max: limits.requests, keyGenerator: analyticsRateLimitKey });
  const exportLimiter = makeRetryAfterRateLimiter({ windowMs: limits.windowMs, max: limits.exports, keyGenerator: analyticsRateLimitKey });
  const refreshLimiter = makeRetryAfterRateLimiter({ windowMs: limits.windowMs, max: limits.refreshes, keyGenerator: (req) => `${analyticsRateLimitKey(req)}:refresh` });
  const refreshBurstLimiter = makeRetryAfterRateLimiter({ windowMs: limits.refreshBurstWindowMs, max: limits.refreshBurst, keyGenerator: (req) => `${analyticsRateLimitKey(req)}:refresh-burst` });
  const limitRefreshes = (req, res, next) => {
    if (req.query?.refresh === undefined) return next();
    return refreshLimiter(req, res, (err) => (err ? next(err) : refreshBurstLimiter(req, res, next)));
  };
  router.use(requireAnalyticsAccess);
  router.use(requestLimiter);

  router.get('/status', (req, res) => {
    const deps = resolveDeps();
    const { config } = deps;
    const access = req.analyticsAccess;
    const body = {
      state: config.state,
      capabilities: { export: access.export, schedules: access.schedules, configure: access.configure },
      modules: Object.entries(MODULE_TITLES).map(([key, title]) => ({
        key,
        title,
        implemented: IMPLEMENTED_MODULES.includes(key),
        filters: MODULE_FILTERS[key] || [],
        source: MODULE_SOURCES[key] || 'ga4',
      })),
    };
    if (access.configure) {
      body.configuration = config.status;
      body.scheduledDelivery = scheduledReportsEnabled(deps.env || process.env) ? 'enabled' : 'disabled';
    }
    return sendSuccess(res, body);
  });

  router.get('/modules/:module', limitRefreshes, async (req, res, next) => {
    try {
      const { refresh, rawQuery } = takeRefreshParam(req);
      return sendSuccess(res, await buildModuleReport({ deps: resolveDeps(), moduleKey: req.params.module, rawQuery, access: req.analyticsAccess, refresh }));
    } catch (err) {
      return next(toApiError(err));
    }
  });

  router.get('/exports/:module', exportLimiter, async (req, res, next) => {
    try {
      if (!req.analyticsAccess.export) throw new ApiError(403, 'FORBIDDEN', 'You do not have permission to export analytics reports.');
      const { format: rawFormat, ...rawQuery } = req.query || {};
      const format = expectScalarQueryParam(rawFormat, 'format');
      if (!Object.prototype.hasOwnProperty.call(EXPORT_FORMATS, format ?? '')) throw new ApiError(422, 'VALIDATION_ERROR', 'Choose an export format: csv, xlsx or pdf.', { format: 'Invalid.' });
      const body = await buildModuleReport({ deps: resolveDeps(), moduleKey: req.params.module, rawQuery, access: req.analyticsAccess });
      if (body.state !== 'ok') throw new ApiError(409, 'ANALYTICS_NOT_CONNECTED', `There is no analytics data to export. ${body.reason}`);
      const file = format === 'csv' ? renderCsv(body) : format === 'xlsx' ? renderXlsx(body) : await renderPdf(body);
      await recordAudit({
        actor: auditActor(req.user),
        action: 'analytics.export',
        targetType: 'AnalyticsReport',
        targetId: body.module,
        details: { format, period: body.range?.current ?? 'realtime', comparison: body.range?.previous ?? null, filters: body.filters, bytes: file.length },
        req,
      });
      const span = body.range ? `${body.range.current.startDate}-${body.range.current.endDate}` : 'realtime';
      res.set({
        'Content-Type': EXPORT_FORMATS[format].contentType,
        'Content-Disposition': `attachment; filename="analytics-${body.module}-${span}.${EXPORT_FORMATS[format].extension}"`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      return res.status(200).send(file);
    } catch (err) {
      return next(toApiError(err));
    }
  });

  router.use('/schedules', createScheduleRouter({ resolveDeps }));

  return router;
}

export const analyticsRouter = createAnalyticsRouter();
