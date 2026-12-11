import Link from 'next/link';
import { BlogCard } from './BlogCard';
import { NewsletterSubscribeForm } from './NewsletterSubscribeForm';

function pageHref({ category, tag, q, page } = {}) {
  const params = new URLSearchParams();
  if (category) params.set('category', category);
  if (tag) params.set('tag', tag);
  if (q) params.set('q', q);
  if (page && page > 1) params.set('page', String(page));
  const qs = params.toString();
  return qs ? `/media/blog?${qs}` : '/media/blog';
}

function CategoryIcon({ name = '' }) {
  const key = String(name).toLowerCase();
  if (key === 'all' || key === 'all posts') {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </svg>
    );
  }
  if (key.includes('story') || key.includes('stories') || key.includes('learn') || key.includes('resource') || key.includes('sanskrit')) {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
        <path d="M8 7h8M8 11h5" />
      </svg>
    );
  }
  if (key.includes('research') || key.includes('iks') || key.includes('corporate')) {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="11" cy="11" r="8" />
        <path d="m21 21-4.3-4.3" />
        <path d="M11 8v6M8 11h6" />
      </svg>
    );
  }
  if (key.includes('teach') || key.includes('class')) {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
        <path d="M6 12v5c3 3 9 3 12 0v-5" />
      </svg>
    );
  }
  if (key.includes('camp') || key.includes('yoga') || key.includes('wellness')) {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
      </svg>
    );
  }
  if (key.includes('communit') || key.includes('bhakti') || key.includes('spirit')) {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    );
  }
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2" />
      <path d="M18 14h-8M15 18h-5M10 6h8v4h-8V6Z" />
    </svg>
  );
}

const CATEGORY_ICON_TONES = [
  'text-vyoma-blue bg-sky-mist',
  'text-teal bg-sky-tint',
  'text-amber-gold bg-sky-tint',
  'text-vyoma-blue-deep bg-sky-mist',
];

function iconToneFor(name = '') {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return CATEGORY_ICON_TONES[hash % CATEGORY_ICON_TONES.length];
}

