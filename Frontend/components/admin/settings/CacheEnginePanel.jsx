'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAdminAuth } from '@/lib/AdminAuthContext';

function formatBytes(bytes = 0) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function CacheEnginePanel() {
  const { apiFetch, syncFrontendCache } = useAdminAuth();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null); // 'toggle' | 'clear' | 'refresh' | null
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const loadStatus = useCallback(async () => {
    setError(null);
    try {
      const data = await apiFetch('/admin/cache/status');
      setStats(data);
    } catch (err) {
      setError(err.message || 'Unable to load cache telemetry.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleToggle = async () => {
    if (!stats || busy) return;
    const nextEnabled = !stats.cacheEnabled;
    setBusy('toggle');
    setError(null);
    setNotice(null);
    try {
      const updated = await apiFetch('/admin/cache/toggle', {
        method: 'PUT',
        body: { enabled: nextEnabled },
      });
      await syncFrontendCache('toggle', nextEnabled).catch(() => {});
      setStats(updated);
      setNotice(`Cache Engine turned ${nextEnabled ? 'ON' : 'OFF'} across Backend and Frontend.`);
    } catch (err) {
      setError(err.message || 'Could not update cache status.');
    } finally {
      setBusy(null);
    }
  };

  const handleClear = async () => {
    if (busy) return;
    setBusy('clear');
    setError(null);
    setNotice(null);
    try {
      const updated = await apiFetch('/admin/cache/clear', { method: 'POST' });
      await syncFrontendCache('clear').catch(() => {});
      setStats(updated);
      setNotice('All Backend and Frontend caches cleared.');
    } catch (err) {
      setError(err.message || 'Could not clear caches.');
    } finally {
      setBusy(null);
    }
  };

  const handleRefresh = async () => {
    if (busy) return;
    setBusy('refresh');
    await loadStatus();
    setBusy(null);
  };

  const enabled = stats?.cacheEnabled ?? true;

  return (
    <section
      id="cache-engine"
      className="mb-8 rounded-xl border border-[var(--border-subtle)] bg-white p-5 shadow-card"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="font-sans text-base font-bold text-vyoma-blue-deep">
              Cache &amp; Performance Engine
            </h2>
            {!loading && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-pill px-2.5 py-0.5 font-sans text-xs font-semibold ${
                  enabled ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-800'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${enabled ? 'bg-green-600' : 'bg-amber-600'}`}
                />
                {enabled ? 'Active' : 'Disabled'}
              </span>
            )}
          </div>
          <p className="mt-1 font-sans text-xs text-charcoal/70">
            In-memory response micro-cache, SWR edge acceleration, and gzip compression synced across Backend &amp; Frontend.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading || busy !== null}
            onClick={handleToggle}
            className={`cursor-pointer rounded-md px-3.5 py-2 font-sans text-xs font-semibold transition-colors disabled:opacity-50 ${
              enabled
                ? 'border border-amber-500/60 bg-amber-50 text-amber-800 hover:bg-amber-100'
                : 'bg-vyoma-blue text-white hover:bg-vyoma-blue-deep'
            }`}
          >
            {busy === 'toggle'
              ? 'Updating…'
              : enabled
                ? 'Turn Cache OFF'
                : 'Turn Cache ON'}
          </button>

          <button
            type="button"
            disabled={loading || busy !== null}
            onClick={handleClear}
            className="cursor-pointer rounded-md border border-vyoma-blue bg-white px-3.5 py-2 font-sans text-xs font-semibold text-vyoma-blue transition-colors hover:bg-sky-tint disabled:opacity-50"
          >
            {busy === 'clear' ? 'Clearing…' : 'Clear All Cache'}
          </button>

          <button
            type="button"
            disabled={loading || busy !== null}
            onClick={handleRefresh}
            className="cursor-pointer rounded-md border border-[var(--border-subtle)] bg-white px-3 py-2 font-sans text-xs font-medium text-charcoal/80 hover:bg-sky-tint/50 disabled:opacity-50"
          >
            Refresh
          </button>
        </div>
      </div>

      {error && <p className="mt-3 font-sans text-xs font-medium text-red-600">{error}</p>}
      {notice && <p className="mt-3 font-sans text-xs font-medium text-green-700">{notice}</p>}

      {loading ? (
        <p className="mt-4 font-sans text-xs text-charcoal/60">Loading cache metrics…</p>
      ) : stats ? (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg bg-sky-tint p-3">
            <div className="font-sans text-[11px] font-bold uppercase tracking-wide text-charcoal/65">Hit Ratio</div>
            <div className="mt-0.5 font-display text-xl font-bold text-vyoma-blue-deep tabular-nums">
              {stats.cacheHitRatio}%
            </div>
            <div className="font-sans text-[11px] text-charcoal/65">
              {stats.cacheHits} hits / {stats.cacheMisses} misses
            </div>
          </div>

          <div className="rounded-lg bg-sky-tint p-3">
            <div className="font-sans text-[11px] font-bold uppercase tracking-wide text-charcoal/65">Cached Keys</div>
            <div className="mt-0.5 font-display text-xl font-bold text-vyoma-blue-deep tabular-nums">
              {(stats.cacheEntries || 0) + (stats.contentCacheEntries || 0)}
            </div>
            <div className="font-sans text-[11px] text-charcoal/65">
              {stats.cacheEntries} HTTP · {stats.contentCacheEntries} CMS
            </div>
          </div>

          <div className="rounded-lg bg-sky-tint p-3">
            <div className="font-sans text-[11px] font-bold uppercase tracking-wide text-charcoal/65">Saved (Gzip)</div>
            <div className="mt-0.5 font-display text-xl font-bold text-vyoma-blue-deep tabular-nums">
              {formatBytes(stats.bytesSaved)}
            </div>
            <div className="font-sans text-[11px] text-charcoal/65">
              {stats.compressedResponses} responses
            </div>
          </div>

          <div className="rounded-lg bg-sky-tint p-3">
            <div className="font-sans text-[11px] font-bold uppercase tracking-wide text-charcoal/65">Loop / Epoch</div>
            <div className="mt-0.5 font-display text-xl font-bold text-vyoma-blue-deep tabular-nums">
              {stats.eventLoopLagMs} ms
            </div>
            <div className="font-sans text-[11px] text-charcoal/65">
              Epoch #{stats.cacheEpoch} · TTL {Math.round((stats.ttlMs || 120000) / 1000)}s
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
