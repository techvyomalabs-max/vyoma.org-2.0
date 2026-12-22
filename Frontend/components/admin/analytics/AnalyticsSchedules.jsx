'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { apiErrorMessage } from '@/lib/departmentFormat';
import { ANALYTICS_MODULES } from '@/lib/adminAccess';
import { COMPARE_OPTIONS, EXPORT_FORMATS, FREQUENCY_OPTIONS, SCHEDULE_RANGE_OPTIONS, WEEKDAYS, scheduleFormError } from '@/lib/analyticsView';
import { StateBlock } from '@/components/admin/ui/StateBlock';

// Scheduled analytics reports (Super Admin, or Marketing with the schedules
// permission). New schedules are created disabled; nothing is sent unless
// the server has scheduled delivery enabled. Recipients are chosen from the
// administrators the server offers (active accounts with analytics access);
// no free-text email address can be entered.

const fieldClass = 'mt-1 rounded-md border border-[var(--border-subtle)] bg-white px-2 py-1.5 font-sans text-sm';
const labelClass = 'flex min-w-0 flex-col font-sans text-xs font-semibold text-charcoal/80';
const EMPTY = { name: '', module: 'reports-export', range: 'last7', compare: 'previous_period', format: 'pdf', frequency: 'weekly', dayOfWeek: 1, dayOfMonth: 1, timeOfDay: '09:00', timeZone: 'Asia/Kolkata', recipients: [], filters: {} };
const SCHEDULABLE = ANALYTICS_MODULES.filter((m) => m.key !== 'real-time');

function describe(s) {
  const when = s.frequency === 'weekly' ? `every ${WEEKDAYS[s.dayOfWeek]}` : s.frequency === 'monthly' ? `monthly on day ${s.dayOfMonth}` : 'daily';
  return `${when} at ${s.timeOfDay} (${s.timeZone})`;
}

