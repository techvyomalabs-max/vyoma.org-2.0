import { getTestimonials } from '@/services/mediaService';
import { PageHero } from '@/components/sections/PageHero';
import { CtaStrip } from '@/components/sections/CtaStrip';
import { ContactCta } from '@/components/sections/CtaButtons';
import { TestimonialCard } from '@/components/sections/media/TestimonialCard';
import { TestimonialsAllGrid } from '@/components/sections/media/TestimonialsAllGrid';
import { toActiveContentArray } from '@/lib/contentArrays';
import { pageMetadata } from '@/lib/seo';

// Task 7R.1: deferred to request time so a build-time-unreachable backend
// (DNS failure, transient outage) cannot fail `next build` — see
// Frontend/lib/apiConfig.js and services/apiClient.js's networkError
// handling for the request-time behavior this preserves.
export const dynamic = 'force-dynamic';

export const metadata = pageMetadata({
  path: '/media/testimonials',
  title: 'Testimonials',
  description: 'In their own words, learners across India and the world on what Vyoma has meant to them.',
});

export default async function TestimonialsPage() {
  const { featured, all } = await getTestimonials();
  // QA Bug 19 Stage 5A: an `active: false` entry (admin-hidden) is excluded
  // from both sections; a legacy entry with no `active` field at all (every
  // entry in both arrays today) remains visible -- toActiveContentArray()'s
  // own `item.active !== false` convention, reused unmodified here, not
  // reimplemented. Filtering happens once, server-side, before either array
  // reaches a render path -- the Featured section (plain, unconditional
  // .map(), no client state) is therefore already fully independent of
  // whatever the All Testimonials section's Load More interaction does.
  const activeFeatured = toActiveContentArray(featured);
  const activeAll = toActiveContentArray(all);

  return (
    <div className="font-sans">
      <PageHero
        eyebrow="Media"
        eyebrowSize="text-[16px]"
        title="Testimonials"
        body="In their own words, learners across India and the world on what Vyoma has meant to them."
      />

      <section className="relative overflow-hidden bg-sky-tint px-4 py-12 sm:px-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,var(--color-sky-mist),transparent_65%)]"
        />
        <div className="relative mx-auto max-w-[1160px]">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-white px-3 py-0.5 font-sans text-[11px] font-bold uppercase tracking-eyebrow text-teal shadow-sm">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                <span>Spotlight Reflections</span>
              </div>
              <h2 className="font-display text-h2 font-semibold text-vyoma-blue-deep">Featured</h2>
              <p className="mt-1.5 max-w-[540px] font-sans text-sm text-charcoal/80">
                Reflections from scholars, educators, physicians, and lifelong Sanskrit learners across the globe.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-white px-3 py-1 font-sans text-xs font-bold text-vyoma-blue-deep shadow-sm">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-vyoma-blue" />
                <span>{activeFeatured.length} Featured Voices</span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-white px-3 py-1 font-sans text-xs font-semibold text-teal shadow-sm">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-teal" />
                <span>{activeAll.length} Community Stories</span>
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {activeFeatured.map((item) => (
              // QA Bug 19 Stage 5C: prefers the Stage 5B stable `id` when
              // present, same reasoning as TestimonialsAllGrid.jsx's
              // matching key -- falls back to `item.name` for a legacy
              // entry that has no `id` yet.
              <TestimonialCard key={item.id ?? item.name} item={{ type: 'text', ...item }} featured />
            ))}
          </div>
        </div>
      </section>

      <section className="bg-sky-mist px-4 py-12 sm:px-8">
        <div className="mx-auto max-w-[1160px]">
          <div className="mb-8 text-center">
            <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-white px-3 py-0.5 font-sans text-[11px] font-bold uppercase tracking-eyebrow text-teal shadow-sm">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
              <span>Global Learner Community</span>
            </div>
            <h2 className="font-display text-h2 font-semibold text-vyoma-blue-deep">All Testimonials</h2>
            <p className="mx-auto mt-1.5 max-w-[540px] font-sans text-sm text-charcoal/80">
              Written notes, video reflections, and letters shared by students, teachers, and volunteers.
            </p>
          </div>
          <TestimonialsAllGrid items={activeAll} />
        </div>
      </section>

      <CtaStrip
        heading="Learned something with Vyoma?"
        subtext="Share your experience and help others discover what Vyoma offers."
      >
        <ContactCta subject="Testimonial submission">Submit your testimonial</ContactCta>
      </CtaStrip>
    </div>
  );
}
