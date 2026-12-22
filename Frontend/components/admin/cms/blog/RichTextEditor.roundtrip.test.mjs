// Full round trip, using the real HTML from all 19 migrated WordPress
// posts: original -> server sanitizer -> editor parsing -> editor
// serialization -> server sanitizer again. Both ends use the real,
// unmodified modules the app actually runs: Backend's sanitizeBlogBody
// (imported across the package boundary -- Node resolves its own
// `sanitize-html` dependency relative to that file's own location, not this
// one) and this editor's actual extension list (richTextEditorExtensions.mjs,
// the same file RichTextEditor.jsx itself imports).
//
// Tiptap/ProseMirror need a DOM to parse HTML outside a browser; jsdom
// supplies that here (test-only devDependency, never shipped).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>');
global.window = dom.window;
global.document = dom.window.document;
global.DOMParser = dom.window.DOMParser;
global.Node = dom.window.Node;
global.Element = dom.window.Element;
global.HTMLElement = dom.window.HTMLElement;
// Node 22+ ships its own read-only global `navigator` (a Web-standard
// NavigatorID polyfill) -- redefine it instead of assigning, since jsdom's
// richer Navigator is what @tiptap/core's environment checks expect.
Object.defineProperty(global, 'navigator', { value: dom.window.navigator, configurable: true });

const { generateJSON, generateHTML } = await import('@tiptap/core');
const { blogEditorExtensions } = await import('./richTextEditorExtensions.mjs');

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// sanitizeBody.js imports Backend/src/config/env.js, which (as of the
// staging-readiness hardening) requires NODE_ENV to be explicitly
// development/staging/production, or ALLOW_LOCAL_DEV_DEFAULTS=true if
// unset -- this Frontend test's own process has neither set by default.
// Only applied when NODE_ENV is genuinely unset, and never overwrites an
// already-set ALLOW_LOCAL_DEV_DEFAULTS, exactly matching
// Backend/scripts/testEnvDefaults.mjs's own safe, narrowly-scoped pattern.
if (!process.env.NODE_ENV) {
  process.env.ALLOW_LOCAL_DEV_DEFAULTS ??= 'true';
}

const { sanitizeBlogBody } = await import(
  pathToFileURL(path.join(__dirname, '..', '..', '..', '..', '..', 'Backend', 'src', 'modules', 'blog', 'sanitizeBody.js')).href
);

// Task 7D.1: previously read Backend/.local-media/blog-image-manifest.json
// -- a machine-local, gitignored artifact left over from an earlier,
// one-time WordPress image-migration run -- to rewrite each real post's
// <img src> to the processed local/S3 URL that migration produced. That
// rewrite's only purpose was making every image survive
// sanitizeBlogBody()'s own host allowlist (IMAGE_ALLOWED_HOSTS /
// IMAGE_S3_HOST_RE in Backend/src/modules/blog/sanitizeBody.js -- private,
// not exported, so replicated here only as much as needed to decide which
// src values need rewriting) so images reach the editor and the round-trip
// assertions below can meaningfully cover image handling too. The SPECIFIC
// rewritten URL was never what any assertion here checks (tag counts,
// hrefs, visible text, alignment) -- only that the rewritten host is one
// the sanitizer already trusts. Confirmed directly against the real,
// git-tracked realPostBodies.json fixture below: of its 50 distinct image
// URLs, exactly 8 are on an untrusted host (Google Docs-embedded images);
// every other URL is already on the real vyoma.org legacy site and needs
// no rewrite at all. This synthetic, deterministic mapping (a stable hash
// of each original URL, reused as a path segment under the already-trusted
// vyoma.org host) achieves the identical effect with no dependency on any
// machine-local file -- the same input always produces the same output, on
// any machine, with nothing to generate or persist beforehand.
const TRUSTED_IMAGE_HOSTS = new Set(['vyoma.org', 'www.vyoma.org']);
const TRUSTED_S3_HOST_RE = /^[a-z0-9.-]+\.s3\.[a-z0-9-]+\.amazonaws\.com$/i;
function isTrustedImageHost(src) {
  try {
    const { hostname } = new URL(src);
    return TRUSTED_IMAGE_HOSTS.has(hostname) || TRUSTED_S3_HOST_RE.test(hostname);
  } catch {
    return false;
  }
}
function syntheticTrustedUrl(originalSrc) {
  const hash = crypto.createHash('sha1').update(originalSrc).digest('hex').slice(0, 16);
  return `https://vyoma.org/wp-content/uploads/test-fixture/${hash}.jpg`;
}
function trustImages(html) {
  return html.replace(/\bsrc="([^"]+)"/g, (match, src) => (isTrustedImageHost(src) ? match : `src="${syntheticTrustedUrl(src)}"`));
}