export function AnalyticsSchedules() {
  const { apiFetch } = useAdminAuth();
  const [list, setList] = useState(null);
  const [options, setOptions] = useState(null);
  const [error, setError] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [schedules, opts] = await Promise.all([apiFetch('/admin/analytics/schedules'), apiFetch('/admin/analytics/schedules/options')]);
      setList(schedules);
      setOptions(opts);
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }, [apiFetch]);

  useEffect(() => {
    load();
  }, [load]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const toggleRecipient = (id) => setForm((f) => ({ ...f, recipients: f.recipients.includes(id) ? f.recipients.filter((r) => r !== id) : [...f.recipients, id] }));

  const create = async (e) => {
    e.preventDefault();
    const problem = scheduleFormError(form);
    setFormError(problem);
    if (problem) return;
    setBusy('create');
    try {
      await apiFetch('/admin/analytics/schedules', {
        method: 'POST',
        body: { ...form, dayOfWeek: Number(form.dayOfWeek), dayOfMonth: Number(form.dayOfMonth), filters: {} },
      });
      setForm(EMPTY);
      await load();
    } catch (err) {
      setFormError(apiErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const act = async (schedule, action) => {
    setBusy(`${schedule.id}:${action}`);
    setError(null);
    try {
      if (action === 'delete') await apiFetch(`/admin/analytics/schedules/${schedule.id}`, { method: 'DELETE', body: { version: schedule.version } });
      else await apiFetch(`/admin/analytics/schedules/${schedule.id}/${action}`, { method: 'POST', body: { version: schedule.version } });
      await load();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-labelledby="an-schedules" className="min-w-0 rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card">
      <h2 id="an-schedules" className="mb-2 font-sans text-sm font-bold text-charcoal">
        Scheduled reports
      </h2>
      <StateBlock loading={!list && !error} error={error}>
        {list && (
          <div className="flex min-w-0 flex-col gap-4">
            {!list.deliveryEnabled && (
              <p role="note" className="rounded-md border border-amber-gold/50 bg-amber-gold/10 px-3 py-2 font-sans text-sm text-charcoal">
                Scheduled delivery is switched off on the server: schedules can be prepared, but no report is sent.
              </p>
            )}
            {list.schedules.length === 0 ? (
              <p className="font-sans text-sm text-charcoal/75">No scheduled reports yet.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {list.schedules.map((s) => (
                  <li key={s.id} className="flex flex-col gap-2 rounded-md border border-[var(--border-subtle)] p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 font-sans text-sm">
                      <div className="font-semibold text-charcoal">
                        {s.name} <span className="font-normal text-charcoal/70">· {s.moduleTitle} · {s.format.toUpperCase()}</span>
                      </div>
                      <div className="text-charcoal/75">
                        {describe(s)} · {s.enabled ? 'Enabled' : 'Disabled'} · {s.recipients.length} recipient{s.recipients.length === 1 ? '' : 's'}
                        {s.lastRun?.status ? ` · last run ${s.lastRun.status}${s.lastRun.errorCode ? ` (${s.lastRun.errorCode})` : ''}` : ''}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <button type="button" disabled={Boolean(busy)} onClick={() => act(s, s.enabled ? 'disable' : 'enable')} className="rounded-lg border border-vyoma-blue/40 bg-white px-3 py-1.5 font-sans text-xs font-semibold text-vyoma-blue disabled:opacity-60">
                        {s.enabled ? 'Disable' : 'Enable'}
                      </button>
                      <button type="button" disabled={Boolean(busy)} onClick={() => act(s, 'delete')} className="rounded-lg border border-admin-destructive/40 bg-white px-3 py-1.5 font-sans text-xs font-semibold text-admin-destructive disabled:opacity-60">
                        Delete
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <form aria-label="New scheduled report" onSubmit={create} className="flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-3">
              <h3 className="font-sans text-sm font-bold text-charcoal">New scheduled report (created disabled)</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className={labelClass}>
                  Name
                  <input type="text" value={form.name} onChange={set('name')} maxLength={100} className={fieldClass} />
                </label>
                <label className={labelClass}>
                  Report
                  <select value={form.module} onChange={set('module')} className={fieldClass}>
                    {SCHEDULABLE.map((m) => (
                      <option key={m.key} value={m.key}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={labelClass}>
                  Period
                  <select value={form.range} onChange={set('range')} className={fieldClass}>
                    {SCHEDULE_RANGE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={labelClass}>
                  Compare with
                  <select value={form.compare} onChange={set('compare')} className={fieldClass}>
                    {COMPARE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={labelClass}>
                  Format
                  <select value={form.format} onChange={set('format')} className={fieldClass}>
                    {EXPORT_FORMATS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={labelClass}>
                  Frequency
                  <select value={form.frequency} onChange={set('frequency')} className={fieldClass}>
                    {FREQUENCY_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                {form.frequency === 'weekly' && (
                  <label className={labelClass}>
                    Day
                    <select value={form.dayOfWeek} onChange={set('dayOfWeek')} className={fieldClass}>
                      {WEEKDAYS.map((d, i) => (
                        <option key={d} value={i}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {form.frequency === 'monthly' && (
                  <label className={labelClass}>
                    Day of month (1 to 28)
                    <input type="number" min={1} max={28} value={form.dayOfMonth} onChange={set('dayOfMonth')} className={fieldClass} />
                  </label>
                )}
                <label className={labelClass}>
                  Time
                  <input type="time" value={form.timeOfDay} onChange={set('timeOfDay')} className={fieldClass} />
                </label>
                <label className={labelClass}>
                  Time zone
                  <input type="text" value={form.timeZone} onChange={set('timeZone')} maxLength={64} className={fieldClass} />
                </label>
              </div>
              <fieldset className="min-w-0">
                <legend className="font-sans text-xs font-semibold text-charcoal/80">Recipients (administrators with analytics access)</legend>
                {options?.recipients?.length ? (
                  <ul className="mt-1 flex flex-col gap-1">
                    {options.recipients.map((r) => (
                      <li key={r.id}>
                        <label className="inline-flex items-center gap-2 break-all font-sans text-sm text-charcoal">
                          <input type="checkbox" checked={form.recipients.includes(r.id)} onChange={() => toggleRecipient(r.id)} />
                          {r.name} ({r.email})
                        </label>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 font-sans text-sm text-charcoal/75">No administrator with analytics access is available as a recipient.</p>
                )}
              </fieldset>
              {formError && (
                <p role="alert" className="font-sans text-sm text-admin-destructive">
                  {formError}
                </p>
              )}
              <div>
                <button type="submit" disabled={Boolean(busy)} className="rounded-lg bg-vyoma-blue px-4 py-2 font-sans text-sm font-semibold text-white disabled:opacity-60">
                  {busy === 'create' ? 'Saving…' : 'Save schedule'}
                </button>
              </div>
            </form>
          </div>
        )}
      </StateBlock>
    </section>
  );
}
