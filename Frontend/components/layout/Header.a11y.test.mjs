// Regression coverage for the decorative hero-image accessibility fix:
// Header.jsx's three cloud watermark images are purely decorative (never
// convey information) and must stay hidden from assistive technology, while
// the logo link's accessible name must keep describing its destination.
// Header.jsx is a client component wired to Next.js routing and a modal
// context provider, so it isn't rendered here (no React-rendering harness
// exists in this project yet -- see globals.overflowFix.test.mjs for the
// same source-assertion pattern used for a CSS-only fix); this asserts the
// exact source text a future edit could otherwise silently regress.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'Header.jsx'), 'utf8');

function cloudImageLines(src) {
  return src.split('\n').filter((line) => /src="\/images\/cloud-\d\.png"/.test(line));
}

test('no decorative cloud watermark images clutter the floating pill header', () => {
  const lines = cloudImageLines(source);
  assert.equal(lines.length, 0);
});

test('the desktop and mobile logo links keep non-empty, meaningful accessible names', () => {
  const logoLines = source.split('\n').filter((line) => line.includes('Vyoma_logo.png') || line.includes('logo-white.png'));
  assert.ok(logoLines.length >= 2, 'expected desktop and mobile logo images');
  for (const logoLine of logoLines) {
    assert.match(logoLine, /alt="[^"]+"/);
    assert.doesNotMatch(logoLine, /alt=""/);
    assert.doesNotMatch(logoLine, /alt="[^"]*\b(image of|picture of)\b/i);
  }
});