// Phase E: category filtering, search (?q=), tag filtering and pagination
// are all real server-driven navigation via URL query params.
export function BlogListClient({
  posts,
  meta,
  categories,
  categoryCounts = {},
  totalCount = 0,
  activeCategory,
  activeTag,
  activeQuery,
  recentPosts,
}) {
  const totalPages = Math.max(1, Math.ceil((meta?.total || 0) / (meta?.limit || 9)));
  const currentPage = meta?.page || 1;
  const hasFilters = Boolean(activeCategory || activeTag || activeQuery);
  const pageNumbers = Array.from({ length: totalPages }, (_, i) => i + 1);

  return (
    <>
      {/* Horizontal Category Filter Strip — matches visual flow from screenshot */}
      <section className="border-b border-[var(--border-subtle)] bg-white px-4 py-3.5 sm:px-8">
        <nav aria-label="Blog categories" className="mx-auto flex max-w-[1280px] items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
          <Link
            href={pageHref({ q: activeQuery, page: 1 })}
            prefetch={false}
            className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 font-sans text-[13px] font-semibold transition-all duration-[var(--duration-fast)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue ${
              !activeCategory
                ? 'border-vyoma-blue-deep bg-vyoma-blue-deep text-white shadow-sm'
                : 'border-[var(--border-subtle)] bg-white text-charcoal hover:border-vyoma-blue/50 hover:bg-sky-tint hover:text-vyoma-blue-deep'
            }`}
          >
            <CategoryIcon name="all posts" />
            <span>All Posts</span>
          </Link>

          {categories.map((c) => {
            const isActive = activeCategory === c;
            return (
              <Link
                key={c}
                href={pageHref({ category: c, tag: activeTag, q: activeQuery, page: 1 })}
                prefetch={false}
                className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 font-sans text-[13px] font-semibold transition-all duration-[var(--duration-fast)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue ${
                  isActive
                    ? 'border-vyoma-blue-deep bg-vyoma-blue-deep text-white shadow-sm'
                    : 'border-[var(--border-subtle)] bg-white text-charcoal hover:border-vyoma-blue/50 hover:bg-sky-tint hover:text-vyoma-blue-deep'
                }`}
              >
                <span className={isActive ? 'text-white' : 'text-vyoma-blue'}>
                  <CategoryIcon name={c} />
                </span>
                <span>{c}</span>
              </Link>
            );
          })}
        </nav>
      </section>

      {/* Main Content Workspace: 3-Column Card Grid + Structured Sidebar */}
      <section className="bg-sky-tint px-4 py-8 sm:px-8 sm:py-10">
        <div className="mx-auto grid max-w-[1280px] grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0">
            {hasFilters && (
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-vyoma-blue/20 bg-white px-4 py-3 font-sans text-sm text-charcoal shadow-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-vyoma-blue-deep">
                    {meta?.total || 0} {meta?.total === 1 ? 'article' : 'articles'} found
                  </span>
                  {activeCategory && (
                    <span className="rounded-full bg-sky-mist px-2.5 py-0.5 text-xs font-semibold text-vyoma-blue-deep">
                      Category: {activeCategory}
                    </span>
                  )}
                  {activeTag && (
                    <span className="rounded-full bg-sky-mist px-2.5 py-0.5 text-xs font-semibold text-vyoma-blue-deep">
                      #{activeTag}
                    </span>
                  )}
                  {activeQuery && (
                    <span className="rounded-full bg-sky-mist px-2.5 py-0.5 text-xs font-semibold text-vyoma-blue-deep">
                      Search: &ldquo;{activeQuery}&rdquo;
                    </span>
                  )}
                </div>
                <Link
                  href="/media/blog"
                  prefetch={false}
                  className="font-sans text-xs font-bold uppercase tracking-wide text-vyoma-blue hover:text-vyoma-blue-deep"
                >
                  Clear filters ×
                </Link>
              </div>
            )}

            {posts.length > 0 ? (
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {posts.map((post) => (
                  <BlogCard key={post.slug} post={post} />
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-white px-6 py-12 text-center shadow-card">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-sky-mist text-vyoma-blue">
                  <CategoryIcon name="research" />
                </div>
                <h2 className="font-display text-xl font-semibold text-vyoma-blue-deep">No matching articles found</h2>
                <p className="mx-auto mt-2 max-w-[420px] font-sans text-sm text-charcoal/75">
                  Try clearing your search term or selecting another category from the Knowledge Hub.
                </p>
                <Link
                  href="/media/blog"
                  prefetch={false}
                  className="mt-5 inline-flex items-center rounded-full bg-vyoma-blue px-5 py-2.5 font-sans text-sm font-semibold text-white transition-colors hover:bg-vyoma-blue-deep"
                >
                  View all articles
                </Link>
              </div>
            )}

            {totalPages > 1 && (
              <nav aria-label="Blog pagination" className="mt-8 flex flex-wrap items-center justify-center gap-2 font-sans text-sm">
                <Link
                  href={pageHref({ category: activeCategory, tag: activeTag, q: activeQuery, page: currentPage - 1 })}
                  prefetch={false}
                  aria-disabled={currentPage <= 1}
                  className={`rounded-full border border-[var(--border-subtle)] bg-white px-4 py-2 font-semibold text-vyoma-blue-deep shadow-sm transition-colors hover:border-vyoma-blue hover:bg-sky-mist ${
                    currentPage <= 1 ? 'pointer-events-none opacity-40' : ''
                  }`}
                >
                  ← Prev
                </Link>
                {pageNumbers.map((num) => (
                  <Link
                    key={num}
                    href={pageHref({ category: activeCategory, tag: activeTag, q: activeQuery, page: num })}
                    prefetch={false}
                    aria-current={num === currentPage ? 'page' : undefined}
                    className={`flex h-9 w-9 items-center justify-center rounded-full font-semibold transition-colors ${
                      num === currentPage
                        ? 'bg-vyoma-blue-deep text-white shadow-sm'
                        : 'border border-[var(--border-subtle)] bg-white text-charcoal hover:border-vyoma-blue hover:bg-sky-mist'
                    }`}
                  >
                    {num}
                  </Link>
                ))}
                <Link
                  href={pageHref({ category: activeCategory, tag: activeTag, q: activeQuery, page: currentPage + 1 })}
                  prefetch={false}
                  aria-disabled={currentPage >= totalPages}
                  className={`rounded-full border border-[var(--border-subtle)] bg-white px-4 py-2 font-semibold text-vyoma-blue-deep shadow-sm transition-colors hover:border-vyoma-blue hover:bg-sky-mist ${
                    currentPage >= totalPages ? 'pointer-events-none opacity-40' : ''
                  }`}
                >
                  Next →
                </Link>
              </nav>
            )}
          </div>

          <aside className="flex flex-col gap-6 lg:sticky lg:top-24">
            {/* Search Articles Box */}
            <form
              action="/media/blog"
              method="get"
              className="flex items-stretch overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-white p-1.5 shadow-card focus-within:border-vyoma-blue focus-within:ring-2 focus-within:ring-vyoma-blue/20"
            >
              {activeCategory && <input type="hidden" name="category" value={activeCategory} />}
              {activeTag && <input type="hidden" name="tag" value={activeTag} />}
              <input
                type="search"
                name="q"
                defaultValue={activeQuery || ''}
                placeholder="Search articles…"
                aria-label="Search blog articles"
                className="min-w-0 flex-1 bg-transparent px-3 py-2 font-sans text-sm text-charcoal placeholder:text-charcoal/55 focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Search articles"
                className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-vyoma-blue-deep text-white transition-colors hover:bg-vyoma-blue focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
              </button>
            </form>

            {/* Browse by Category Card */}
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-white p-5 shadow-card">
              <div className="border-b border-[var(--border-subtle)] pb-3">
                <h2 className="font-display text-lg font-semibold text-vyoma-blue-deep">Browse by Category</h2>
              </div>
              <ul className="mt-3 flex flex-col gap-1.5">
                <li>
                  <Link
                    href={pageHref({ q: activeQuery, page: 1 })}
                    prefetch={false}
                    className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 font-sans text-sm transition-colors ${
                      !activeCategory
                        ? 'bg-sky-tint font-bold text-vyoma-blue-deep ring-1 ring-vyoma-blue/20'
                        : 'text-charcoal hover:bg-sky-tint/70 hover:text-vyoma-blue-deep'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-mist text-vyoma-blue">
                        <CategoryIcon name="all posts" />
                      </span>
                      <span className="truncate">All Articles</span>
                    </span>
                    <span className="shrink-0 rounded-full bg-sky-mist px-2.5 py-0.5 text-xs font-bold text-vyoma-blue-deep tabular-nums">
                      {totalCount}
                    </span>
                  </Link>
                </li>
                {categories.map((c) => {
                  const isActive = activeCategory === c;
                  const count = categoryCounts[c] ?? 0;
                  return (
                    <li key={c}>
                      <Link
                        href={pageHref({ category: c, tag: activeTag, q: activeQuery, page: 1 })}
                        prefetch={false}
                        className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 font-sans text-sm transition-colors ${
                          isActive
                            ? 'bg-sky-tint font-bold text-vyoma-blue-deep ring-1 ring-vyoma-blue/20'
                            : 'text-charcoal hover:bg-sky-tint/70 hover:text-vyoma-blue-deep'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${iconToneFor(c)}`}>
                            <CategoryIcon name={c} />
                          </span>
                          <span className="truncate">{c}</span>
                        </span>
                        <span className="shrink-0 rounded-full bg-sky-tint px-2.5 py-0.5 text-xs font-bold text-vyoma-blue-deep tabular-nums">
                          {count}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Most Recent Card */}
            {recentPosts?.length > 0 && (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-white p-5 shadow-card">
                <div className="border-b border-[var(--border-subtle)] pb-3">
                  <h2 className="font-display text-lg font-semibold text-vyoma-blue-deep">Recent Stories</h2>
                </div>
                <ul className="mt-3 flex flex-col divide-y divide-[var(--border-subtle)]">
                  {recentPosts.map((p) => (
                    <li key={p.slug} className="py-2.5 first:pt-1 last:pb-0">
                      <Link
                        href={`/media/blog/${p.slug}`}
                        prefetch={false}
                        className="group flex items-start justify-between gap-2 font-sans text-[13.5px] font-medium leading-snug text-charcoal transition-colors hover:text-vyoma-blue"
                      >
                        <span className="line-clamp-2">{p.title}</span>
                        <span aria-hidden="true" className="mt-0.5 shrink-0 text-xs text-vyoma-blue/70 transition-transform group-hover:translate-x-0.5">
                          →
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Stay Connected Royal Navy Card — matches screenshot bottom-right card in Vyoma theme */}
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-vyoma-blue-deep via-vyoma-blue-darker to-vyoma-blue-deep p-6 text-center text-white shadow-card">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-10 left-1/2 h-32 w-32 -translate-x-1/2 rounded-full bg-sky-accent/15 blur-2xl"
              />
              <div className="relative">
                <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-amber-gold/40 bg-white/10 text-amber-gold">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 3c2.5 3.5 3.5 7 3.5 10.5S14 19 12 21c-2-2-3.5-4-3.5-7.5S9.5 6.5 12 3z" />
                    <path d="M12 21c-3.5-1-6.5-3.5-7.5-7 3.5 0 6 1.5 7.5 4" />
                    <path d="M12 21c3.5-1 6.5-3.5 7.5-7-3.5 0-6 1.5-7.5 4" />
                  </svg>
                </div>
                <h2 className="font-display text-xl font-semibold text-white">Stay Connected</h2>
                <p className="mt-1.5 mb-4 font-sans text-xs leading-relaxed text-white/85">
                  Get the latest articles, Sanskrit insights, and Vyoma updates in your inbox.
                </p>
                <NewsletterSubscribeForm variant="sidebar" />
              </div>
            </div>
          </aside>
        </div>
      </section>
    </>
  );
}
