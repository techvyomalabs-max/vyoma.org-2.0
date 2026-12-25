'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { apiErrorMessage } from '@/lib/departmentFormat';
import { ANALYTICS_MODULES } from '@/lib/adminAccess';
import {
  COMPARE_OPTIONS, EXPORT_FORMATS, FILTER_FIELDS, FREQUENCY_OPTIONS, SCHEDULE_RANGE_OPTIONS, WEEKDAYS, EMPTY_SCHEDULE, DEFAULT_MAX_RECIPIENTS,
  RUN_STATUS_LABEL, scheduleFormError, scheduleRequestBody, scheduleToForm, schedulePatch, describeSchedule, formatDateTime, analyticsErrorMessage,
} from '@/lib/analyticsView';
import { StateBlock } from '@/components/admin/ui/StateBlock';

// Scheduled analytics reports (Super Admin, or Marketing with the schedules
// permission). New schedules are created disabled; nothing is sent unless
// the server has scheduled delivery enabled. Recipients are chosen from the
// administrators the server offers (active accounts with analytics access);
// no free-text email address can be entered. Every change carries the
// schedule's version, so a concurrent change is refused, never overwritten.

const fieldClass = 'mt-1 rounded-md border border-[var(--border-subtle)] bg-white px-2 py-1.5 font-sans text-sm';
const labelClass = 'flex min-w-0 flex-col font-sans text-xs font-semibold text-charcoal/80';
// No background here: each button sets its own, so a filled (destructive)
// button never competes with a white background utility.
const smallButton = 'rounded-lg border px-3 py-1.5 font-sans text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-vyoma-blue disabled:opacity-60';
const errorText = (err) => analyticsErrorMessage(err) || apiErrorMessage(err);

