'use client';

import { useState } from 'react';
import { IssueRow } from './IssueRow';

// Client-side year filter for "Browse the Archive" on /media/newsletter.
// When "All" is active, a "Special Issues" group is also shown below the
// year groups.
export function NewsletterArchiveClient({ archive = [], special = [] }) {
  const years = ['All', ...archive.map((g) => g.year)];
  const [active, setActive] = useState('All');
  const groups = active === 'All' ? archive : archive.filter((g) => g.year === active);
  const regularTotal = archive.reduce((sum, g) => sum + (g.issues?.length || 0), 0);
  const visibleCount =
    groups.reduce((sum, g) => sum + (g.issues?.length || 0), 0) + (active === 'All' ? special.length : 0);

  return (
    <div>
      <div className="mb-8 flex flex-col gap-4 rounded-2xl border border-vyoma-blue/15 bg-white p-4 shadow-[0_8px_24px_-12px_rgba(0,51,136,0.12)] sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-tint px-3 py-1 font-sans text-xs font-bold text-vyoma-blue-deep">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-vyoma-blue" />
            <span>{visibleCount} Editions Shown</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-tint px-3 py-1 font-sans text-xs font-semibold text-teal">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
            <span>{regularTotal} Annual &amp; {special.length} Special</span>
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {years.map((y) => (
            <button
              key={y}
              type="button"
              aria-pressed={active === y}
              onClick={() => setActive(y)}
              className={`cursor-pointer rounded-pill px-3.5 py-1.5 font-sans text-xs font-semibold transition-all duration-[var(--duration-fast)] ease-[var(--ease-standard)] ${
                active === y
                  ? 'bg-vyoma-blue text-white shadow-sm'
                  : 'border border-vyoma-blue/15 bg-sky-tint/70 text-vyoma-blue-deep hover:border-vyoma-blue/40 hover:bg-sky-mist'
              }`}
            >
              {y === 'All' ? 'All Years' : y}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-9">
        {groups.map((g) => (
          <div key={g.year}>
            <div className="mb-4 flex items-center gap-3">
              <span className="inline-flex items-center rounded-pill bg-vyoma-blue-deep px-3.5 py-1 font-display text-sm font-semibold text-white shadow-sm tabular-nums">
                {g.year}
              </span>
              <div aria-hidden="true" className="h-px flex-1 bg-vyoma-blue/15" />
              <span className="font-sans text-xs font-semibold text-charcoal/65">
                {g.issues.length} {g.issues.length === 1 ? 'issue' : 'issues'}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {g.issues.map((issue) => (
                <IssueRow key={issue.label} label={issue.label} title={issue.title} url={issue.url} cover={issue.cover} />
              ))}
            </div>
          </div>
        ))}

        {active === 'All' && special.length > 0 && (
          <div>
            <div className="mb-4 flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5 rounded-pill bg-amber-gold px-3.5 py-1 font-display text-sm font-semibold text-donation-ink shadow-sm">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-vyoma-blue-deep" />
                <span>Special Issues</span>
              </span>
              <div aria-hidden="true" className="h-px flex-1 bg-amber-gold/40" />
              <span className="font-sans text-xs font-semibold text-charcoal/65">
                {special.length} {special.length === 1 ? 'edition' : 'editions'}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {special.map((issue) => (
                <IssueRow key={issue.label} label={issue.label} title={issue.title} url={issue.url} special />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
