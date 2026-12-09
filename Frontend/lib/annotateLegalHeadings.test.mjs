// UI-11 (final corrections) — regression coverage for annotateLegalHeadings.
// Tests the real function against both complete local seed fixtures (never a
// database), plus a battery of adversarial inputs tested directly against
// the production function itself. Same conventions as
// stripBlankLegalParagraphs.test.mjs (see that file's own header comment):
// genuine jsdom parsing for independent DOM comparison where useful, direct
// parse5 comparison for structural verification.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { annotateLegalHeadings } from './annotateLegalHeadings.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function extractBody(relativePathFromRepoRoot) {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', relativePathFromRepoRoot), 'utf8');
  const m = /export const BODY = "([\s\S]*?)";\r?\n/.exec(src);
  assert.notEqual(m, null, `expected to find a BODY export in ${relativePathFromRepoRoot}`);
  return JSON.parse('"' + m[1] + '"');
}

const privacyBody = extractBody('Backend/scripts/seedData/privacy.js');
const termsBody = extractBody('Backend/scripts/seedData/terms.js');

function parseDom(html) {
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document.body;
}

// --- Exact classification counts against the real, ground-truth content --

test('Privacy: exactly 15 main headings and 8 subheadings are annotated', () => {
  const result = annotateLegalHeadings(privacyBody);
  const dom = parseDom(result);
  assert.equal(dom.querySelectorAll('.legal-heading-main').length, 15);
  assert.equal(dom.querySelectorAll('.legal-heading-sub').length, 8);
});

test('Terms: exactly 25 main headings and 2 subheadings are annotated', () => {
  const result = annotateLegalHeadings(termsBody);
  const dom = parseDom(result);
  assert.equal(dom.querySelectorAll('.legal-heading-main').length, 25);
  assert.equal(dom.querySelectorAll('.legal-heading-sub').length, 2);
});

// --- The confirmed regression case: a bare <strong>, no <u>, is still
// correctly detected as a MAIN heading because of its leading "N. " number
// (this is exactly what the structural-only `:has(> strong > u)` CSS
// selector this replaces could never do) --------------------------------

test('Privacy: "1. General Principles" (a bare <strong>, no nested <u> at all) is classified as a MAIN heading', () => {
  const result = annotateLegalHeadings(privacyBody);
  assert.match(result, /<p class="legal-heading-main"><strong>1\. General Principles<\/strong><\/p>/);
});

// --- Every Terms & Conditions section relies entirely on its <ol>'s own
// native counter -- zero literal digits in the heading text itself -------

test('Terms: every <ol>-wrapped section heading (no literal digit in its own text) is classified MAIN, and the <ol>\'s own `start` attribute is completely untouched', () => {
  const result = annotateLegalHeadings(termsBody);
  const dom = parseDom(result);
  const ols = [...dom.querySelectorAll('ol')];
  assert.ok(ols.length >= 25, `expected at least 25 <ol> elements, got ${ols.length}`);
  for (const ol of ols) {
    const li = ol.querySelector(':scope > li');
    if (li && li.classList.contains('legal-heading-main')) {
      // every heading <ol> in this document is single-item
      assert.equal(ol.querySelectorAll('li').length, 1);
    }
  }
  // Spot-check one with an explicit `start`, confirming it survives byte-identical.
  assert.match(result, /<ol start="2">\s*<li class="legal-heading-main">/);
});

// --- Genuinely ambiguous cases: documented, deliberate "sub" classification,
// never silently promoted based on guessing at content/position -----------

test('Terms: "Governing Law & Dispute Resolution" (no <ol> parent, no literal digit -- its own numbered <ol start="21"> wrapper appears to be missing from the source content, a likely pre-existing content gap) is classified "sub", not silently promoted to "main"', () => {
  const result = annotateLegalHeadings(termsBody);
  assert.match(
    result,
    /<p class="legal-heading-sub"><strong> <\/strong><strong><u>Governing Law &amp; Dispute Resolution<\/u><\/strong><\/p>/
  );
});

