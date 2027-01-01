'use client';

import { useMemo, useState } from 'react';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/forms/Modal';
import { useModal } from '@/components/layout/ModalProvider';
import { CAREERS_TEXT_DEFAULTS, labelled, resolveRoleWorkplace } from '@/lib/joinUsPageText.mjs';

// Role card: today's cards show the location only. A work mode the role sets
// itself (On-site / Hybrid / Remote) is added after it; roles without one
// (or set to "no label") keep exactly today's card.
function roleCardMode(role, text) {
  const w = resolveRoleWorkplace(role, text);
  return w.explicitMode && w.modeLabel ? ` · ${w.modeLabel}` : '';
}

// Batch 3: no native Careers-apply form exists yet (resume upload needs S3,
// still blocked), so a role with an approved `applyUrl` opens it directly;
// one without falls back to the same contact-modal flow "Send an open
// application" already uses, just with a role-specific subject instead of
// inventing a new form.
function ApplyButton({ role, label, fullWidth = false }) {
  const { openContact } = useModal();
  const cls = fullWidth ? 'w-full' : '';
  if (role.applyUrl) {
    return (
      <Button variant="solid" href={role.applyUrl} target="_blank" rel="noopener noreferrer" className={cls}>
        {label}
      </Button>
    );
  }
  return (
    <Button variant="solid" onClick={() => openContact(`Careers: ${role.title}`)} className={cls}>
      {label}
    </Button>
  );
}

// Default text (CAREERS_TEXT.noDescriptionText) shown while a role has no description.
export const ROLE_NO_DESCRIPTION_MESSAGE = CAREERS_TEXT_DEFAULTS.noDescriptionText;

