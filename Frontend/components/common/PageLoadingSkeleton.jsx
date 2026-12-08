// PERF-02 — a reusable, generic page-loading skeleton. Next.js's
// app/(public)/loading.js (the one place this is used today) renders this
// automatically while a route segment's own async server work is still in
// flight, replacing what would otherwise be a blank white area during a
// slower navigation -- the public site has no client-side data-fetching
// components of its own (every page fetches server-side before first
// paint), so a route-level loading.js is the one real "loading state"
// this site has to fill in.
//
// Only existing approved tokens (sky-mist, border-subtle) are used --
// never a new colour. Uses Tailwind's own built-in `animate-pulse` utility
// (no styled-jsx, no custom keyframes, no 'use client' needed -- this
// stays a plain Server Component, consistent with app/(public)/loading.js
// itself and every other public page) with the `motion-reduce:` variant
// disabling the animation entirely under prefers-reduced-motion.
const SKELETON_BLOCK = 'animate-pulse rounded-md bg-sky-mist motion-reduce:animate-none';

export function PageLoadingSkeleton() {
  return (
    <div className="px-8 py-16" aria-hidden="true">
      <div className="mx-auto max-w-[1100px]">
        <div className={`mx-auto mb-4 h-10 w-2/3 ${SKELETON_BLOCK}`} />
        <div className={`mx-auto mb-10 h-5 w-1/2 ${SKELETON_BLOCK}`} />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className={`h-[220px] border border-[var(--border-subtle)] ${SKELETON_BLOCK}`} />
          ))}
        </div>
      </div>
    </div>
  );
}
