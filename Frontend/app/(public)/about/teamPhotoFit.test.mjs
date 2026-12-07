// IMG-01 — regression coverage for removing the blurred/grey side-fill
// behind Core Team, Leadership, and Advisory Board photos. Root cause:
// SmartImage.jsx's fit="auto" falls back to a blurred, darkened copy of
// the same photo to fill any letterboxed space whenever `cover` isn't
// safe -- that blurred fallback is what read as "unwanted grey/blurred
// side borders." fit="flat" shows the exact photo via object-contain
// (never cropped, never stretched) and fills leftover space with a real
// solid colour instead. No React-rendering harness exists in this
// project (see Header.a11y.test.mjs's own header comment); this asserts
// the real source text of both pages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const leadershipSource = fs.readFileSync(path.join(__dirname, 'leadership', 'page.js'), 'utf8');
const coreTeamSource = fs.readFileSync(path.join(__dirname, 'core-team', 'page.js'), 'utf8');

test('Leadership/Advisory Board/Committee (the shared PeopleGroup) uses fit="flat" with a white backdrop matching each person\'s own white card -- never fit="auto" (the blur fallback)', () => {
  assert.match(leadershipSource, /fit="flat"/);
  assert.match(leadershipSource, /backdropColor="#ffffff"/);
  assert.doesNotMatch(leadershipSource, /fit=\{isProcessedPhoto/);
});

test('the former Sudhir Patavardhan/Dr. Balaji Srinivasan crop workaround (object-cover object-top, and the name-based conditional that triggered it) is removed -- no photo is ever cropped now', () => {
  assert.doesNotMatch(leadershipSource, /object-cover object-top/);
  assert.doesNotMatch(leadershipSource, /p\.name === 'Sudhir Patavardhan'/);
});

test('IMG-01 reopened: Core Team now uses fit="flat" with an always-white backdrop -- the SAME treatment as Leadership, not alternating with its own section background any more -- so both pages share one single, consistent photo-container treatment', () => {
  assert.match(coreTeamSource, /fit="flat"/);
  assert.match(coreTeamSource, /backdropColor="#ffffff"/);
  assert.doesNotMatch(coreTeamSource, /backdropColor=\{gi % 2/);
  assert.doesNotMatch(coreTeamSource, /fit=\{isProcessedPhoto/);
});

test('the section-level alternating white/sky-mist background (the outer group rhythm, not each photo\'s own card) is preserved -- this fix only touches the photo backdrop, not the page\'s section layout', () => {
  assert.match(coreTeamSource, /className=\{`px-8 py-12 \$\{gi % 2 === 0 \? 'bg-white' : 'bg-sky-mist'\}`\}/);
});

test('manual-retest follow-up: a background-removed (processed) photo now ALWAYS gets its real card/section colour too, never SmartImage\'s own #F1F5F9 pipeline-compositing default -- that default does not reliably match this page\'s white cards or its sky-mist token (#E6EEF5 here vs. the pipeline\'s #F1F5F9), and was the actual remaining source of a grey box with no relation to its surroundings', () => {
  for (const source of [leadershipSource, coreTeamSource]) {
    assert.doesNotMatch(source, /isProcessedPhoto/);
  }
});

test('no black or other new artificial border/background colour was introduced -- only existing white and the existing sky-mist token', () => {
  for (const source of [leadershipSource, coreTeamSource]) {
    assert.doesNotMatch(source, /#000|black/);
  }
});

test('the 170x170 photo box, rounded shape, and BUG-05 four-column Core Team layout are unchanged -- this is a fit/backdrop-only fix', () => {
  assert.match(leadershipSource, /h-\[170px\] w-\[170px\]/);
  assert.match(coreTeamSource, /h-\[170px\] w-\[170px\]/);
  assert.match(coreTeamSource, /flex max-w-\[1100px\] flex-wrap justify-center gap-5/);
  assert.match(coreTeamSource, /w-\[260px\] max-w-full text-center/);
});