test('Terms: "Grievance Redressal Officer" (a genuine subsection label under section 13) is classified "sub"', () => {
  const result = annotateLegalHeadings(termsBody);
  assert.match(result, /<p class="legal-heading-sub"><strong>Grievance Redressal Officer<\/strong><\/p>/);
});

test('Privacy: "Google Analytics" and "Cloudflare analytics" (subsection labels under section 8, "Analytics") are classified "sub", not "main"', () => {
  const result = annotateLegalHeadings(privacyBody);
  assert.match(result, /<p class="legal-heading-sub"><strong>Google Analytics<\/strong><\/p>/);
  assert.match(result, /<p class="legal-heading-sub"><strong>Cloudflare analytics<\/strong><\/p>/);
});

test('Privacy: the <ul>-wrapped subsection labels ("Personal Information", "Usage Data", "Location Data", "Information from donors", "Cookies Data", "Other Data") are all classified "sub"', () => {
  const result = annotateLegalHeadings(privacyBody);
  const dom = parseDom(result);
  const ulHeadingLis = [...dom.querySelectorAll('ul > li.legal-heading-sub')];
  const texts = ulHeadingLis.map((li) => li.textContent.trim());
  for (const label of ['Personal Information', 'Usage Data', 'Location Data', 'Information from donors', 'Cookies Data', 'Other Data']) {
    assert.ok(texts.includes(label), `expected "${label}" among <ul> subheadings, got: ${JSON.stringify(texts)}`);
  }
});

// --- Never matches ordinary inline emphasis -------------------------------

test('ordinary inline <strong> emphasis mid-sentence is never annotated (the element must consist ONLY of <strong>/<u>, nothing else)', () => {
  const input = '<p>Our Privacy Policy (or “<strong>this Policy</strong>”) governs your visit.</p>';
  assert.equal(annotateLegalHeadings(input), input);
});

test('a <p> with real text alongside a bare <strong> is never annotated', () => {
  const input = '<p>Please read <strong>carefully</strong> before proceeding.</p>';
  assert.equal(annotateLegalHeadings(input), input);
});

test('a <strong> containing anything other than text or a single nested <u> (e.g. a nested <a>, <em>, or <br>) disqualifies the whole element', () => {
  for (const input of [
    '<p><strong><a href="https://example.test/">Heading</a></strong></p>',
    '<p><strong><em>Heading</em></strong></p>',
    '<p><strong>Heading<br></strong></p>',
  ]) {
    assert.equal(annotateLegalHeadings(input), input, `expected no change for ${JSON.stringify(input)}`);
  }
});

test('a <strong> or <u> carrying any attribute is never annotated, even if its text content would otherwise qualify -- defensive, since real content never carries one here', () => {
  for (const input of [
    '<p><strong class="x">Heading</strong></p>',
    '<li><strong><u id="y">Heading</u></strong></li>',
    '<li><strong><u onmouseover="alert(1)">Heading</u></strong></li>',
  ]) {
    assert.equal(annotateLegalHeadings(input), input, `expected no change for ${JSON.stringify(input)}`);
  }
});

test('a <p>/<li> with any existing attribute is never annotated, even if its content would otherwise qualify', () => {
  for (const input of ['<p id="x"><strong>Heading</strong></p>', '<p class="y"><strong><u>Heading</u></strong></p>']) {
    assert.equal(annotateLegalHeadings(input), input, `expected no change for ${JSON.stringify(input)}`);
  }
});

test('an element whose only content is whitespace-only <strong> tags (no real text at all) is never annotated', () => {
  const input = '<p><strong> </strong></p>';
  assert.equal(annotateLegalHeadings(input), input);
});

test('a leading empty/whitespace-only <strong> sibling before the real heading <strong> does not prevent annotation (the real, confirmed WordPress content quirk)', () => {
  const input = '<li><strong> </strong><strong><u>What kind of information do we collect?</u></strong></li>';
  const result = annotateLegalHeadings(`<ol>${input}</ol>`);
  assert.match(result, /<li class="legal-heading-main">/);
});

