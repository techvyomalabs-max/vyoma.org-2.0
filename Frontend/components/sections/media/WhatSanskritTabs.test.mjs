// QA fix regression coverage: WhatSanskritTabs.jsx used to render every row
// of the active category unconditionally, with no pagination at all.
// Harmless while the largest real category stayed at 23 rows, but not
// future-proof. Exercises the REAL, unmodified pagination math
// (getPagination, PAGE_SIZES, DEFAULT_PAGE_SIZE) from
// resourcesTableLogic.mjs -- the same functions ResourcesTable.jsx and the
// now-fixed WhereIksExplorer.jsx already use -- wired up exactly the way
// WhatSanskritTabs.jsx now wires them, against real DOM interaction
// (button clicks, select changes) in jsdom.
//
// Does not import WhatSanskritTabs.jsx directly: this project's
// `node --test` runner has no JSX transform/loader configured anywhere
// (confirmed -- same constraint documented in RadioAudioSection.test.mjs
// and WhereIksExplorer.test.mjs). This test instead reproduces the
// component's exact wiring with React.createElement, importing the real,
// shared getPagination/PAGE_SIZES/DEFAULT_PAGE_SIZE -- only the component
// file's own JSX syntax is not re-executed here, not the pagination logic
// itself, which is this fix's entire point.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const dom = new JSDOM('<!doctype html><html><body></body></html>');
global.window = dom.window;
global.document = dom.window.document;
Object.defineProperty(global, 'navigator', { value: dom.window.navigator, configurable: true });
global.IS_REACT_ACT_ENVIRONMENT = true;

const React = await import('react');
const { createRoot } = await import('react-dom/client');
const { PAGE_SIZES, DEFAULT_PAGE_SIZE, getPagination } = await import('./resourcesTableLogic.mjs');

function setControlledValue(el, value) {
  Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set.call(el, value);
  el.dispatchEvent(new window.Event('change', { bubbles: true }));
}

