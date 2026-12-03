// BUG-03A/BUG-03B — regression coverage for the blog listing card's
// inline-image thumbnail fallback and its per-article position override.
// BlogCard.jsx contains JSX (its own return statement) so the whole file
// cannot be `import`-ed under plain `node --test` -- the JSX syntax
// itself is a SyntaxError outside a Babel/SWC/esbuild transform (same,
// already-established limitation as every other JSX-returning file in
// this project -- see search/page.test.mjs's own header comment for the
// identical extract-and-eval pattern used here).
//
// `selectInlineImage` itself is pure and JSX-free, so this gets real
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

// selectInlineImage closes over THUMBNAIL_IMAGE_INDEX_OVERRIDES, a
// module-level const declared just above it -- extracted and evaluated
// together so the real override map (not a re-typed copy) is what this
// test actually exercises.
function extractSelectInlineImage() {
  const constStart = source.indexOf('const THUMBNAIL_IMAGE_INDEX_OVERRIDES');
  const fnStart = source.indexOf('export function selectInlineImage(');
  assert.ok(constStart !== -1 && fnStart !== -1 && constStart < fnStart);
  const braceStart = source.indexOf('{', fnStart);
  let depth = 0;
  let i = braceStart;
  for (; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  const constAndFn = source.slice(constStart, i + 1).replace('export function selectInlineImage', 'function selectInlineImage');
  // eslint-disable-next-line no-eval -- deliberate: executing the real,
  // verbatim-extracted source text as real code, not a re-implementation.
  return (0, eval)(`(() => { ${constAndFn} return selectInlineImage; })()`);
}

const selectInlineImage = extractSelectInlineImage();

test('returns null for a post with no body, an empty body, or a body with no <img> tag at all (the 3 posts with no recoverable image -- Mahasivaratri/Bhishma-ashtami/Rathasaptami)', () => {
  assert.equal(selectInlineImage(undefined, 'any-slug'), null);
  assert.equal(selectInlineImage(null, 'any-slug'), null);
  assert.equal(selectInlineImage('', 'any-slug'), null);
  assert.equal(selectInlineImage('<p>No images in this article at all.</p>', 'any-slug'), null);
});

test('for a slug with no override, extracts the FIRST <img> src/alt regardless of attribute order', () => {
  assert.deepEqual(
    selectInlineImage('<p>intro</p><figure><img src="https://vyoma.org/wp-content/uploads/2024/06/01_Yoga_Bundle.jpg" alt="Yoga bundle" /></figure>', 'yoga-day'),
    { url: 'https://vyoma.org/wp-content/uploads/2024/06/01_Yoga_Bundle.jpg', alt: 'Yoga bundle' }
  );
  assert.deepEqual(
    selectInlineImage('<img alt="Ganesha" class="x" src="https://vyoma.org/wp-content/uploads/2023/09/Ganesha-new-1-1024x576.png">', 'unveiling-the-mysteries-of-ganapati'),
    { url: 'https://vyoma.org/wp-content/uploads/2023/09/Ganesha-new-1-1024x576.png', alt: 'Ganesha' }
  );
});

test('returns an empty alt string (never undefined/null) when the <img> has no alt attribute, so a caller\'s `|| post.title` fallback still works cleanly', () => {
  const result = selectInlineImage('<img src="https://vyoma.org/wp-content/uploads/2023/09/1-1.jpg">', 'medicinal-value-of-21-kinds-of-leaves-offered-in-ganesa-puja');
  assert.deepEqual(result, { url: 'https://vyoma.org/wp-content/uploads/2023/09/1-1.jpg', alt: '' });
});

test('with multiple inline images and NO override for that slug, only the FIRST one is ever returned (e.g. the 22-image "Medicinal Value of 21 Kinds of Leaves" article)', () => {
  const body = '<img src="https://vyoma.org/wp-content/uploads/2023/09/1-1.jpg" alt="first"><img src="https://vyoma.org/wp-content/uploads/2023/09/2-2.jpg" alt="second">';
  assert.deepEqual(selectInlineImage(body, 'medicinal-value-of-21-kinds-of-leaves-offered-in-ganesa-puja'), { url: 'https://vyoma.org/wp-content/uploads/2023/09/1-1.jpg', alt: 'first' });
});

test('BUG-03B: "ramanavami" is operator-approved to use its 3rd inline image (index 2) instead of the first (an old course sign-up screenshot) -- verified against the real article\'s actual current body shape (3 images, in this exact order)', () => {
  const body =
    '<img src="https://vyoma-2-0-backend-test.onrender.com/api/v1/public/blog-inline-images/6b0e4e68cea53d8b4fbdfd25">' +
    '<img src="https://vyoma-2-0-backend-test.onrender.com/api/v1/public/blog-inline-images/6b0e4e68cea53d8b4fbdfd26">' +
    '<img src="https://vyoma-2-0-backend-test.onrender.com/api/v1/public/blog-inline-images/6b0e4e68cea53d8b4fbdfd27">';
  const result = selectInlineImage(body, 'ramanavami');
  assert.equal(result.url, 'https://vyoma-2-0-backend-test.onrender.com/api/v1/public/blog-inline-images/6b0e4e68cea53d8b4fbdfd27');
});

test('the override is a content-position index, never a hardcoded absolute URL/hostname -- safe to deploy to any environment (TEST or production) regardless of which backend host actually serves the image', () => {
  const overridesBlock = source.slice(source.indexOf('const THUMBNAIL_IMAGE_INDEX_OVERRIDES'), source.indexOf('export function selectInlineImage'));
  assert.doesNotMatch(overridesBlock, /https?:\/\//i, 'the override map must contain only slug -> index entries, never a URL');
  assert.match(overridesBlock, /ramanavami:\s*2/);
});

test('a slug with no override falls back to index 0 even if the override map happens to be missing/misconfigured for it (never throws, never silently picks a wrong index)', () => {
  const body = '<img src="https://vyoma.org/a.jpg" alt="a"><img src="https://vyoma.org/b.jpg" alt="b">';
  assert.deepEqual(selectInlineImage(body, 'some-other-slug-not-in-the-map'), { url: 'https://vyoma.org/a.jpg', alt: 'a' });
  assert.deepEqual(selectInlineImage(body, undefined), { url: 'https://vyoma.org/a.jpg', alt: 'a' });
});

test('BlogCard only ever consults the inline-image fallback when featuredImage is absent -- a post with a real featuredImage is completely untouched (the 12 already-working posts)', () => {
  assert.match(source, /const fallbackImage = !post\.featuredImage\?\.url \? selectInlineImage\(post\.body, post\.slug\) : null;/);
  assert.match(source, /const imageUrl = post\.featuredImage\?\.url \|\| fallbackImage\?\.url;/);
});

test('when neither featuredImage nor any inline image exists, the card still falls back to the existing "Photo" placeholder -- never a fabricated/decorative image', () => {
  assert.match(source, /\{imageUrl \? \(/);
  assert.match(source, /<ImagePlaceholder shape="rect" caption="Photo" \/>/);
});
