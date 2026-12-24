'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@/components/common/Button';
import { TestimonialCard } from './TestimonialCard';
import { initialVisibleCount, getVisibleItems, hasMoreTestimonials, nextVisibleCount } from './testimonialLoadMore.mjs';
import { groupIntoColumns, appendToShortestColumns, columnCountForWidth } from './testimonialColumns.mjs';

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
//
// Layout (testimonial whitespace fix): every card keeps its own content
// height with a uniform 24px gap; text is never clamped.
// - Initial render (server and client identical, so no hydration shift):
//   one CSS multi-column block, 1/2/3 columns by breakpoint.
// - After "Load more" at 2-3 columns: explicit columns. Each visible card
//   keeps the column and position it already had; the new cards are first
//   rendered invisibly at the real column width, measured, and appended to
//   the shortest columns before the browser paints -- so nothing visible
//   moves and there is no gap between batches.
// - One column (mobile) never needs this: it stays a single list in CMS
//   order. Resizing across a breakpoint re-places cards for the new width.
// Focus moves to the first newly loaded card so keyboard and screen-reader
// users continue from there.
const GAP = 24;
const CARD_WRAPPER = 'rounded-md focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-vyoma-blue';

function useColumnCount() {
  const [count, setCount] = useState(null);
  useEffect(() => {
    const update = () => setCount(columnCountForWidth(window.innerWidth));
    update();
    const queries = ['(min-width: 768px)', '(min-width: 1024px)'].map((q) => window.matchMedia(q));
    queries.forEach((mq) => mq.addEventListener('change', update));
    return () => queries.forEach((mq) => mq.removeEventListener('change', update));
  }, []);
  return count;
}

export function TestimonialsAllGrid({ items }) {
  const [visibleCount, setVisibleCount] = useState(() => initialVisibleCount(items.length));
  const visible = getVisibleItems(items, visibleCount);
  const showLoadMore = hasMoreTestimonials(items, visibleCount);
  const columnCount = useColumnCount();

  // null = CSS multi-column mode; otherwise { count, columns: index[][], pending: index[] }.
  const [layout, setLayout] = useState(null);
  const containerRef = useRef(null);
  const columnRefs = useRef([]);
  const measureRef = useRef(null);
  const cardRefs = useRef(new Map());
  const focusIndexRef = useRef(null);

  const setCardRef = useCallback((index) => (el) => {
    if (el) cardRefs.current.set(index, el);
    else cardRefs.current.delete(index);
  }, []);

  const loadMore = () => {
    const next = nextVisibleCount(visibleCount, items.length);
    const newIndexes = Array.from({ length: next - visibleCount }, (_, i) => visibleCount + i);
    focusIndexRef.current = newIndexes[0] ?? null;
    const count = columnCount ?? 1;
    if (count > 1) {
      let columns = layout?.columns;
      if (!columns) {
        // Read where the browser placed each visible card in the CSS
        // multi-column block, so switching to explicit columns moves nothing.
        const box = containerRef.current.getBoundingClientRect();
        const columnWidth = (box.width - GAP * (count - 1)) / count;
        const cards = [];
        cardRefs.current.forEach((el, index) => {
          const r = el.getBoundingClientRect();
          cards.push({ index, left: r.left - box.left, top: r.top - box.top });
        });
        columns = groupIntoColumns(cards, count, columnWidth, GAP);
      }
      setLayout({ count, columns, pending: newIndexes });
    }
    setVisibleCount(next);
  };

  // Viewport crossed a breakpoint: re-place every visible card for the new
  // column count (a resize is the only time cards may move).
  useEffect(() => {
    if (!layout || columnCount == null || columnCount === layout.count) return;
    if (columnCount === 1) setLayout(null);
    else setLayout({ count: columnCount, columns: Array.from({ length: columnCount }, () => []), pending: visible.map((_, i) => i) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [columnCount]);

  // Place pending (invisibly measured) cards before paint.
  useLayoutEffect(() => {
    if (!layout || !layout.pending.length) return;
    const heights = layout.columns.map((_, i) => columnRefs.current[i]?.offsetHeight ?? 0);
    const measured = layout.pending.map((index) => ({
      index,
      height: measureRef.current?.querySelector(`[data-measure-index="${index}"]`)?.offsetHeight ?? 0,
    }));
    setLayout({ count: layout.count, columns: appendToShortestColumns(layout.columns, heights, measured, GAP), pending: [] });
  }, [layout]);

  // After a Load more has been placed, continue keyboard focus from the
  // first new card (without scrolling the page).
  useEffect(() => {
    const index = focusIndexRef.current;
    if (index == null || layout?.pending?.length) return;
    const el = cardRefs.current.get(index);
    if (el) {
      el.focus({ preventScroll: true });
      focusIndexRef.current = null;
    }
  }, [layout, visibleCount]);

  const renderCard = (index) => {
    const item = visible[index];
    if (!item) return null;
    return (
      <div key={item.id ?? item.name} ref={setCardRef(index)} tabIndex={-1} data-card-index={index} className={CARD_WRAPPER}>
        <TestimonialCard item={item} />
      </div>
    );
  };

  return (
    <>
      {layout ? (
        <div ref={containerRef} className="relative flex items-start gap-6 pt-1.5" data-testid="testimonial-columns">
          {layout.columns.map((column, c) => (
            <div key={c} ref={(el) => { columnRefs.current[c] = el; }} className="flex min-w-0 flex-1 flex-col gap-6">
              {column.map(renderCard)}
            </div>
          ))}
          {layout.pending.length > 0 && (
            // Invisible measuring row at the real column width; removed in
            // the same frame once the cards are placed.
            <div
              ref={measureRef}
              aria-hidden="true"
              className="pointer-events-none invisible absolute left-0 top-0"
              style={{ width: `calc((100% - ${GAP * (layout.count - 1)}px) / ${layout.count})` }}
            >
              {layout.pending.map((index) => {
                const item = visible[index];
                return item ? (
                  <div key={item.id ?? item.name} data-measure-index={index}>
                    <TestimonialCard item={item} />
                  </div>
                ) : null;
              })}
            </div>
          )}
        </div>
      ) : (
        <div ref={containerRef} className="-mb-6 columns-1 gap-6 pt-1.5 md:columns-2 lg:columns-3" data-testid="testimonial-masonry">
          {visible.map((item, index) => (
            <div key={item.id ?? item.name} className="mb-6 break-inside-avoid">
              {renderCard(index)}
            </div>
          ))}
        </div>
      )}
      {showLoadMore && (
        <div className="mt-8 flex justify-center">
          <Button type="button" variant="outline" onClick={loadMore}>
            Load more
          </Button>
        </div>
      )}
    </>
  );
}
