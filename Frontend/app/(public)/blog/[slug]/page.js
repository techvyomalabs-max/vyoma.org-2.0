import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getBlogPosts, getBlogPost } from '@/services/blogService';
import { PageHero } from '@/components/sections/PageHero';
import { SmartImage } from '@/components/common/SmartImage';
import { selectInlineImage } from '@/components/sections/media/BlogCard';
import { MediaCta } from '@/components/sections/media/MediaCta';
import { articleJsonLd, breadcrumbJsonLd, jsonLdScriptProps } from '@/lib/seo';

// Only published posts are statically pre-rendered — same reasoning as the
// donation scheme detail page: the active/published-only list is the only
// one this build step can safely call without auth, and Next's default
// dynamicParams renders anything else on demand at request time.
//
// Same build-time resilience fix as the donate scheme page: never let a
// backend hiccup here take down the entire site build. Falls back to zero
// statically-generated posts; every post still renders correctly on-demand
// at request time.
export const dynamic = 'force-dynamic';

export async function generateStaticParams() {
  try {
    const { items } = await getBlogPosts({ limit: 50 });
    return items.map((p) => ({ slug: p.slug }));
  } catch (err) {
    console.error('[media/blog/[slug]] generateStaticParams failed, falling back to on-demand rendering for all posts:', err.message);
    return [];
  }
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const post = await getBlogPost(slug);
  const meta = {
    title: post?.seo?.title || post?.title || 'Blog',
    description: post?.seo?.description || post?.excerpt,
    alternates: { canonical: post?.seo?.canonical || `/blog/${slug}` },
  };
  // Legacy-exact ogImage first; otherwise the post's own featured image
  // (BUG-03 audit, 2026-12: most migrated posts do have a real featured
  // image today -- this is a live fallback, not a dormant no-op). Omitted
  // entirely, never an empty string, when neither exists.
  const ogImageUrl = post?.seo?.ogImage?.url || post?.featuredImage?.url;
  if (ogImageUrl) meta.openGraph = { images: [{ url: ogImageUrl }] };
  return meta;
}

export default async function BlogPostPage({ params }) {
  const { slug } = await params;
  const post = await getBlogPost(slug);
  if (!post) notFound();

  const canonicalPath = post.seo?.canonical || `/blog/${slug}`;
  const inlineHeroImage = !post.featuredImage?.url ? selectInlineImage(post.body, post.slug) : null;
  const imageUrl = post.seo?.ogImage?.url || post.featuredImage?.url;
  const article = articleJsonLd({
    title: post.seo?.title || post.title,
    description: post.seo?.description || post.excerpt,
    canonicalPath,
    imageUrl,
    author: post.author,
    publishedAt: post.publishedAt,
  });
  const breadcrumb = breadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Blog', path: '/blog' },
    { name: post.title, path: canonicalPath },
  ]);

  return (
    <div className="font-sans">
      <script type="application/ld+json" {...jsonLdScriptProps(article)} />
      <script type="application/ld+json" {...jsonLdScriptProps(breadcrumb)} />
      <PageHero eyebrow="Media" eyebrowSize="text-[16px]" title={post.title} body={post.excerpt} maxWidth="max-w-[780px]" />

      <section className="bg-sky-tint px-4 py-8 sm:px-8 sm:py-12">
        <div className="mx-auto max-w-[780px] rounded-2xl border border-[var(--border-subtle)] bg-white p-5 shadow-card sm:p-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
            <Link
              href="/blog"
              prefetch={false}
              className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/20 bg-sky-tint px-3.5 py-1.5 font-sans text-xs font-semibold text-vyoma-blue-deep transition-colors hover:bg-sky-mist hover:text-vyoma-blue"
            >
              ← All Articles
            </Link>
            {!!post.categories?.length && (
              <div className="flex flex-wrap items-center gap-2">
                {post.categories.map((cat) => (
                  <Link
                    key={cat}
                    href={`/blog?category=${encodeURIComponent(cat)}`}
                    prefetch={false}
                    className="inline-flex items-center rounded-full bg-sky-mist px-3.5 py-1.5 font-sans text-xs font-bold text-vyoma-blue-deep transition-colors hover:bg-vyoma-blue hover:text-white"
                  >
                    {cat}
                  </Link>
                ))}
              </div>
            )}
          </div>
          {post.featuredImage?.url ? (
            <div className="aspect-[16/9] max-h-[420px] w-full overflow-hidden rounded-xl border border-[var(--border-subtle)] border-b-[3px] border-b-amber-gold bg-sky-tint shadow-sm">
              <SmartImage src={post.featuredImage.url} alt={post.featuredImage.alt || post.title} priority fit="auto" />
            </div>
          ) : inlineHeroImage?.url ? (
            <div className="aspect-[16/9] max-h-[420px] w-full overflow-hidden rounded-xl border border-[var(--border-subtle)] border-b-[3px] border-b-amber-gold bg-sky-tint shadow-sm">
              <SmartImage src={inlineHeroImage.url} alt={inlineHeroImage.alt || post.title} priority fit="auto" />
            </div>
          ) : null}
          {/* BLOG-08: the public "By {author} · {date}" line below the
              featured image is removed -- post.author/post.publishedAt
              themselves are untouched in the database and still fully
              editable in the admin article editor; this only removes their
              public-page display, matching the same metadata-removal
              decision BLOG-04 already made for the blog listing card. Any
              real author name/designation that's part of an article's own
              written content (e.g. a migrated author-bio table) lives
              inside post.body below and is unaffected -- BLOG-05's
              .prose-blog styling still applies to it unchanged.
              post.body is sanitized server-side (Backend sanitizeBody.js)
              before it is ever stored — this is trusted, already-cleaned
              HTML, the same trust boundary every other admin-authored rich
              text field in this app relies on once it has passed that one
              sanitization point. */}
          <div
            className="prose-blog mt-6 font-sans text-[17px] leading-normal text-charcoal"
            dangerouslySetInnerHTML={{ __html: post.body }}
          />
          {!!post.tags?.length && (
            <div className="mt-8 flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-5">
              {post.tags.map((t) => (
                <Link
                  key={t}
                  href={`/blog?tag=${encodeURIComponent(t)}`}
                  className="rounded-pill bg-sky-mist px-3 py-1 font-sans text-xs font-semibold text-vyoma-blue transition-colors hover:bg-vyoma-blue hover:text-white"
                >
                  #{t}
                </Link>
              ))}
            </div>
          )}
          <div className="mt-8 border-t border-[var(--border-subtle)] pt-5">
            <Link
              href="/blog"
              prefetch={false}
              className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/25 bg-sky-tint px-4 py-2 font-sans text-sm font-bold text-vyoma-blue-deep transition-colors hover:bg-vyoma-blue hover:text-white"
            >
              ← Back to Blog
            </Link>
          </div>
        </div>
      </section>

      <MediaCta />
    </div>
  );
}
