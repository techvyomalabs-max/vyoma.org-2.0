'use client';

import { useState } from 'react';
import { Button } from '@/components/common/Button';
import { TestimonialMasonry } from './TestimonialMasonry';
import { initialVisibleCount, getVisibleItems, hasMoreTestimonials, nextVisibleCount, toLoadMoreBatches } from './testimonialLoadMore.mjs';

// QA Bug 19 Stage 5A — the only client-interactive piece of
// app/(public)/media/testimonials/page.js's "All Testimonials" section.
// Kept as its own small Client Component specifically so the surrounding
// page stays a Server Component (preserves its existing server-side
// `getTestimonials()` fetch, `metadata` export, and `dynamic =
// 'force-dynamic'` — none of which are available/meaningful inside a
// Client Component). `items` is passed in already active-filtered (via
// contentArrays.js's existing toActiveContentArray()) by the page; this
// component only ever slices that already-final array, it does not
// re-filter or otherwise alter which testimonials are eligible to show.
export function TestimonialsAllGrid({ items }) {
  const [visibleCount, setVisibleCount] = useState(() => initialVisibleCount(items.length));
  const visible = getVisibleItems(items, visibleCount);
  const showLoadMore = hasMoreTestimonials(items, visibleCount);

  return (
    <>
      {/* BUG-04 originally fixed stretched cards with items-start, but a
          grid row was still as tall as its tallest card, leaving large gaps
          under short cards. Each Load more batch is now its own
          content-height masonry block (TestimonialMasonry.jsx), so cards
          never stretch, rows never leave gaps, and already-visible cards do
          not move when another batch is appended. */}
      <div className="flex flex-col gap-6">
        {toLoadMoreBatches(visible).map((batch, index) => (
          <TestimonialMasonry key={index} items={batch} />
        ))}
      </div>
      {showLoadMore && (
        <div className="mt-8 flex justify-center">
          <Button
            type="button"
            variant="outline"
            onClick={() => setVisibleCount((count) => nextVisibleCount(count, items.length))}
          >
            Load more
          </Button>
        </div>
      )}
    </>
  );
}
