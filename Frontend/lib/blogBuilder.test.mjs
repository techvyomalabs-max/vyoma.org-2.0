import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  BLOG_BLOCK_CATALOG,
  BLOG_STARTER_TEMPLATES,
  slugifyBlogTitle,
  createBlogBlock,
  instantiateTemplateBlocks,
  duplicateBlogBlock,
  moveBlogBlock,
  compileBlocksToHtml,
  parseHtmlToBlocks,
} from './blogBuilder.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
if (!process.env.NODE_ENV) {
  process.env.ALLOW_LOCAL_DEV_DEFAULTS ??= 'true';
}
const { sanitizeBlogBody } = await import(
  pathToFileURL(path.join(__dirname, '..', '..', 'Backend', 'src', 'modules', 'blog', 'sanitizeBody.js')).href
);

test('slugifyBlogTitle produces clean kebab-case URLs matching Backend SLUG_RE including IAST diacritics', () => {
  const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
  for (const [input, expected] of [
    ['What is Saṃskṛtam?', 'what-is-samskrtam'],
    ['  Digital Sanskrit   OTT Launch — 2026! ', 'digital-sanskrit-ott-launch-2026'],
    ['Gāndharvaveda: Music & Dance', 'gandharvaveda-music-dance'],
  ]) {
    const slug = slugifyBlogTitle(input);
    assert.equal(slug, expected);
    assert.match(slug, SLUG_RE);
  }
  assert.equal(slugifyBlogTitle('???'), '');
});

test('BLOG_BLOCK_CATALOG and BLOG_STARTER_TEMPLATES are populated and create valid blocks', () => {
  assert.ok(BLOG_BLOCK_CATALOG.length >= 8);
  for (const item of BLOG_BLOCK_CATALOG) {
    const blk = createBlogBlock(item.type);
    assert.equal(blk.type, item.type);
    assert.ok(blk.id);
  }
  for (const tpl of BLOG_STARTER_TEMPLATES) {
    const blocks = instantiateTemplateBlocks(tpl.key);
    assert.ok(blocks.length >= 1);
    const ids = new Set(blocks.map((b) => b.id));
    assert.equal(ids.size, blocks.length);
  }
});

test('duplicateBlogBlock creates a distinct block ID and moveBlogBlock reorders safely', () => {
  const orig = createBlogBlock('list');
  const copy = duplicateBlogBlock(orig);
  assert.notEqual(copy.id, orig.id);
  copy.items.push('Mutated copy');
  assert.equal(orig.items.length, 2, 'duplicating must deep-clone items array');

  const reordered = moveBlogBlock([{ id: 'a' }, { id: 'b' }, { id: 'c' }], 0, 2);
  assert.deepEqual(reordered.map((x) => x.id), ['b', 'c', 'a']);
});

test('compileBlocksToHtml output survives Backend sanitizeBlogBody intact (images, headings, quotes, lists, tables, CTA, dividers)', () => {
  const blocks = [
    { id: '1', type: 'heading', level: 'h2', align: 'center', text: 'Saṃskṛta Heritage' },
    { id: '2', type: 'rich_text', html: '<p>A narrative paragraph with <strong>bold</strong> and <a href="https://vyoma.org/about">Vyoma link</a>.</p>' },
    { id: '3', type: 'image', src: 'https://vyoma.org/wp-content/uploads/hero.jpg', alt: 'Classroom photo', caption: 'Rural classroom in Karnataka' },
    { id: '4', type: 'quote', text: 'वाचं धेनुमुपासीत', citation: 'Bhartṛhari' },
    { id: '5', type: 'list', ordered: false, items: ['Free online access', 'Traditional depth'] },
    { id: '6', type: 'table', rows: [['Wing', 'Focus'], ['OTT', 'Audio-visual courses']] },
    { id: '7', type: 'cta', heading: 'Start Learning', text: 'Browse free courses.', linkLabel: 'Visit', linkUrl: 'https://www.sanskritfromhome.org/' },
    { id: '8', type: 'divider' },
  ];

  const html = compileBlocksToHtml(blocks);
  const sanitized = sanitizeBlogBody(html);

  assert.match(sanitized, /<h2 class="has-text-align-center">Saṃskṛta Heritage<\/h2>/);
  assert.match(sanitized, /<img src="https:\/\/vyoma\.org\/wp-content\/uploads\/hero\.jpg" alt="Classroom photo"/);
  assert.match(sanitized, /<em>Rural classroom in Karnataka<\/em>/);
  assert.match(sanitized, /<blockquote><p>वाचं धेनुमुपासीत<\/p><p><strong>— Bhartṛhari<\/strong><\/p><\/blockquote>/);
  assert.match(sanitized, /<ul><li>Free online access<\/li><li>Traditional depth<\/li><\/ul>/);
  assert.match(sanitized, /<table><tbody><tr><td>Wing<\/td><td>Focus<\/td><\/tr>/);
  assert.match(sanitized, /<a href="https:\/\/www\.sanskritfromhome\.org\/" target="_blank" rel="noopener noreferrer">Visit<\/a>/);
  assert.match(sanitized, /<hr \/>/);
});