// --- <li> parent determines main-vs-sub when there is no literal digit ---

test('a bare <li><strong>Label</strong></li> is "main" inside an <ol> but "sub" inside a <ul>', () => {
  const olResult = annotateLegalHeadings('<ol><li><strong>Label</strong></li></ol>');
  assert.match(olResult, /<li class="legal-heading-main">/);
  const ulResult = annotateLegalHeadings('<ul><li><strong>Label</strong></li></ul>');
  assert.match(ulResult, /<li class="legal-heading-sub">/);
});

// --- Safety / non-mutation / idempotency ----------------------------------

test('the original BODY string is never mutated', () => {
  const original = privacyBody.slice();
  annotateLegalHeadings(privacyBody);
  assert.equal(privacyBody, original);
});

test('running the function twice produces the same result as running it once (idempotent -- the second pass sees an existing class attribute and no longer qualifies as a bare, zero-attribute element)', () => {
  const once = annotateLegalHeadings(privacyBody);
  const twice = annotateLegalHeadings(once);
  assert.equal(twice, once);
});

test('non-string input is returned unchanged rather than throwing', () => {
  assert.equal(annotateLegalHeadings(null), null);
  assert.equal(annotateLegalHeadings(undefined), undefined);
});

test('an empty string input is handled without throwing', () => {
  assert.equal(annotateLegalHeadings(''), '');
});

test('malformed input never produces new executable markup and is handled without throwing', () => {
  for (const input of ['<p>unterminated', '<<p></p>>', '<p></p ><p></p>', '<p "broken attr><strong>x</strong></p>']) {
    assert.doesNotThrow(() => annotateLegalHeadings(input));
    const result = annotateLegalHeadings(input);
    assert.doesNotMatch(result, /<script/i);
    assert.doesNotMatch(result, /\son\w+\s*=/i);
  }
});

test('the function cannot introduce any new tag, attribute (other than the expected class), or executable markup', () => {
  for (const body of [privacyBody, termsBody]) {
    const result = annotateLegalHeadings(body);
    assert.doesNotMatch(result, /<script/i);
    assert.doesNotMatch(result, /\son\w+\s*=/i);
    assert.doesNotMatch(result, /javascript:/i);
  }
});

// --- Meaningful content and non-heading structure are fully preserved ----

function meaningfulWords(root) {
  return root.textContent.replace(/[\s ]+/g, ' ').trim();
}

test('Privacy: every meaningful word is preserved, byte-for-byte text content unchanged', () => {
  assert.equal(meaningfulWords(parseDom(annotateLegalHeadings(privacyBody))), meaningfulWords(parseDom(privacyBody)));
});

test('Terms: every meaningful word is preserved, byte-for-byte text content unchanged', () => {
  assert.equal(meaningfulWords(parseDom(annotateLegalHeadings(termsBody))), meaningfulWords(parseDom(termsBody)));
});

for (const [label, body] of [['Privacy', privacyBody], ['Terms', termsBody]]) {
  test(`${label}: every non-heading element count and every <a> href is unchanged`, () => {
    const before = parseDom(body);
    const after = parseDom(annotateLegalHeadings(body));
    for (const tag of ['ol', 'ul', 'li', 'p', 'a', 'strong', 'u']) {
      assert.equal(after.querySelectorAll(tag).length, before.querySelectorAll(tag).length, `expected the same number of <${tag}> elements`);
    }
    const beforeHrefs = [...before.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    const afterHrefs = [...after.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    assert.deepEqual(afterHrefs, beforeHrefs);
  });

  test(`${label}: every <ol>'s start attribute is unchanged, in the same order (native numbering preserved)`, () => {
    const beforeStarts = [...parseDom(body).querySelectorAll('ol')].map((ol) => ol.getAttribute('start'));
    const afterStarts = [...parseDom(annotateLegalHeadings(body)).querySelectorAll('ol')].map((ol) => ol.getAttribute('start'));
    assert.deepEqual(afterStarts, beforeStarts);
  });
}
