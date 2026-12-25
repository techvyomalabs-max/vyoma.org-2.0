'use client';

import { useState } from 'react';
import { Button } from '@/components/common/Button';
import { getPublicSchemeFields } from './donationSchemePublicFields.mjs';
import { resolveDonateMode } from './donationPaymentPages.mjs';
import { danamojoHref } from './danamojoProducts.mjs';
import { DONATION_LINK_CLASS } from './donationLink.mjs';
import { trackSchemeSelectClick } from '@/components/analytics/donationFunnel.mjs';

// DanaMojo mode: a card's "Donate now" opens that scheme's DanaMojo page
// directly (one click), with a "Read more" link to the scheme's own page.
// Plain <a> tags -- the widget needs a fresh page load.
const DIRECT_TO_DANAMOJO = resolveDonateMode(process.env.NEXT_PUBLIC_DONATE_MODE) === 'danamojo';

const GROUPS = [
  {
    id: 'learning',
    title: 'Education & Learners',
    subtitle: 'Sponsor free online courses, youth gurukulams, and student scholarships.',
  },
  {
    id: 'teachers',
    title: 'Teachers, Texts & Sabhas',
    subtitle: 'Sustain our Acharyas, preserve Sanskrit publications, and strengthen grassroots Sabhas.',
  },
  {
    id: 'community',
    title: 'Seva, Events & General Fund',
    subtitle: 'Support daily meals, cultural gatherings, or wherever the need is greatest.',
  },
];

const SCHEME_VISUALS = {
  'guru-dakshina': {
    group: 'teachers',
    category: 'Teacher Support',
    impact: 'Honouring our Acharyas & teachers',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    ),
  },
  'vidya-danam': {
    group: 'learning',
    category: 'Free E-Learning',
    impact: '₹1,000 = 1 student · 1 course · 1 month',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="2" y="3" width="20" height="14" rx="2" />
        <path d="M8 21h8M12 17v4" />
      </svg>
    ),
  },
  'grantha-danam': {
    group: 'teachers',
    category: 'Publications',
    impact: 'Print & preserve Sanskrit texts',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
      </svg>
    ),
  },
  'vidyarthi-nidhi': {
    group: 'learning',
    category: 'Scholarships',
    impact: 'Merit awards for Sanskrit learners',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
        <path d="M6 12v5c3 3 9 3 12 0v-5" />
      </svg>
    ),
  },
  'sabha-ujjivanam': {
    group: 'teachers',
    category: 'Grassroots Sabhas',
    impact: '₹10,000 / month supports a Sabha',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 21h18M5 21V7l7-4 7 4v14" />
        <path d="M9 21v-6h6v6" />
      </svg>
    ),
  },
  'anna-danam': {
    group: 'community',
    category: 'Seva & Meals',
    impact: 'Daily nourishment for volunteers & staff',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 21a9 9 0 0 0 9-9H3a9 9 0 0 0 9 9Z" />
        <path d="M7 8c0-1.5 1-2.5 1-4M12 8c0-1.5 1-2.5 1-4M17 8c0-1.5 1-2.5 1-4" />
      </svg>
    ),
  },
  'bala-gurukulam': {
    group: 'learning',
    category: 'Children’s Programme',
    impact: '₹2,500 / child / month',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
      </svg>
    ),
  },
  'events-and-projects': {
    group: 'community',
    category: 'Events & Outreach',
    impact: 'Parayanams, book releases & talks',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <path d="M16 2v4M8 2v4M3 10h18" />
      </svg>
    ),
  },
  'general-donation': {
    group: 'community',
    category: 'Greatest Need',
    impact: 'Flexible support across all initiatives',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 21s-7-4.35-9.33-8.28C.6 9.2 2.4 4.5 6.8 4.5c2.1 0 3.9 1.1 5.2 2.8 1.3-1.7 3.1-2.8 5.2-2.8 4.4 0 6.2 4.7 4.13 8.22C19 16.65 12 21 12 21z" />
      </svg>
    ),
  },
};

