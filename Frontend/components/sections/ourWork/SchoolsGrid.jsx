function resolveSchoolKey(school = {}) {
  const tag = String(school.tag || '').trim().toUpperCase();
  if (['SOL', 'SOAE', 'SOS', 'SIKS', 'SOFT', 'SOT', 'SOIL'].includes(tag)) return tag;
  const name = String(school.name || '').toLowerCase();
  if (/linguistic|phonetic/.test(name)) return 'SOL';
  if (/anoupacharika|informal|distance/.test(name)) return 'SOAE';
  if (/shastra|wisdom/.test(name)) return 'SOS';
  if (/knowledge system|iks/.test(name)) return 'SIKS';
  if (/foundational|tradition|value|gurukul/.test(name)) return 'SOFT';
  if (/technolog|applied|ai/.test(name)) return 'SOT';
  if (/inclusive/.test(name)) return 'SOIL';
  return 'DEFAULT';
}

function SchoolIcon({ school }) {
  const key = resolveSchoolKey(school);
  const props = {
    width: 22,
    height: 22,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': 'true',
  };

  switch (key) {
    case 'SOL':
      // Speech & linguistics acoustic waves inside a dialogue frame
      return (
        <svg {...props}>
          <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1.1-4.6A8 8 0 1 1 21 12Z" />
          <path d="M9 10v4" />
          <path d="M12 8v8" />
          <path d="M15 10v4" />
        </svg>
      );
    case 'SOAE':
      // Informal Sabha community circle of learners
      return (
        <svg {...props}>
          <circle cx="12" cy="7" r="2.5" />
          <circle cx="6.5" cy="10.5" r="2" />
          <circle cx="17.5" cy="10.5" r="2" />
          <path d="M7.5 20a4.5 4.5 0 0 1 9 0" />
          <path d="M2.5 19.5a3.8 3.8 0 0 1 4.5-3.3" />
          <path d="M21.5 19.5a3.8 3.8 0 0 0-4.5-3.3" />
        </svg>
      );
    case 'SOS':
      // Open classical Shastra grantha / scripture
      return (
        <svg {...props}>
          <path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H11v17H4.5A2.5 2.5 0 0 0 2 22V5.5Z" />
          <path d="M22 5.5A2.5 2.5 0 0 0 19.5 3H13v17h6.5a2.5 2.5 0 0 1 2.5 2.5v-17Z" />
          <path d="M5.5 7.5h3" />
          <path d="M5.5 11h3" />
          <path d="M15.5 7.5h3" />
          <path d="M15.5 11h3" />
        </svg>
      );
    case 'SIKS':
      // Lotus & compass emblem of Bharatiya Jnana / Indian Knowledge Systems
      return (
        <svg {...props}>
          <path d="M12 3c2 2.5 3 4.8 3 7.2A3 3 0 0 1 9 10.2C9 7.8 10 5.5 12 3Z" />
          <path d="M12 13.5c-2.6 0-5.4-1.7-7-4.5-.7 2.8.3 5.7 3 7.3" />
          <path d="M12 13.5c2.6 0 5.4-1.7 7-4.5.7 2.8-.3 5.7-3 7.3" />
          <path d="M5 19.5h14" />
          <path d="M8 22h8" />
        </svg>
      );
    case 'SOFT':
      // Traditional Dipa lamp representing Bala-Gurukulam & foundational samskaras
      return (
        <svg {...props}>
          <path d="M12 3c1.6 1.8 2.4 3.3 2.4 4.6a2.4 2.4 0 1 1-4.8 0C9.6 6.3 10.4 4.8 12 3Z" />
          <path d="M4 13.5h16a6.5 6.5 0 0 1-6.5 6.5h-3A6.5 6.5 0 0 1 4 13.5Z" />
          <path d="M8 21h8" />
        </svg>
      );
    case 'SOT':
      // Technology microchip & connected computational nodes
      return (
        <svg {...props}>
          <rect x="7" y="7" width="10" height="10" rx="2" />
          <path d="M10.5 10.5 9 12l1.5 1.5" />
          <path d="m13.5 10.5 1.5 1.5-1.5 1.5" />
          <path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4" />
        </svg>
      );
    case 'SOIL':
      // Inclusive globe embraced by welcoming hands / accessibility arcs
      return (
        <svg {...props}>
          <circle cx="12" cy="11" r="6" />
          <path d="M6 11h12" />
          <path d="M12 5a9 9 0 0 1 0 12" />
          <path d="M12 5a9 9 0 0 0 0 12" />
          <path d="M4.5 19.5c2 1.4 4.7 2 7.5 2s5.5-.6 7.5-2" />
        </svg>
      );
    default:
      return (
        <svg {...props}>
          <path d="M12 3 2 8l10 5 10-5-10-5Z" />
          <path d="M6 10.5v5.5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5.5" />
        </svg>
      );
  }
}

