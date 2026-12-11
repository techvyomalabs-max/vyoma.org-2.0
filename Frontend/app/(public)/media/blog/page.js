import Image from 'next/image';
import { getBlogPosts, getBlogCategories } from '@/services/blogService';
import { MediaCta } from '@/components/sections/media/MediaCta';
import { BlogListClient } from '@/components/sections/media/BlogListClient';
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

function matchesSearch(post, q) {
  const needle = q.toLowerCase();
  const haystack = [
    post.title,
    post.excerpt,
    ...(post.categories || []),
    ...(post.tags || []),
    String(post.body || '').replace(/<[^>]+>/g, ' '),
  ]
    .join(' ')
    .toLowerCase();
  return haystack.includes(needle);
}

// Phase E: category filtering, search (?q=), tag filtering and pagination
// are server-driven via URL searchParams.
export default async function BlogPage({ searchParams }) {
  const sp = await searchParams;
  const category = sp?.category || null;
  const tag = sp?.tag || null;
  const q = typeof sp?.q === 'string' ? sp.q.trim() : '';
  const page = Math.max(1, Number(sp?.page) || 1);

  const [pagedResult, categories, { items: allPosts, meta: allMeta }] = await Promise.all([
    q ? Promise.resolve(null) : getBlogPosts({ category, tag, page, limit: PAGE_SIZE }),
    getBlogCategories(),
    getBlogPosts({ limit: 50 }),
  ]);

  let posts;
  let meta;
  if (q) {
    let filtered = allPosts.filter((p) => matchesSearch(p, q));
    if (category) filtered = filtered.filter((p) => p.categories?.includes(category));
    if (tag) filtered = filtered.filter((p) => p.tags?.includes(tag));
    const total = filtered.length;
    const start = (page - 1) * PAGE_SIZE;
    posts = filtered.slice(start, start + PAGE_SIZE);
    meta = { page, limit: PAGE_SIZE, total };
  } else {
    posts = pagedResult.items;
    meta = pagedResult.meta;
  }

  const categoryCounts = {};
  for (const post of allPosts) {
    for (const c of post.categories || []) {
      categoryCounts[c] = (categoryCounts[c] || 0) + 1;
    }
  }
  const totalCount = allMeta?.total || allPosts.length;
  const recentPosts = allPosts.slice(0, 4);

  return (
    <div className="font-sans">
      {/* Editorial Knowledge Hub Hero Banner aligned with Vyoma theme */}
      <section className="relative overflow-hidden border-b border-[var(--border-subtle)] bg-sky-tint px-4 py-7 sm:px-8 sm:py-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,var(--color-sky-mist),transparent_68%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-16 -top-12 h-48 w-48 rounded-full bg-gradient-to-br from-sky-mist to-transparent blur-2xl"
        />

        <div className="relative mx-auto grid max-w-[1280px] grid-cols-1 items-center gap-6 md:grid-cols-[1.2fr_0.9fr] lg:gap-10">
          <div className="min-w-0">
            <div className="mb-2.5 inline-flex items-center gap-2 rounded-full border border-vyoma-blue/15 bg-white/85 px-3 py-0.5 font-sans text-xs font-bold uppercase tracking-eyebrow text-teal shadow-sm backdrop-blur-sm">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
              <span>Knowledge Hub · Media</span>
            </div>
            <h1 className="font-display text-3xl font-semibold leading-[1.12] tracking-tight text-vyoma-blue-deep sm:text-[40px]">
              Vyoma Blog
            </h1>
            <div
              aria-hidden="true"
              className="mt-3 h-1 w-14 rounded-full bg-gradient-to-r from-vyoma-blue via-teal to-amber-gold"
            />
            <p className="mt-3 max-w-[580px] font-sans text-sm leading-relaxed text-charcoal/85 sm:text-base">
              Insights, inspiration, and knowledge from classrooms, research, and the world of Sanskrit &amp; beyond.
            </p>
          </div>

          {/* Right Editorial Highlight Collage matching screenshot hero motif */}
          <div className="hidden md:block">
            <div className="relative overflow-hidden rounded-2xl border border-white/95 bg-white/80 p-2 shadow-card ring-1 ring-vyoma-blue/10 backdrop-blur-md">
              <div className="relative aspect-[16/7] w-full overflow-hidden rounded-xl bg-sky-mist">
                <Image
                  src="/images/hero-4.png"
                  alt="Vyoma Knowledge Hub and Sanskrit manuscript research"
                  fill
                  sizes="440px"
                  className="object-cover"
                  priority
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-r from-vyoma-blue-darker/45 via-transparent to-vyoma-blue-darker/25"
                />
                <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-vyoma-blue-darker/70 px-3 py-1 font-sans text-[11px] font-semibold text-white backdrop-blur-md">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                    <span>Saṃskṛta · IKS · Research</span>
                  </span>
                  <span className="rounded-full border border-white/30 bg-white/90 px-2.5 py-0.5 font-sans text-[11px] font-bold text-vyoma-blue-deep shadow-sm">
                    {totalCount} {totalCount === 1 ? 'Article' : 'Articles'}
                  </span>
                </div>
              </div>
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
        recentPosts={recentPosts}
      />

      <MediaCta />
    </div>
  );
}
