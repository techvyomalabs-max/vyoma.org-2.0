'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { ANALYTICS_MODULES, ANALYTICS_MODULE_COUNT } from '@/lib/adminAccess';
import { DepartmentFrame } from '@/components/admin/departments/DepartmentFrame';
import { UnavailableNote } from '@/components/admin/departments/MetricBlocks';

// Website analytics: the 15 approved modules. The connection state comes
// from the server (GET /admin/analytics/status); until it is 'ready' every
// module is shown as not connected and no figures are displayed.
function Analytics() {
  const { apiFetch } = useAdminAuth();
  const [state, setState] = useState(null);
  useEffect(() => {
    apiFetch('/admin/analytics/status')
      .then((s) => setState(s.state))
      .catch(() => setState('unknown'));
  }, [apiFetch]);
  const connected = state === 'ready';
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-md border border-[var(--border-subtle)] bg-white p-5 shadow-card">
        {connected ? (
          <p className="font-sans text-sm text-charcoal/85">Google Analytics is connected. Modules marked Available show live reports.</p>
        ) : (
          <UnavailableNote reason="Google Analytics is not connected. No website analytics data is available, and none is shown." />
        )}
      </div>
      <nav aria-labelledby="modules" className="rounded-md border border-[var(--border-subtle)] bg-white p-5 shadow-card">
        <h2 id="modules" className="font-sans text-sm font-bold text-charcoal">
          Analytics modules ({ANALYTICS_MODULE_COUNT})
        </h2>
        <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {ANALYTICS_MODULES.map((m, index) => (
            <li key={m.key}>
              <Link
                href={m.href}
                className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] px-3 py-2 font-sans text-sm text-charcoal hover:bg-sky-mist/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-vyoma-blue"
              >
                <span>
                  {index + 1}. {m.label}
                </span>
                <span className={`rounded-pill px-2 py-0.5 text-[11px] font-semibold ${connected && m.implemented ? 'bg-green-100 text-green-800' : 'bg-charcoal/10 text-charcoal/80'}`}>
                  {connected && m.implemented ? 'Available' : 'Not connected'}
                </span>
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
