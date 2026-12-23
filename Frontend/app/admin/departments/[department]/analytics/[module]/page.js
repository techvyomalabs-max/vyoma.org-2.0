'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { analyticsModuleByKey } from '@/lib/adminAccess';
import { DepartmentFrame } from '@/components/admin/departments/DepartmentFrame';
import { UnavailableNote } from '@/components/admin/departments/MetricBlocks';
import { AnalyticsModuleView } from '@/components/admin/analytics/AnalyticsModuleView';

// One analytics module, rendered from the analytics API (which shows "not
// connected" until the server's Google connection is approved and
// configured). An unknown module key shows a message and fetches nothing.
function ModuleState() {
  const params = useParams();
  const analyticsModule = analyticsModuleByKey(Array.isArray(params?.module) ? params.module[0] : params?.module);
  if (!analyticsModule) {
    return (
      <div className="flex flex-col gap-4">
        <p className="font-sans text-sm text-charcoal/80">Unknown analytics module. Choose a module from the list.</p>
        <Link href="/admin/departments/marketing/analytics" className="font-sans text-sm font-semibold text-vyoma-blue hover:underline">
          ← All analytics modules
        </Link>
      </div>
    );
  }
  if (analyticsModule.implemented) {
    return (
      <div className="flex flex-col gap-4">
        <h2 className="font-sans text-lg font-bold text-vyoma-blue-darker">{analyticsModule.label}</h2>
        <AnalyticsModuleView moduleKey={analyticsModule.key} />
        <Link href="/admin/departments/marketing/analytics" className="font-sans text-sm font-semibold text-vyoma-blue hover:underline">
          ← All analytics modules
        </Link>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <h2 className="font-sans text-lg font-bold text-vyoma-blue-darker">{analyticsModule.label}</h2>
      <div className="rounded-md border border-[var(--border-subtle)] bg-white p-5 shadow-card">
        <UnavailableNote reason={`${analyticsModule.label} is not connected. No data is available for this module yet.`} />
      </div>
      <Link href="/admin/departments/marketing/analytics" className="font-sans text-sm font-semibold text-vyoma-blue hover:underline">
        ← All analytics modules
      </Link>
    </div>
  );
}

export default function AnalyticsModulePage() {
  return (
    <DepartmentFrame title="Website analytics">
      <ModuleState />
    </DepartmentFrame>
  );
}
