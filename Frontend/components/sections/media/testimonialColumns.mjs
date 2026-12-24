// Pure placement logic for the All Testimonials masonry (no DOM, no React),
// so it can be unit-tested directly. TestimonialsAllGrid.jsx measures the
// real rendered cards and passes plain numbers in.
//
// Why explicit columns: a single CSS multi-column block rebalances every
// column whenever items are appended, so cards a visitor has already read
// would jump on "Load more"; separate blocks per batch avoid that but leave
// a gap at every batch boundary. Explicit columns let existing cards stay
// exactly where they are while new cards are appended to the shortest
// columns, keeping a uniform gap and no batch boundaries.

// Groups already-rendered cards into `count` columns by their horizontal
// position (nearest column start), each column ordered top to bottom.
// `cards` is [{ index, left, top }] in container-relative pixels.
export function groupIntoColumns(cards, count, columnWidth, gap) {
  const n = Math.max(1, Math.floor(count) || 1);
  const columns = Array.from({ length: n }, () => []);
  const step = columnWidth + gap;
  for (const card of cards) {
    const col = step > 0 ? Math.min(n - 1, Math.max(0, Math.round(card.left / step))) : 0;
    columns[col].push(card);
  }
  return columns.map((col) => col.sort((a, b) => a.top - b.top || a.index - b.index).map((c) => c.index));
}

// Appends new cards, in order, each to the currently shortest column
// (leftmost on ties). Existing column contents are never reordered, so no
// visible card moves. `heights` are the columns' current content heights;
// `items` is [{ index, height }]. Returns new column arrays.
export function appendToShortestColumns(columns, heights, items, gap) {
  const next = columns.map((col) => [...col]);
  const h = next.map((_, i) => (Number.isFinite(heights[i]) ? heights[i] : 0));
  for (const item of items) {
    let target = 0;
    for (let i = 1; i < next.length; i += 1) if (h[i] < h[target] - 0.5) target = i;
    h[target] += (next[target].length ? gap : 0) + Math.max(0, item.height || 0);
    next[target].push(item.index);
  }
  return next;
}

// Column count for a viewport width, matching the Tailwind classes used by
// the server-rendered layout: 1 below md (768px), 2 below lg (1024px), else 3.
export function columnCountForWidth(width) {
  if (width >= 1024) return 3;
  if (width >= 768) return 2;
  return 1;
}
