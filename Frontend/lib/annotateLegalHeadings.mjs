// UI-11 (final corrections) — render-only heading classification for Privacy
// Policy and Terms & Conditions. Imported exclusively by
// Frontend/components/sections/legal/LegalPageLayout.jsx, applied to the
// BODY string AFTER stripBlankLegalParagraphs() and immediately before
// dangerouslySetInnerHTML -- never touches the stored Content document,
// never re-runs on save, never affects any other page. Pure function: never
// mutates its input, always returns a new string.
//
// WHY THIS EXISTS: confirmed directly against the actual deployed /privacy
// and /terms HTML (not just the seed files) that the real content mixes
// THREE different "fake heading" shapes, none of which are genuine
// <h1>/<h2>/<h3> tags:
//   - A main section title as a bare <p> with a literal "N. " number typed
//     into the text, wrapped only in <strong> (sometimes also <u>, sometimes
//     not -- e.g. Privacy's own first section, "<p><strong>1. General
//     Principles</strong></p>", has no <u> at all).
//   - A main section title as the sole <li> of an otherwise-empty <ol>
//     (optionally with a WordPress-era "<ol start=\"N\">" attribute), relying
//     entirely on the browser's native list-counter for its number -- every
//     one of Terms & Conditions' 26 sections uses exactly this shape, with
//     zero literal digits anywhere in the heading text itself.
//   - A smaller subsection label, structurally identical to the above but
//     wrapped in a <ul> instead of an <ol> (e.g. Privacy's "Personal
//     Information", "Usage Data" sub-labels) or sitting in a bare <p> with no
//     list at all (e.g. "Google Analytics", "Cloudflare analytics").
//
// A plain CSS structural selector (e.g. `:has(> strong > u)`) can match the
// element SHAPE but cannot inspect the element's actual TEXT CONTENT -- so it
// cannot tell "1. General Principles" (no <u>, but genuinely a numbered main
// heading) apart from "Google Analytics" (also no <u>, but genuinely an
// un-numbered subsection label): both are a bare <p> wrapping only a
// <strong>. This function exists specifically to make that text-content-
// dependent distinction once, server-side, render-only -- exactly the same
// trust boundary and rationale as stripBlankLegalParagraphs.mjs (see that
// file's own header comment), reusing the same already-approved production
// dependency (`parse5`, already a direct Frontend dependency -- no new
// package was added for this).
//
// CLASSIFICATION RULES (deliberately structural + textual, never based on
// matching specific heading wording, so this works unchanged if the legal
// text is edited later):
//   A <p> or <li> is "heading-like" only when EVERY child node is either:
//     - a text node containing only whitespace, or
//     - a bare <strong> element (zero attributes) whose own entire subtree
//       is only text and/or a single level of nested bare <u> (also zero
//       attributes) wrapping more text (nothing else -- no <a>, <em>, <br>,
//       nested <strong>, etc. anywhere inside, and no attribute on the
//       <strong>/<u> itself, defensively -- real content never carries one
//       here; this only narrows what can ever match, it never needs to
//       widen to accept real content)
//   ...and the combined, trimmed, whitespace-collapsed text content of the
//   element is non-empty. This is what safely excludes ordinary inline
//   emphasis like `<p>(“<strong>Terms</strong>”) governs...</p>` -- real
//   running prose always has plain text alongside the <strong>, which
//   immediately disqualifies the element.
//
//   A heading-like element is classified "main" (21px, Vyoma Blue -- the
//   numbered top-level sections) when EITHER:
//     - its own trimmed text starts with a literal `N. ` / `NN. ` number
//       (one or two digits, a period, then whitespace), or
//     - its parent element is an <ol> (the auto-numbered-by-the-browser
//       shape every Terms & Conditions section, and two Privacy sections,
//       use)
//   Every other heading-like element is classified "sub" (17-18px -- the
//   smaller subsection labels, e.g. Privacy's "Personal Information" /
//   "Usage Data", or "Google Analytics" under Privacy's Analytics section).
//
//   NOTE on genuinely ambiguous content: this ruleset deliberately classifies
//   Terms & Conditions' "Governing Law & Dispute Resolution" as "sub" (it is
//   a bare <p>, no <ol> parent, no literal digit) even though its position in
//   the document -- directly between "Indemnification" (<ol start="20">) and
//   "Changes To Service" (<ol start="22">) -- strongly suggests it was
//   originally intended as numbered section 21, with its own <ol start="21">
//   wrapper missing from the source content. This function does not guess at
//   that; it reports exactly what the real markup structure says, and the
//   likely-missing-wrapper is reported separately (see the UI-11 final
//   report) for management's decision, never silently "corrected" here.
//
// SAFETY: exactly the same insert-then-reparse-and-compare discipline as
// stripBlankLegalParagraphs.mjs. This function only ever ADDS a single
// `class="legal-heading-main"` / `class="legal-heading-sub"` attribute to a
// start tag it has independently re-verified (via the exact raw source text,
// not merely the parsed node) is a bare `<p>` or `<li>` with zero existing
// attributes -- it never touches any other byte of the input, never
// reorders or rewrites anything else, and after building its candidate
// result it re-parses that candidate and walks both trees in lockstep,
// confirming every node matches the original in tag name, namespace, text,
// comments, attributes and child order/count, with the sole permitted
// difference being the expected added class on an expected node. If
// anything else differs -- or if parsing, matching or verification throws
// for any reason -- the ORIGINAL html is returned completely unchanged. This
// function never throws.
import { parseFragment } from 'parse5';

