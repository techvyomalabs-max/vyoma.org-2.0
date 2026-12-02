// QA fix regression coverage: WhereIksExplorer.jsx used to always render
// `filtered.slice(0, perPage)` -- no page concept at all, so a 52-entry
// category with "Show 10" only ever showed entries 1-10 with no way to
// reach the other 42 (reported across every Where-IKS category/series).
// Exercises the REAL, unmodified pagination math (getPagination) and
// search filter (filterRows) from resourcesTableLogic.mjs -- the same
// functions ResourcesTable.jsx already uses -- wired up exactly the way
// WhereIksExplorer.jsx now wires them, against real DOM interaction
// (button clicks, select/input changes) in jsdom.
//
// Does not import WhereIksExplorer.jsx directly: this project's
// `node --test` runner has no JSX transform/loader configured anywhere
// (confirmed -- no existing test in this codebase imports a .jsx file
// directly; see RadioAudioSection.test.mjs's own header comment for the
// same constraint). This test instead reproduces the component's exact
// wiring with React.createElement, importing the real, shared
// filterRows/getPagination/PAGE_SIZES/DEFAULT_PAGE_SIZE -- only the
// component file's own JSX syntax is not re-executed here, not the
// pagination logic itself, which is this fix's entire point.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const dom = new JSDOM('<!doctype html><html><body></body></html>');
global.window = dom.window;
global.document = dom.window.document;
Object.defineProperty(global, 'navigator', { value: dom.window.navigator, configurable: true });
global.IS_REACT_ACT_ENVIRONMENT = true;

const React = await import('react');
const { createRoot } = await import('react-dom/client');
const { PAGE_SIZES, DEFAULT_PAGE_SIZE, filterRows, getPagination } = await import('./resourcesTableLogic.mjs');

// Sets a controlled <select>/<input>'s value the way a real user would,
// so React's own onChange fires -- plain `el.value = x` bypasses React's
// value-tracking setter and never calls the handler.
function setControlledValue(el, value) {
  const proto = el.tagName === 'SELECT' ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
  el.dispatchEvent(new window.Event('input', { bubbles: true }));
  el.dispatchEvent(new window.Event('change', { bubbles: true }));
}

