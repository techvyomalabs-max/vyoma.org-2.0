// The eyebrow+H1+body hero band repeats at the top of nearly every route in
// the source design system (About, Roadmap, Leadership, Our Work, Impact,
// Credibility and its sub-pages, Media and its sub-pages, Join Us and its
// sub-pages, FAQ, Contact). Extracted once here rather than duplicated ~25
// times.
// UI-07A: brought in line with the approved homepage Hero/Current Work
// colour combination (Sky Mist background, Vyoma Blue heading, Charcoal
// description) -- this band used to be solid Vyoma Blue with white text,
// which is the exact "old colour combination" management flagged as still
// present across every page using this shared component (About and all of
// its sub-pages, Our Work/Seven Schools, Impact, Credibility, Media, Join
// Us, FAQ, Contact, Privacy, Terms, and the donate/blog detail pages).
// Fixing it here corrects all of them at once, with no page-by-page
// overrides. The eyebrow now uses the existing teal accent token (the same
// one already established for this exact role on the Current Work page,
// Frontend/components/sections/ourWork/CurrentWorkStage.jsx) instead of
// the inverse/white-on-blue token that no longer applies on a light
// background. The amber-gold `pill` badge is untouched -- it is its own
// solid box with white text, not affected by the surrounding section's
// background colour.
// QA Bug 9: `eyebrowSize` is an optional, explicit per-caller override (e.g.
// "text-[13px]") for this one eyebrow's font size -- never a change to the
// shared text-eyebrow token itself, which every other caller still uses
// unchanged by default. Only the specific pages whose eyebrow is one of the
// 18 headings this task was scoped to pass it.
export function PageHero({ eyebrow, eyebrowSize, pill, title, body, children, maxWidth = 'max-w-[820px]', compact = true }) {
  const paragraphs = Array.isArray(body) ? body : body ? [body] : [];
  const sectionClass = compact
    ? 'relative overflow-hidden border-b border-[var(--border-subtle)] bg-sky-tint shadow-[inset_0_-1px_0_rgba(255,255,255,0.75)] px-6 py-6 text-center sm:px-8 sm:py-7'
    : 'relative overflow-hidden border-b border-[var(--border-subtle)] bg-sky-tint shadow-[inset_0_-1px_0_rgba(255,255,255,0.75)] px-6 py-12 text-center sm:px-8 sm:py-14';
  return (
    <section className={sectionClass}>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,var(--color-sky-mist),transparent_70%)]"
      />
      <div className="relative mx-auto max-w-[1240px]">
        {eyebrow && (
          <div className={`${compact ? 'mb-2' : 'mb-3.5'} flex justify-center`}>
            <span
              className={`inline-flex items-center gap-2 rounded-full border border-vyoma-blue/15 bg-white/80 ${compact ? 'px-3 py-0.5' : 'px-3.5 py-1'} font-sans ${eyebrowSize || 'text-xs'} font-bold uppercase tracking-eyebrow text-teal shadow-sm backdrop-blur-sm`}
            >
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-teal" />
              <span>{eyebrow}</span>
            </span>
          </div>
        )}
        {pill && (
          <div
            className={`inline-block rounded-full border border-amber-gold/35 bg-amber-gold/15 font-sans text-xs font-semibold text-charcoal shadow-sm backdrop-blur-sm ${
              compact ? 'mb-2.5 px-3 py-0.5' : 'mb-4 px-3.5 py-1'
            }`}
          >
            {pill}
          </div>
        )}
        <h1 className={`mx-auto font-display font-semibold leading-[1.12] tracking-tight text-vyoma-blue-deep ${compact ? 'text-2xl sm:text-[34px]' : 'text-3xl sm:text-h1'} ${maxWidth}`}>
          {title}
        </h1>
        <div
          aria-hidden="true"
          className={`mx-auto ${compact ? 'mt-2.5 h-0.5 w-12' : 'mt-4 h-1 w-14'} rounded-full bg-gradient-to-r from-vyoma-blue/70 to-teal/70`}
        />
        {paragraphs.map((p, i) => (
          <p key={i} className={`mx-auto max-w-[680px] font-sans leading-relaxed text-charcoal/80 ${compact ? 'mt-2.5 text-sm sm:text-base' : 'mt-4 text-lg'}`}>
            {p}
          </p>
        ))}
        {children}
      </div>
    </section>
  );
}
