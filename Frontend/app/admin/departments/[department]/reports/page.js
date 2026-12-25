'use client';

import { useState } from 'react';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { apiErrorMessage, formatDateTime, formatMoney, saveBlob } from '@/lib/departmentFormat';
import {
  FINANCE_REPORT_MAX_DAYS,
  canExportFinanceReports,
  canViewFinanceReports,
  deliveryRows,
  exportPath,
  reportPath,
  schemeRows,
  statusRows,
  successfulCards,
  todayIst,
  validateReportRange,
} from '@/lib/financeReports';
import { DepartmentFrame, useDepartmentParam } from '@/components/admin/departments/DepartmentFrame';

// Financial reports: GET /admin/finance-reports (finance-reports:read) and
// /admin/finance-reports/export (finance-reports:export, CSV or PDF). The
// server enforces both permissions, the date range and the audit; every
// view and export is recorded. Aggregate figures only (no donor details),
// and every amount is shown with its own currency -- different currencies
// are never added together.
const fieldClass = 'mt-1 rounded-md border border-[var(--border-subtle)] bg-white px-2 py-1.5 font-sans text-sm';
const buttonClass =
  'rounded-lg bg-vyoma-blue px-4 py-2 font-sans text-sm font-semibold text-white hover:bg-vyoma-blue-deep focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue disabled:opacity-60';
const secondaryClass =
  'rounded-lg border border-vyoma-blue px-4 py-2 font-sans text-sm font-semibold text-vyoma-blue hover:bg-sky-mist/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue disabled:opacity-60';