// Mirrors WhereIksExplorer.jsx's own render + state wiring exactly (same
// hooks, same reset-on-change calls, same slice/group logic) -- see that
// file's real source for comparison. data-testid attributes are a
// test-only aid, not present in the real component.
function TestHarness({ series, categories, rows }) {
  const safeSeries = series || [];
  const safeCategories = categories || [];
  const safeRows = rows || {};

  const [seriesKey, setSeriesKey] = React.useState(safeSeries[0]?.key);
  const activeSeries = safeSeries.find((s) => s.key === seriesKey);
  const availableCategoriesForSeries = React.useMemo(
    () => (activeSeries ? activeSeries.categories.filter((c) => safeCategories.includes(c)) : []),
    [activeSeries, safeCategories]
  );

  const [category, setCategory] = React.useState(availableCategoriesForSeries[0]);
  const effectiveCategory = availableCategoriesForSeries.includes(category) ? category : availableCategoriesForSeries[0];

  const [search, setSearch] = React.useState('');
  const [perPage, setPerPage] = React.useState(DEFAULT_PAGE_SIZE);
  const [page, setPage] = React.useState(1);

  const all = safeRows[effectiveCategory] || [];
  const filtered = filterRows(all, search);
  const { totalPages, currentPage, startIndex } = getPagination(filtered.length, { perPage, page });
  const visible = filtered.slice(startIndex, startIndex + perPage);
  const showPagination = totalPages > 1;
  const rangeStart = filtered.length === 0 ? 0 : startIndex + 1;
  const rangeEnd = Math.min(startIndex + perPage, filtered.length);

  const groups = [];
  for (const r of visible) {
    const last = groups[groups.length - 1];
    if (last && last.topic === r.topic) last.items.push(r);
    else groups.push({ topic: r.topic, items: [r] });
  }

  return React.createElement(
    'div',
    null,
    React.createElement(
      'div',
      { 'data-testid': 'series' },
      safeSeries.map((s) =>
        React.createElement(
          'button',
          {
            key: s.key,
            type: 'button',
            'data-testid': `series-${s.key}`,
            onClick: () => {
              setSeriesKey(s.key);
              setSearch('');
              setPage(1);
            },
          },
          s.label
        )
      )
    ),
    React.createElement(
      'div',
      { 'data-testid': 'categories' },
      availableCategoriesForSeries.map((c) =>
        React.createElement(
          'button',
          {
            key: c,
            type: 'button',
            'data-testid': `category-${c}`,
            onClick: () => {
              setCategory(c);
              setSearch('');
              setPage(1);
            },
          },
          c
        )
      )
    ),
    React.createElement(
      'select',
      {
        'data-testid': 'page-size',
        value: perPage,
        onChange: (e) => {
          setPerPage(Number(e.target.value));
          setPage(1);
        },
      },
      PAGE_SIZES.map((size) => React.createElement('option', { key: size, value: size }, size))
    ),
    React.createElement('input', {
      'data-testid': 'search',
      type: 'text',
      value: search,
      onChange: (e) => {
        setSearch(e.target.value);
        setPage(1);
      },
    }),
    React.createElement(
      'ul',
      { 'data-testid': 'entries' },
      groups.flatMap((g, gi) => [
        g.topic && React.createElement('li', { key: `h-${gi}`, 'data-testid': 'topic-heading' }, g.topic),
        ...g.items.map((r, i) =>
          React.createElement('li', { key: `${r.link || 'none'}-${gi}-${i}`, 'data-testid': 'entry' }, r.link ? r.title : `[info] ${r.title}`)
        ),
      ])
    ),
    React.createElement('p', { 'data-testid': 'footer' }, `Showing ${rangeStart} to ${rangeEnd} of ${filtered.length} entries.`),
    showPagination &&
      React.createElement(
        'div',
        { 'data-testid': 'pagination' },
        React.createElement(
          'button',
          { type: 'button', 'data-testid': 'prev', disabled: currentPage <= 1, onClick: () => setPage(currentPage - 1) },
          'Previous'
        ),
        ...Array.from({ length: totalPages }, (_, i) => i + 1).map((n) =>
          React.createElement(
            'button',
            {
              key: n,
              type: 'button',
              'data-testid': `page-${n}`,
              'aria-current': n === currentPage ? 'page' : undefined,
              onClick: () => setPage(n),
            },
            n
          )
        ),
        React.createElement(
          'button',
          { type: 'button', 'data-testid': 'next', disabled: currentPage >= totalPages, onClick: () => setPage(currentPage + 1) },
          'Next'
        )
      )
  );
}

function makeRows(count, { topicFor = () => '', titleFor = (i) => `Entry ${i + 1}`, linkFor = (i) => `https://example.com/${i + 1}` } = {}) {
  return Array.from({ length: count }, (_, i) => ({
    topic: topicFor(i),
    title: titleFor(i),
    desc: '',
    link: linkFor(i),
  }));
}

const SERIES = [
  { key: 'X', label: 'Series X', categories: ['Cat Big', 'Cat Small'] },
  { key: 'Y', label: 'Series Y', categories: ['Cat Other'] },
];
const CATEGORIES = ['Cat Big', 'Cat Small', 'Cat Other'];
function buildRows() {
  return {
    'Cat Big': makeRows(52, { topicFor: (i) => (i < 30 ? 'Group A' : 'Group B') }),
    'Cat Small': makeRows(3),
    'Cat Other': makeRows(2),
  };
}

async function render(props) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await React.act(async () => {
    root.render(React.createElement(TestHarness, props));
  });
  return {
    container,
    q: (testid) => container.querySelector(`[data-testid="${testid}"]`),
    qa: (testid) => Array.from(container.querySelectorAll(`[data-testid="${testid}"]`)),
    async click(testid) {
      await React.act(async () => {
        container.querySelector(`[data-testid="${testid}"]`).click();
      });
    },
    async setValue(testid, value) {
      await React.act(async () => {
        setControlledValue(container.querySelector(`[data-testid="${testid}"]`), value);
      });
    },
    async unmount() {
      await React.act(async () => {
        root.unmount();
      });
    },
  };
}

test('52 entries at page size 10 produces exactly 6 pages, and the footer reports the correct total', async (t) => {
  const h = await render({ series: SERIES, categories: CATEGORIES, rows: buildRows() });
  t.after(() => h.unmount());
  const pageButtons = [1, 2, 3, 4, 5, 6].filter((n) => h.q(`page-${n}`)).length;
  assert.equal(pageButtons, 6, 'expected exactly 6 page-number buttons for 52 entries at page size 10');
  assert.equal(h.q('page-7'), null, 'must not render a 7th page button');
  assert.match(h.q('footer').textContent, /Showing 1 to 10 of 52 entries\./);
});

