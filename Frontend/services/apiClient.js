// Shared fetch wrapper for the Express API (LLD Section 13: API Conventions).
// Enhanced with upstream load balancing (when API_UPSTREAM_POOL has >1 node),
// circuit-breaker tracking, singleflight request coalescing, epoch-synced
// SWR cache for GET requests, and Windows IPv4 SSR loopback fast-path.
//
// Task 7L: resolveApiBase() is called fresh inside each function below
// (never cached at module-import time) so it always reflects the real,
// current environment -- and, in production, throws a clear configuration
// error instead of silently using mock data or a default URL when
// NEXT_PUBLIC_API_BASE_URL is missing.
import { resolveApiBase } from '../lib/apiConfig.js';
import {
  parseUpstreamPool,
  selectOrderedNodes,
  recordNodeSuccess,
  recordNodeFailure,
  coalesceInflight,
  getCachedEntry,
  setCachedGet,
  syncBackendCacheHeaders,
  isFrontendCacheEnabled,
  clearFrontendCache,
  setFrontendCacheEnabled,
} from '../lib/upstreamBalancer.js';

export { clearFrontendCache, setFrontendCacheEnabled };

// On Windows Node SSR, resolving "localhost" often incurs a ~250-300ms IPv6
// (::1) connect retry penalty before falling back to IPv4 (127.0.0.1). Rewriting
// local SSR URLs to 127.0.0.1 removes that delay with zero change to browser or
// production traffic.
export function toFastSsrBase(baseUrl) {
  if (typeof window === 'undefined' && typeof baseUrl === 'string') {
    return baseUrl.replace(/^(https?:\/\/)localhost(?::(\d+))?/i, (_, proto, port) =>
      `${proto}127.0.0.1${port ? `:${port}` : ''}`
    );
  }
  return baseUrl;
}

function isCacheablePublicPath(path, method, body) {
  if (method !== 'GET' || body) return false;
  if (typeof process !== 'undefined' && (process.env.NODE_ENV === 'test' || process.env.NODE_TEST_CONTEXT)) {
    return false;
  }
  if (!isFrontendCacheEnabled()) return false;
  if (!path.startsWith('/public/')) return false;
  if (path.includes('previewSecret=')) return false;
  return true;
}

async function executeSingleFetch(baseUrl, path, { method = 'GET', body } = {}) {
  const started = Date.now();
  const targetBase = toFastSsrBase(baseUrl);
  let res;
  try {
    res = await fetch(`${targetBase}${path}`, {
      method,
      cache: 'no-store',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    recordNodeFailure(baseUrl);
    const err = new Error('Unable to reach the server. Please try again.');
    err.networkError = true;
    throw err;
  }

  const enabledHeader = res.headers?.get?.('x-cache-enabled');
  const epochHeader = res.headers?.get?.('x-cache-epoch');
  syncBackendCacheHeaders(enabledHeader, epochHeader);

  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload?.success) {
    if (res.status >= 500) recordNodeFailure(baseUrl);
    const err = new Error(payload?.message || `Request to ${path} failed`);
    err.status = res.status;
    err.code = payload?.code;
    err.fieldErrors = payload?.fieldErrors;
    throw err;
  }

  recordNodeSuccess(baseUrl, Date.now() - started);
  return payload;
}

async function balancedRequest(path, { method = 'GET', body, fresh = false } = {}) {
  const primaryBase = resolveApiBase();
  const pool = parseUpstreamPool(primaryBase);
  const orderedNodes = method === 'GET' ? selectOrderedNodes(pool) : [primaryBase];
  const cacheKey = `${primaryBase}::${path}`;
  const canCache = !fresh && isCacheablePublicPath(path, method, body);

  const fetchFromUpstream = async () => {
    let lastError;
    for (let i = 0; i < orderedNodes.length; i += 1) {
      const nodeBase = orderedNodes[i];
      try {
        const payload = await executeSingleFetch(nodeBase, path, { method, body });
        if (canCache && payload?.success && isFrontendCacheEnabled()) {
          setCachedGet(cacheKey, payload);
        }
        return payload;
      } catch (err) {
        lastError = err;
        const isTransient = err.networkError || (err.status >= 500 && err.status < 600);
        if (!isTransient || i === orderedNodes.length - 1) {
          throw err;
        }
      }
    }
    throw lastError;
  };

  if (canCache) {
    const cached = getCachedEntry(cacheKey);
    if (cached.hit) {
      if (cached.stale) {
        // Stale-while-revalidate: serve instantly and refresh in background
        coalesceInflight(cacheKey, fetchFromUpstream).catch(() => {});
      }
      return cached.value;
    }
  }

  if (!fresh && method === 'GET' && !body && process.env.NODE_ENV !== 'test') {
    return coalesceInflight(cacheKey, fetchFromUpstream);
  }
  return fetchFromUpstream();
}

export async function apiRequest(path, { method = 'GET', body, fresh = false } = {}) {
  const payload = await balancedRequest(path, { method, body, fresh });
  return payload.data;
}

// Same contract as apiRequest, but also returns `meta` ({page, limit, total}
// on a paginated list) — added for Blog's public list/pagination (Phase E),
// the first public reader that needs it. apiRequest itself is left
// untouched so every existing caller is unaffected.
export async function apiRequestWithMeta(path, { method = 'GET', body, fresh = false } = {}) {
  const payload = await balancedRequest(path, { method, body, fresh });
  return { data: payload.data, meta: payload.meta };
}