// `text` = the resolved CAREERS_TEXT (lib/joinUsPageText.mjs); an empty value
// hides its element. Each role's work mode and location note come from the
// role itself, else the page defaults (resolveRoleWorkplace).
export function CareersBoard({ roles: rolesInput, text = CAREERS_TEXT_DEFAULTS }) {
  const allRoles = useMemo(() => (rolesInput || []).filter((r) => r.active !== false), [rolesInput]);
  const depts = useMemo(() => ['All', ...Array.from(new Set(allRoles.map((r) => r.dept).filter(Boolean)))], [allRoles]);
  const types = useMemo(() => ['All', ...Array.from(new Set(allRoles.map((r) => r.type).filter(Boolean)))], [allRoles]);

  const [dept, setDept] = useState('All');
  const [type, setType] = useState('All');
  const [query, setQuery] = useState('');
  const [viewRole, setViewRole] = useState(null);

  const normalizedQuery = query.trim().toLowerCase();

  const deptCounts = useMemo(() => {
    const map = { All: allRoles.length };
    for (const r of allRoles) {
      if (r.dept) map[r.dept] = (map[r.dept] || 0) + 1;
    }
    return map;
  }, [allRoles]);

  const roles = useMemo(
    () =>
      allRoles.filter((r) => {
        if (dept !== 'All' && r.dept !== dept) return false;
        if (type !== 'All' && r.type !== type) return false;
        if (!normalizedQuery) return true;
        const haystack = `${r.title || ''} ${r.dept || ''} ${r.loc || ''} ${typeof r.workMode === 'string' ? r.workMode : ''} ${r.type || ''} ${r.desc || ''}`.toLowerCase();
        return haystack.includes(normalizedQuery);
      }),
    [allRoles, dept, type, normalizedQuery],
  );
  const viewWorkplace = viewRole ? resolveRoleWorkplace(viewRole, text) : null;

  const hasFilters = dept !== 'All' || type !== 'All' || normalizedQuery.length > 0;

  return (
    <>
      <section id="open-roles" style={{ scrollMarginTop: '125px' }} className="bg-white px-4 py-7 sm:px-8 sm:py-9">
        <div className="mx-auto max-w-[1040px]">
          {/* Section Header + Search Box */}
          <div className="mb-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              {text.rolesEyebrow && (
                <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-sky-tint px-3 py-0.5 font-sans text-mini font-bold uppercase tracking-eyebrow text-teal">
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                  <span>{text.rolesEyebrow}</span>
                </div>
              )}
              <div className="flex flex-wrap items-baseline gap-3">
                {text.rolesHeading && (
                  <h2 className="m-0 font-display text-2xl font-semibold tracking-tight text-vyoma-blue-deep sm:text-h2">
                    {text.rolesHeading}
                  </h2>
                )}
                <span className="rounded-full bg-sky-mist px-2.5 py-0.5 font-sans text-xs font-bold text-vyoma-blue">
                  {roles.length} of {allRoles.length}
                </span>
              </div>
            </div>

            <div className="relative w-full sm:w-[300px]">
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-vyoma-blue/60"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Filter open roles by keyword"
                placeholder="Search title, team, or skill..."
                className="w-full rounded-xl border border-vyoma-blue/20 bg-sky-tint/40 py-2 pl-10 pr-8 font-sans text-sm text-charcoal outline-none transition-colors placeholder:text-charcoal/50 focus:border-vyoma-blue focus:bg-white"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear role filter"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded-full px-1.5 py-0.5 font-sans text-xs font-bold text-charcoal/60 hover:bg-sky-mist hover:text-vyoma-blue"
                >
                  ×
                </button>
              )}
            </div>
          </div>

          {/* Filter Strip */}
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-vyoma-blue/12 bg-sky-tint/55 p-3 sm:px-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 font-sans text-mini font-bold uppercase tracking-eyebrow text-charcoal/60">
                Team
              </span>
              {depts.map((d) => {
                const active = dept === d;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDept(d)}
                    aria-pressed={active}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 font-sans text-xs font-semibold transition-all ${
                      active
                        ? 'border-vyoma-blue bg-vyoma-blue text-white shadow-xs'
                        : 'border-vyoma-blue/15 bg-white text-vyoma-blue-deep hover:border-vyoma-blue/40 hover:bg-sky-mist/60'
                    }`}
                  >
                    <span>{d}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-mini font-bold ${
                        active ? 'bg-white/20 text-white' : 'bg-sky-tint text-vyoma-blue'
                      }`}
                    >
                      {deptCounts[d] ?? 0}
                    </span>
                  </button>
                );
              })}
            </div>

            {types.length > 2 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 font-sans text-mini font-bold uppercase tracking-eyebrow text-charcoal/60">
                  Type
                </span>
                {types.map((t) => {
                  const active = type === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setType(t)}
                      aria-pressed={active}
                      className={`cursor-pointer rounded-full border px-3 py-1 font-sans text-xs font-semibold transition-all ${
                        active
                          ? 'border-vyoma-blue bg-vyoma-blue text-white shadow-xs'
                          : 'border-vyoma-blue/15 bg-white text-charcoal/80 hover:border-vyoma-blue/40'
                      }`}
                    >
                      {t}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Roles List */}
          {roles.length === 0 ? (
            <div className="rounded-2xl border border-vyoma-blue/15 bg-sky-tint/55 px-6 py-8 text-center">
              {(allRoles.length === 0 ? text.noRolesTitle : text.noMatchTitle) && (
                <div className="font-display text-lg font-semibold text-vyoma-blue-deep">
                  {allRoles.length === 0 ? text.noRolesTitle : text.noMatchTitle}
                </div>
              )}
              {(allRoles.length === 0 ? text.noRolesText : text.noMatchText) && (
                <p className="mt-1 font-sans text-sm text-charcoal/75">
                  {allRoles.length === 0 ? text.noRolesText : text.noMatchText}
                </p>
              )}
              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setDept('All');
                    setType('All');
                    setQuery('');
                  }}
                  className="mt-3 inline-flex cursor-pointer items-center gap-1 rounded-full border border-vyoma-blue/25 bg-white px-4 py-1.5 font-sans text-xs font-semibold text-vyoma-blue hover:bg-sky-mist"
                >
                  Reset filters
                </button>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {roles.map((r, idx) => (
                <article
                  key={`${r.title}-${r.dept || ''}-${idx}`}
                  className="group relative flex flex-col justify-between gap-4 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-white p-4 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-vyoma-blue/35 hover:shadow-card sm:flex-row sm:items-center sm:px-6 sm:py-4"
                >
                  <div
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-vyoma-blue via-teal to-amber-gold opacity-80 transition-opacity group-hover:opacity-100"
                  />

                  <div className="min-w-0 pl-2">
                    <div className="mb-1.5 flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-tint px-2.5 py-0.5 font-sans text-mini font-bold uppercase tracking-eyebrow text-teal">
                        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                        <span>{r.dept}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-vyoma-blue/12 bg-white px-2.5 py-0.5 font-sans text-mini font-semibold text-vyoma-blue-deep">
                        {r.type}
                      </span>
                      <span className="inline-flex items-center gap-1 font-sans text-xs text-charcoal/70">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                          <circle cx="12" cy="10" r="3" />
                        </svg>
                        <span>
                          {r.loc}
                          {/* Only a work mode the role sets itself is added on the card; other roles look exactly as before. */}
                          {roleCardMode(r, text)}
                        </span>
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setViewRole(r)}
                      className="cursor-pointer border-0 bg-transparent p-0 text-left font-display text-lg font-semibold text-vyoma-blue-deep transition-colors group-hover:text-vyoma-blue sm:text-[19px]"
                    >
                      {r.title}
                    </button>

                    {r.desc && (
                      <p className="mt-1 line-clamp-1 max-w-[660px] font-sans text-xs leading-relaxed text-charcoal/75 sm:text-caption">
                        {r.desc}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-shrink-0 items-center gap-2.5 pl-2 sm:pl-0">
                    <Button variant="outline" size="md" onClick={() => setViewRole(r)}>
                      {text.detailsLabel}
                    </Button>
                    <ApplyButton role={r} label={text.applyLabel} />
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      <Modal open={!!viewRole} title={viewRole?.title} onClose={() => setViewRole(null)}>
        {viewRole && (
          <div>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-tint px-3 py-1 font-sans text-xs font-bold uppercase tracking-eyebrow text-teal">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                <span>{viewRole.dept}</span>
              </span>
              <span className="rounded-full border border-vyoma-blue/15 bg-sky-mist/60 px-3 py-1 font-sans text-xs font-semibold text-vyoma-blue-deep">
                {viewRole.type}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-white px-3 py-1 font-sans text-xs font-medium text-charcoal/80">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                  <circle cx="12" cy="10" r="3" />
                </svg>
                <span>
                  {viewRole.loc}
                  {viewWorkplace.modeLabel ? ` (${viewWorkplace.modeLabel})` : ''}
                </span>
              </span>
            </div>
            {viewRole.desc ? (
              <p className="mb-5 whitespace-pre-line font-sans text-[15px] leading-relaxed text-charcoal/90">{viewRole.desc}</p>
            ) : text.noDescriptionText ? (
              // Approved neutral wording (CAREERS_TEXT.noDescriptionText), shown only while a role has no description.
              <p className="mb-5 font-sans text-[15px] leading-relaxed text-charcoal/80" data-testid="role-no-description">
                {text.noDescriptionText}
              </p>
            ) : null}
            {viewWorkplace.locationNote && (
              <div className="mb-5 rounded-xl border border-[var(--border-subtle)] bg-sky-tint/60 px-4 py-3 font-sans text-xs leading-relaxed text-charcoal/80">
                {labelled(text.locationNoteLabel, viewWorkplace.locationNote)}
              </div>
            )}
            <ApplyButton role={viewRole} label={text.applyLabel} />
          </div>
        )}
      </Modal>
    </>
  );
}