const DEFAULT_VISUAL = {
  group: 'community',
  category: 'Sanskrit Initiative',
  impact: 'Direct support for free Sanskrit learning',
  icon: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4M12 8h.01" />
    </svg>
  ),
};

function SchemeCard({ s, amount }) {
  const visual = SCHEME_VISUALS[s.slug] || DEFAULT_VISUAL;

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-white shadow-card transition-all duration-[var(--duration-normal)] ease-[var(--ease-standard)] hover:-translate-y-1 hover:border-vyoma-blue/40 hover:shadow-hover motion-reduce:transition-none motion-reduce:hover:translate-y-0">
      {s.image?.url ? (
        <div className="relative aspect-[2/1] w-full overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={s.image.url}
            alt={s.name}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-vyoma-blue-darker/75 via-vyoma-blue-darker/15 to-transparent"
          />
          <div className="absolute inset-x-4 bottom-3 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-vyoma-blue-darker/65 px-2.5 py-0.5 font-sans text-[11px] font-semibold uppercase tracking-wider text-sky-mist backdrop-blur-md">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-donation-gold" />
              {visual.category}
            </span>
          </div>
        </div>
      ) : (
        <div className="relative flex h-[74px] items-center justify-between overflow-hidden bg-gradient-to-r from-vyoma-blue-darker via-vyoma-blue-deep to-vyoma-blue px-5 text-white">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-sky-accent/20 blur-xl"
          />
          <span className="relative inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/12 px-2.5 py-0.5 font-sans text-[11px] font-semibold uppercase tracking-wider text-sky-mist backdrop-blur-sm">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-donation-gold" />
            {visual.category}
          </span>
          <div className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-white/20 bg-white/15 text-white shadow-sm backdrop-blur-md transition-transform duration-300 group-hover:scale-105">
            {visual.icon}
          </div>
        </div>
      )}

      <div className="flex flex-1 flex-col p-5">
        <h3 className="font-display text-xl font-semibold tracking-tight text-vyoma-blue-deep">{s.name}</h3>
        <div className="mt-2.5 mb-3 inline-flex w-fit items-center gap-1.5 rounded-lg border border-vyoma-blue/15 bg-sky-tint px-2.5 py-1 font-sans text-xs font-semibold text-vyoma-blue-deep">
          <span aria-hidden="true" className="text-amber-gold">✦</span>
          <span>{visual.impact}</span>
        </div>
        <p className="mb-5 flex-1 font-sans text-[14.5px] leading-relaxed text-charcoal/85">{s.body}</p>
        {/* UI-10A: uses shared Button variant="donation" with DON-06 amount propagation.
            DanaMojo mode: "Donate now" opens the scheme's DanaMojo page directly
            (plain <a>, the widget needs a fresh page load), plus a "Read more" link. */}
        <div className="grid" onClickCapture={(e) => trackSchemeSelectClick(e, s.slug, DIRECT_TO_DANAMOJO ? danamojoHref(s.slug) : `/donate/${s.slug}`)}>
          {DIRECT_TO_DANAMOJO ? (
            <>
              <a href={danamojoHref(s.slug)} className={DONATION_LINK_CLASS}>
                Donate now
              </a>
              <a href={`/donate/${s.slug}`} className="mt-2.5 text-center font-sans text-sm text-vyoma-blue underline">
                Read more about {s.name}
              </a>
            </>
          ) : (
            <Button variant="donation" href={amount ? `/donate/${s.slug}?amount=${amount}` : `/donate/${s.slug}`}>
              Donate now
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}

// DON-06: `amount` (optional, from the donate page's own `?amount=` query
// param) is appended to each scheme link so the amount a donor already
// picked on this page is carried into the scheme page instead of being
// silently lost on navigation.
export function SchemesGrid({ schemes, amount = null }) {
  const [activeGroup, setActiveGroup] = useState('all');
  const publicSchemes = schemes.map(getPublicSchemeFields);

  const grouped = GROUPS.map((g) => ({
    ...g,
    items: publicSchemes.filter((s) => (SCHEME_VISUALS[s.slug]?.group || 'community') === g.id),
  })).filter((g) => g.items.length > 0);

  const visibleGroups = activeGroup === 'all' ? grouped : grouped.filter((g) => g.id === activeGroup);

  return (
    <section id="schemes" className="bg-sky-mist px-8 py-12">
      <div className="mx-auto max-w-[1200px] max-sm:-mx-4">
        <div className="mx-auto mb-8 max-w-[680px] text-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-vyoma-blue/15 bg-white/85 px-3.5 py-1 font-sans text-xs font-bold uppercase tracking-eyebrow text-teal shadow-sm backdrop-blur-sm">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
            <span>Ways to Contribute</span>
          </div>
          <h2 className="font-display text-3xl font-semibold tracking-tight text-vyoma-blue-deep sm:text-h2">
            Choose a scheme
          </h2>
          <p className="mt-2.5 font-sans text-base leading-relaxed text-charcoal/80">
            Select the cause closest to your heart — every rupee directly funds teachers, free courses, publications, or
            rural Sanskrit outreach.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2 font-sans text-xs font-medium text-vyoma-blue-deep/85">
            <span className="rounded-full border border-vyoma-blue/15 bg-white/80 px-3 py-1 shadow-xs">80G Tax Exempt</span>
            <span className="rounded-full border border-vyoma-blue/15 bg-white/80 px-3 py-1 shadow-xs">FCRA Registered</span>
            <span className="rounded-full border border-vyoma-blue/15 bg-white/80 px-3 py-1 shadow-xs">Official Receipt Issued</span>
          </div>
        </div>

        <div className="mb-8 flex flex-wrap items-center justify-center gap-2 sm:mb-9" role="tablist" aria-label="Filter donation causes">
          <button
            type="button"
            role="tab"
            aria-selected={activeGroup === 'all'}
            onClick={() => setActiveGroup('all')}
            className={`cursor-pointer rounded-full px-3.5 py-2 font-sans text-xs font-semibold transition-all duration-[var(--duration-fast)] sm:px-4 sm:text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue ${
              activeGroup === 'all'
                ? 'bg-vyoma-blue-deep text-white shadow-sm'
                : 'border border-vyoma-blue/15 bg-white/85 text-vyoma-blue-deep hover:border-vyoma-blue/40 hover:bg-white'
            }`}
          >
            All Causes ({publicSchemes.length})
          </button>
          {grouped.map((g) => (
            <button
              key={g.id}
              type="button"
              role="tab"
              aria-selected={activeGroup === g.id}
              onClick={() => setActiveGroup(g.id)}
              className={`cursor-pointer rounded-full px-3.5 py-2 font-sans text-xs font-semibold transition-all duration-[var(--duration-fast)] sm:px-4 sm:text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue ${
                activeGroup === g.id
                  ? 'bg-vyoma-blue-deep text-white shadow-sm'
                  : 'border border-vyoma-blue/15 bg-white/85 text-vyoma-blue-deep hover:border-vyoma-blue/40 hover:bg-white'
              }`}
            >
              {g.title} ({g.items.length})
            </button>
          ))}
        </div>

        <div className="space-y-10">
          {visibleGroups.map((group) => (
            <div key={group.id}>
              <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2 border-b border-vyoma-blue/15 pb-3">
                <div>
                  <h3 className="font-display text-xl font-semibold tracking-tight text-vyoma-blue-deep sm:text-2xl">
                    {group.title}
                  </h3>
                  <p className="mt-0.5 font-sans text-sm text-charcoal/75">{group.subtitle}</p>
                </div>
                <span className="rounded-full bg-white/85 px-2.5 py-0.5 font-sans text-xs font-semibold text-vyoma-blue-deep/80">
                  {group.items.length} {group.items.length === 1 ? 'scheme' : 'schemes'}
                </span>
              </div>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {group.items.map((s) => (
                  <SchemeCard key={s.slug} s={s} amount={amount} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
