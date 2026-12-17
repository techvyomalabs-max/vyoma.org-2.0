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
  'digital-sanskrit': 'bg-vyoma-blue text-white',
  iks: 'bg-teal text-white',
  'sanskrit for children': 'bg-amber-gold text-donation-ink',
  symbolism: 'bg-vyoma-blue-deep text-white',
  festivals: 'bg-vyoma-azure text-white',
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
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-vyoma-blue/12 bg-white shadow-[0_8px_28px_-10px_rgba(0,51,136,0.12)] transition-all duration-300 ease-[var(--ease-standard)] hover:-translate-y-1.5 hover:border-vyoma-blue/40 hover:shadow-[0_20px_44px_-12px_rgba(0,51,136,0.2)] motion-reduce:transition-none motion-reduce:hover:translate-y-0">
      <div className="p-2.5 pb-0">
        <div className={`relative overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-sky-mist ${large ? 'h-[310px]' : 'h-[184px]'}`}>
          {imageUrl ? (
            <>
              <div className="h-full w-full transition-transform duration-500 ease-out group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100">
                <SmartImage src={imageUrl} alt={imageAlt} />
              </div>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 z-[15] h-16 bg-gradient-to-t from-vyoma-blue-darker/40 via-vyoma-blue-darker/10 to-transparent"
              />
            </>
          ) : (
            <ImagePlaceholder shape="rect" caption="Photo" />
          )}

          {post.categories?.[0] && (
            <span
              title={post.categories[0]}
              className={`absolute left-2.5 top-2.5 z-20 max-w-[calc(100%-20px)] truncate rounded-full px-3 py-1 font-sans text-[11px] font-bold tracking-wide shadow-md ring-1 ring-white/35 backdrop-blur-sm ${getCategoryBadgeTone(primaryCategory)}`}
            >
              {post.categories[0]}
            </span>
          )}
        </div>
        <div
          aria-hidden="true"
          className="mt-2 h-[3px] w-full rounded-full bg-gradient-to-r from-vyoma-blue via-teal to-amber-gold opacity-80 transition-opacity duration-300 group-hover:opacity-100"
        />
      </div>

      <div className={`flex flex-1 flex-col ${large ? 'px-6 pb-6 pt-4' : 'px-5 pb-5 pt-3.5'}`}>
        <h3 className={`font-display font-semibold leading-[1.3] text-vyoma-blue-deep transition-colors duration-[var(--duration-fast)] group-hover:text-vyoma-blue ${large ? 'text-2xl sm:text-[26px]' : 'text-[17.5px]'}`}>
          <Link href={`/media/blog/${post.slug}`} prefetch={false}>{post.title}</Link>
        </h3>
        <p className="mt-2.5 flex-1 font-sans text-[13.5px] leading-[1.6] text-charcoal/80">
          {post.excerpt}
        </p>

        <div className="mt-4 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3">
          <Link
            href={`/media/blog/${post.slug}`}
            prefetch={false}
            className="link-underline inline-flex items-center font-sans text-[13.5px] font-bold text-vyoma-blue"
          >
            Read more →
          </Link>
          {post.tags?.[0] ? (
            <span className="max-w-[115px] truncate rounded-full bg-sky-tint px-2 py-0.5 font-sans text-[10.5px] font-semibold text-vyoma-blue-deep/75">
              #{post.tags[0]}
            </span>
          ) : (
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold/75 transition-transform duration-300 group-hover:scale-125" />
          )}
        </div>
      </div>
    </article>
  );
}
