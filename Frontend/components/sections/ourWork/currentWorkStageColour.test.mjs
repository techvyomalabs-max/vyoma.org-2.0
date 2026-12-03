// UI-07 — regression coverage for the colour-audit fix to the Current Work
// page's hero band: a gradient background mixing a hardcoded hex
// (#f4f8fc) with the approved sky-mist token has been replaced by the
// approved flat Sky Mist token alone. No React-rendering harness exists in
// this project (see Header.a11y.test.mjs's own header comment); this
// asserts the real source text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'CurrentWorkStage.jsx'), 'utf8');

test('the hero band background is a flat, approved Sky Mist -- no gradient and no hardcoded hex color', () => {
  assert.match(source, /<section className="bg-sky-mist px-8 pb-10 pt-14">/);
  assert.doesNotMatch(source, /bg-gradient-to-b|#f4f8fc/);
});

test('the padding/geometry on this section (px-8 pb-10 pt-14) is byte-identical to before -- this was a colour-only fix', () => {
  assert.match(source, /px-8 pb-10 pt-14/);
});

test('the eyebrow/heading/body text colours (teal eyebrow, vyoma-blue heading, charcoal body) and the Platforms/Programmes legend dots are untouched', () => {
  assert.match(source, /text-teal">Our Work<\/div>/);
  assert.match(source, /leading-tight text-vyoma-blue">Current Work<\/Heading>/);
  assert.match(source, /max-w-\[680px\] font-sans text-lg leading-normal text-charcoal/);
  assert.match(source, /bg-teal" \/>\s*\n\s*Platforms/);
  assert.match(source, /bg-amber-gold" \/>\s*\n\s*Programmes/);
});
