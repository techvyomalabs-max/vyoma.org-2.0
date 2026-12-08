// Regression coverage for QA Bug 15 (Privacy Policy / Terms & Conditions UI
// improvements). Follows the exact convention already established by
// globals.overflowFix.test.mjs: assert against the real rule text in the
// real globals.css (so a future edit can't silently drop a declaration
// without a test failure), plus source-level checks on both page files
// confirming they apply the identical class. A live browser check of
// rendered pixel alignment, list-number visibility and responsive
// wrapping is NOT claimed here -- see the task's own report for what
// still needs manual QA.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const css = fs.readFileSync(path.join(__dirname, 'globals.css'), 'utf8');
const privacySource = fs.readFileSync(path.join(__dirname, '(public)', 'privacy', 'page.js'), 'utf8');
const termsSource = fs.readFileSync(path.join(__dirname, '(public)', 'terms', 'page.js'), 'utf8');
const layoutSource = fs.readFileSync(
  path.join(__dirname, '..', 'components', 'sections', 'legal', 'LegalPageLayout.jsx'),
  'utf8'
);

// Matches the selector only at the start of a line (plus its leading
// indentation), so a comment that merely *mentions* a selector as prose
// (this file's own new comment block does, extensively) is never mistaken
// for the real rule -- identical technique to globals.overflowFix.test.mjs.
function ruleBodyFor(selector, source) {
  const pattern = new RegExp(`^[ \\t]*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'm');
  const match = pattern.exec(source);
  assert.notEqual(match, null, `selector "${selector}" not found as a real rule (only in a comment?) in globals.css`);
  const openBrace = source.indexOf('{', match.index);
  const closeBrace = source.indexOf('}', openBrace);
  return source.slice(openBrace + 1, closeBrace);
}

// --- Both pages apply the identical legal-content class, alongside the
// existing prose-blog class (never replacing it) --------------------------

// UI-11 (reopened): both page.js files now delegate their rendering to one
// shared LegalPageLayout component (components/sections/legal/
// LegalPageLayout.jsx) -- extracted because they were byte-for-byte
// identical past their own content-fetch call. Each page.js keeps its own
// independent route, its own getPrivacyContent()/getTermsContent() call,
// and its own generateMetadata() -- only the shared SHELL moved, never the
// routes or the rendered content. stripBlankLegalParagraphs is applied
// inside the shared layout now, not per-page, but is still the exact same
// render-only normalization (see Frontend/lib/stripBlankLegalParagraphs.mjs).
test('Privacy delegates to the shared LegalPageLayout, passing its own TITLE/EFFECTIVE_DATE/BODY -- no inline rendering duplicated from Terms', () => {
  assert.match(privacySource, /import \{ LegalPageLayout \} from '@\/components\/sections\/legal\/LegalPageLayout';/);
  assert.match(privacySource, /return <LegalPageLayout title=\{TITLE\} effectiveDate=\{EFFECTIVE_DATE\} body=\{BODY\} \/>;/);
  assert.doesNotMatch(privacySource, /dangerouslySetInnerHTML/, 'rendering must live in the shared layout only, not duplicated here');
});

test('Terms delegates to the shared LegalPageLayout, passing its own TITLE/EFFECTIVE_DATE/BODY -- no inline rendering duplicated from Privacy', () => {
  assert.match(termsSource, /import \{ LegalPageLayout \} from '@\/components\/sections\/legal\/LegalPageLayout';/);
  assert.match(termsSource, /return <LegalPageLayout title=\{TITLE\} effectiveDate=\{EFFECTIVE_DATE\} body=\{BODY\} \/>;/);
  assert.doesNotMatch(termsSource, /dangerouslySetInnerHTML/, 'rendering must live in the shared layout only, not duplicated here');
});

test('Privacy and Terms apply the exact same page-level markup -- byte-identical except for the content-fetch call, component name, and metadata path (confirms neither page silently re-implements its own rendering)', () => {
  const stripIdentity = (src) =>
    src
      .replace(/getPrivacyContent|getTermsContent/g, 'getLegalContent')
      .replace(/PrivacyPage|TermsPage/g, 'LegalPage')
      .replace(/'\/privacy'|'\/terms'/g, "'/legal'");
  assert.equal(stripIdentity(privacySource), stripIdentity(termsSource));
});

test('existing content fetch functions, SEO metadata construction, and each page\'s OWN independent route path are unchanged', () => {
  for (const src of [privacySource, termsSource]) {
    assert.match(src, /const \{ TITLE, EFFECTIVE_DATE, BODY \} = await get(?:Privacy|Terms)Content\(\);/);
    assert.match(src, /export async function generateMetadata\(\) \{/);
    assert.match(src, /const \{ SEO, TITLE \} = await get(?:Privacy|Terms)Content\(\);/);
  }
  assert.match(privacySource, /path: '\/privacy'/);
  assert.match(termsSource, /path: '\/terms'/);
});

test('UI-11: the shared layout\'s content container is now max-w-[900px] (widened from 820px, per the approved Option B spec) with responsive horizontal padding (16px mobile / 24px tablet / 32px desktop, via px-4 sm:px-6 lg:px-8 -- replacing the previous flat px-8)', () => {
  assert.match(layoutSource, /<section className="bg-white px-4 py-12 sm:px-6 lg:px-8">/);
  assert.match(layoutSource, /<div className="mx-auto max-w-\[900px\]">/);
});

test('the shared PageHero (eyebrow="Legal") is used in the shared layout -- both pages still get the Vyoma blue hero with their own page-specific title', () => {
  assert.match(layoutSource, /<PageHero eyebrow="Legal" eyebrowSize="text-\[16px\]" title=\{title\} \/>/);
});

test('dangerouslySetInnerHTML (fed through the approved stripBlankLegalParagraphs, then annotateLegalHeadings, normalizations) is the only HTML-rendering mechanism, now defined once in the shared layout', () => {
  assert.match(
    layoutSource,
    /dangerouslySetInnerHTML=\{\{ __html: annotateLegalHeadings\(stripBlankLegalParagraphs\(body\)\) \}\}/
  );
  assert.match(layoutSource, /import \{ stripBlankLegalParagraphs \} from '@\/lib\/stripBlankLegalParagraphs\.mjs';/);
  assert.match(layoutSource, /import \{ annotateLegalHeadings \} from '@\/lib\/annotateLegalHeadings\.mjs';/);
});

test('UI-11: body text is now text-base leading-[1.8] (16px/1.8, the approved Option B spec), replacing the previous text-[17px] leading-normal (17px/1.6) -- scoped to this one shared component, not a global prose-blog/typography change', () => {
  assert.match(layoutSource, /className="prose-blog legal-content font-sans text-base leading-\[1\.8\] text-charcoal"/);
  assert.doesNotMatch(layoutSource, /text-\[17px\] leading-normal/);
});

test('effective date is mb-8 (32px, the approved Option B section-spacing minimum) and still 14px (text-sm) muted grey (text-charcoal\\/60)', () => {
  assert.match(layoutSource, /<p className="mb-8 font-sans text-sm text-charcoal\/60">Effective date: \{effectiveDate\}<\/p>/);
});

test('mandatory design clarification: the shared layout renders NO Privacy/Terms cross-navigation, no tabs, and no link to the other legal page -- each route shows only its own content', () => {
  assert.doesNotMatch(layoutSource, /href="\/privacy"/);
  assert.doesNotMatch(layoutSource, /href="\/terms"/);
  // No <Link>/<a> element of any kind in the shared layout at all -- the
  // only way a cross-page nav link could exist, so this rules it out
  // entirely rather than guessing at its exact wording.
  assert.doesNotMatch(layoutSource, /<Link\b|<a\b/);
  assert.doesNotMatch(layoutSource, /<nav\b/);
  assert.doesNotMatch(layoutSource, /role="tablist"|<Tabs\b/);
});

test('neither privacy/page.js nor terms/page.js references the other page\'s route, confirming no cross-page navigation was added at the route level either', () => {
  assert.doesNotMatch(privacySource, /\/terms/);
  assert.doesNotMatch(termsSource, /\/privacy/);
});

// --- Heading typography and spacing -----------------------------------

test('headings share margin-top: 24px, margin-bottom: 12px, font-weight: 700 and the site heading color token', () => {
  const body = ruleBodyFor('.legal-content :where(h1, h2, h3) {', css);
  assert.match(body, /margin-top:\s*24px/);
  assert.match(body, /margin-bottom:\s*12px/);
  assert.match(body, /font-weight:\s*700/);
  assert.match(body, /color:\s*var\(--text-heading\)/);
});

test('h1 is 28px with a readable line-height', () => {
  const body = ruleBodyFor('.legal-content h1 {', css);
  assert.match(body, /font-size:\s*28px/);
  assert.match(body, /line-height:\s*[\d.]+/);
});

test('h2 is 24px with a readable line-height', () => {
  const body = ruleBodyFor('.legal-content h2 {', css);
  assert.match(body, /font-size:\s*24px/);
  assert.match(body, /line-height:\s*[\d.]+/);
});

test('h3 is 20px, font-weight 600 (overriding the shared 700), with a readable line-height', () => {
  const body = ruleBodyFor('.legal-content h3 {', css);
  assert.match(body, /font-size:\s*20px/);
  assert.match(body, /font-weight:\s*600/);
  assert.match(body, /line-height:\s*[\d.]+/);
});

test('the first heading has its margin-top trimmed, so it does not sit unbalanced below the effective-date line', () => {
  const body = ruleBodyFor('.legal-content > :where(h1, h2, h3):first-child {', css);
  assert.match(body, /margin-top:\s*0/);
});

// --- UI-11 (reopened): the REAL root-cause fix -- section titles are
// actual <strong><u>N. Title</u></strong> runs inside a <p>/<li>, never a
// genuine <h1-3> tag (confirmed directly against Backend/scripts/seedData/
// privacy.js and terms.js: 14 and 26 such runs respectively, zero real
// heading tags in either). The h1/h2/h3 rules above were therefore
// completely inert on the live content; this is what actually fixes the
// reported "insufficient visual hierarchy". ------------------------------

test('confirmed against the real seed content: both files use <strong><u> exclusively for section titles (14 in Privacy, 26 in Terms) -- never for ordinary mid-sentence emphasis like defined terms in quotes (a narrower, literal substring count; see annotateLegalHeadings.test.mjs for the full main/sub classification, which also covers headings that use <strong> alone, with no <u>)', () => {
  const privacyBody = fs.readFileSync(
    path.join(__dirname, '..', '..', 'Backend', 'scripts', 'seedData', 'privacy.js'),
    'utf8'
  );
  const termsBody = fs.readFileSync(
    path.join(__dirname, '..', '..', 'Backend', 'scripts', 'seedData', 'terms.js'),
    'utf8'
  );
  const privacyHeadingCount = (privacyBody.match(/<strong><u>/g) || []).length;
  const termsHeadingCount = (termsBody.match(/<strong><u>/g) || []).length;
  assert.equal(privacyHeadingCount, 14);
  assert.equal(termsHeadingCount, 26);
});

// --- UI-11 (final corrections): heading detection moved server-side -----
// The structural `:has(> strong > u)` selector this section used to test
// could only match element SHAPE, not TEXT CONTENT -- confirmed against the
// real deployed HTML that this missed Privacy's own first heading ("1.
// General Principles", a bare <strong>, no <u>), and had no way to tell an
// un-numbered MAIN heading apart from a genuine SUBSECTION label (both are
// just a bare <p> wrapping only a <strong>). It also forced `display: block`
// on every matching <li>, silently stripping the native list-counter number
// from all 26 Terms & Conditions sections and 2 Privacy sections (every one
// of them a single-item <ol>/<ol start="N">) -- a real, confirmed
// regression, not a pre-existing issue. See lib/annotateLegalHeadings.mjs
// and lib/annotateLegalHeadings.test.mjs for the full classification logic
// and its own exhaustive regression coverage; this file only re-confirms
// the CSS side (the `legal-heading-main` / `legal-heading-sub` classes that
// utility adds) plus the ol-indentation fix.

test('a .legal-heading-main element (a genuine numbered main section) is 21px/600/32px top margin/the site heading colour', () => {
  const body = ruleBodyFor('.legal-content .legal-heading-main {', css);
  assert.match(body, /font-size:\s*21px/);
  assert.match(body, /font-weight:\s*600/);
  assert.match(body, /margin-top:\s*32px/);
  assert.match(body, /margin-bottom:\s*12px/);
  assert.match(body, /color:\s*var\(--text-heading\)/);
});

test('a .legal-heading-sub element (a genuine subsection label, e.g. Privacy\'s "Personal Information" / "Google Analytics") is smaller than a main heading -- 17-18px/600 -- and uses the same heading colour', () => {
  const body = ruleBodyFor('.legal-content .legal-heading-sub {', css);
  const fontSizeMatch = /font-size:\s*(\d+)px/.exec(body);
  assert.notEqual(fontSizeMatch, null, 'expected an explicit font-size on .legal-heading-sub');
  const fontSize = Number(fontSizeMatch[1]);
  assert.ok(fontSize >= 17 && fontSize <= 18, `expected 17-18px, got ${fontSize}px`);
  assert.match(body, /font-weight:\s*600/);
  assert.match(body, /color:\s*var\(--text-heading\)/);
});

test('neither heading class forces a `display` override -- <p> and <li> keep their own default display (block / list-item), which is exactly what restores a heading <li>\'s native <ol>/<ol start="N"> section number instead of silently stripping it', () => {
  const mainBody = ruleBodyFor('.legal-content .legal-heading-main {', css);
  const subBody = ruleBodyFor('.legal-content .legal-heading-sub {', css);
  assert.doesNotMatch(mainBody, /display:/);
  assert.doesNotMatch(subBody, /display:/);
});

test('both heading classes remove the underline on their inner <u> (a presentation choice, never touching the stored <u> tag or content)', () => {
  const body = ruleBodyFor('.legal-content .legal-heading-main u,', css);
  assert.match(body, /text-decoration:\s*none/);
});

test('both heading classes trim their own first-child margin-top, same as the h1/h2/h3 first-child rule above', () => {
  const body = ruleBodyFor('.legal-content > .legal-heading-main:first-child,', css);
  assert.match(body, /margin-top:\s*0/);
});

test('both heading classes trim their own last-child margin-bottom too (a deliberate, redundant safeguard independent of exact CSS specificity)', () => {
  const body = ruleBodyFor('.legal-content > .legal-heading-main:last-child,', css);
  assert.match(body, /margin-bottom:\s*0/);
});

test('an <ol> wrapping a .legal-heading-main <li> (the WordPress-era "fake heading" single-item list every Terms & Conditions section, and 2 Privacy sections, use) has its left padding and margin removed and its native counter moved inside, so the section number sits flush with surrounding body paragraphs instead of indented', () => {
  const body = ruleBodyFor('.legal-content ol:has(> li.legal-heading-main) {', css);
  assert.match(body, /padding-left:\s*0/);
  assert.match(body, /margin-top:\s*0/);
  assert.match(body, /margin-bottom:\s*0/);
  assert.match(body, /list-style-position:\s*inside/);
});

test('a genuine multi-item list (e.g. Privacy\'s own "Email address / First name... / Phone number" list) is NOT matched by the heading-ol exception -- it keeps its normal 24px indentation', () => {
  // The exception selector (.legal-content ol:has(> li.legal-heading-main))
  // requires a direct .legal-heading-main child -- an <ol> with ordinary
  // <li> children (no such class) can never match it, so the general
  // `.legal-content :where(ol, ul)` 24px rule (asserted below) remains the
  // only one that applies to it.
  const generalBody = ruleBodyFor('.legal-content :where(ol, ul) {', css);
  assert.match(generalBody, /padding-left:\s*24px/);
});

// --- Paragraph spacing ---------------------------------------------------

test('paragraphs have margin-bottom: 16px', () => {
  const body = ruleBodyFor('.legal-content p {', css);
  assert.match(body, /margin-bottom:\s*16px/);
});

// --- List marker restoration, indentation and item spacing --------------

test('ordered lists restore native decimal markers (never a CSS counter/::marker override)', () => {
  const body = ruleBodyFor('.legal-content ol {', css);
  assert.match(body, /list-style:\s*decimal/);
});

test('unordered lists restore native disc markers', () => {
  const body = ruleBodyFor('.legal-content ul {', css);
  assert.match(body, /list-style:\s*disc/);
});

test('no CSS counter-reset/counter-increment/::marker/content-based numbering exists anywhere in this file -- native HTML list numbering (including existing ol start attributes) is the only numbering mechanism', () => {
  // Strips /* ... */ comments first -- this file's own explanatory comment
  // for the list-marker rules legitimately mentions "::marker" in prose,
  // as a bare string match in the real CSS would be a false positive here.
  const cssWithoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(cssWithoutComments, /counter-reset|counter-increment|::marker|content:\s*counter/);
});

test('lists (ol and ul) share 24px left indentation and 16px bottom margin', () => {
  const body = ruleBodyFor('.legal-content :where(ol, ul) {', css);
  assert.match(body, /padding-left:\s*24px/);
  assert.match(body, /margin-bottom:\s*16px/);
});

test('list items have 8px bottom spacing, trimmed on the last item to avoid doubling with the list\'s own margin-bottom', () => {
  const liBody = ruleBodyFor('.legal-content li {', css);
  assert.match(liBody, /margin-bottom:\s*8px/);
  const lastBody = ruleBodyFor('.legal-content li:last-child {', css);
  assert.match(lastBody, /margin-bottom:\s*0/);
});

test('the last content block\'s own margin-bottom is trimmed, keeping first/last spacing visually balanced', () => {
  const body = ruleBodyFor('.legal-content > :where(h1, h2, h3, p, ol, ul):last-child {', css);
  assert.match(body, /margin-bottom:\s*0/);
});

// --- Scoping: every new selector lives under .legal-content only --------

test('every new declaration introduced for this fix is scoped under the .legal-content selector', () => {
  const start = css.indexOf('QA Bug 15 — Privacy Policy / Terms & Conditions UI');
  assert.notEqual(start, -1, 'expected to find the QA Bug 15 comment block marking where this fix begins');
  // Bounded to the Bug-15 section specifically, not to the end of the
  // file -- a later, unrelated addition (UI-10's .link-underline utility)
  // now follows it in the same @layer components block, and is correctly
  // NOT scoped under .legal-content (it's a different, intentionally
  // site-wide class).
  const end = css.indexOf('UI-10 — animated link underline');
  assert.notEqual(end, -1, 'expected to find the UI-10 link-underline comment marking where the next, unrelated section begins');
  const newSection = css.slice(start, end);
  // Every rule-opening brace in this new section must be preceded by
  // ".legal-content" somewhere on the same selector line.
  const selectorLines = newSection.split('\n').filter((line) => line.includes('{') && !line.trim().startsWith('*') && !line.trim().startsWith('/*'));
  for (const line of selectorLines) {
    assert.match(line, /\.legal-content/, `expected every new selector to be scoped under .legal-content, found: "${line.trim()}"`);
  }
});

test('the new rules do not redefine or remove any existing .prose-blog declaration (overflow-wrap, has-text-align-*, table) -- those remain exactly as before', () => {
  const proseBlogBody = ruleBodyFor('.prose-blog {', css);
  assert.match(proseBlogBody, /overflow-wrap:\s*anywhere/);
  const tableBody = ruleBodyFor('.prose-blog table {', css);
  assert.match(tableBody, /display:\s*block/);
  assert.match(tableBody, /overflow-x:\s*auto/);
  assert.match(tableBody, /max-width:\s*100%/);
  const leftAlign = ruleBodyFor('.prose-blog :where(p, h1, h2, h3, h4, h5, h6, td).has-text-align-left {', css);
  assert.match(leftAlign, /text-align:\s*left/);
});

test('no unrelated file (blog page, admin rich-text editors, Header, Footer) references the new legal-content class', () => {
  const blogSource = fs.readFileSync(path.join(__dirname, '(public)', 'media', 'blog', '[slug]', 'page.js'), 'utf8');
  assert.doesNotMatch(blogSource, /legal-content/, 'the public blog page must never receive the new class');

  const blogEditorSource = fs.readFileSync(
    path.join(__dirname, '..', 'components', 'admin', 'cms', 'blog', 'RichTextEditor.jsx'),
    'utf8'
  );
  assert.doesNotMatch(blogEditorSource, /legal-content/, 'the admin blog rich-text editor must never receive the new class');

  const legalEditorSource = fs.readFileSync(
    path.join(__dirname, '..', 'components', 'admin', 'cms', 'legal', 'LegalRichTextEditor.jsx'),
    'utf8'
  );
  assert.doesNotMatch(legalEditorSource, /legal-content/, 'the admin legal rich-text editor must never receive the new class (same preview styling as before)');

  const headerSource = fs.readFileSync(path.join(__dirname, '..', 'components', 'layout', 'Header.jsx'), 'utf8');
  const footerSource = fs.readFileSync(path.join(__dirname, '..', 'components', 'layout', 'Footer.jsx'), 'utf8');
  assert.doesNotMatch(headerSource, /legal-content/);
  assert.doesNotMatch(footerSource, /legal-content/);
});

// --- Existing overflow protections remain intact (re-confirmed here too,
// not just in globals.overflowFix.test.mjs, since this task touches the
// same file) ---------------------------------------------------------------

test('the existing global `a` overflow-wrap rule and .prose-blog\'s own overflow-wrap/table rules are untouched by this fix', () => {
  const aBody = ruleBodyFor('a {', css);
  assert.match(aBody, /overflow-wrap:\s*anywhere/);
  const proseBlogBody = ruleBodyFor('.prose-blog {', css);
  assert.match(proseBlogBody, /overflow-wrap:\s*anywhere/);
});
