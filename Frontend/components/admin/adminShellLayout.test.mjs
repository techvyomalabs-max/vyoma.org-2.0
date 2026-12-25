// ADM-02/03 — regression coverage for the admin shell's fixed-viewport,
// independently-scrolling sidebar/main layout. AdminShell.jsx is a client
// component with JSX in its own render, so it isn't rendered here (no
// React-rendering harness exists in this project yet -- see
// Header.a11y.test.mjs's own header comment for the same source-assertion
// pattern).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'AdminShell.jsx'), 'utf8');

test('the outer shell is locked to the viewport height (h-screen, not the old growable min-h-screen; the dynamic viewport where supported), so the sidebar can never scroll away with page content', () => {
  assert.match(source, /<div className="flex h-screen flex-col overflow-hidden supports-\[height:100dvh\]:h-dvh">/);
  assert.doesNotMatch(source, /className="flex min-h-screen/);
});

test('the sidebar/main row is a min-h-0 flex child (the standard fix for a flex child refusing to shrink below its content height) so it is actually capped by the viewport, not just the outer div', () => {
  assert.match(source, /<div className="flex min-h-0 flex-1">/);
});

test('main scrolls independently (overflow-y-auto) while the desktop sidebar keeps its own independent scroll -- both inside the same fixed-height row', () => {
  assert.match(source, /<main className="relative min-w-0 flex-1 overflow-y-auto bg-sky-tint">\{children\}<\/main>/);
  assert.match(source, /<aside className="hidden w-60 shrink-0 overflow-y-auto border-r border-white\/10 bg-vyoma-blue-darker py-3 md:block">/);
});

test('main is positioned, so absolutely positioned content (screen-reader-only text) stays inside the scroll area instead of extending the document with a second scrollbar and blank space', () => {
  assert.match(source, /<main className="relative [^"]*overflow-y-auto/);
});

test('the header stays shrink-0 (fixed height, never compressed) and the mobile drawer\'s own fixed/absolute positioning is unchanged', () => {
  assert.match(source, /<header className="flex h-12 shrink-0 items-center justify-between border-b border-white\/10 bg-vyoma-blue-darker px-4 shadow-sm">/);
  assert.match(source, /<div className="fixed inset-0 z-50 md:hidden">/);
});
