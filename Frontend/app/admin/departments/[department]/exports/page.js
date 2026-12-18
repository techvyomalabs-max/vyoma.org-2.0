'use client';

import { useAdminAuth } from '@/lib/AdminAuthContext';
import { exportsFor } from '@/lib/adminAccess';
import { DepartmentFrame, ExportControl, useDepartmentParam } from '@/components/admin/departments/DepartmentFrame';

// Scoped CSV exports. Each control appears only with its export permission;
// the server applies the department scope, the date-range bound, the record
// limit, formula-injection protection and audit logging.
function Exports() {
  const department = useDepartmentParam();
  const { profile } = useAdminAuth();
  const available = exportsFor(profile, department);
  if (!available.length) return <p className="font-sans text-sm text-charcoal/75">Your role has no exports.</p>;
  return (
    <div className="flex flex-col gap-4">
      {available.map((e) => (
        <ExportControl key={e.key} label={e.label} path={e.path} />
      ))}
    </div>
  );
}

export default function DepartmentExportsPage() {
  return (
    <DepartmentFrame title="Exports" description="Download CSV files of your department's records for a date range.">
      <Exports />
    </DepartmentFrame>
  );
}
