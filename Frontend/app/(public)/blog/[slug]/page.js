import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getBlogPosts, getBlogPost } from '@/services/blogService';
import { PageHero } from '@/components/sections/PageHero';
import { SmartImage } from '@/components/common/SmartImage';
import { selectInlineImage } from '@/components/sections/media/BlogCard';
import { MediaCta } from '@/components/sections/media/MediaCta';
import { prepareBlogArticleContent } from '@/lib/blogArticleLayout.mjs';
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
  const rawPost = await getBlogPost(slug);
  if (!rawPost) notFound();

  const inlineHeroImage = !rawPost.featuredImage?.url ? selectInlineImage(rawPost.body, rawPost.slug) : null;
  const { body: preparedBody, authors, readTimeMinutes } = prepareBlogArticleContent(rawPost.body, {
    coverUrl: inlineHeroImage?.url || null,
    fallbackAuthor: rawPost.author,
  });
  const post = { ...rawPost, body: preparedBody };

  const canonicalPath = post.seo?.canonical || `/blog/${slug}`;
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

  const hasPortraitAuthor = authors.some((a) => !!a.avatarUrl);
  const authorSectionTitle = authors.length > 1 ? 'Authors & Contributors' : 'About the Author';
  const authorGridCols =
    authors.length >= 3
      ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
      : authors.length === 2
        ? 'grid-cols-1 sm:grid-cols-2'
        : 'grid-cols-1';

  return (
    <div className="font-sans">
      <script type="application/ld+json" {...jsonLdScriptProps(article)} />
      <script type="application/ld+json" {...jsonLdScriptProps(breadcrumb)} />
      <PageHero eyebrow="Media" eyebrowSize="text-[16px]" title={post.title} body={post.excerpt} maxWidth="max-w-[840px]" />

      <section className="bg-sky-tint px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
        <article className="mx-auto max-w-[840px] rounded-2xl border border-[var(--border-subtle)] border-t-[3px] border-t-vyoma-blue bg-white p-5 shadow-card sm:p-8 lg:p-10">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/blog"
                prefetch={false}
                className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/20 bg-sky-tint px-3.5 py-1.5 font-sans text-xs font-semibold text-vyoma-blue-deep transition-colors hover:bg-sky-mist hover:text-vyoma-blue"
              >
                ← All Articles
              </Link>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-white px-3 py-1.5 font-sans text-xs font-medium text-charcoal/70">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
                <span>{readTimeMinutes} min read</span>
              </span>
            </div>
            {!!post.categories?.length && (
              <div className="flex flex-wrap items-center gap-2">
                {post.categories.map((cat) => (
                  <Link
                    key={cat}
                    href={`/blog?category=${encodeURIComponent(cat)}`}
                    prefetch={false}
                    className="inline-flex items-center gap-1.5 rounded-full bg-sky-mist px-3.5 py-1.5 font-sans text-xs font-bold text-vyoma-blue-deep transition-colors hover:bg-vyoma-blue hover:text-white"
                  >
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                    <span>{cat}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
          {post.featuredImage?.url ? (
            <div className="aspect-[16/9] max-h-[440px] w-full overflow-hidden rounded-2xl border border-[var(--border-subtle)] border-b-[3px] border-b-amber-gold bg-sky-tint shadow-sm">
              <SmartImage src={post.featuredImage.url} alt={post.featuredImage.alt || post.title} priority fit="auto" />
            </div>
          ) : inlineHeroImage?.url ? (
            <div className="aspect-[16/9] max-h-[440px] w-full overflow-hidden rounded-2xl border border-[var(--border-subtle)] border-b-[3px] border-b-amber-gold bg-sky-tint shadow-sm">
              <SmartImage src={inlineHeroImage.url} alt={inlineHeroImage.alt || post.title} priority fit="auto" />
            </div>
          ) : null}
          {/* BLOG-08: the public "By {author} · {date}" line below the
              featured image is removed -- post.author/post.publishedAt
              themselves are untouched in the database and still fully
              editable in the admin article editor; this only removes their
              public-page display, matching the same metadata-removal
              decision BLOG-04 already made for the blog listing card. Author
              portraits & bios from migrated content are extracted cleanly
              into the dedicated Author section below so they never render
              oversized inline.
              post.body is sanitized server-side (Backend sanitizeBody.js)
              before it is ever stored — this is trusted, already-cleaned
              HTML, the same trust boundary every other admin-authored rich
              text field in this app relies on once it has passed that one
              sanitization point. */}
          <div
            className="prose-blog mt-6 font-sans text-[17px] leading-normal text-charcoal"
            dangerouslySetInnerHTML={{ __html: post.body }}
          />

          {authors.length > 0 && (
            <section
              aria-label={authorSectionTitle}
              className="mt-10 rounded-2xl border border-vyoma-blue/15 bg-gradient-to-br from-sky-mist/70 via-white to-sky-tint p-5 shadow-xs sm:p-6"
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-vyoma-blue/10 pb-3">
                <div className="inline-flex items-center gap-2 font-sans text-xs font-bold uppercase tracking-eyebrow text-teal">
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                  <span>{authorSectionTitle}</span>
                </div>
                {hasPortraitAuthor && authors.length > 1 && (
                  <span className="rounded-full bg-white px-2.5 py-0.5 font-sans text-[11px] font-semibold text-vyoma-blue-deep shadow-xs">
                    {authors.length} Contributors
                  </span>
                )}
              </div>

              <div className={`grid gap-4 ${authorGridCols}`}>
                {authors.map((person) => (
                  <div
                    key={person.name}
                    className="flex items-center gap-3.5 rounded-xl border border-[var(--border-subtle)] bg-white p-3.5 shadow-xs"
                  >
                    {person.avatarUrl ? (
                      <div className="h-16 w-16 shrink-0 overflow-hidden rounded-full border-2 border-vyoma-blue/20 bg-sky-tint shadow-xs">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={person.avatarUrl}
                          alt={person.avatarAlt || person.name}
                          className="h-full w-full object-cover object-top"
                        />
                      </div>
                    ) : (
                      <div
                        aria-hidden="true"
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-vyoma-blue/20 bg-sky-tint text-vyoma-blue-deep"
                      >
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                          <circle cx="12" cy="7" r="4" />
                        </svg>
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-display text-base font-semibold leading-snug text-vyoma-blue-deep">
                        {person.name}
                      </div>
                      {person.role && (
                        <div className="mt-0.5 font-sans text-xs leading-relaxed text-charcoal/75">
                          {person.role}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {!!post.tags?.length && (
            <div className="mt-7 flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-5">
              <span className="mr-1 font-sans text-xs font-bold uppercase tracking-wider text-charcoal/55">
                Topics:
              </span>
              {post.tags.map((t) => (
                <Link
                  key={t}
                  href={`/blog?tag=${encodeURIComponent(t)}`}
                  className="rounded-pill border border-vyoma-blue/10 bg-sky-mist px-3 py-1 font-sans text-xs font-semibold text-vyoma-blue-deep transition-colors hover:bg-vyoma-blue hover:text-white"
                >
                  #{t}
                </Link>
              ))}
            </div>
          )}

          <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-5">
            <Link
              href="/blog"
              prefetch={false}
              className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/25 bg-sky-tint px-4 py-2 font-sans text-sm font-bold text-vyoma-blue-deep transition-colors hover:bg-vyoma-blue hover:text-white"
            >
              ← Back to Blog
            </Link>
            <Link
              href="/blog"
              prefetch={false}
              className="inline-flex items-center gap-1.5 font-sans text-xs font-semibold text-vyoma-blue hover:text-vyoma-blue-deep hover:underline"
            >
              <span>Explore more articles</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </article>
      </section>

      <MediaCta />
    </div>
  );
}
