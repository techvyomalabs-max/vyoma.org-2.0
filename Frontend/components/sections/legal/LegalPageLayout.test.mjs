// UI-11 (reopened) — regression coverage for the shared Privacy Policy /
// Terms & Conditions layout component. No React-rendering harness exists
// in this project (see Header.a11y.test.mjs's own header comment); this
// asserts the real source text. See app/globals.legalContent.test.mjs for
// the CSS-side (.legal-content) coverage, and lib/stripBlankLegalParagraphs
// .test.mjs for that normalization function's own full coverage.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'LegalPageLayout.jsx'), 'utf8');

test('accepts title/effectiveDate/body as props -- never hardcodes any sample legal content from the design preview', () => {
  assert.match(source, /export function LegalPageLayout\(\{ title, effectiveDate, body \}\)/);
  assert.doesNotMatch(source, /Lorem ipsum|placeholder legal|sample (privacy|terms)/i);
});

test('the hero preserves the existing "Legal" eyebrow and the shared PageHero component, rendering the page-specific title passed in', () => {
  assert.match(source, /import \{ PageHero \} from '@\/components\/sections\/PageHero';/);
  assert.match(source, /<PageHero eyebrow="Legal" eyebrowSize="text-\[16px\]" title=\{title\} \/>/);
});

test('effectiveDate is only rendered when present (unchanged conditional), labelled exactly "Effective date: "', () => {
  assert.match(source, /\{effectiveDate && \(/);
  assert.match(source, /Effective date: \{effectiveDate\}/);
});

test('body is rendered via dangerouslySetInnerHTML, the only HTML-rendering mechanism, fed through the approved render-only stripBlankLegalParagraphs and annotateLegalHeadings normalizations (in that order) -- never re-serialized, summarised, or otherwise transformed', () => {
  assert.match(source, /import \{ stripBlankLegalParagraphs \} from '@\/lib\/stripBlankLegalParagraphs\.mjs';/);
  assert.match(source, /import \{ annotateLegalHeadings \} from '@\/lib\/annotateLegalHeadings\.mjs';/);
  assert.match(source, /dangerouslySetInnerHTML=\{\{ __html: annotateLegalHeadings\(stripBlankLegalParagraphs\(body\)\) \}\}/);
  const dangerousCount = (source.match(/dangerouslySetInnerHTML/g) || []).length;
  assert.equal(dangerousCount, 1, 'body must be rendered exactly once, never duplicated');
});

test('no Privacy/Terms cross-navigation, tabs, accordions, or sidebar/table-of-contents markup exists -- per the mandatory design clarification and the Option B design exclusions', () => {
  assert.doesNotMatch(source, /<Link\b|<a\b/);
  assert.doesNotMatch(source, /<nav\b/);
  assert.doesNotMatch(source, /role="tablist"|<Tabs\b|accordion|sticky.*toc|table.of.contents/i);
});

test('the container is max-w-[900px] with responsive horizontal padding (px-4 sm:px-6 lg:px-8 = 16px/24px/32px for mobile/tablet/desktop)', () => {
  assert.match(source, /className="bg-white px-4 py-12 sm:px-6 lg:px-8"/);
  assert.match(source, /className="mx-auto max-w-\[900px\]"/);
});

test('body typography is 16px/1.8 (text-base leading-[1.8]), scoped to this one component only', () => {
  assert.match(source, /text-base leading-\[1\.8\]/);
});

test('both prose-blog and legal-content classes are applied together (legal-content layers scoped overrides on top, never replacing prose-blog)', () => {
  assert.match(source, /className="prose-blog legal-content font-sans text-base leading-\[1\.8\] text-charcoal"/);
});