export function SchoolsGrid({ schools = [] }) {
  const active = (Array.isArray(schools) ? schools : []).filter((s) => s?.active !== false);
  return (
    <section className="bg-white px-4 py-10 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-[1160px]">
        <div className="mx-auto mb-8 max-w-[720px] overflow-hidden rounded-2xl border border-vyoma-blue/15 bg-gradient-to-br from-sky-tint via-white to-sky-mist/80 shadow-card">
          <div aria-hidden="true" className="h-1 w-full bg-gradient-to-r from-vyoma-blue via-teal to-amber-gold" />
          <div className="px-5 py-5 text-center sm:px-8 sm:py-6">
            <div className="mx-auto mb-3 inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-vyoma-blue/15 bg-white text-vyoma-blue shadow-xs">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 3 2 8l10 5 10-5-10-5Z" />
                <path d="M6 10.5v5.5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5.5" />
                <path d="M22 10v5" />
              </svg>
            </div>
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-white px-3.5 py-1 font-sans text-mini font-bold uppercase tracking-eyebrow text-teal shadow-2xs">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                <span>Our Work · 7 Schools of Vyoma</span>
              </span>
            </div>
            <h2 className="mt-3 font-display text-2xl font-bold tracking-tight text-vyoma-blue-deep sm:text-3xl">
              व्योम-वाग्विज्ञान-विद्यापीठम्
            </h2>
            <p className="mx-auto mt-2 max-w-[700px] font-sans text-sm leading-relaxed text-charcoal/80 sm:text-[15px]">
              Vyoma’s approved Samskrita name and seven academic &amp; seva schools advancing linguistics, informal education, śāstras, IKS, foundational traditions, technology, and inclusive learning.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {active.map((s, idx) => (
            <div
              key={s.name}
              className="group flex h-full flex-col overflow-hidden rounded-2xl border border-vyoma-blue/12 bg-white shadow-[0_6px_22px_-8px_rgba(15,47,87,0.14)] transition-all duration-300 hover:-translate-y-1 hover:border-vyoma-blue/35 hover:shadow-hover"
            >
              <div
                aria-hidden="true"
                className="h-1 w-full bg-gradient-to-r from-vyoma-blue via-teal to-amber-gold opacity-80 transition-opacity group-hover:opacity-100"
              />
              <div className="flex flex-1 flex-col p-6">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-vyoma-blue/15 bg-gradient-to-br from-sky-tint via-white to-amber-gold/15 text-vyoma-blue shadow-xs transition-all duration-300 group-hover:scale-105 group-hover:border-vyoma-blue/35 group-hover:bg-vyoma-blue group-hover:text-white">
                      <SchoolIcon school={s} />
                    </span>
                    {s.tag && (
                      <span className="inline-flex items-center rounded-full border border-vyoma-blue/15 bg-sky-tint px-3 py-0.5 font-sans text-mini font-bold uppercase tracking-eyebrow text-teal">
                        {s.tag}
                      </span>
                    )}
                  </div>
                  <span className="rounded-full border border-vyoma-blue/12 bg-sky-mist px-2.5 py-0.5 font-sans text-xs font-bold tabular-nums text-vyoma-blue">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                </div>

                {s.sanskritName && (
                  <div className="mb-1.5 font-display text-lg font-semibold text-vyoma-blue">
                    {s.sanskritName}
                  </div>
                )}

                <h3 className="mb-2.5 font-display text-xl font-semibold leading-snug text-vyoma-blue-deep group-hover:text-vyoma-blue">
                  {s.name}
                </h3>
                <p className="m-0 flex-1 font-sans text-[15px] leading-relaxed text-charcoal/80">
                  {s.body}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