function RunHistory({ runs, timeZone }) {
  if (!runs) return <p className="font-sans text-xs text-charcoal/70">Loading run history…</p>;
  if (!runs.length) return <p className="font-sans text-xs text-charcoal/70">This schedule has not run yet.</p>;
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Run history (scrollable table)">
      <table className="w-full min-w-[420px] border-collapse font-sans text-xs">
        <caption className="sr-only">Last 20 runs</caption>
        <thead className="bg-sky-mist/40">
          <tr>
            <th scope="col" className="px-2 py-1.5 text-left font-semibold">Started</th>
            <th scope="col" className="px-2 py-1.5 text-left font-semibold">Result</th>
            <th scope="col" className="px-2 py-1.5 text-left font-semibold">Format</th>
            <th scope="col" className="px-2 py-1.5 text-left font-semibold">Recipients</th>
            <th scope="col" className="px-2 py-1.5 text-left font-semibold">Error code</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => (
            <tr key={r.id} className="border-t border-[var(--border-subtle)]">
              <td className="px-2 py-1.5">{formatDateTime(r.startedAt, timeZone)}</td>
              <td className="px-2 py-1.5">{RUN_STATUS_LABEL[r.status] || r.status}</td>
              <td className="px-2 py-1.5">{r.format ? r.format.toUpperCase() : '—'}</td>
              <td className="px-2 py-1.5 tabular-nums">{typeof r.recipientCount === 'number' ? r.recipientCount : '—'}</td>
              <td className="px-2 py-1.5">{r.errorCode || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AnalyticsSchedules({ modules = [] }) {
  const { apiFetch } = useAdminAuth();
  const [list, setList] = useState(null);
  const [options, setOptions] = useState(null);
  const [optionsError, setOptionsError] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [form, setForm] = useState(EMPTY_SCHEDULE);
  const [editing, setEditing] = useState(null);
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [runs, setRuns] = useState({});
  const [openRuns, setOpenRuns] = useState(null);
  const mounted = useRef(true);
  const formHeading = useRef(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Modules the server reports as implemented (real time cannot be scheduled).
  const serverModules = new Map(modules.map((m) => [m.key, m]));
  const schedulable = ANALYTICS_MODULES.filter((m) => m.key !== 'real-time' && (!modules.length || serverModules.get(m.key)?.implemented));
  const allowedFilters = (moduleKey) => serverModules.get(moduleKey)?.filters?.filter((f) => FILTER_FIELDS[f]) || [];
  const maxRecipients = options?.maxRecipients || DEFAULT_MAX_RECIPIENTS;
  const rangeOptions = options?.ranges ? SCHEDULE_RANGE_OPTIONS.filter((o) => options.ranges.includes(o.value)) : SCHEDULE_RANGE_OPTIONS;

  const load = useCallback(async () => {
    try {
      const schedules = await apiFetch('/admin/analytics/schedules');
      if (!mounted.current) return;
      setList(schedules);
      setError(null);
    } catch (err) {
      if (mounted.current) setError(errorText(err));
    }
  }, [apiFetch]);

  const loadOptions = useCallback(async () => {
    try {
      const opts = await apiFetch('/admin/analytics/schedules/options');
      if (!mounted.current) return;
      setOptions(opts);
      setOptionsError(null);
    } catch (err) {
      if (mounted.current) setOptionsError(errorText(err));
    }
  }, [apiFetch]);

  useEffect(() => {
    load();
    loadOptions();
  }, [load, loadOptions]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const setModule = (e) => {
    const next = e.target.value;
    const allowed = allowedFilters(next);
    setForm((f) => ({ ...f, module: next, filters: Object.fromEntries(Object.entries(f.filters || {}).filter(([k]) => allowed.includes(k))) }));
  };
  const setFilter = (key) => (e) => setForm((f) => ({ ...f, filters: { ...f.filters, [key]: e.target.value } }));
  const toggleRecipient = (id) => setForm((f) => ({ ...f, recipients: f.recipients.includes(id) ? f.recipients.filter((r) => r !== id) : [...f.recipients, id] }));

  const resetForm = () => {
    setForm(EMPTY_SCHEDULE);
    setEditing(null);
    setFormError(null);
  };

  const startEdit = (schedule) => {
    setEditing(schedule.id);
    setForm(scheduleToForm(schedule));
    setFormError(null);
    setNotice(null);
    formHeading.current?.focus();
  };

  const save = async (e) => {
    e.preventDefault();
    setNotice(null);
    const problem = scheduleFormError(form, { maxRecipients, allowedFilters: modules.length ? allowedFilters(form.module) : null });
    setFormError(problem);
    if (problem) return;
    const body = scheduleRequestBody(form, modules.length ? allowedFilters(form.module) : null);
    const original = editing ? list?.schedules.find((s) => s.id === editing) : null;
    if (editing && !original) {
      setFormError('This schedule no longer exists. It may have been deleted by someone else.');
      return;
    }
    const changes = original ? schedulePatch(original, body) : null;
    if (original && !Object.keys(changes).length) {
      setFormError('Nothing has changed.');
      return;
    }
    setBusy('save');
    try {
      if (original) {
        await apiFetch(`/admin/analytics/schedules/${original.id}`, { method: 'PATCH', body: { ...changes, version: original.version } });
        setNotice(`Saved changes to “${body.name}”.`);
      } else {
        await apiFetch('/admin/analytics/schedules', { method: 'POST', body });
        setNotice(`Created “${body.name}” (disabled). Enable it when it is ready.`);
      }
      resetForm();
      await load();
    } catch (err) {
      setFormError(errorText(err));
      // A concurrent change: load the latest version; the edits stay on screen.
      if (err?.code === 'SCHEDULE_CONFLICT' || err?.status === 404) await load();
    } finally {
      if (mounted.current) setBusy(null);
    }
  };

  const act = async (schedule, action) => {
    setBusy(`${schedule.id}:${action}`);
    setError(null);
    setNotice(null);
    try {
      if (action === 'delete') await apiFetch(`/admin/analytics/schedules/${schedule.id}`, { method: 'DELETE', body: { version: schedule.version } });
      else await apiFetch(`/admin/analytics/schedules/${schedule.id}/${action}`, { method: 'POST', body: { version: schedule.version } });
      setConfirmDelete(null);
      if (action === 'delete' && editing === schedule.id) resetForm();
      setNotice(action === 'delete' ? `Deleted “${schedule.name}”.` : action === 'enable' ? `Enabled “${schedule.name}”.` : `Disabled “${schedule.name}”.`);
      await load();
    } catch (err) {
      setError(errorText(err));
      if (err?.code === 'SCHEDULE_CONFLICT' || err?.status === 404) await load();
    } finally {
      if (mounted.current) setBusy(null);
    }
  };

  const toggleRuns = async (schedule) => {
    if (openRuns === schedule.id) {
      setOpenRuns(null);
      return;
    }
    setOpenRuns(schedule.id);
    setRuns((r) => ({ ...r, [schedule.id]: null }));
    try {
      const result = await apiFetch(`/admin/analytics/schedules/${schedule.id}/runs`);
      if (mounted.current) setRuns((r) => ({ ...r, [schedule.id]: result }));
    } catch (err) {
      if (mounted.current) {
        setOpenRuns(null);
        setError(`Run history could not be loaded. ${errorText(err)}`);
      }
    }
  };

  // Recipients already on the schedule but no longer offered by the server
  // (for example, access removed) are listed so they can be removed.
  const offered = options?.recipients || [];
  const offeredIds = new Set(offered.map((r) => r.id));
  const editingSchedule = editing ? list?.schedules.find((s) => s.id === editing) : null;
  const stale = (editingSchedule?.recipients || []).filter((r) => form.recipients.includes(r.id) && !offeredIds.has(r.id));
  const atLimit = form.recipients.length >= maxRecipients;
  const moduleFilters = allowedFilters(form.module);

  return (
    <section aria-labelledby="an-schedules" className="min-w-0 rounded-md border border-[var(--border-subtle)] bg-white p-4 shadow-card">
      <h2 id="an-schedules" className="mb-2 font-sans text-sm font-bold text-charcoal">
        Scheduled reports
      </h2>
      <StateBlock loading={!list && !error} error={!list ? error : null}>
        {list && (
          <div className="flex min-w-0 flex-col gap-4">
            {!list.deliveryEnabled && (
              <p role="note" className="rounded-md border border-amber-gold/50 bg-amber-gold/10 px-3 py-2 font-sans text-sm text-charcoal">
                Scheduled delivery is switched off on the server: schedules can be prepared and enabled, but no report is generated or sent.
              </p>
            )}
            {error && (
              <p role="alert" className="font-sans text-sm text-admin-destructive">
                {error}
              </p>
            )}
            {notice && (
              <p role="status" className="font-sans text-sm text-charcoal/80">
                {notice}
              </p>
            )}
            {list.schedules.length === 0 ? (
              <p className="font-sans text-sm text-charcoal/75">No scheduled reports yet.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {list.schedules.map((s) => (
                  <li key={s.id} className="flex flex-col gap-2 rounded-md border border-[var(--border-subtle)] p-3">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 font-sans text-sm">
                        <div className="font-semibold text-charcoal">
                          {s.name} <span className="font-normal text-charcoal/70">· {s.moduleTitle} · {s.format.toUpperCase()}</span>
                          <span className={`ml-2 rounded-pill px-2 py-0.5 text-[11px] font-semibold ${s.enabled ? 'bg-green-100 text-green-800' : 'bg-charcoal/10 text-charcoal/80'}`}>{s.enabled ? 'Enabled' : 'Disabled'}</span>
                        </div>
                        <div className="text-charcoal/75">
                          {describeSchedule(s)} · {SCHEDULE_RANGE_OPTIONS.find((o) => o.value === s.range)?.label || s.range}
                          {s.compare && s.compare !== 'none' ? ` vs ${COMPARE_OPTIONS.find((o) => o.value === s.compare)?.label.toLowerCase() || s.compare}` : ''}
                        </div>
                        <div className="break-words text-charcoal/75">
                          Recipients: {s.recipients.length ? s.recipients.map((r) => r.name || r.email || 'unknown account').join(', ') : 'none'}
                        </div>
                        {Object.keys(s.filters || {}).length > 0 && (
                          <div className="text-charcoal/75">Filters: {Object.entries(s.filters).map(([k, v]) => `${FILTER_FIELDS[k]?.label || k} ${v}`).join(', ')}</div>
                        )}
                        <div className="text-charcoal/70">
                          {s.enabled && s.nextRunAt ? `Next run ${formatDateTime(s.nextRunAt, s.timeZone)}${list.deliveryEnabled ? '' : ' (not sent while delivery is switched off)'}` : 'Not scheduled to run'}
                          {s.lastRun?.status ? ` · last run ${RUN_STATUS_LABEL[s.lastRun.status] || s.lastRun.status}${s.lastRun.errorCode ? ` (${s.lastRun.errorCode})` : ''}` : ''}
                          {s.consecutiveFailures > 0 ? ` · ${s.consecutiveFailures} consecutive failure${s.consecutiveFailures === 1 ? '' : 's'}` : ''}
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-wrap gap-2">
                        <button type="button" disabled={Boolean(busy)} onClick={() => startEdit(s)} className={`${smallButton} border-vyoma-blue/40 bg-white text-vyoma-blue hover:bg-sky-mist/60`}>
                          Edit<span className="sr-only"> {s.name}</span>
                        </button>
                        <button type="button" disabled={Boolean(busy)} onClick={() => act(s, s.enabled ? 'disable' : 'enable')} className={`${smallButton} border-vyoma-blue/40 bg-white text-vyoma-blue hover:bg-sky-mist/60`}>
                          {busy === `${s.id}:enable` || busy === `${s.id}:disable` ? 'Saving…' : s.enabled ? 'Disable' : 'Enable'}
                          <span className="sr-only"> {s.name}</span>
                        </button>
                        <button type="button" aria-expanded={openRuns === s.id} onClick={() => toggleRuns(s)} className={`${smallButton} border-vyoma-blue/40 bg-white text-vyoma-blue hover:bg-sky-mist/60`}>
                          {openRuns === s.id ? 'Hide runs' : 'Run history'}
                          <span className="sr-only"> for {s.name}</span>
                        </button>
                        {confirmDelete === s.id ? (
                          <>
                            <button type="button" disabled={Boolean(busy)} onClick={() => act(s, 'delete')} className={`${smallButton} border-admin-destructive bg-admin-destructive text-white hover:border-admin-destructive-hover hover:bg-admin-destructive-hover focus-visible:outline-offset-2 focus-visible:outline-admin-destructive disabled:cursor-not-allowed`}>
                              {busy === `${s.id}:delete` ? 'Deleting…' : 'Confirm delete'}
                            </button>
                            <button type="button" disabled={Boolean(busy)} onClick={() => setConfirmDelete(null)} className={`${smallButton} border-[var(--border-subtle)] bg-white text-charcoal hover:bg-sky-mist/60`}>
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button type="button" disabled={Boolean(busy)} onClick={() => setConfirmDelete(s.id)} className={`${smallButton} border-admin-destructive/40 bg-white text-admin-destructive hover:bg-red-50`}>
                            Delete<span className="sr-only"> {s.name}</span>
                          </button>
                        )}
                      </div>
                    </div>
                    {openRuns === s.id && <RunHistory runs={runs[s.id]} timeZone={s.timeZone} />}
                  </li>
                ))}
              </ul>
            )}

            <form aria-labelledby="an-schedule-form" noValidate onSubmit={save} className="flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-3">
              <h3 id="an-schedule-form" ref={formHeading} tabIndex={-1} className="font-sans text-sm font-bold text-charcoal">
                {editing ? `Edit scheduled report${editingSchedule ? `: ${editingSchedule.name}` : ''}` : 'New scheduled report (created disabled)'}
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className={labelClass}>
                  Name
                  <input type="text" value={form.name} onChange={set('name')} maxLength={100} required className={fieldClass} />
                </label>
                <label className={labelClass}>
                  Report
                  <select value={form.module} onChange={setModule} className={fieldClass}>
                    {schedulable.map((m) => (
                      <option key={m.key} value={m.key}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={labelClass}>
                  Period
                  <select value={form.range} onChange={set('range')} className={fieldClass}>
                    {rangeOptions.map((o) => (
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
                  Time zone (IANA name)
                  <input type="text" value={form.timeZone} onChange={set('timeZone')} maxLength={64} placeholder="Asia/Kolkata" className={fieldClass} />
                </label>
              </div>
              {moduleFilters.length > 0 && (
                <fieldset className="min-w-0">
                  <legend className="font-sans text-xs font-semibold text-charcoal/80">Report filters (optional)</legend>
                  <div className="mt-1 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {moduleFilters.map((name) => {
                      const field = FILTER_FIELDS[name];
                      return (
                        <label key={name} className={labelClass}>
                          {field.label}
                          {field.type === 'select' ? (
                            <select value={form.filters[name] || ''} onChange={setFilter(name)} className={fieldClass}>
                              <option value="">{name === 'focus' ? 'Traffic (default)' : 'All'}</option>
                              {field.options.map(([v, l]) => (
                                <option key={v} value={v}>
                                  {l}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input type="text" value={form.filters[name] || ''} onChange={setFilter(name)} placeholder={field.placeholder} maxLength={200} className={fieldClass} />
                          )}
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              )}
              <fieldset className="min-w-0">
                <legend className="font-sans text-xs font-semibold text-charcoal/80">
                  Recipients (administrators with analytics access; at most {maxRecipients}, {form.recipients.length} chosen)
                </legend>
                {optionsError && (
                  <p role="alert" className="mt-1 font-sans text-sm text-admin-destructive">
                    {optionsError}
                  </p>
                )}
                {offered.length || stale.length ? (
                  <ul className="mt-1 flex flex-col gap-1">
                    {offered.map((r) => (
                      <li key={r.id}>
                        <label className="inline-flex items-center gap-2 break-all font-sans text-sm text-charcoal">
                          <input type="checkbox" checked={form.recipients.includes(r.id)} disabled={atLimit && !form.recipients.includes(r.id)} onChange={() => toggleRecipient(r.id)} />
                          {r.name} ({r.email})
                        </label>
                      </li>
                    ))}
                    {stale.map((r) => (
                      <li key={r.id}>
                        <label className="inline-flex items-center gap-2 break-all font-sans text-sm text-admin-destructive">
                          <input type="checkbox" checked onChange={() => toggleRecipient(r.id)} />
                          {r.name || r.email || 'Unknown account'} — no longer eligible; remove before saving
                        </label>
                      </li>
                    ))}
                  </ul>
                ) : (
                  !optionsError && <p className="mt-1 font-sans text-sm text-charcoal/75">{options ? 'No administrator with analytics access is available as a recipient.' : 'Loading recipients…'}</p>
                )}
              </fieldset>
              {formError && (
                <p role="alert" className="font-sans text-sm text-admin-destructive">
                  {formError}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={Boolean(busy)} className="rounded-lg bg-vyoma-blue px-4 py-2 font-sans text-sm font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue disabled:opacity-60">
                  {busy === 'save' ? 'Saving…' : editing ? 'Save changes' : 'Save schedule'}
                </button>
                {editing && (
                  <button type="button" disabled={Boolean(busy)} onClick={resetForm} className={`${smallButton} border-[var(--border-subtle)] bg-white text-sm text-charcoal hover:bg-sky-mist/60`}>
                    Cancel editing
                  </button>
                )}
              </div>
            </form>
          </div>
        )}
      </StateBlock>
    </section>
  );
}
