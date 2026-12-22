'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { visibleDepartmentScreens, screenHref } from '@/lib/adminAccess';
import { apiErrorMessage, formatDateTime } from '@/lib/departmentFormat';
import { StateBlock } from '@/components/admin/ui/StateBlock';
import { DepartmentFrame, useDepartmentParam } from '@/components/admin/departments/DepartmentFrame';
import { MetricCard, CurrencyTotals, ActivityChart, UnavailableNote } from '@/components/admin/departments/MetricBlocks';

// Department overview: GET /admin/department-dashboards/{department}.
// Everything shown comes from that response; nothing is computed from or
// added to it except per-currency formatting.
const FINANCE_FEATURED = new Set(['successfulDonations', 'recentActivity']);

function FinanceHighlights({ metrics, asOf }) {
  const successful = metrics.successfulDonations;
  const counts = metrics.donationsByStatus?.byStatus || {};
  const verified = (counts.paid_verified ?? 0) + (counts.receipt_sent ?? 0);
  const pending = (counts.initiated ?? 0) + (counts.order_created ?? 0);
  const failed = (counts.failed ?? 0) + (counts.cancelled ?? 0) + (counts.verification_failed ?? 0);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          ['Verified successful', verified, 'paid_verified + receipt_sent'],
          ['Pending payment', pending, 'initiated + order_created'],
          ['Failed or cancelled', failed, 'failed + cancelled + verification_failed'],
        ].map(([label, value, hint]) => (
          <div key={label} className="min-w-0 rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card">
            <div className="font-sans text-xs font-bold uppercase tracking-wide text-charcoal/70">{label}</div>
            <div className="mt-1 font-display text-3xl font-extrabold tabular-nums text-vyoma-blue-darker">{value.toLocaleString('en-IN')}</div>
            <div className="mt-1 font-sans text-xs text-charcoal/70">{hint}</div>
          </div>
        ))}
      </div>
      <section aria-labelledby="totals-all">
        <h2 id="totals-all" className="mb-2 font-sans text-sm font-bold text-charcoal">
          Verified donations by currency (all time)
        </h2>
        <CurrencyTotals rows={successful?.allTime} label="All time" />
      </section>
      <section aria-labelledby="totals-window">
        <h2 id="totals-window" className="mb-2 font-sans text-sm font-bold text-charcoal">
          Verified donations by currency (last 30 days)
        </h2>
        <CurrencyTotals rows={successful?.lastWindow} label="Last 30 days" />
      </section>
      <section aria-labelledby="activity" className="rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card">
        <h2 id="activity" className="mb-3 font-sans text-sm font-bold text-charcoal">
          Donation activity (verified, per day, India time)
        </h2>
        <ActivityChart rows={metrics.recentActivity?.successfulByDay} days={metrics.recentActivity?.days ?? 14} asOf={asOf} />
      </section>
    </div>
  );
}

function Overview() {
  const department = useDepartmentParam();
  const { apiFetch, profile } = useAdminAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiFetch(`/admin/department-dashboards/${department}`)
      .then((result) => !cancelled && setData(result))
      .catch((err) => !cancelled && setError(apiErrorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [apiFetch, department]);

  const metrics = data?.metrics || {};
  const entries = Object.entries(metrics).filter(([key]) => !(department === 'finance' && FINANCE_FEATURED.has(key)));
  const shortcuts = profile?.department === department ? visibleDepartmentScreens(profile, department).filter((s) => s.key !== 'overview') : [];

  return (
    <StateBlock loading={loading} error={error}>
      {data && (
        <div className="flex min-w-0 flex-col gap-6">
          <p className="font-sans text-xs text-charcoal/70">Figures as of {formatDateTime(data.generatedAt)}. Recent figures cover the last {data.windowDays} days.</p>
          {department === 'finance' && <FinanceHighlights metrics={metrics} asOf={data.generatedAt} />}
          {shortcuts.length > 0 && (
            <nav aria-label="Department shortcuts" className="flex flex-wrap gap-2">
              {shortcuts.map((s) => (
                <Link key={s.key} href={screenHref(department, s)} className="rounded-md border border-vyoma-blue/30 bg-white px-3 py-1.5 font-sans text-sm font-semibold text-vyoma-blue hover:bg-soft-blue">
                  {s.label}
                </Link>
              ))}
            </nav>
          )}
          <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 [&>*]:min-w-0">
            {entries.map(([key, metric]) => (
              <MetricCard key={key} name={key} metric={metric} />
            ))}
          </div>
          {data.unavailableMetrics?.length > 0 && (
            <section className="rounded-md border border-dashed border-[var(--border-subtle)] bg-white p-4" aria-labelledby="unavailable">
              <h2 id="unavailable" className="mb-2 font-sans text-sm font-bold text-charcoal">
                Not yet available
              </h2>
              <ul className="flex flex-col gap-1.5">
                {data.unavailableMetrics.map((u) => (
                  <li key={u.metric}>
                    <UnavailableNote reason={`${u.metric}: ${u.reason}`} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </StateBlock>
  );
}

export default function DepartmentOverviewPage() {
  return (
    <DepartmentFrame title="Overview" description="Summary figures for your department. Individual records are only shown on the screens your role can open." wide>
      <Overview />
    </DepartmentFrame>
  );
}
