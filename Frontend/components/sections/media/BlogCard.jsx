import Link from 'next/link';
import { ImagePlaceholder } from '@/components/common/ImagePlaceholder';
import { SmartImage } from '@/components/common/SmartImage';

// BLOG-04: author/date/read-time were removed from the public listing
// card display only -- formatDate()/readTime() and the author field
// itself are untouched in the data layer (post.author/post.publishedAt
// still exist and are still used by the individual article detail page
// and by admin blog metadata management; nothing here deletes or
// changes stored metadata).
//
// BUG-03A/03B: see original comments preserved below.
const THUMBNAIL_IMAGE_INDEX_OVERRIDES = {
  // Operator-approved: the 3rd inline image (index 2) -- a Rama portrait
  // graphic -- over the 1st (index 0, the course sign-up screenshot).
  ramanavami: 2,
};

export function selectInlineImage(bodyHtml, slug) {
  if (typeof bodyHtml !== 'string') return null;
  const tags = bodyHtml.match(/<img\s[^>]*>/gi);
  if (!tags || tags.length === 0) return null;
  const overrideIndex = THUMBNAIL_IMAGE_INDEX_OVERRIDES[slug];
  const tag = overrideIndex != null && tags[overrideIndex] ? tags[overrideIndex] : tags[0];
  const srcMatch = tag.match(/\bsrc="([^"]+)"/i);
  if (!srcMatch) return null;
  const altMatch = tag.match(/\balt="([^"]*)"/i);
  return { url: srcMatch[1], alt: altMatch ? altMatch[1] : '' };
}

const KNOWN_CATEGORY_TONES = {
  stories: 'bg-vyoma-blue text-white',
  research: 'bg-vyoma-blue-deep text-white',
  teaching: 'bg-teal text-white',
  camps: 'bg-amber-gold text-donation-ink',
  community: 'bg-vyoma-azure text-white',
};

const CATEGORY_BADGE_TONES = [
  'bg-vyoma-blue text-white',
  'bg-teal text-white',
  'bg-amber-gold text-donation-ink',
  'bg-vyoma-blue-deep text-white',
  'bg-vyoma-azure text-white',
];

function getCategoryBadgeTone(category = '') {
  const normalized = String(category).trim().toLowerCase();
  if (KNOWN_CATEGORY_TONES[normalized]) return KNOWN_CATEGORY_TONES[normalized];
  let hash = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    hash = (hash * 31 + normalized.charCodeAt(i)) >>> 0;
  }
  return CATEGORY_BADGE_TONES[hash % CATEGORY_BADGE_TONES.length];
}

// Used both large (featured post) and small (feed grid) on /media/blog.
export function BlogCard({ post, large = false }) {
  // Only ever consulted when there's no real featuredImage -- a post that
  // has one keeps its exact previous behavior, untouched.
  const fallbackImage = !post.featuredImage?.url ? selectInlineImage(post.body, post.slug) : null;
  const imageUrl = post.featuredImage?.url || fallbackImage?.url;
  const imageAlt = post.featuredImage?.alt || fallbackImage?.alt || post.title;
  const primaryCategory = post.categories?.[0];

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-white shadow-card transition-all duration-[var(--duration-normal)] ease-[var(--ease-standard)] hover:-translate-y-1 hover:border-vyoma-blue/45 hover:shadow-hover motion-reduce:transition-none motion-reduce:hover:translate-y-0">
      <div className={`relative overflow-hidden border-b-[3px] border-b-amber-gold bg-sky-mist ${large ? 'h-[320px]' : 'h-[192px]'}`}>
        {imageUrl ? (
          <>
            <div className="h-full w-full transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100">
              <SmartImage src={imageUrl} alt={imageAlt} />
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 z-[15] h-14 bg-gradient-to-t from-vyoma-blue-darker/35 to-transparent"
            />
          </>
        ) : (
          <ImagePlaceholder shape="rect" caption="Photo" />
        )}

        {post.categories?.[0] && (
          <span
            className={`absolute left-3 top-3 z-20 inline-flex items-center rounded-full px-3 py-1 font-sans text-[11px] font-bold tracking-wide shadow-md ${getCategoryBadgeTone(primaryCategory)}`}
          >
            {post.categories[0]}
          </span>
        )}
      </div>

      <div className={`flex flex-1 flex-col ${large ? 'p-6 sm:p-7' : 'p-5'}`}>
        <h3 className={`font-display font-semibold leading-snug text-vyoma-blue-deep transition-colors group-hover:text-vyoma-blue ${large ? 'text-2xl sm:text-[26px]' : 'text-[17px]'}`}>
          <Link href={`/media/blog/${post.slug}`} prefetch={false}>{post.title}</Link>
        </h3>
        <p className="mt-2.5 flex-1 font-sans text-[14px] leading-relaxed text-charcoal/80">
          {post.excerpt}
        </p>

        <div className="mt-4 border-t border-[var(--border-subtle)] pt-3">
          <Link
            href={`/media/blog/${post.slug}`}
            prefetch={false}
            className="link-underline inline-flex items-center font-sans text-[14px] font-bold text-vyoma-blue"
          >
            Read more →
          </Link>
        </div>
      </div>
    </article>
  );
}