const HTML_NS = 'http://www.w3.org/1999/xhtml';
const MAIN_NUMBER_RE = /^\d{1,2}\.\s/;
const CLASS_BY_TIER = { main: 'legal-heading-main', sub: 'legal-heading-sub' };

function getText(node) {
  if (node.nodeName === '#text') return node.value;
  return (node.childNodes || []).map(getText).join('');
}

function isStrongInnerOk(strongNode) {
  if (!Array.isArray(strongNode.attrs) || strongNode.attrs.length !== 0) return false;
  for (const child of strongNode.childNodes || []) {
    if (child.nodeName === '#text') continue;
    if (child.tagName === 'u' && child.namespaceURI === HTML_NS) {
      if (!Array.isArray(child.attrs) || child.attrs.length !== 0) return false;
      for (const grandchild of child.childNodes || []) {
        if (grandchild.nodeName !== '#text') return false;
      }
    } else {
      return false;
    }
  }
  return true;
}

function isHeadingLikeContent(node) {
  let hasNonWhitespaceChild = false;
  for (const child of node.childNodes || []) {
    if (child.nodeName === '#text') {
      if (child.value.trim() !== '') return false;
      continue;
    }
    if (child.tagName === 'strong' && child.namespaceURI === HTML_NS) {
      if (!isStrongInnerOk(child)) return false;
      hasNonWhitespaceChild = true;
    } else {
      return false;
    }
  }
  return hasNonWhitespaceChild;
}

function classifyTier(node, parentTagName) {
  const text = getText(node).replace(/\s+/g, ' ').trim();
  if (text === '') return null;
  if (MAIN_NUMBER_RE.test(text) || parentTagName === 'ol') return 'main';
  return 'sub';
}

function isEligibleHeadingCandidate(node, parentTagName, html) {
  if (!node || node.namespaceURI !== HTML_NS) return false;
  if (node.tagName !== 'p' && node.tagName !== 'li') return false;
  if (!Array.isArray(node.attrs) || node.attrs.length !== 0) return false;
  if (!isHeadingLikeContent(node)) return false;

  const loc = node.sourceCodeLocation;
  if (!loc || !loc.startTag) return false;

  const { startOffset } = loc.startTag;
  const { endOffset } = loc.startTag;
  if (
    !Number.isInteger(startOffset) ||
    !Number.isInteger(endOffset) ||
    startOffset < 0 ||
    endOffset > html.length ||
    startOffset >= endOffset
  ) {
    return false;
  }

  const rawStartTag = html.slice(startOffset, endOffset);
  const expected = `<${node.tagName}>`;
  if (rawStartTag !== expected) return false;

  return classifyTier(node, parentTagName) !== null;
}

function collectInsertions(node, html, insertions) {
  for (const child of node.childNodes || []) {
    if (isEligibleHeadingCandidate(child, node.tagName, html)) {
      const tier = classifyTier(child, node.tagName);
      insertions.push({
        node: child,
        tier,
        insertAt: child.sourceCodeLocation.startTag.endOffset - 1, // just before '>'
      });
    }
    collectInsertions(child, html, insertions);
  }
}

