// Shared fetch wrapper for the Express API (LLD Section 13: API Conventions).
// Enhanced with upstream load balancing (when API_UPSTREAM_POOL has >1 node),
// circuit-breaker tracking, and singleflight request coalescing for GETs.
//
// Task 7L: resolveApiBase() is called fresh inside each function below
// (never cached at module-import time) so it always reflects the real,
// current environment -- and, in production, throws a clear configuration
// error instead of silently using mock data or a default URL when
// NEXT_PUBLIC_API_BASE_URL is missing. See lib/apiConfig.js for the full
// rationale.
import { resolveApiBase } from '../lib/apiConfig.js';
import {
  parseUpstreamPool,
  selectOrderedNodes,
  recordNodeSuccess,
  recordNodeFailure,
  coalesceInflight,
} from '../lib/upstreamBalancer.js';

async function executeSingleFetch(baseUrl, path, { method = 'GET', body } = {}) {
  const started = Date.now();
  let res;
  try {
    res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    recordNodeFailure(baseUrl);
    const err = new Error('Unable to reach the server. Please try again.');
    err.networkError = true;
    throw err;
  }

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

async function balancedRequest(path, { method = 'GET', body } = {}) {
  const primaryBase = resolveApiBase();
  const pool = parseUpstreamPool(primaryBase);
  const orderedNodes = method === 'GET' ? selectOrderedNodes(pool) : [primaryBase];

  const run = async () => {
    let lastError;
    for (let i = 0; i < orderedNodes.length; i += 1) {
      const nodeBase = orderedNodes[i];
      try {
        return await executeSingleFetch(nodeBase, path, { method, body });
      } catch (err) {
        lastError = err;
        // Retry on another pool node only for transient 5xx / network errors when
        // multiple upstream replicas are configured.
        const isTransient = err.networkError || (err.status >= 500 && err.status < 600);
        if (!isTransient || i === orderedNodes.length - 1) {
          throw err;
        }
      }
    }
    throw lastError;
  };

  // Coalesce identical concurrent GET requests against thundering herds;
  // do not cache failed calls across tests when NODE_ENV=test.
  if (method === 'GET' && !body && process.env.NODE_ENV !== 'test') {
    return coalesceInflight(`${primaryBase}::${path}`, run);
  }
  return run();
}

export async function apiRequest(path, { method = 'GET', body } = {}) {
  const payload = await balancedRequest(path, { method, body });
  return payload.data;
}

// Same contract as apiRequest, but also returns `meta` ({page, limit, total}
// on a paginated list) — added for Blog's public list/pagination (Phase E),
// the first public reader that needs it. apiRequest itself is left
// untouched so every existing caller is unaffected.
export async function apiRequestWithMeta(path, { method = 'GET', body } = {}) {
  const payload = await balancedRequest(path, { method, body });
  return { data: payload.data, meta: payload.meta };
}