test('parseHtmlToBlocks round-trips headings, images with captions, quotes, lists, tables, dividers, and rich text', () => {
  const html = compileBlocksToHtml([
    { id: 'a', type: 'heading', level: 'h2', align: 'left', text: 'Overview' },
    { id: 'b', type: 'rich_text', html: '<p>Hello <strong>world</strong>.</p>' },
    { id: 'c', type: 'image', src: 'https://vyoma.org/a.jpg', alt: 'Alt A', caption: 'Caption A' },
    { id: 'd', type: 'quote', text: 'Wise words', citation: 'Sage' },
    { id: 'e', type: 'list', ordered: true, items: ['One', 'Two'] },
    { id: 'f', type: 'table', rows: [['A', 'B'], ['1', '2']] },
    { id: 'g', type: 'divider' },
  ]);

  const parsed = parseHtmlToBlocks(html);
  assert.deepEqual(parsed.map((b) => b.type), ['heading', 'rich_text', 'image', 'quote', 'list', 'table', 'divider']);
  assert.equal(parsed[0].text, 'Overview');
  assert.equal(parsed[2].src, 'https://vyoma.org/a.jpg');
  assert.equal(parsed[2].caption, 'Caption A');
  assert.equal(parsed[3].citation, 'Sage');
  assert.equal(parsed[4].ordered, true);
  assert.deepEqual(parsed[5].rows, [['A', 'B'], ['1', '2']]);
});

test('parseHtmlToBlocks handles empty input safely and preserves existing rich WordPress HTML without crashing', () => {
  assert.deepEqual(parseHtmlToBlocks(''), []);
  const wpHtml = '<p><strong>1. Overview</strong></p><figure><table><tbody><tr><td>Col1</td><td>Col2</td></tr></tbody></table></figure><p>Follow up text.</p>';
  const blocks = parseHtmlToBlocks(wpHtml);
  assert.ok(blocks.some((b) => b.type === 'table'));
  const recompiled = compileBlocksToHtml(blocks);
  assert.match(recompiled, /Overview/);
  assert.match(recompiled, /Col1/);
  assert.match(recompiled, /Follow up text/);
});

test('parseHtmlToBlocks preserves images, links, highlights, and subheadings inside rich tables/quotes/headings without structural loss', async () => {
  const fs = await import('node:fs');
  const postsPath = path.join(__dirname, '..', '..', 'Backend', 'src', 'modules', 'blog', '__fixtures__', 'realPostBodies.json');
  const posts = JSON.parse(fs.readFileSync(postsPath, 'utf8'));
  const structuralTags = ['table', 'tr', 'td', 'img', 'h1', 'h2', 'h3', 'h4', 'h6', 'hr', 'sup', 'u', 'ins', 'mark', 'figure', 'div', 'blockquote', 'ul', 'ol', 'li', 'a'];
  const countTags = (html) => {
    const out = {};
    for (const tag of structuralTags) {
      const m = html.match(new RegExp(`<${tag}(?:\\s|>|\\/)`, 'gi'));
      if (m?.length) out[tag] = m.length;
    }
    return out;
  };

  for (const post of posts) {
    const sanIn = sanitizeBlogBody(post.body);
    const before = countTags(sanIn);
    const blocks = parseHtmlToBlocks(sanIn);
    const compiled = compileBlocksToHtml(blocks);
    const sanOut = sanitizeBlogBody(compiled);
    const after = countTags(sanOut);
    for (const [tag, count] of Object.entries(before)) {
      assert.ok(
        (after[tag] || 0) >= count,
        `${post.slug}: tag <${tag}> dropped from ${count} to ${after[tag] || 0} across parseHtmlToBlocks -> compileBlocksToHtml`
      );
    }
  }
});
