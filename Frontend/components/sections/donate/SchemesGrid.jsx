import Link from 'next/link';
import { ImagePlaceholder } from '@/components/common/ImagePlaceholder';
import { getPublicSchemeFields } from './donationSchemePublicFields.mjs';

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
                <Link
                  href={amount ? `/donate/${s.slug}?amount=${amount}` : `/donate/${s.slug}`}
                  className="inline-flex items-center justify-center rounded-md border border-vyoma-blue px-[18px] py-2 font-sans text-sm font-semibold text-vyoma-blue hover:bg-vyoma-blue hover:text-white"
                >
                  Donate now
                </Link>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
