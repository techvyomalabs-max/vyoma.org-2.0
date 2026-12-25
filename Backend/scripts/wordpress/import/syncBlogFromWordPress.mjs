// Fetches live published `blog_post` articles & `blog-category` terms from
// WordPress (https://www.vyoma.org/wp-json/wp/v2/blog_post) and updates
// Backend/scripts/seedData/blog.js and Frontend/lib/mockData/blog.js.
//
// Usage:
//   node scripts/wordpress/import/syncBlogFromWordPress.mjs           -> dry-run report only
//   node scripts/wordpress/import/syncBlogFromWordPress.mjs --write   -> updates seedData & mockData files
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sanitizeBlogBody } from '../../../src/modules/blog/sanitizeBody.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_ROOT = path.resolve(__dirname, '../../..');
const REPO_ROOT = path.resolve(BACKEND_ROOT, '..');

const BACKEND_SEED_PATH = path.join(BACKEND_ROOT, 'scripts/seedData/blog.js');
const FRONTEND_MOCK_PATH = path.join(REPO_ROOT, 'Frontend/lib/mockData/blog.js');

const WP_BASE = 'https://www.vyoma.org/wp-json/wp/v2';

const SLUG_OVERRIDES = new Map([
  ['unveiling-the-mysteries-of-ga%e1%b9%87apati', 'unveiling-the-mysteries-of-ganapati'],
  [
    'edicinal-value-of-21-kinds-of-leaves-that-are-offered-in-ga%e1%b9%87esa-puja',
    'medicinal-value-of-21-kinds-of-leaves-offered-in-ganesa-puja',
  ],
  ['what-is-sa%e1%b9%83sk%e1%b9%9btam', 'what-is-samskrtam'],
  ['why-sa%e1%b9%83sk%e1%b9%9btam', 'why-samskrtam'],
  ['how-sa%e1%b9%83sk%e1%b9%9btam', 'how-samskrtam'],
  ['yoga_day', 'yoga-day'],
]);

const LEGACY_CATEGORY_OVERRIDES = new Map([
  ['how-samskrtam', ['IKS']],
  ['why-samskrtam', ['IKS']],
  ['what-is-samskrtam', ['IKS']],
  ['raksha-bandhan-gift-a-year-of-sanskrit', ['Festivals']],
]);

// Verified Rank Math SEO overrides (see Frontend/app/(public)/media/blog/page.seoFallback.test.mjs)
const KNOWN_SEO_OVERRIDES = new Map([
  ['how-panchatantra-teaches-without-teaching', { title: 'How the Panchatantra Teaches Without Teaching' }],
  [
    'why-the-amarakosha-was-written-to-be-sung',
    {
      description:
        'A grammar teacher on why the Amarakosha was sung, not studied silently, and the chants, epics and audio waiting on digitalsanskrit.com.',
    },
  ],
]);

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  ldquo: '“',
  rdquo: '”',
  ndash: '–',
  mdash: '—',
  hellip: '…',
};

function decodeHtmlEntities(str = '') {
  return String(str)
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&([a-zA-Z]+);/g, (full, name) => NAMED_ENTITIES[name] ?? full)
    .replace(/\u00a0/g, ' ')
    .trim();
}

function stripTagsToText(html = '') {
  return decodeHtmlEntities(
    String(html)
      .replace(/<[^>]+>/g, ' ')
      .replace(/\[&hellip;\]|\[…\]/g, '…')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

function buildExcerpt(rawExcerptHtml, sanitizedBodyHtml, maxLen = 210) {
  const fromExcerpt = stripTagsToText(rawExcerptHtml);
  const candidate = fromExcerpt && fromExcerpt.length > 20 ? fromExcerpt : stripTagsToText(sanitizedBodyHtml);
  if (candidate.length <= maxLen) return candidate;
  return candidate.slice(0, maxLen).replace(/\s+\S*$/, '') + '…';
}

async function fetchAllWp(endpoint) {
  const results = [];
  let page = 1;
  while (true) {
    const sep = endpoint.includes('?') ? '&' : '?';
    const url = `${WP_BASE}/${endpoint}${sep}per_page=100&page=${page}`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`WordPress API request failed (${res.status}) for ${url}`);
    }
    const batch = await res.json();
    results.push(...batch);
    const totalPages = Number(res.headers.get('x-wp-totalpages') || 1);
    if (page >= totalPages) break;
    page += 1;
  }
  return results;
}

function extractTerms(post) {
  const groups = post?._embedded?.['wp:term'] || [];
  const categories = [];
  const tags = [];
  for (const group of groups) {
    for (const term of group || []) {
      const cleanName = decodeHtmlEntities(term.name);
      if (!cleanName) continue;
      if (term.taxonomy === 'blog-category') categories.push(cleanName);
      else if (term.taxonomy === 'post_tag') tags.push(cleanName);
    }
  }
  return { categories, tags };
}

