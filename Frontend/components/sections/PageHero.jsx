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
export function PageHero({ eyebrow, eyebrowSize, pill, title, body, children, maxWidth = 'max-w-[720px]' }) {
  const paragraphs = Array.isArray(body) ? body : body ? [body] : [];
  return (
    <section className="bg-sky-mist px-8 py-12 text-center">
      {eyebrow && (
        <div className={`mb-3 font-sans ${eyebrowSize || 'text-eyebrow'} font-bold uppercase tracking-eyebrow text-teal`}>
          {eyebrow}
        </div>
      )}
      {pill && (
        <div className="mb-4 inline-block rounded-pill bg-amber-gold px-4 py-1.5 font-sans text-[13px] font-bold text-white">
          {pill}
        </div>
      )}
      <h1 className={`mx-auto font-sans text-h1 font-bold leading-tight text-vyoma-blue ${maxWidth}`}>{title}</h1>
      {paragraphs.map((p, i) => (
        <p key={i} className="mx-auto mt-4 max-w-[640px] font-sans text-lg leading-normal text-charcoal">
          {p}
        </p>
      ))}
      {children}
    </section>
  );
}
