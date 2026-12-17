import { getGalleryAlbums, getGalleryVideos } from '@/services/mediaService';
import { PageHero } from '@/components/sections/PageHero';
import { CtaStrip } from '@/components/sections/CtaStrip';
import { ContactCta } from '@/components/sections/CtaButtons';
import { GalleryLightbox } from '@/components/sections/media/GalleryLightbox';
import { pageMetadata } from '@/lib/seo';

// Task 7R.1: deferred to request time so a build-time-unreachable backend
// (DNS failure, transient outage) cannot fail `next build` — see
// Frontend/lib/apiConfig.js and services/apiClient.js's networkError
// handling for the request-time behavior this preserves.
export const dynamic = 'force-dynamic';

export const metadata = pageMetadata({
  path: '/media/gallery',
  title: 'Gallery',
  description: "Moments from Vyoma's work, events, outreach, and recognition.",
});

export default async function GalleryPage() {
  const [albums = [], videos = []] = await Promise.all([getGalleryAlbums(), getGalleryVideos()]);
  const totalPhotos = albums.reduce(
    (sum, album) => sum + (Array.isArray(album.images) ? album.images.length : album.count || 0),
    0
  );

  return (
    <div className="font-sans">
      <PageHero eyebrow="Media" eyebrowSize="text-[16px]" title="Gallery" body="Moments from Vyoma's work, events, outreach, and recognition." />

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
                <span>Visual Archive</span>
              </div>
              <h2 className="font-display text-h2 font-semibold text-vyoma-blue-deep">Photo &amp; Video Albums</h2>
              <p className="mt-1.5 max-w-[540px] font-sans text-sm text-charcoal/80">
                Curated moments from gurus&apos; blessings, academic lectures, outreach stalls, and Vyoma&apos;s journey.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-white px-3 py-1 font-sans text-xs font-bold text-vyoma-blue-deep shadow-sm">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-vyoma-blue" />
                <span>{albums.length} Curated Albums</span>
              </span>
              {totalPhotos > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-white px-3 py-1 font-sans text-xs font-semibold text-teal shadow-sm">
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                  <span>{totalPhotos}+ Moments</span>
                </span>
              )}
            </div>
          </div>

          <GalleryLightbox albums={albums} videos={videos} />
        </div>
      </section>

      <CtaStrip badge="Gallery" heading="Want to see more of our work?">
        <ContactCta>Contact our team</ContactCta>
      </CtaStrip>
    </div>
  );
}