function Table({ caption, headers, rows, empty = 'None in this period.' }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-sans text-base font-bold text-vyoma-blue">{caption}</h2>
      {rows.length ? (
        <div className="overflow-x-auto rounded-md border border-[var(--border-subtle)] bg-white shadow-card">
          <table className="w-full min-w-[560px] border-collapse font-sans text-sm">
            <thead className="bg-sky-mist/40">
              <tr>
                {headers.map((h) => (
                  <th key={h} scope="col" className="px-3 py-2 text-left font-semibold text-charcoal/80">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((cells, i) => (
                <tr key={i} className="border-t border-[var(--border-subtle)]">
                  {cells.map((cell, j) => (
                    <td key={j} className="px-3 py-2 tabular-nums">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="rounded-md border border-dashed border-[var(--border-subtle)] bg-sky-mist/30 p-4 font-sans text-sm text-charcoal/75">{empty}</p>
      )}
    </section>
  );
}

function ReportView({ report }) {
  const cards = successfulCards(report);
  const receipts = report.receipts || {};
  return (
    <div className="flex flex-col gap-6">
      <p className="font-sans text-xs text-charcoal/70">
        {report.range.from} to {report.range.to} ({report.range.days} days, India Standard Time). Generated {formatDateTime(report.generatedAt)}.
      </p>

      <section className="flex flex-col gap-2">
        <h2 className="font-sans text-base font-bold text-vyoma-blue">Successful donations</h2>
        <p className="font-sans text-xs text-charcoal/70">
          {report.basis?.successful} Statuses counted: {(report.successfulStatuses || []).join(', ')}. Each currency is shown separately and never added together.
        </p>
        {cards.length ? (
          <div className="flex flex-wrap gap-3">
            {cards.map((c) => (
              <div key={c.currency} className="min-w-[180px] rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card">
                <p className="font-sans text-xs font-bold uppercase tracking-wide text-charcoal/70">{c.currency}</p>
                <p className="mt-1 font-sans text-xl font-bold tabular-nums text-charcoal">{formatMoney(c.amount, c.currency)}</p>
                <p className="font-sans text-xs text-charcoal/75">{c.donations} successful donations</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="rounded-md border border-dashed border-[var(--border-subtle)] bg-sky-mist/30 p-4 font-sans text-sm text-charcoal/75">No successful donations in this period.</p>
        )}
      </section>

      <Table
        caption="Payment status"
        headers={['Status', 'Successful', 'Currency', 'Transactions', 'Amount']}
        rows={statusRows(report).map((r) => [r.status, r.successful ? 'Yes' : 'No', r.currency || '—', r.count, r.currency ? formatMoney(r.amount, r.currency) : '—'])}
      />
      <p className="-mt-4 font-sans text-xs text-charcoal/70">
        {report.basis?.transactions} {report.transactions?.count ?? 0} transactions in all.
      </p>

      <Table
        caption="Successful donations by scheme"
        headers={['Scheme', 'Name', 'Currency', 'Donations', 'Amount']}
        rows={schemeRows(report).map((r) => [r.scheme, r.name || '—', r.currency, r.donations, formatMoney(r.amount, r.currency)])}
      />

      <section className="flex flex-col gap-2">
        <h2 className="font-sans text-base font-bold text-vyoma-blue">Receipt delivery</h2>
        <p className="font-sans text-xs text-charcoal/70">
          Of {receipts.ofSuccessfulDonations ?? 0} successful donations in the period; {receipts.issued ?? 0} have a receipt number.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            ['Receipt', receipts.status],
            ['Email delivery', receipts.emailDelivery],
            ['WhatsApp delivery', receipts.whatsappDelivery],
          ].map(([title, counts]) => (
            <div key={title} className="rounded-md border border-[var(--border-subtle)] bg-white p-3 shadow-card">
              <p className="font-sans text-sm font-bold text-charcoal">{title}</p>
              <ul className="mt-1 font-sans text-sm text-charcoal/80">
                {deliveryRows(counts).map((row) => (
                  <li key={row.key} className="flex justify-between gap-2">
                    <span>{row.label}</span>
                    <span className="tabular-nums">{row.count}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {Object.values(report.truncated || {}).some(Boolean) && (
        <p role="alert" className="font-sans text-sm text-admin-destructive">
          Part of this report reached its size limit and is incomplete. Choose a shorter period.
        </p>
      )}
      <ul className="list-disc pl-5 font-sans text-xs text-charcoal/70">
        {(report.excluded || []).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  );
}

function Reports() {
  const department = useDepartmentParam();
  const { profile, apiFetch, apiFetchBlob } = useAdminAuth();
  const today = todayIst();
  const [from, setFrom] = useState(`${today.slice(0, 8)}01`);
  const [to, setTo] = useState(today);
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);
  const [done, setDone] = useState(null);
  const canView = canViewFinanceReports(profile);
  const canExport = canExportFinanceReports(profile);

  if (department !== 'finance') return <p className="font-sans text-sm text-charcoal/75">Financial reports belong to the Finance department.</p>;
  if (!canView && !canExport) return <p className="font-sans text-sm text-charcoal/75">Your role has no access to financial reports.</p>;

  const checked = () => {
    const problem = validateReportRange(from, to, todayIst());
    setDone(null);
    setError(problem);
    return !problem;
  };

  const show = async (e) => {
    e.preventDefault();
    if (!checked()) return;
    setBusy('view');
    try {
      setReport(await apiFetch(reportPath(from, to)));
    } catch (err) {
      setReport(null);
      setError(apiErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const download = async (format) => {
    if (!checked()) return;
    setBusy(format);
    try {
      const file = await apiFetchBlob(exportPath(from, to, format));
      saveBlob(file);
      setDone(`Downloaded ${file.filename}.`);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={show} className="flex flex-wrap items-end gap-3 rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card" aria-label="Report period">
        <label htmlFor="report-from" className="flex flex-col font-sans text-xs font-semibold text-charcoal/80">
          From
          <input id="report-from" type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value)} className={fieldClass} />
        </label>
        <label htmlFor="report-to" className="flex flex-col font-sans text-xs font-semibold text-charcoal/80">
          To
          <input id="report-to" type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} className={fieldClass} />
        </label>
        {canView && (
          <button type="submit" disabled={Boolean(busy)} className={buttonClass}>
            {busy === 'view' ? 'Loading…' : 'Show report'}
          </button>
        )}
        {canExport && (
          <>
            <button type="button" onClick={() => download('csv')} disabled={Boolean(busy)} className={secondaryClass}>
              {busy === 'csv' ? 'Preparing…' : 'Download CSV'}
            </button>
            <button type="button" onClick={() => download('pdf')} disabled={Boolean(busy)} className={secondaryClass}>
              {busy === 'pdf' ? 'Preparing…' : 'Download PDF'}
            </button>
          </>
        )}
        <p className="w-full font-sans text-xs text-charcoal/70">
          Calendar days in India Standard Time, both included; at most {FINANCE_REPORT_MAX_DAYS} days. Every view and download is recorded in the audit log.
        </p>
      </form>
      {error && (
        <p role="alert" className="font-sans text-sm text-admin-destructive">
          {error}
        </p>
      )}
      {done && (
        <p role="status" className="font-sans text-sm text-green-700">
          {done}
        </p>
      )}
      {canView && report && <ReportView report={report} />}
    </div>
  );
}

export default function FinanceReportsPage() {
  return (
    <DepartmentFrame
      title="Financial reports"
      description="Date-range summaries of donation records: payment status, successful donations by currency and scheme, and receipt delivery. Aggregate figures only; no donor details or statutory reports."
      wide
    >
      <Reports />
    </DepartmentFrame>
  );
}