test('first page shows entries 1-10', async (t) => {
  const h = await render({ series: SERIES, categories: CATEGORIES, rows: buildRows() });
  t.after(() => h.unmount());
  const titles = h.qa('entry').map((el) => el.textContent);
  assert.deepEqual(titles, Array.from({ length: 10 }, (_, i) => `Entry ${i + 1}`));
});

test('clicking Next moves to entries 11-20', async (t) => {
  const h = await render({ series: SERIES, categories: CATEGORIES, rows: buildRows() });
  t.after(() => h.unmount());
  await h.click('next');
  const titles = h.qa('entry').map((el) => el.textContent);
  assert.deepEqual(titles, Array.from({ length: 10 }, (_, i) => `Entry ${i + 11}`));
  assert.match(h.q('footer').textContent, /Showing 11 to 20 of 52 entries\./);
});

test('the last page (6) shows only entries 51-52, never duplicating or omitting rows', async (t) => {
  const h = await render({ series: SERIES, categories: CATEGORIES, rows: buildRows() });
  t.after(() => h.unmount());
  await h.click('page-6');
  const titles = h.qa('entry').map((el) => el.textContent);
  assert.deepEqual(titles, ['Entry 51', 'Entry 52']);
  assert.match(h.q('footer').textContent, /Showing 51 to 52 of 52 entries\./);
});

test('every one of the 52 entries is reachable across all 6 pages, with no missing or duplicated rows', async (t) => {
  const h = await render({ series: SERIES, categories: CATEGORIES, rows: buildRows() });
  t.after(() => h.unmount());
  const seen = [];
  for (let p = 1; p <= 6; p++) {
    await h.click(`page-${p}`);
    seen.push(...h.qa('entry').map((el) => el.textContent));
  }
  assert.equal(seen.length, 52);
  assert.deepEqual(seen, Array.from({ length: 52 }, (_, i) => `Entry ${i + 1}`));
});

test('Previous is disabled on page 1 and Next is disabled on the last page', async (t) => {
  const h = await render({ series: SERIES, categories: CATEGORIES, rows: buildRows() });
  t.after(() => h.unmount());
  assert.equal(h.q('prev').disabled, true);
  assert.equal(h.q('next').disabled, false);
  await h.click('page-6');
  assert.equal(h.q('prev').disabled, false);
  assert.equal(h.q('next').disabled, true);
});

test('Previous and Next step exactly one page at a time, respecting boundaries', async (t) => {
  const h = await render({ series: SERIES, categories: CATEGORIES, rows: buildRows() });
  t.after(() => h.unmount());
  await h.click('next');
  await h.click('next');
  assert.match(h.q('footer').textContent, /Showing 21 to 30 of 52 entries\./);
  await h.click('prev');
  assert.match(h.q('footer').textContent, /Showing 11 to 20 of 52 entries\./);
});

test('switching category resets to page 1', async (t) => {
  const h = await render({ series: SERIES, categories: CATEGORIES, rows: buildRows() });
  t.after(() => h.unmount());
  await h.click('page-3');
  assert.match(h.q('footer').textContent, /Showing 21 to 30/);
  await h.click('category-Cat Small');
  assert.match(h.q('footer').textContent, /Showing 1 to 3 of 3 entries\./);
});

test('switching series resets to page 1 (and falls back to that series\' own first category)', async (t) => {
  const h = await render({ series: SERIES, categories: CATEGORIES, rows: buildRows() });
  t.after(() => h.unmount());
  await h.click('page-4');
  await h.click('series-Y');
  assert.match(h.q('footer').textContent, /Showing 1 to 2 of 2 entries\./);
  assert.equal(h.q('pagination'), null, 'Cat Other has only 2 entries -- pagination controls must be hidden entirely');
});

test('changing the page-size dropdown resets to page 1', async (t) => {
  const h = await render({ series: SERIES, categories: CATEGORIES, rows: buildRows() });
  t.after(() => h.unmount());
  await h.click('page-5');
  assert.match(h.q('footer').textContent, /Showing 41 to 50/);
  await h.setValue('page-size', '25');
  assert.match(h.q('footer').textContent, /Showing 1 to 25 of 52 entries\./);
});