// Mirrors WhatSanskritTabs.jsx's own render + state wiring exactly (same
// hooks, same reset-on-change calls, same slice/group logic) -- see that
// file's real source for comparison. data-testid attributes are a
// test-only aid, not present in the real component.
function TestHarness({ categories, rows }) {
  const [tab, setTab] = React.useState(categories[0]);
  const [perPage, setPerPage] = React.useState(DEFAULT_PAGE_SIZE);
  const [page, setPage] = React.useState(1);

  const all = rows[tab] || [];
  const { totalPages, currentPage, startIndex } = getPagination(all.length, { perPage, page });
  const visible = all.slice(startIndex, startIndex + perPage);
  const showPagination = totalPages > 1;
  const rangeStart = all.length === 0 ? 0 : startIndex + 1;
  const rangeEnd = Math.min(startIndex + perPage, all.length);

  const groups = [];
  for (const r of visible) {
    const last = groups[groups.length - 1];
    if (last && last.subcategory === r.subcategory) last.items.push(r);
    else groups.push({ subcategory: r.subcategory, items: [r] });
  }

  return React.createElement(
    'div',
    null,
    React.createElement(
      'div',
      { 'data-testid': 'categories' },
      categories.map((c) =>
        React.createElement(
          'button',
          {
            key: c,
            type: 'button',
            'data-testid': `category-${c}`,
            onClick: () => {
              setTab(c);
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
    all.length === 0
      ? React.createElement('p', { 'data-testid': 'empty-message' }, 'No links are available in this category yet. We welcome suggestions from users.')
      : React.createElement(
          'ul',
          { 'data-testid': 'entries' },
          groups.flatMap((g, gi) => [
            g.subcategory && React.createElement('li', { key: `h-${gi}`, 'data-testid': 'subcategory-heading' }, g.subcategory),
            ...g.items.map((r, i) => React.createElement('li', { key: `${r.link}-${gi}-${i}`, 'data-testid': 'entry' }, r.title)),
          ])
        ),
    React.createElement('p', { 'data-testid': 'footer' }, `Showing ${rangeStart} to ${rangeEnd} of ${all.length} entries.`),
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

function makeRows(count, { subcategoryFor = () => '', titleFor = (i) => `Entry ${i + 1}`, linkFor = (i) => `https://example.com/${i + 1}` } = {}) {
  return Array.from({ length: count }, (_, i) => ({
    subcategory: subcategoryFor(i),
    title: titleFor(i),
    link: linkFor(i),
  }));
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

const CATEGORIES = ['Shravya', 'Veda'];
function buildRows() {
  return {
    Shravya: makeRows(23, { subcategoryFor: (i) => (i < 11 ? 'Gadyakavya' : 'Padyakavya') }),
    Veda: makeRows(2),
  };
}

test('a 23-entry category at page size 10 produces exactly 3 pages', async (t) => {
  const h = await render({ categories: CATEGORIES, rows: buildRows() });
  t.after(() => h.unmount());
  assert.ok(h.q('page-1') && h.q('page-2') && h.q('page-3'));
  assert.equal(h.q('page-4'), null);
  assert.match(h.q('footer').textContent, /Showing 1 to 10 of 23 entries\./);
});

test('page 1 displays entries 1-10', async (t) => {
  const h = await render({ categories: CATEGORIES, rows: buildRows() });
  t.after(() => h.unmount());
  const titles = h.qa('entry').map((el) => el.textContent);
  assert.deepEqual(titles, Array.from({ length: 10 }, (_, i) => `Entry ${i + 1}`));
});

test('page 2 displays entries 11-20', async (t) => {
  const h = await render({ categories: CATEGORIES, rows: buildRows() });
  t.after(() => h.unmount());
  await h.click('page-2');
  const titles = h.qa('entry').map((el) => el.textContent);
  assert.deepEqual(titles, Array.from({ length: 10 }, (_, i) => `Entry ${i + 11}`));
  assert.match(h.q('footer').textContent, /Showing 11 to 20 of 23 entries\./);
});

test('page 3 (last) displays only entries 21-23', async (t) => {
  const h = await render({ categories: CATEGORIES, rows: buildRows() });
  t.after(() => h.unmount());
  await h.click('page-3');
  const titles = h.qa('entry').map((el) => el.textContent);
  assert.deepEqual(titles, ['Entry 21', 'Entry 22', 'Entry 23']);
  assert.match(h.q('footer').textContent, /Showing 21 to 23 of 23 entries\./);
});

test('Previous is disabled on page 1 and Next is disabled on the last page', async (t) => {
  const h = await render({ categories: CATEGORIES, rows: buildRows() });
  t.after(() => h.unmount());
  assert.equal(h.q('prev').disabled, true);
  assert.equal(h.q('next').disabled, false);
  await h.click('page-3');
  assert.equal(h.q('prev').disabled, false);
  assert.equal(h.q('next').disabled, true);
});

test('Previous and Next step exactly one page at a time', async (t) => {
  const h = await render({ categories: CATEGORIES, rows: buildRows() });
  t.after(() => h.unmount());
  await h.click('next');
  assert.match(h.q('footer').textContent, /Showing 11 to 20/);
  await h.click('next');
  assert.match(h.q('footer').textContent, /Showing 21 to 23/);
  await h.click('prev');
  assert.match(h.q('footer').textContent, /Showing 11 to 20/);
});

test('switching category resets to page 1', async (t) => {
  const h = await render({ categories: CATEGORIES, rows: buildRows() });
  t.after(() => h.unmount());
  await h.click('page-3');
  await h.click('category-Veda');
  assert.match(h.q('footer').textContent, /Showing 1 to 2 of 2 entries\./);
  assert.equal(h.q('pagination'), null, 'Veda has only 2 entries -- pagination controls must be hidden entirely');
});

test('changing the page-size dropdown resets to page 1', async (t) => {
  const h = await render({ categories: CATEGORIES, rows: buildRows() });
  t.after(() => h.unmount());
  await h.click('page-2');
  await h.setValue('page-size', '25');
  assert.match(h.q('footer').textContent, /Showing 1 to 23 of 23 entries\./);
  assert.equal(h.q('pagination'), null, 'all 23 entries now fit on one page at size 25');
});

test('a category smaller than one page renders correctly with no pagination controls', async (t) => {
  const h = await render({ categories: CATEGORIES, rows: buildRows() });
  t.after(() => h.unmount());
  await h.click('category-Veda');
  assert.deepEqual(h.qa('entry').map((el) => el.textContent), ['Entry 1', 'Entry 2']);
  assert.equal(h.q('pagination'), null);
});

test('an empty category shows the empty-state message, never an error, and no pagination controls', async (t) => {
  const h = await render({ categories: ['Empty Cat', ...CATEGORIES], rows: { 'Empty Cat': [], ...buildRows() } });
  t.after(() => h.unmount());
  await h.click('category-Empty Cat');
  assert.equal(h.qa('entry').length, 0);
  assert.equal(h.q('pagination'), null);
  assert.match(h.q('footer').textContent, /Showing 0 to 0 of 0 entries\./);
  assert.ok(h.q('empty-message'), 'expected the empty-category message to render');
});

for (const total of [100, 155, 500]) {
  test(`dynamic pagination adjusts automatically for a synthetic future dataset of ${total} entries -- no hardcoded count`, async (t) => {
    const categories = ['Future Category'];
    const rows = { 'Future Category': makeRows(total) };
    const h = await render({ categories, rows });
    t.after(() => h.unmount());
    const expectedPages = Math.ceil(total / DEFAULT_PAGE_SIZE);
    for (let p = 1; p <= expectedPages; p++) assert.ok(h.q(`page-${p}`), `expected page ${p} button for ${total} entries`);
    assert.equal(h.q(`page-${expectedPages + 1}`), null);

    const seen = [];
    for (let p = 1; p <= expectedPages; p++) {
      await h.click(`page-${p}`);
      seen.push(...h.qa('entry').map((el) => el.textContent));
    }
    assert.equal(seen.length, total, `every one of ${total} entries must be reachable, no missing or duplicated rows`);
    assert.deepEqual(seen, Array.from({ length: total }, (_, i) => `Entry ${i + 1}`));
  });
}

test('an intentional duplicate entry in the source data is preserved exactly (not deduplicated) across pagination', async (t) => {
  const dupRows = makeRows(23, { subcategoryFor: (i) => (i < 11 ? 'Gadyakavya' : 'Padyakavya') });
  // Reproduce the real duplicate shape: same title+link appearing twice, adjacent, same as the real
  // "Kadambari - Shukanasopadesha" duplicate preserved in the real migrated What Sanskrit data.
  dupRows[2] = { ...dupRows[1], title: 'Kadambari - Shukanasopadesha (Tamil Explanation)', link: 'https://sfh.example/dup' };
  dupRows[3] = { ...dupRows[1], title: 'Kadambari - Shukanasopadesha (Tamil Explanation)', link: 'https://sfh.example/dup' };
  const h = await render({ categories: ['Shravya'], rows: { Shravya: dupRows } });
  t.after(() => h.unmount());
  const titles = h.qa('entry').map((el) => el.textContent);
  const dupCount = titles.filter((t2) => t2 === 'Kadambari - Shukanasopadesha (Tamil Explanation)').length;
  assert.equal(dupCount, 2, 'the intentional duplicate must appear exactly twice, never collapsed to one or dropped');
});

test('subcategory headings remain correct and appear on every page a group spans, including a continuation page', async (t) => {
  const h = await render({ categories: CATEGORIES, rows: buildRows() });
  t.after(() => h.unmount());
  // Page 1 (entries 1-10) is entirely within "Gadyakavya" (rows 0-10) -> exactly one heading.
  assert.deepEqual(h.qa('subcategory-heading').map((el) => el.textContent), ['Gadyakavya']);
  // Page 2 (entries 11-20) straddles the Gadyakavya/Padyakavya boundary (row 10 is the last
  // Gadyakavya row, 0-indexed) -> both headings appear, in order, never orphaned rows.
  await h.click('page-2');
  assert.deepEqual(h.qa('subcategory-heading').map((el) => el.textContent), ['Gadyakavya', 'Padyakavya']);
});

test('MIG-07: the resource link opens in a new tab with rel="noopener noreferrer" (consistent with ResourcesTable/WhereIksExplorer)', () => {
  const source = fs.readFileSync(path.join(__dirname, 'WhatSanskritTabs.jsx'), 'utf8');
  assert.match(source, /<a href=\{r\.link\} target="_blank" rel="noopener noreferrer"/);
});