function applyInsertions(html, insertions) {
  if (insertions.length === 0) return html;
  const sorted = [...insertions].sort((a, b) => b.insertAt - a.insertAt);
  let result = html;
  for (const { insertAt, tier } of sorted) {
    const attr = ` class="${CLASS_BY_TIER[tier]}"`;
    result = result.slice(0, insertAt) + attr + result.slice(insertAt);
  }
  return result;
}

// Builds ordered, per-level child descriptors exactly like
// stripBlankLegalParagraphs.mjs's own comparator, except an element in the
// `expectedAnnotations` map is allowed exactly one additional `class`
// attribute matching its recorded expected value.
function buildChildDescriptors(node, expectedAnnotations) {
  const out = [];
  for (const child of node.childNodes || []) {
    if (child.nodeName === '#text') {
      out.push({ kind: 'text', value: child.value });
    } else if (child.nodeName === '#comment') {
      out.push({ kind: 'comment', data: child.data });
    } else {
      const expectedClass = expectedAnnotations.get(child);
      const attrs = (child.attrs || []).map((a) => `${a.prefix || ''}:${a.name}=${a.value}`).sort();
      out.push({
        kind: 'element',
        tagName: child.tagName,
        namespaceURI: child.namespaceURI,
        attrs,
        expectedClass: expectedClass || null,
        children: buildChildDescriptors(child, expectedAnnotations),
      });
    }
  }
  return coalesceText(out);
}

function coalesceText(raw) {
  const merged = [];
  for (const desc of raw) {
    const prev = merged[merged.length - 1];
    if (desc.kind === 'text' && prev && prev.kind === 'text') {
      prev.value += desc.value;
    } else {
      merged.push(desc.kind === 'text' ? { ...desc } : desc);
    }
  }
  return merged;
}

function descriptorsMatch(expected, actual) {
  if (expected.kind !== actual.kind) return false;
  if (expected.kind === 'text') return expected.value === actual.value;
  if (expected.kind === 'comment') return expected.data === actual.data;

  if (expected.tagName !== actual.tagName || expected.namespaceURI !== actual.namespaceURI) return false;

  let actualAttrs = actual.attrs;
  if (expected.expectedClass) {
    const classAttr = `:class=${expected.expectedClass}`;
    const idx = actualAttrs.indexOf(classAttr);
    if (idx === -1) return false;
    actualAttrs = [...actualAttrs.slice(0, idx), ...actualAttrs.slice(idx + 1)];
  }

  if (
    expected.attrs.length !== actualAttrs.length ||
    !expected.attrs.every((attr, i) => attr === actualAttrs[i]) ||
    expected.children.length !== actual.children.length
  ) {
    return false;
  }
  return expected.children.every((child, i) => descriptorsMatch(child, actual.children[i]));
}

function verifyOnlyApprovedAnnotations(originalFragment, expectedAnnotations, candidateHtml) {
  try {
    const candidateFragment = parseFragment(candidateHtml);
    const expected = buildChildDescriptors(originalFragment, expectedAnnotations);
    const actual = buildChildDescriptors(candidateFragment, new Map());
    if (expected.length !== actual.length) return false;
    return expected.every((desc, i) => descriptorsMatch(desc, actual[i]));
  } catch {
    return false;
  }
}

/**
 * Adds `class="legal-heading-main"` / `class="legal-heading-sub"` to each
 * genuine, numbered-or-listed heading <p>/<li> in a legal-content HTML
 * string, for rendering only. See the file header for the exact
 * classification rules and safety guarantees. Never mutates `html`. Returns
 * the original `html` completely unchanged if parsing, matching, or
 * post-verification fails for any reason -- this function never throws.
 */
export function annotateLegalHeadings(html) {
  if (typeof html !== 'string') return html;
  try {
    const fragment = parseFragment(html, { sourceCodeLocationInfo: true });
    const insertions = [];
    collectInsertions(fragment, html, insertions);
    if (insertions.length === 0) return html;

    const expectedAnnotations = new Map(insertions.map((i) => [i.node, CLASS_BY_TIER[i.tier]]));
    const candidate = applyInsertions(html, insertions);
    if (!verifyOnlyApprovedAnnotations(fragment, expectedAnnotations, candidate)) {
      return html;
    }
    return candidate;
  } catch {
    return html;
  }
}
