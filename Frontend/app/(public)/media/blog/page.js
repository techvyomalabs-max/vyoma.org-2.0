import Image from 'next/image';
import { getBlogPosts, getBlogCategories } from '@/services/blogService';
import { MediaCta } from '@/components/sections/media/MediaCta';
import { BlogListClient } from '@/components/sections/media/BlogListClient';
import { searchBlogPostsSmart, stripHtml } from '@/lib/blogSearchEngine';
import { pageMetadata } from '@/lib/seo';

const PAGE_SIZE = 9;

// Task 7R.1: deferred to request time so a build-time-unreachable backend
// (DNS failure, transient outage) cannot fail `next build` — see
// Frontend/lib/apiConfig.js and services/apiClient.js's networkError
// handling for the request-time behavior this preserves.
export const dynamic = 'force-dynamic';

export const metadata = pageMetadata({
  path: '/media/blog',
  title: 'Vyoma Blog',
  description: 'Insights, stories, and knowledge from the world of Sanskrit, research, and classrooms.',
});

// Phase E: category filtering, smart typo-tolerant search (?q=), tag filtering
// and pagination are server-driven via URL searchParams.
export default async function BlogPage({ searchParams }) {
  const sp = await searchParams;
  const category = sp?.category || null;
  const tag = sp?.tag || null;
  const q = typeof sp?.q === 'string' ? sp.q.trim() : '';
  const literal = sp?.literal === '1';
  const page = Math.max(1, Number(sp?.page) || 1);

  const [categories, { items: allPosts, meta: allMeta }] = await Promise.all([
    getBlogCategories(),
    getBlogPosts({ limit: 50 }),
  ]);

  let posts;
  let meta;
  let searchInsights = null;

  if (q || (allMeta?.total ?? allPosts.length) <= 50) {
    const smart = searchBlogPostsSmart(allPosts, q, { category, tag, literal });
    const filtered = smart.items;
    const total = filtered.length;
    const start = (page - 1) * PAGE_SIZE;
    posts = filtered.slice(start, start + PAGE_SIZE);
    meta = { page, limit: PAGE_SIZE, total };
    if (q) {
      searchInsights = {
        correctedFrom: smart.correctedFrom,
        correctedTo: smart.correctedTo,
        corrections: smart.corrections,
        autoCorrected: smart.autoCorrected,
        didYouMean: smart.didYouMean,
        unfilteredCount: smart.unfilteredCount,
        recommendations: smart.recommendations,
        relatedTopics: smart.relatedTopics,
        literal,
      };
    }
  } else {
    const pagedResult = await getBlogPosts({ category, tag, page, limit: PAGE_SIZE });
    posts = pagedResult.items;
    meta = pagedResult.meta;
  }

  // Lightweight search corpus passed to client for zero-latency live keystroke
  // prediction, typo auto-correction, and AI topic recommendations.
  const searchCorpus = allPosts.map((p) => ({
    slug: p.slug,
    title: p.title,
    excerpt: p.excerpt,
    categories: p.categories || [],
    tags: p.tags || [],
    featuredImage: p.featuredImage || null,
    bodyText: stripHtml(p.body).slice(0, 800),
  }));

  const categoryCounts = {};
  for (const post of allPosts) {
    for (const c of post.categories || []) {
      categoryCounts[c] = (categoryCounts[c] || 0) + 1;
    }
  }
  const totalCount = allMeta?.total || allPosts.length;

  return (
    <div className="font-sans">
      {/* Editorial Knowledge Hub Hero Banner aligned with screenshot & Vyoma theme */}
      <section className="relative overflow-hidden border-b border-[var(--border-subtle)] bg-sky-tint px-4 py-8 sm:px-8 sm:py-10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,var(--color-sky-mist),transparent_65%)]"
        />
        {/* Seamless right-aligned heritage manuscript & deepam backdrop on md+ */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 hidden w-[72%] [mask-image:linear-gradient(to_right,transparent_0%,transparent_12%,black_52%,black_100%)] md:block lg:w-[68%]"
        >
          <Image
            src="/images/blog-hero-banner.jpg"
            alt=""
            fill
            sizes="(min-width: 768px) 68vw, 100vw"
            className="object-cover object-right"
            priority
          />
        </div>

        <div className="relative z-[2] mx-auto max-w-[1280px]">
          <div className="max-w-[620px]">
            <div className="mb-2.5 inline-flex items-center gap-2 rounded-full border border-vyoma-blue/15 bg-white/90 px-3 py-0.5 font-sans text-xs font-bold uppercase tracking-eyebrow text-teal shadow-sm backdrop-blur-sm">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
              <span>Knowledge Hub · Media</span>
            </div>
            <h1 className="font-display text-3xl font-semibold leading-[1.12] tracking-tight text-vyoma-blue-deep sm:text-[42px]">
              Vyoma Blog
            </h1>
            <div
              aria-hidden="true"
              className="mt-3 h-1 w-14 rounded-full bg-gradient-to-r from-vyoma-blue via-teal to-amber-gold"
            />
            <p className="mt-3 max-w-[540px] font-sans text-sm leading-relaxed text-charcoal sm:text-base">
              Insights, inspiration, and knowledge from classrooms, research, and the world of Sanskrit &amp; beyond.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-white/85 px-3 py-1 font-sans text-xs font-semibold text-vyoma-blue-deep shadow-sm backdrop-blur-sm">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-vyoma-blue" />
                <span>{totalCount} Published Articles</span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-white/85 px-3 py-1 font-sans text-xs font-semibold text-teal shadow-sm backdrop-blur-sm">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-teal" />
                <span>{categories.length} Curated Topics</span>
              </span>
            </div>
          </div>
        </div>
      </section>

      <BlogListClient
        posts={posts}
        meta={meta}
        categories={categories}
        categoryCounts={categoryCounts}
        totalCount={totalCount}
        activeCategory={category}
        activeTag={tag}
        activeQuery={q}
        searchCorpus={searchCorpus}
        searchInsights={searchInsights}
      />

      <MediaCta />
    </div>
  );
}
