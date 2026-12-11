import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { sendError } from '../utils/apiResponse.js';

const DEFAULT_MAX_CONCURRENT = Number(process.env.MAX_CONCURRENT_REQUESTS || 150);
const DEFAULT_MAX_LAG_MS = Number(process.env.MAX_EVENT_LOOP_LAG_MS || 300);
const PUBLIC_MICRO_CACHE_TTL_MS = 15_000;
const PUBLIC_MICRO_CACHE_MAX = 200;
const COMPRESS_MIN_BYTES = 1024;

let loopMonitor = null;
try {
  loopMonitor = monitorEventLoopDelay({ resolution: 20 });
  loopMonitor.enable();
} catch {
  loopMonitor = null;
}

const responseCache = new Map();
const stats = {
  requests: 0,
  shedCount: 0,
  cacheHits: 0,
  cacheMisses: 0,
  compressedResponses: 0,
  bytesSaved: 0,
  activeConcurrency: 0,
  peakConcurrency: 0,
};

function isPriorityPath(url) {
  return (
    url.startsWith('/api/v1/health') ||
    url.startsWith('/api/v1/ready') ||
    url.startsWith('/api/v1/donations') ||
    url.startsWith('/api/v1/webhooks') ||
    url.startsWith('/api/v1/auth') ||
    url.startsWith('/api/v1/admin')
  );
}

function isCacheablePublicGet(req) {
  if (req.method !== 'GET') return false;
  const url = String(req.originalUrl || req.url || '');
  if (!url.startsWith('/api/v1/public/')) return false;
  if (url.startsWith('/api/v1/public/redirects/')) return false;
  if (url.startsWith('/api/v1/public/seo/')) return false;
  if (url.includes('previewSecret=')) return false;
  return true;
}

function getCacheEntry(key) {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  return entry;
}

function setCacheEntry(key, value) {
  if (responseCache.size >= PUBLIC_MICRO_CACHE_MAX) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey !== undefined) responseCache.delete(oldestKey);
  }
  responseCache.set(key, {
    ...value,
    expiresAt: Date.now() + PUBLIC_MICRO_CACHE_TTL_MS,
  });
}

function makeWeakEtag(buf) {
  return `W/"${crypto.createHash('sha1').update(buf).digest('base64url').slice(0, 16)}"`;
}

/**
 * Clears cached public HTTP responses when admin CMS/blog content mutates.
 */
export function invalidateOptimizationCache(prefix = '') {
  if (!prefix) {
    responseCache.clear();
    return;
  }
  for (const key of responseCache.keys()) {
    if (key.includes(prefix)) responseCache.delete(key);
  }
}

export function getEventLoopLagMs() {
  if (!loopMonitor) return 0;
  const meanNs = loopMonitor.mean;
  return Number.isFinite(meanNs) && meanNs > 0 ? Math.round((meanNs / 1e6) * 100) / 100 : 0;
}

/**
 * Load-balancing / optimization middleware:
 * 1. Adaptive load shedding based on concurrency + event-loop delay.
 * 2. In-memory public GET micro-cache (disabled under NODE_ENV=test so DB-direct
 *    test inserts always read fresh) + ETag 304 validation.
 * 3. Gzip HTTP compression for responses >= 1KB.
 */
