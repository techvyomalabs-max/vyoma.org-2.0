// Multi-node upstream load balancer, health-aware circuit breaker,
// in-flight GET request coalescing (singleflight), and epoch-synced SWR cache.
//
// Preserves single-upstream behavior cleanly (including surfacing real network
// or 5xx errors in tests when only 1 upstream is configured) while scaling
// horizontally whenever API_UPSTREAM_POOL supplies multiple backend origins.

const FAILURE_THRESHOLD = 3;
const CIRCUIT_OPEN_MS = 15_000;
const MICRO_CACHE_TTL_MS = 60_000;
const MICRO_CACHE_STALE_MS = 300_000;
const MICRO_CACHE_MAX = 300;

const BALANCER_STATE_KEY = Symbol.for('vyoma.upstreamBalancer.state');

// Store shared state on globalThis so separate Next.js route/API bundles
// (e.g. /api/admin-cache-reset and /media/blog) operate on the exact same
// in-memory SWR cache and toggle state.
const state =
  globalThis[BALANCER_STATE_KEY] ||
  (globalThis[BALANCER_STATE_KEY] = {
    nodeState: new Map(),
    inflightGets: new Map(),
    getCache: new Map(),
    frontendCacheEnabled: true,
    knownCacheEpoch: null,
    roundRobinCursor: 0,
  });

const { nodeState, inflightGets, getCache } = state;

function getOrCreateNode(baseUrl) {
  let state = nodeState.get(baseUrl);
  if (!state) {
    state = {
      baseUrl,
      failures: 0,
      circuitOpenUntil: 0,
      avgLatencyMs: 50,
      requests: 0,
    };
    nodeState.set(baseUrl, state);
  }
  return state;
}

export function parseUpstreamPool(primaryBase, poolEnv = process.env.API_UPSTREAM_POOL) {
  if (!poolEnv || typeof poolEnv !== 'string') return [primaryBase];
  const nodes = poolEnv
    .split(',')
    .map((u) => u.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  if (nodes.length === 0) return [primaryBase];
  if (!nodes.includes(primaryBase) && primaryBase && !primaryBase.startsWith('/')) {
    nodes.unshift(primaryBase.replace(/\/+$/, ''));
  }
  return Array.from(new Set(nodes));
}

export function selectOrderedNodes(nodes, now = Date.now()) {
  if (nodes.length <= 1) return nodes;
  const healthy = [];
  const halfOpenOrBlocked = [];

  for (const url of nodes) {
    const st = getOrCreateNode(url);
    if (st.circuitOpenUntil <= now) healthy.push(st);
    else halfOpenOrBlocked.push(st);
  }

  if (healthy.length > 0) {
    const start = state.roundRobinCursor % healthy.length;
    state.roundRobinCursor += 1;
    const rotated = [...healthy.slice(start), ...healthy.slice(0, start)];
    rotated.sort((a, b) => a.avgLatencyMs - b.avgLatencyMs);
    return rotated.map((s) => s.baseUrl);
  }

  return nodes;
}

export function recordNodeSuccess(baseUrl, latencyMs = 25) {
  const st = getOrCreateNode(baseUrl);
  st.failures = 0;
  st.circuitOpenUntil = 0;
  st.requests += 1;
  st.avgLatencyMs = st.avgLatencyMs * 0.7 + latencyMs * 0.3;
}

export function recordNodeFailure(baseUrl, now = Date.now()) {
  const st = getOrCreateNode(baseUrl);
  st.failures += 1;
  st.requests += 1;
  if (st.failures >= FAILURE_THRESHOLD) {
    st.circuitOpenUntil = now + CIRCUIT_OPEN_MS;
  }
}

export function isFrontendCacheEnabled() {
  return state.frontendCacheEnabled;
}

export function setFrontendCacheEnabled(enabled) {
  state.frontendCacheEnabled = Boolean(enabled);
  if (!state.frontendCacheEnabled) {
    getCache.clear();
  }
}

export function clearFrontendCache() {
  getCache.clear();
}

export function syncBackendCacheHeaders(enabledHeader, epochHeader) {
  if (enabledHeader === 'false') {
    if (state.frontendCacheEnabled) {
      state.frontendCacheEnabled = false;
      getCache.clear();
    }
  } else if (enabledHeader === 'true') {
    state.frontendCacheEnabled = true;
  }

  if (epochHeader != null && epochHeader !== '') {
    const nextEpoch = String(epochHeader);
    if (state.knownCacheEpoch !== null && state.knownCacheEpoch !== nextEpoch) {
      getCache.clear();
    }
    state.knownCacheEpoch = nextEpoch;
  }
}

export function getCachedEntry(key, now = Date.now()) {
  if (!state.frontendCacheEnabled) return { hit: false };
  const entry = getCache.get(key);
  if (!entry) return { hit: false };
  if (now > entry.expiresAt) {
    getCache.delete(key);
    return { hit: false };
  }
  // Touch LRU position
  getCache.delete(key);
  getCache.set(key, entry);
  return {
    hit: true,
    value: entry.value,
    stale: now > entry.freshUntil,
  };
}

export function getCachedGet(key, now = Date.now()) {
  const res = getCachedEntry(key, now);
  return res.hit ? res.value : undefined;
}

export function setCachedGet(key, value, now = Date.now()) {
  if (!state.frontendCacheEnabled) return;
  if (getCache.size >= MICRO_CACHE_MAX) {
    const oldest = getCache.keys().next().value;
    if (oldest !== undefined) getCache.delete(oldest);
  }
  getCache.delete(key);
  getCache.set(key, {
    value,
    freshUntil: now + MICRO_CACHE_TTL_MS,
    expiresAt: now + MICRO_CACHE_STALE_MS,
  });
}

export function coalesceInflight(key, loader) {
  const existing = inflightGets.get(key);
  if (existing) return existing;
  const promise = Promise.resolve()
    .then(loader)
    .finally(() => {
      inflightGets.delete(key);
    });
  inflightGets.set(key, promise);
  return promise;
}

export function getBalancerStats() {
  return {
    cacheEnabled: state.frontendCacheEnabled,
    knownEpoch: state.knownCacheEpoch,
    nodes: Array.from(nodeState.values()).map((st) => ({
      baseUrl: st.baseUrl,
      failures: st.failures,
      circuitOpen: st.circuitOpenUntil > Date.now(),
      avgLatencyMs: Math.round(st.avgLatencyMs),
      requests: st.requests,
    })),
    cachedKeys: getCache.size,
    inflightKeys: inflightGets.size,
  };
}

export function resetBalancerState() {
  nodeState.clear();
  inflightGets.clear();
  getCache.clear();
  state.frontendCacheEnabled = true;
  state.knownCacheEpoch = null;
  state.roundRobinCursor = 0;
}