function editorRoundTrip(html) {
  const json = generateJSON(html, blogEditorExtensions);
  return generateHTML(json, blogEditorExtensions);
}

function normalizeVoidTags(html) {
  return html.replace(/<(img|hr)([^>]*?)\s*\/?>/gi, (m, tag, attrs) => `<${tag}${attrs}>`);
}
function tagCounts(html) {
  const counts = new Map();
  for (const raw of html.match(/<\/?[a-zA-Z][a-zA-Z0-9]*[^>]*>/g) || []) {
    const name = (raw.match(/^<\/?\s*([a-zA-Z0-9]+)/) || [])[1]?.toLowerCase();
    if (name) counts.set(name, (counts.get(name) || 0) + 1);
  }
  return counts;
}
// Block-level boundaries (paragraph breaks, list items, table cells, line
// breaks) are always a visible separation to a reader, whether or not the
// source HTML happened to have literal whitespace between the tags --
// browsers render "<p>a</p><p>b</p>" with a visible gap either way. Forcing
// a space at those boundaries (and ONLY those -- not at inline mark
// boundaries like </strong><em>, where ProseMirror legitimately coalescing
// adjacent same-mark runs is a harmless, meaning-preserving normalization)
// means this comparison reflects what a reader actually sees, not incidental
// whitespace-in-the-source-text differences.
const BLOCK_TAGS = /<\/?(p|h1|h2|h3|h4|h5|h6|li|tr|td|br|hr|blockquote|div|figure|table|thead|tbody|ul|ol)[^>]*>/gi;
function textOnly(html) {
  return html
    .replace(BLOCK_TAGS, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Previously `ins` sat here as an accepted editor-dropped tag: it had no
// dedicated Tiptap extension, so the editor's schema didn't recognize it
// and silently kept its text while dropping the wrapping tag. That silent
// drop is exactly what could trip the backend's structural-content-loss
// guard (blog.admin.controller.js's STRUCTURAL_TAGS tracks `ins`) on an
// otherwise-unrelated save, such as a title-only edit. Fixed by adding a
// dedicated `Ins` mark (richTextEditorExtensions.mjs) that round-trips the
// tag like any other supported mark -- this set is now empty, and stays
// empty on purpose: a tag landing back in here would mean the editor is
// silently dropping something again.
const ACCEPTED_EDITOR_DROPPED_TAGS = new Set([]);

// `strong`/`em` raw tag counts can legitimately shift for two independently
// confirmed, benign reasons (checked by hand against the real output for
// several posts, not assumed):
//  1. ProseMirror coalesces two directly-adjacent runs of the same mark
//     (e.g. "<strong>2. </strong><strong>Why...</strong>" from the
//     original WordPress export) into one continuous mark -- same text,
//     same styling, fewer tags.
//  2. Where bold+italic text also carries a third, differently-scoped mark
//     (a link around just one word inside a bold+italic run), the
//     serializer picks a tag-nesting order that can close and reopen
//     strong/em around that inner span rather than keeping one continuous
//     outer wrapper -- again the same text, same styling (bold, italic,
//     AND the link all still present), just split into more tag instances.
// A per-span character-count metric was tried here and discarded: any
// span-local trimming to ignore boundary whitespace (case 1) ends up
// mis-measuring case 2, because a space that is still correctly rendered
// in the full document can sit exactly at a span's trim point once marks
// reorganize. The full-document `textOnly()` comparison below doesn't have
// this problem -- it already proved reliable across all 19 posts and is
// the real gate on "was any text actually lost." `strong`/`em` tag-count
// changes are therefore informational only, not asserted.
const COALESCE_PRONE_MARK_TAGS = ['strong', 'em'];

// Anchors with no href and no text are already-inert WordPress table-of-
// contents bookmark remnants (their identifying `id`/`name` was already
// stripped by the sanitizer's attribute allowlist before the editor ever
// sees them) -- there's no href for a reader to follow and no text for a
// link mark to attach to, so the editor correctly has nothing to preserve.
// A REAL link loss is checked precisely: every non-empty href present
// before must still be present after, counting duplicates.
function hrefMultiset(html) {
  const hrefs = [...html.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>/gi)].map((m) => m[1]);
  const counts = new Map();
  for (const h of hrefs) counts.set(h, (counts.get(h) || 0) + 1);
  return counts;
}

const fixturesPath = path.join(__dirname, '..', '..', '..', '..', '..', 'Backend', 'src', 'modules', 'blog', '__fixtures__', 'realPostBodies.json');
const fixtures = JSON.parse(fs.readFileSync(fixturesPath, 'utf8'));

test('full round trip (sanitizer -> editor parse -> editor serialize -> sanitizer) preserves structure and text for every real post', () => {
  const issues = [];
  for (const { slug, body } of fixtures) {
    const trusted = trustImages(body);
    const afterFirstSanitize = sanitizeBlogBody(trusted);
    const afterEditor = editorRoundTrip(afterFirstSanitize);
    const final = sanitizeBlogBody(afterEditor);

    const beforeCounts = tagCounts(normalizeVoidTags(afterFirstSanitize));
    const afterCounts = tagCounts(normalizeVoidTags(final));
    for (const [tag, count] of beforeCounts) {
      if (ACCEPTED_EDITOR_DROPPED_TAGS.has(tag) || COALESCE_PRONE_MARK_TAGS.includes(tag) || tag === 'a') continue;
      const after = afterCounts.get(tag) || 0;
      if (after < count) issues.push(`${slug}: <${tag}> count dropped ${count} -> ${after} across the editor round trip`);
    }

    const beforeHrefs = hrefMultiset(afterFirstSanitize);
    const afterHrefs = hrefMultiset(final);
    for (const [href, count] of beforeHrefs) {
      const after = afterHrefs.get(href) || 0;
      if (after < count) issues.push(`${slug}: link to "${href}" dropped (${count} -> ${after})`);
    }

    if (textOnly(final) !== textOnly(afterFirstSanitize)) issues.push(`${slug}: visible text changed across the editor round trip`);
  }
  assert.equal(issues.length, 0, `\n${issues.join('\n')}`);
});

// Alignment-specific regression (not covered by tag counts or visible
// text, since a class attribute carries no text and doesn't change which
// tags exist): count occurrences of each of the 3 alignment classes
// across the whole document, before vs. after the full sanitizer -> editor
// parse -> editor serialize -> sanitizer round trip, and require an exact
// match per value. This is the test that would have caught the TextAlign
// bug (its default only recognized inline `style="text-align:..."`, never
// the `has-text-align-*` class every real post actually uses, and even
// re-serialized back out as `style`, which the sanitizer then stripped
// entirely).
//
// A per-element positional comparison was tried and discarded: ProseMirror
// auto-wraps bare inline content inside <li>/<blockquote>/table cells in a
// <p> (the same benign, already-accepted restructuring the main fidelity
// test tolerates for unrelated tags -- see its own tag-count check, which
// only flags a *decrease*), which changes how many <p> tags exist with no
// bearing on alignment. Counting only the classes themselves sidesteps
// that entirely while still catching the real bug class: a lost, gained,
// or swapped alignment value anywhere in the document.
function alignmentClassCounts(html) {
  const counts = { left: 0, center: 0, right: 0 };
  for (const align of ['left', 'center', 'right']) {
    counts[align] = (html.match(new RegExp(`has-text-align-${align}\\b`, 'g')) || []).length;
  }
  return counts;
}

test('alignment classes survive the full round trip for every real post (not just tag counts/text)', () => {
  const issues = [];
  for (const { slug, body } of fixtures) {
    const trusted = trustImages(body);
    const afterFirstSanitize = sanitizeBlogBody(trusted);
    const final = sanitizeBlogBody(editorRoundTrip(afterFirstSanitize));

    const before = alignmentClassCounts(afterFirstSanitize);
    const after = alignmentClassCounts(final);
    for (const align of ['left', 'center', 'right']) {
      if (before[align] !== after[align]) {
        issues.push(`${slug}: has-text-align-${align} count changed ${before[align]} -> ${after[align]}`);
      }
    }
  }
  assert.equal(issues.length, 0, `\n${issues.join('\n')}`);
});

// The exact chain requirement 7 asks for, in isolation, for each of the 3
// alignment classes: Sanitizer -> Tiptap parse -> Tiptap serialize ->
// Sanitizer again. Minimal and explicit, independent of any real post.
test('left/center/right alignment survives sanitizer -> parse -> serialize -> sanitizer, in isolation', () => {
  for (const align of ['left', 'center', 'right']) {
    const original = `<p class="has-text-align-${align}">text</p>`;
    const afterFirstSanitize = sanitizeBlogBody(original);
    assert.equal(afterFirstSanitize, original, `${align}: sanitizer alone should be a no-op on its own output`);

    const afterEditor = editorRoundTrip(afterFirstSanitize);
    const final = sanitizeBlogBody(afterEditor);
    assert.equal(final, original, `${align}: lost across sanitizer -> parse -> serialize -> sanitizer`);
  }
});

test('idempotent: a second open-edit-save cycle does not change alignment', () => {
  for (const align of ['left', 'center', 'right']) {
    const original = `<p class="has-text-align-${align}">text</p>`;
    const once = sanitizeBlogBody(editorRoundTrip(sanitizeBlogBody(original)));
    const twice = sanitizeBlogBody(editorRoundTrip(once));
    assert.equal(twice, once, `${align}: alignment drifted on a second pass`);
    assert.equal(twice, original, `${align}: alignment is gone by the second pass`);
  }
});

test('an unrecognized or absent alignment class is simply absent, never invented or defaulted to style=', () => {
  const noClass = sanitizeBlogBody(editorRoundTrip(sanitizeBlogBody('<p>text</p>')));
  assert.equal(noClass, '<p>text</p>');

  const unknownClass = sanitizeBlogBody(editorRoundTrip(sanitizeBlogBody('<p class="has-text-align-justify">text</p>')));
  assert.doesNotMatch(unknownClass, /has-text-align-justify/, 'an alignment value outside the closed enum must not survive');
  assert.doesNotMatch(unknownClass, /style=/, 'alignment must never be represented as an inline style -- the sanitizer would strip it anyway');
});

test('full round trip is idempotent: running it a second time changes nothing a reader would see', () => {
  // Whitespace-insensitive on purpose: a run of whitespace renders
  // identically in HTML regardless of how many spaces/newlines it contains,
  // and whitespace immediately next to a BLOCK-level tag boundary (e.g.
  // "text </p>" vs "text</p>") is invisible in any rendered page either way
  // -- ProseMirror trims/collapses both in ways that can take an extra
  // normalization pass to fully settle. This deliberately does NOT strip
  // whitespace next to an INLINE tag (</strong> <em>, say), since a space
  // between two inline runs is real, visible inter-word spacing.
  const BLOCK_BOUNDARY = /\s*(<\/?(p|h1|h2|h3|h4|h5|h6|li|tr|td|br|hr|blockquote|div|figure|table|thead|tbody|ul|ol)[^>]*>)\s*/gi;
  const normalize = (html) => html.replace(/\s+/g, ' ').replace(BLOCK_BOUNDARY, '$1').trim();
  for (const { slug, body } of fixtures) {
    const trusted = trustImages(body);
    const once = sanitizeBlogBody(editorRoundTrip(sanitizeBlogBody(trusted)));
    const twice = sanitizeBlogBody(editorRoundTrip(once));
    assert.equal(normalize(twice), normalize(once), `${slug}: a second open-edit-save cycle changed visible content further -- not stable`);
  }
});

// Direct regression for the confirmed structural-content-loss false positive:
// a post containing `<ins>` previously had that tag silently dropped by the
// editor (no dedicated extension existed for it), which -- because
// blog.admin.controller.js's STRUCTURAL_TAGS tracks `ins` -- incorrectly
// tripped the 409 STRUCTURAL_CONTENT_LOSS guard on ANY save that round-trips
// the body through the editor, including a save that only touches the
// title. This reproduces that exact chain end-to-end, using the guard's own
// counting convention, and asserts it no longer regresses.
test('a post containing <ins> survives the editor round trip, so an unrelated metadata-only save does not falsely trip the backend structural guard', () => {
  const STRUCTURAL_TAGS = ['table', 'tr', 'td', 'img', 'h1', 'h2', 'h3', 'h4', 'h6', 'hr', 'sup', 'u', 'ins', 'mark', 'figure', 'div', 'blockquote', 'ul', 'ol', 'li', 'a'];
  function structuralTagCounts(html) {
    const counts = {};
    for (const raw of String(html || '').match(/<[a-zA-Z][a-zA-Z0-9]*[^>]*>/g) || []) {
      const name = (raw.match(/^<\s*([a-zA-Z0-9]+)/) || [])[1]?.toLowerCase();
      if (name && STRUCTURAL_TAGS.includes(name)) counts[name] = (counts[name] || 0) + 1;
    }
    return counts;
  }

  const storedBody = '<p>Normal text.</p><p>This word is <ins>inserted</ins> here.</p>';
  // "base.body" in updateDraftAdmin is read directly from the stored
  // document, never re-sanitized -- mirrored here as-is.
  const base = storedBody;
  // "patch.body" is what sanitizeDraftInput() produces from the editor's
  // own output, on a save where nothing in the body was actually edited.
  const patch = sanitizeBlogBody(editorRoundTrip(storedBody));

  assert.match(patch, /<ins>inserted<\/ins>/, '<ins> must survive the editor round trip unchanged');

  const before = structuralTagCounts(base);
  const after = structuralTagCounts(patch);
  const regressions = Object.keys(before).filter((tag) => (after[tag] || 0) < before[tag]);
  assert.deepEqual(regressions, [], `blog.admin.controller.js's assertNoStructuralLoss would incorrectly fire for: ${regressions.join(', ')}`);
});
