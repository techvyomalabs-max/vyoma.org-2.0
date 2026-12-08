// LINK-01 — regression coverage confirming DocBlocks.jsx correctly branches
// between a direct allowlisted download (for one of the 8 approved local
// Compliances & Registrations PDFs) and the existing cross-origin
// download-proxy (every externally-hosted document, unchanged). No React-
// rendering harness exists in this project (see Header.a11y.test.mjs's own
// header comment); this asserts the real source text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'DocBlocks.jsx'), 'utf8');

test('imports isApprovedLocalDownloadUrl alongside the existing isPdfUrl/downloadUrlFor helpers', () => {
  assert.match(source, /import \{ isPdfUrl, downloadUrlFor, isApprovedLocalDownloadUrl \} from '@\/lib\/documentLinks';/);
});

test('an approved local document renders a direct <a href> with the native download attribute -- never the cross-origin proxy', () => {
  assert.match(source, /<a href=\{item\.document\.url\} download className="font-sans text-\[15px\] font-bold text-vyoma-blue">/);
});

test('a cross-origin (or unapproved) document still renders through the existing downloadUrlFor() proxy, completely unchanged', () => {
  assert.match(source, /<a href=\{downloadUrlFor\(item\.document\.url\)\} className="font-sans text-\[15px\] font-bold text-vyoma-blue">/);
});

test('the branch is gated on isApprovedLocalDownloadUrl(item.document.url), nested inside the existing isPdfUrl(item.document.url) check -- a non-PDF document still never renders a Download link at all', () => {
  assert.match(source, /isPdfUrl\(item\.document\.url\) &&\s*\n\s*\(isApprovedLocalDownloadUrl\(item\.document\.url\) \? \(/);
});

test('the "View" link, document titles/body, layout and styling are completely unchanged by this fix', () => {
  assert.match(source, /<a href=\{item\.document\.url\} target="_blank" rel="noreferrer" className="font-sans text-\[15px\] font-bold text-vyoma-blue">\s*\n\s*View\s*\n\s*<\/a>/);
  assert.match(source, /<div className="font-sans text-lg font-bold text-vyoma-blue">\{item\.title\}<\/div>/);
  assert.match(source, /<div className="mt-1 font-sans text-\[15px\] text-charcoal">\{item\.body\}<\/div>/);
  assert.match(source, /className="flex flex-wrap items-center justify-between gap-5 rounded-md border border-\[var\(--border-subtle\)\] border-l-\[3px\] border-l-amber-gold bg-white p-\[20px_22px\]"/);
});

test('"Not uploaded yet" fallback for a document with no url at all is unchanged', () => {
  assert.match(source, /<span className="font-sans text-\[13px\] italic text-charcoal\/50">Not uploaded yet<\/span>/);
});
