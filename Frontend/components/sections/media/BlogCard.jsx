import Link from 'next/link';
import { ImagePlaceholder } from '@/components/common/ImagePlaceholder';
import { SmartImage } from '@/components/common/SmartImage';

function formatDate(value) {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

// A rough, standard 200-words-per-minute estimate — there is no authored
// "read time" field any more now that body is real, editable content
// (Phase E) rather than static mock copy.
function readTime(html) {
  const words = (html || '').replace(/<[^>]*>/g, ' ').trim().split(/\s+/).filter(Boolean).length;
  return `${Math.max(1, Math.ceil(words / 200))} min read`;
}

// BUG-03A: several migrated posts have no featuredImage but do have real
// inline article photos in their (already sanitized) body -- confirmed
// against the still-live original WordPress post for one of these exact
// articles (International Yoga Day): its own <meta property="og:image">
// resolves to this same first inline image, since WordPress itself never
// had a featured image set for it either. Using the first inline image as
// a listing-thumbnail fallback therefore matches the original site's own
// observed behavior, not an invented convention. Pure and JSX-free (same
// convention as search/page.js's parseQuery, etc.) so it can be tested by
// executing the real function directly. Attribute order inside the tag is
// never assumed (src and alt are matched independently).
export function firstInlineImage(bodyHtml) {
  if (typeof bodyHtml !== 'string') return null;
  const tagMatch = bodyHtml.match(/<img\s[^>]*>/i);
  if (!tagMatch) return null;
  const srcMatch = tagMatch[0].match(/\bsrc="([^"]+)"/i);
  if (!srcMatch) return null;
  const altMatch = tagMatch[0].match(/\balt="([^"]*)"/i);
  return { url: srcMatch[1], alt: altMatch ? altMatch[1] : '' };
}

// Used both large (featured post) and small (feed grid) on /media/blog.
export function BlogCard({ post, large = false }) {
  // Only ever consulted when there's no real featuredImage -- a post that
  // has one keeps its exact previous behavior, untouched.
  const fallbackImage = !post.featuredImage?.url ? firstInlineImage(post.body) : null;
  const imageUrl = post.featuredImage?.url || fallbackImage?.url;
  const imageAlt = post.featuredImage?.alt || fallbackImage?.alt || post.title;

  return (
    <div className="overflow-hidden rounded-md border border-[var(--border-subtle)] bg-white">
      <div className={`border-b-[3px] border-b-amber-gold ${large ? 'h-[360px]' : 'h-[200px]'}`}>
        {imageUrl ? (
          <SmartImage src={imageUrl} alt={imageAlt} />
        ) : (
          <ImagePlaceholder shape="rect" caption="Photo" />
        )}
      </div>
      <div className={large ? 'p-[26px_24px]' : 'p-[20px_22px]'}>
        {post.categories?.[0] && (
          <span className="inline-block rounded-sm bg-sky-mist px-2.5 py-1 font-sans text-xs font-bold uppercase text-charcoal">
            {post.categories[0]}
          </span>
        )}
        <h3 className={`mt-3 font-sans font-bold text-vyoma-blue ${large ? 'text-[26px]' : 'text-[19px]'}`}>
          <Link href={`/media/blog/${post.slug}`}>{post.title}</Link>
        </h3>
        <p className="mt-2 font-sans text-[15px] text-charcoal">{post.excerpt}</p>
        <p className="mt-3 font-sans text-[13px] text-charcoal/70">
          By {post.author} · {formatDate(post.publishedAt)} · {readTime(post.body)}
        </p>
        <Link href={`/media/blog/${post.slug}`} className="mt-3 inline-block font-sans text-[15px] font-bold text-vyoma-blue">
          Read more →
        </Link>
      </div>
    </div>
  );
}