export function optimizationMiddleware(req, res, next) {
  stats.requests += 1;
  const url = String(req.originalUrl || req.url || '');
  const startedNs = process.hrtime.bigint();

  // 1. Adaptive Load Shedding for excess non-priority traffic
  const lagMs = getEventLoopLagMs();
  if (!isPriorityPath(url) && (stats.activeConcurrency >= DEFAULT_MAX_CONCURRENT || lagMs > DEFAULT_MAX_LAG_MS)) {
    stats.shedCount += 1;
    res.setHeader('Retry-After', '2');
    return sendError(res, {
      status: 503,
      code: 'LOAD_SHED_OVERLOAD',
      message: 'Server is currently balancing high load. Please retry in a moment.',
    });
  }

  stats.activeConcurrency += 1;
  if (stats.activeConcurrency > stats.peakConcurrency) {
    stats.peakConcurrency = stats.activeConcurrency;
  }

  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    stats.activeConcurrency = Math.max(0, stats.activeConcurrency - 1);
  };
  res.once('close', release);
  res.once('finish', release);

  const allowMicroCache = process.env.NODE_ENV !== 'test' && isCacheablePublicGet(req);
  const cacheKey = url;

  if (allowMicroCache) {
    const cached = getCacheEntry(cacheKey);
    if (cached) {
      stats.cacheHits += 1;
      res.setHeader('X-Cache', 'HIT');
      res.setHeader('Cache-Control', 'public, max-age=15, stale-while-revalidate=60');
      res.setHeader('ETag', cached.etag);

      if (req.headers['if-none-match'] === cached.etag) {
        return res.status(304).end();
      }

      const acceptEncoding = String(req.headers['accept-encoding'] || '');
      if (cached.gzipped && acceptEncoding.includes('gzip')) {
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.setHeader('Content-Type', cached.contentType);
        return res.status(cached.statusCode).send(cached.gzipped);
      }

      res.setHeader('Content-Type', cached.contentType);
      return res.status(cached.statusCode).send(cached.raw);
    }
    stats.cacheMisses += 1;
    res.setHeader('X-Cache', 'MISS');
  }

  // Wrap res.json / res.send lightly for ETag, compression & cache population
  const originalJson = res.json.bind(res);
  res.json = (payload) => {
    const elapsedMs = Number(process.hrtime.bigint() - startedNs) / 1e6;
    if (!res.headersSent) {
      res.setHeader('X-Response-Time', `${elapsedMs.toFixed(1)}ms`);
    }

    const bodyStr = JSON.stringify(payload);
    const rawBuf = Buffer.from(bodyStr, 'utf8');
    const etag = makeWeakEtag(rawBuf);

    if (!res.headersSent) {
      res.setHeader('ETag', etag);
      if (isCacheablePublicGet(req) && res.statusCode === 200) {
        res.setHeader('Cache-Control', 'public, max-age=15, stale-while-revalidate=60');
      }
    }

    if (req.method === 'GET' && req.headers['if-none-match'] === etag && res.statusCode === 200) {
      return res.status(304).end();
    }

    let gzippedBuf = null;
    if (rawBuf.length >= COMPRESS_MIN_BYTES) {
      try {
        gzippedBuf = zlib.gzipSync(rawBuf, { level: 4 });
      } catch {
        gzippedBuf = null;
      }
    }

    if (allowMicroCache && res.statusCode === 200) {
      setCacheEntry(cacheKey, {
        statusCode: 200,
        contentType: 'application/json; charset=utf-8',
        raw: rawBuf,
        gzipped: gzippedBuf && gzippedBuf.length < rawBuf.length ? gzippedBuf : null,
        etag,
      });
    }

    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    if (gzippedBuf && gzippedBuf.length < rawBuf.length && acceptEncoding.includes('gzip') && !res.headersSent) {
      stats.compressedResponses += 1;
      stats.bytesSaved += rawBuf.length - gzippedBuf.length;
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.send(gzippedBuf);
    }

    return originalJson(payload);
  };

  return next();
}

export function getOptimizationStats() {
  const totalCacheChecks = stats.cacheHits + stats.cacheMisses;
  return {
    status: 'active',
    requests: stats.requests,
    activeConcurrency: stats.activeConcurrency,
    peakConcurrency: stats.peakConcurrency,
    maxConcurrentLimit: DEFAULT_MAX_CONCURRENT,
    eventLoopLagMs: getEventLoopLagMs(),
    shedCount: stats.shedCount,
    cacheEntries: responseCache.size,
    cacheHits: stats.cacheHits,
    cacheMisses: stats.cacheMisses,
    cacheHitRatio: totalCacheChecks > 0 ? Math.round((stats.cacheHits / totalCacheChecks) * 100) : 0,
    compressedResponses: stats.compressedResponses,
    bytesSaved: stats.bytesSaved,
  };
}

export function resetOptimizationState() {
  responseCache.clear();
  stats.requests = 0;
  stats.shedCount = 0;
  stats.cacheHits = 0;
  stats.cacheMisses = 0;
  stats.compressedResponses = 0;
  stats.bytesSaved = 0;
  stats.activeConcurrency = 0;
  stats.peakConcurrency = 0;
}
