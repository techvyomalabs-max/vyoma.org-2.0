// BUG-03A — regression coverage for the blog listing card's inline-image
// thumbnail fallback. BlogCard.jsx contains JSX (its own return statement)
// so the whole file cannot be `import`-ed under plain `node --test` -- the
// JSX syntax itself is a SyntaxError outside a Babel/SWC/esbuild transform
// (same, already-established limitation as every other JSX-returning file
// in this project -- see search/page.test.mjs's own header comment for the
// identical extract-and-eval pattern used here).
//
// `firstInlineImage` itself is pure and JSX-free, so this gets real
// behavioral coverage by extracting its exact, verbatim source text and
// executing it for real via `eval` -- genuine runtime execution of the
// real, unmodified logic, not a re-typed duplicate and not a regex match.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'BlogCard.jsx'), 'utf8');

function extractRealFunction(name) {
  const start = source.indexOf(`export function ${name}(`);
  assert.notEqual(start, -1, `${name} not found in BlogCard.jsx`);
  const braceStart = source.indexOf('{', start);
  let depth = 0;
  let i = braceStart;
  for (; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  assert.ok(i < source.length, `could not find the end of ${name}'s body`);
  const body = source.slice(start, i + 1).replace(/^export /, '');
  // eslint-disable-next-line no-eval -- deliberate: executing the real,
  // verbatim-extracted source text as real code, not a re-implementation.
  return (0, eval)(`(${body})`);
}

const firstInlineImage = extractRealFunction('firstInlineImage');

test('returns null for a post with no body, an empty body, or a body with no <img> tag at all (the 3 posts with no recoverable image -- e.g. Mahasivaratri/Bhishma-ashtami/Rathasaptami)', () => {
  assert.equal(firstInlineImage(undefined), null);
  assert.equal(firstInlineImage(null), null);
  assert.equal(firstInlineImage(''), null);
  assert.equal(firstInlineImage('<p>No images in this article at all.</p>'), null);
});

test('extracts the first <img> src/alt regardless of attribute order', () => {
  assert.deepEqual(
    firstInlineImage('<p>intro</p><figure><img src="https://vyoma.org/wp-content/uploads/2024/06/01_Yoga_Bundle.jpg" alt="Yoga bundle" /></figure>'),
    { url: 'https://vyoma.org/wp-content/uploads/2024/06/01_Yoga_Bundle.jpg', alt: 'Yoga bundle' }
  );
  assert.deepEqual(
    firstInlineImage('<img alt="Ganesha" class="x" src="https://vyoma.org/wp-content/uploads/2023/09/Ganesha-new-1-1024x576.png">'),
    { url: 'https://vyoma.org/wp-content/uploads/2023/09/Ganesha-new-1-1024x576.png', alt: 'Ganesha' }
  );
});

test('returns an empty alt string (never undefined/null) when the <img> has no alt attribute, so a caller\'s `|| post.title` fallback still works cleanly', () => {
  const result = firstInlineImage('<img src="https://vyoma.org/wp-content/uploads/2023/09/1-1.jpg">');
  assert.deepEqual(result, { url: 'https://vyoma.org/wp-content/uploads/2023/09/1-1.jpg', alt: '' });
});

test('with multiple inline images (e.g. the 22-image "Medicinal Value of 21 Kinds of Leaves" article), only the FIRST one is ever returned', () => {
  const body = '<img src="https://vyoma.org/wp-content/uploads/2023/09/1-1.jpg" alt="first"><img src="https://vyoma.org/wp-content/uploads/2023/09/2-2.jpg" alt="second">';
  assert.deepEqual(firstInlineImage(body), { url: 'https://vyoma.org/wp-content/uploads/2023/09/1-1.jpg', alt: 'first' });
});

test('BlogCard only ever consults the inline-image fallback when featuredImage is absent -- a post with a real featuredImage is completely untouched (the 12 already-working posts)', () => {
  assert.match(source, /const fallbackImage = !post\.featuredImage\?\.url \? firstInlineImage\(post\.body\) : null;/);
  assert.match(source, /const imageUrl = post\.featuredImage\?\.url \|\| fallbackImage\?\.url;/);
});

test('when neither featuredImage nor any inline image exists, the card still falls back to the existing "Photo" placeholder -- never a fabricated/decorative image', () => {
  assert.match(source, /\{imageUrl \? \(/);
  assert.match(source, /<ImagePlaceholder shape="rect" caption="Photo" \/>/);
});
