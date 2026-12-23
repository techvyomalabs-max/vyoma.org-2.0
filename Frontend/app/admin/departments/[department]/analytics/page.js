'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { ANALYTICS_MODULES, ANALYTICS_MODULE_COUNT } from '@/lib/adminAccess';
import { connectionMessage, moduleAvailability } from '@/lib/analyticsView';
import { DepartmentFrame } from '@/components/admin/departments/DepartmentFrame';
import { UnavailableNote } from '@/components/admin/departments/MetricBlocks';

// Website analytics: the 15 approved modules. The connection state and each
// module's availability come from the server (GET /admin/analytics/status);
// until it is 'ready' every module is shown as not connected and no figures
// are displayed. Super Admin also sees which configuration settings are
// missing or invalid (names only, never values).
const BADGE_TONE = {
  Available: 'bg-green-100 text-green-800',
  'Not implemented': 'bg-red-50 text-red-800',
  'Search Console not connected': 'bg-amber-gold/20 text-charcoal',
};

function Analytics() {
  const { apiFetch } = useAdminAuth();
  const [status, setStatus] = useState(null);
  useEffect(() => {
    let active = true;
    apiFetch('/admin/analytics/status')
      .then((s) => {
        if (active) setStatus(s);
      })
      .catch(() => {
        if (active) setStatus({ state: 'unknown' });
      });
    return () => {
      active = false;
    };
  }, [apiFetch]);
  const state = status?.state;
  const connected = state === 'ready';
  const modules = moduleAvailability(ANALYTICS_MODULES, status?.modules ? status : null);
  const config = status?.configuration;
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-md border border-[var(--border-subtle)] bg-white p-5 shadow-card" aria-live="polite">
        {!status ? (
          <p className="font-sans text-sm text-charcoal/75">Checking the analytics connection…</p>
        ) : connected ? (
          <p className="font-sans text-sm text-charcoal/85">{connectionMessage(state)}</p>
        ) : state === 'not-connected' ? (
          <UnavailableNote reason="Google Analytics is not connected. No website analytics data is available, and none is shown." />
        ) : (
          <UnavailableNote reason={connectionMessage(state)} />
        )}
        {config && (
          <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1 font-sans text-xs text-charcoal/80 sm:grid-cols-[auto_1fr]">
            <dt className="font-semibold">Live connection</dt>
            <dd>{config.live ? 'enabled' : 'disabled'}</dd>
            <dt className="font-semibold">Missing settings</dt>
            <dd className="break-words">{config.missing?.length ? config.missing.join(', ') : 'none'}</dd>
            <dt className="font-semibold">Invalid settings</dt>
            <dd className="break-words">{config.invalid?.length ? config.invalid.join(', ') : 'none'}</dd>
            <dt className="font-semibold">Search Console</dt>
            <dd>{config.searchConsole || 'unknown'}</dd>
            {status.scheduledDelivery && (
              <>
                <dt className="font-semibold">Scheduled delivery</dt>
                <dd>{status.scheduledDelivery}</dd>
              </>
            )}
            <dt className="sr-only">Note</dt>
            <dd className="text-charcoal/60 sm:col-span-2">Setting names only; values are never shown. Visible to Super Admin only.</dd>
          </dl>
        )}
        {status?.capabilities && (
          <p className="mt-2 font-sans text-xs text-charcoal/70">
            Your access: view reports{status.capabilities.export ? ', export' : ''}
            {status.capabilities.schedules ? ', scheduled reports' : ''}.
          </p>
        )}
      </div>
      <nav aria-labelledby="modules" className="rounded-md border border-[var(--border-subtle)] bg-white p-5 shadow-card">
        <h2 id="modules" className="font-sans text-sm font-bold text-charcoal">
          Analytics modules ({ANALYTICS_MODULE_COUNT})
        </h2>
        <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {modules.map((m, index) => (
            <li key={m.key}>
              <Link
                href={m.href}
                className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] px-3 py-2 font-sans text-sm text-charcoal hover:bg-sky-mist/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-vyoma-blue"
              >
                <span>
                  {index + 1}. {m.label}
                </span>
                <span className={`shrink-0 rounded-pill px-2 py-0.5 text-[11px] font-semibold ${BADGE_TONE[m.badge] || 'bg-charcoal/10 text-charcoal/80'}`}>{m.badge}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

export default function MarketingAnalyticsPage() {
  return (
    <DepartmentFrame title="Website analytics" description="The approved analytics modules.">
      <Analytics />
    </DepartmentFrame>
  );
}