function normalizeBlogPost(wpPost) {
  const oldSlug = wpPost.slug;
  const slug = SLUG_OVERRIDES.get(oldSlug) || oldSlug;
  const title = decodeHtmlEntities(wpPost.title?.rendered || '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([?!.,:;])/g, '$1')
    .trim();

  const fm = wpPost?._embedded?.['wp:featuredmedia']?.[0];
  const featuredImage = fm?.source_url
    ? { url: fm.source_url, alt: decodeHtmlEntities(fm.alt_text || '') || title }
    : null;

  const rawBody = wpPost.content?.rendered || '';
  const bodyImgsBefore = (rawBody.match(/<img\b/gi) || []).length;
  const sanitized = sanitizeBlogBody(rawBody);
  const body = sanitized.replace(
    /href="https?:\/\/(?:www\.)?vyoma\.org\/blog-post\/([^"/]+)\/?(?:#([^"]*))?"/gi,
    (_, rawTargetSlug, hash) => {
      const lower = decodeURIComponent(rawTargetSlug).toLowerCase();
      const targetSlug = SLUG_OVERRIDES.get(rawTargetSlug) || SLUG_OVERRIDES.get(lower) || rawTargetSlug;
      return `href="/media/blog/${targetSlug}${hash ? `#${hash}` : ''}"`;
    }
  );
  const bodyImgsAfter = (body.match(/<img\b/gi) || []).length;

  const { categories: rawCategories, tags } = extractTerms(wpPost);
  const mappedCategories = rawCategories.map((c) => (c === 'Guru- purnima' ? 'Guru Pūrṇimā' : c));
  const categories = LEGACY_CATEGORY_OVERRIDES.get(slug) || mappedCategories;
  const author = decodeHtmlEntities(wpPost?._embedded?.author?.[0]?.name || 'Vyoma');
  const publishedAt = wpPost.date_gmt ? `${wpPost.date_gmt}Z` : wpPost.date;
  const excerpt = buildExcerpt(wpPost.excerpt?.rendered || '', body);
  const seo = KNOWN_SEO_OVERRIDES.get(slug) || {};

  return {
    record: {
      slug,
      categories,
      tags,
      title,
      excerpt,
      body,
      featuredImage,
      author,
      publishedAt,
      seo,
    },
    diagnostics: {
      oldSlug,
      slug,
      bodyImgsBefore,
      bodyImgsAfter,
      droppedImgs: bodyImgsBefore - bodyImgsAfter,
      hasFeaturedImage: Boolean(featuredImage),
    },
  };
}

function formatModuleContent(headerComment, categories, posts) {
  const categoriesJson = JSON.stringify(categories, null, 2);
  const serializedPosts = posts
    .map((p) => {
      const entry = {
        slug: p.slug,
        categories: p.categories,
        tags: p.tags,
        title: p.title,
        excerpt: p.excerpt,
        body: p.body,
        featuredImage: p.featuredImage,
        author: p.author,
        publishedAt: '__DATE__',
        seo: p.seo,
      };
      return JSON.stringify(entry, null, 2).replace(
        '"__DATE__"',
        `new Date(${JSON.stringify(p.publishedAt)})`
      );
    })
    .join(',\n');

  return `${headerComment}
export const BLOG_CATEGORIES = ${categoriesJson};

export const BLOG_POSTS = [
${serializedPosts}
];
`;
}

async function main() {
  const writeMode = process.argv.includes('--write');
  const [wpPosts, wpCategories] = await Promise.all([
    fetchAllWp('blog_post?_embed=1&status=publish'),
    fetchAllWp('blog-category'),
  ]);

  const normalized = wpPosts.map(normalizeBlogPost);
  normalized.sort((a, b) => new Date(b.record.publishedAt) - new Date(a.record.publishedAt));

  const postCategories = new Set();
  for (const item of normalized) {
    for (const c of item.record.categories) postCategories.add(c);
  }
  const allCategoryNames = [...new Set([...wpCategories.map((c) => decodeHtmlEntities(c.name)), ...postCategories])]
    .filter(Boolean)
    .sort();

  const posts = normalized.map((n) => n.record);
  const droppedSummary = normalized
    .filter((n) => n.diagnostics.droppedImgs > 0)
    .map((n) => `${n.diagnostics.slug}: dropped ${n.diagnostics.droppedImgs}/${n.diagnostics.bodyImgsBefore}`);

  console.log(`Fetched ${posts.length} WordPress blog posts and ${allCategoryNames.length} categories.`);
  console.log('Posts with dropped non-allowlisted inline images during sanitizeBlogBody:', droppedSummary.length ? droppedSummary : 'none');

  if (!writeMode) {
    console.table(normalized.map((n) => n.diagnostics));
    console.log('Dry-run complete. Re-run with --write to update seedData/blog.js and mockData/blog.js.');
    return;
  }

  const backendContent = formatModuleContent(
    '// Migrated from live WordPress (https://www.vyoma.org/wp-json/wp/v2/blog_post)\n// via scripts/wordpress/import/syncBlogFromWordPress.mjs.',
    allCategoryNames,
    posts
  );
  const frontendContent = formatModuleContent(
    '// Mirror of Backend/scripts/seedData/blog.js — synced from WordPress\n// (https://www.vyoma.org/wp-json/wp/v2/blog_post). Used by services/blogService.js mock mode & sitemap.',
    allCategoryNames,
    posts
  );

  fs.writeFileSync(BACKEND_SEED_PATH, backendContent, 'utf8');
  fs.writeFileSync(FRONTEND_MOCK_PATH, frontendContent, 'utf8');
  console.log(`Wrote ${posts.length} posts to:\n - ${BACKEND_SEED_PATH}\n - ${FRONTEND_MOCK_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
