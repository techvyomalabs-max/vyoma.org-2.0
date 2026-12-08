// BUG-05 — regression coverage for the Core Team dynamic four-column
// photo layout. No React-rendering harness exists in this project (see
// Header.a11y.test.mjs's own header comment); this asserts the real
// source text, plus a pure-arithmetic simulation of the real flexbox
// wrap/center behaviour (the same CSS algorithm the browser itself uses
// for `flex-wrap: wrap` + `justify-content: center`) using the EXACT
// width/gap/container values read from the real source -- not
// independently-assumed numbers -- so a future spacing change that broke
// the "max 4 per row" guarantee would be caught here, not just in a
// human's head.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'page.js'), 'utf8');

test('the people grid is flexbox (flex-wrap + justify-center), not CSS Grid auto-fit -- CSS Grid left-aligns a trailing partial row instead of centering it', () => {
  assert.match(source, /<div className="mx-auto flex max-w-\[1100px\] flex-wrap justify-center gap-5">/);
  assert.doesNotMatch(source, /gridTemplateColumns/);
  assert.doesNotMatch(source, /className="mx-auto grid /);
});

test('every member card has the same fixed width (260px, shrinkable on narrow mobile via max-w-full) -- consistent card widths, no per-member sizing', () => {
  assert.match(source, /<div key=\{p\.name\} className="w-\[260px\] max-w-full text-center">/);
});

test('this is applied once, inside the CORE_TEAMS.map() loop -- every Core Team section gets it independently, with no per-section override and no hardcoded member count anywhere', () => {
  const loopIndex = source.indexOf('{CORE_TEAMS.map((t, gi) =>');
  const gridIndex = source.indexOf('flex max-w-[1100px] flex-wrap justify-center gap-5');
  const peopleMapIndex = source.indexOf('toActiveContentArray(t.people).map((p, i) =>');
  assert.ok(loopIndex !== -1 && gridIndex !== -1 && peopleMapIndex !== -1);
  assert.ok(loopIndex < gridIndex && gridIndex < peopleMapIndex, 'the flex layout must live inside the per-section loop, applied to every section identically');
  assert.doesNotMatch(source, /people\.length ?[<>=]|slice\(0,\s*\d/, 'no hardcoded member-count cap anywhere');
});

test('the real 1100px container width, 260px card width and 20px (gap-5) gap guarantee exactly 4 cards fit per row at full desktop width, and the 5th/9th/13th member always wraps to a new row -- for 1,2,3,4,5,6,7,8,9,12 members', () => {
  const CONTAINER_WIDTH = 1100;
  const CARD_WIDTH = 260;
  const GAP = 20;

  // Faithful simulation of CSS `flex-wrap: wrap`: keep adding cards to the
  // current row while it still fits (card + a gap for every card after
  // the first); once it doesn't, start a new row. This is exactly how a
  // browser lays out a flex-wrap row -- not an approximation.
  function layoutRows(memberCount) {
    const rows = [];
    let current = 0;
    for (let i = 0; i < memberCount; i++) {
      const widthIfAdded = current === 0 ? CARD_WIDTH : current + GAP + CARD_WIDTH;
      if (rows.length > 0 && widthIfAdded <= CONTAINER_WIDTH) {
        current = widthIfAdded;
        rows[rows.length - 1] += 1;
      } else {
        rows.push(1);
        current = CARD_WIDTH;
      }
    }
    return rows;
  }

  const cardsPerRowAtFullWidth = Math.floor((CONTAINER_WIDTH + GAP) / (CARD_WIDTH + GAP));
  assert.equal(cardsPerRowAtFullWidth, 4, 'sanity: the real spacing values must yield exactly 4 cards per row at the standard 1100px content width');

  const expectedRowCounts = {
    1: [1],
    2: [2],
    3: [3],
    4: [4],
    5: [4, 1],
    6: [4, 2],
    7: [4, 3],
    8: [4, 4],
    9: [4, 4, 1],
    12: [4, 4, 4],
  };

  for (const [count, expectedRows] of Object.entries(expectedRowCounts)) {
    const rows = layoutRows(Number(count));
    assert.deepEqual(rows, expectedRows, `${count} members should lay out as rows of ${expectedRows.join('/')}, got ${rows.join('/')}`);
    for (const rowSize of rows) assert.ok(rowSize <= 4, `no row may ever exceed 4 cards (got ${rowSize} for ${count} members)`);
  }
});

test('section headings, the per-section alternating white/sky-mist SECTION background, and member data (name/role/bio/image) are unchanged -- this is a photo-backdrop-only fix', () => {
  assert.match(source, /<h2 className="mb-8 text-center font-sans text-h2 font-bold text-vyoma-blue">\{t\.heading\}<\/h2>/);
  assert.match(source, /className=\{`px-8 py-12 \$\{gi % 2 === 0 \? 'bg-white' : 'bg-sky-mist'\}`\}/);
  assert.match(source, /\{p\.name\}/);
  assert.match(source, /\{p\.role\}/);
  assert.match(source, /p\.bio && /);
  assert.match(source, /fit="flat"/);
  // IMG-01 reopened: the PHOTO's own backdrop no longer alternates with
  // its section -- it is always white now, matching the Leadership page's
  // own always-white photo cards, for one consistent treatment across
  // both pages regardless of which section/group a person is in.
  assert.match(source, /backdropColor="#ffffff"/);
  assert.doesNotMatch(source, /backdropColor=\{gi % 2/);
});
