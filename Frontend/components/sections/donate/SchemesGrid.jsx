import { ImagePlaceholder } from '@/components/common/ImagePlaceholder';
import { Button } from '@/components/common/Button';
import { getPublicSchemeFields } from './donationSchemePublicFields.mjs';
import { resolveDonateMode } from './donationPaymentPages.mjs';
import { danamojoHref } from './danamojoProducts.mjs';
import { DONATION_LINK_CLASS } from './donationLink.mjs';

// DanaMojo mode: a card's "Donate now" opens that scheme's DanaMojo page
// directly (one click), with a "Read more" link to the scheme's own page.
// Plain <a> tags -- the widget needs a fresh page load.
const DIRECT_TO_DANAMOJO = resolveDonateMode(process.env.NEXT_PUBLIC_DONATE_MODE) === 'danamojo';

// DON-06: `amount` (optional, from the donate page's own `?amount=` query
// param) is appended to each scheme link so the amount a donor already
// picked on this page is carried into the scheme page instead of being
// silently lost on navigation.
export function SchemesGrid({ schemes, amount = null }) {
  return (
    <section id="schemes" className="bg-sky-mist px-8 py-12">
      <div className="mx-auto max-w-[1100px]">
        <h2 className="mb-8 text-center font-sans text-h2 font-bold text-vyoma-blue">Choose a scheme</h2>
        <div className="grid gap-5" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))' }}>
          {schemes.map(getPublicSchemeFields).map((s) => (
            <div
              key={s.slug}
              className="flex flex-col overflow-hidden rounded-md border border-[var(--border-subtle)] border-t-[3px] border-t-amber-gold bg-white transition-all duration-[var(--duration-normal)] ease-[var(--ease-standard)] hover:-translate-y-1 hover:border-x-vyoma-blue hover:border-b-vyoma-blue hover:shadow-hover motion-reduce:transition-none motion-reduce:hover:translate-y-0"
            >
              <div className="relative aspect-[2/1] w-full">
                {s.image?.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={s.image.url} alt={s.name} className="h-full w-full object-cover" />
                ) : (
                  <ImagePlaceholder shape="rect" caption={`${s.name} — 2:1 image`} />
                )}
              </div>
              <div className="flex flex-1 flex-col px-[22px] py-6">
                <div className="mb-2 font-sans text-lg font-bold text-vyoma-blue">{s.name}</div>
                <p className="mb-[18px] flex-1 font-sans text-[15px] leading-normal text-charcoal">{s.body}</p>
                {/* UI-10A: was a hand-rolled <Link> duplicating an
                    outline-button look with its own inline Tailwind
                    string -- converted to the shared Button component
                    (variant="donation", the approved gold treatment for a
                    primary "Donate now" CTA), reusing the exact same
                    centralized styling instead of a second, duplicated
                    definition. The href (and the amount query-param
                    propagation, DON-06) is unchanged. */}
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
          ))}
        </div>
      </div>
    </section>
  );
}