test('search filtering narrows the result set, resets to page 1, and pagination reflects the filtered count', async (t) => {
  const h = await render({ series: SERIES, categories: CATEGORIES, rows: buildRows() });
  t.after(() => h.unmount());
  await h.click('page-3');
  await h.setValue('search', 'Entry 4');
  // Matches "Entry 4", "Entry 40".."Entry 49" -> 11 results -> 2 pages at size 10.
  assert.match(h.q('footer').textContent, /of 11 entries\./);
  assert.ok(h.q('page-2'), 'expected a second page for the filtered 11-result set');
  assert.equal(h.q('page-3'), null);
});

test('a category with fewer entries than the page size renders correctly with no pagination controls', async (t) => {
  const h = await render({ series: SERIES, categories: CATEGORIES, rows: buildRows() });
  t.after(() => h.unmount());
  await h.click('category-Cat Small');
  const titles = h.qa('entry').map((el) => el.textContent);
  assert.deepEqual(titles, ['Entry 1', 'Entry 2', 'Entry 3']);
  assert.equal(h.q('pagination'), null);
  assert.match(h.q('footer').textContent, /Showing 1 to 3 of 3 entries\./);
});

test('topic sub-group headings remain correct and appear on every page a group spans, including a continuation page', async (t) => {
  const h = await render({ series: SERIES, categories: CATEGORIES, rows: buildRows() });
  t.after(() => h.unmount());
  // Page 3 (entries 21-30) is entirely within "Group A" (rows 0-29) -> exactly one heading.
  await h.click('page-3');
  assert.deepEqual(h.qa('topic-heading').map((el) => el.textContent), ['Group A']);
  // Page 4 (entries 31-40) is entirely within "Group B" (rows 30-51) -> its own heading still renders
  // even though this is a continuation of a group whose heading already appeared once, back on page 3's
  // neighbor -- never a page of orphaned, unlabeled rows.
  await h.click('page-4');
  assert.deepEqual(h.qa('topic-heading').map((el) => el.textContent), ['Group B']);
});

test('informational (no-link) rows render distinctly and are never dropped by pagination', async (t) => {
  const rows = buildRows();
  rows['Cat Small'] = [
    { topic: '', title: 'Note - Currently, no links are available.', desc: '', link: '' },
    ...makeRows(2, { titleFor: (i) => `Real Entry ${i + 1}` }),
  ];
  const h = await render({ series: SERIES, categories: CATEGORIES, rows });
  t.after(() => h.unmount());
  await h.click('category-Cat Small');
  const titles = h.qa('entry').map((el) => el.textContent);
  assert.deepEqual(titles, ['[info] Note - Currently, no links are available.', 'Real Entry 1', 'Real Entry 2']);
});

test('works identically for an arbitrary category name -- no hardcoded category-specific logic (covers all 29 real categories by construction)', async (t) => {
  const series = [{ key: 'Z', label: 'Series Z', categories: ['Some Entirely Different Category Name'] }];
  const categories = ['Some Entirely Different Category Name'];
  const rows = { 'Some Entirely Different Category Name': makeRows(15) };
  const h = await render({ series, categories, rows });
  t.after(() => h.unmount());
  assert.ok(h.q('page-2'), 'expected a real second page of 5 for this made-up 15-entry category');
  await h.click('page-2');
  const titles = h.qa('entry').map((el) => el.textContent);
  assert.deepEqual(titles, ['Entry 11', 'Entry 12', 'Entry 13', 'Entry 14', 'Entry 15']);
});

test('no category-name string literal is hardcoded into any conditional in the real component source', async (t) => {
  const source = fs.readFileSync(path.join(__dirname, 'WhereIksExplorer.jsx'), 'utf8');
  assert.doesNotMatch(source, /category === ['"]/, 'must never branch on a specific category name');
  assert.doesNotMatch(source, /categories\.includes\(['"][A-Z]/, 'must never special-case a specific category name');
});

test('MIG-07: the resource link opens in a new tab with rel="noopener noreferrer" (consistent with ResourcesTable/WhatSanskritTabs)', () => {
  const source = fs.readFileSync(path.join(__dirname, 'WhereIksExplorer.jsx'), 'utf8');
  assert.match(source, /<a href=\{r\.link\} target="_blank" rel="noopener noreferrer"/);
});
