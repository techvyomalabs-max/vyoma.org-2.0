import { cache } from 'react';
import { draftMode } from 'next/headers';
import { apiRequest, apiRequestWithMeta } from './apiClient.js';
import { shouldUseMockData } from '../lib/apiConfig.js';

const fetchBlogPosts = cache((query) => apiRequestWithMeta(`/public/blog?${query}`));
const fetchBlogCategories = cache(() => apiRequest('/public/blog/categories'));
const fetchBlogPost = cache((slug, suffix) => apiRequest(`/public/blog/${encodeURIComponent(slug)}${suffix}`));

// Phase E: Blog moved off the generic Content model onto its own dedicated
// model/API (see Backend/src/modules/blog). This now calls /public/blog
// directly instead of getPublicContent('blog', ...).
//
// Task 7L: see lib/apiConfig.js -- shouldUseMockData() is categorically
// false in production, called fresh on every invocation.

function mockPost(p) {
  return {
    _id: p.slug,
    slug: p.slug,
    status: 'published',
    publishedAt: p.publishedAt,
    title: p.title,
    excerpt: p.excerpt,
    body: p.body,
    featuredImage: p.featuredImage ?? null,
    author: p.author,
    categories: p.categories,
    tags: p.tags ?? [],
    seo: p.seo ?? {},
  };
}

// Same gotcha documented in contentService.js: draftMode() throws outside a
// real request (e.g. generateStaticParams at build time) — treated as "not
// previewing" there, since there's no request to preview at build time.
async function previewSecretParam() {
  let isEnabled = false;
  try {
    isEnabled = (await draftMode()).isEnabled;
  } catch {
    isEnabled = false;
  }
  const secret = process.env.DRAFT_MODE_SECRET;
  return isEnabled && secret ? secret : null;
}

export async function getBlogPosts({ category, tag, page = 1, limit = 9, sitemap = false } = {}) {
  if (shouldUseMockData()) {
    const mod = await import('@/lib/mockData/blog');
    let items = mod.BLOG_POSTS.map(mockPost).sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));
    if (category) items = items.filter((p) => p.categories.includes(category));
    if (tag) items = items.filter((p) => p.tags.includes(tag));
    const total = items.length;
    const start = (page - 1) * limit;
    return { items: items.slice(start, start + limit), meta: { page, limit, total } };
  }

  const params = new URLSearchParams();
  if (category) params.set('category', category);
  if (tag) params.set('tag', tag);
  params.set('page', String(page));
  params.set('limit', String(limit));
  if (sitemap) {
    // Never forward an editor's preview cookie to the public index.
    const { data, meta } = await apiRequestWithMeta('/public/blog?' + params, { fresh: true });
    return { items: data, meta };
  }
  const preview = await previewSecretParam();
  if (preview) params.set('previewSecret', preview);

  const { data, meta } = await fetchBlogPosts(params.toString());
  return { items: data, meta };
}

export async function getBlogCategories() {
  if (shouldUseMockData()) {
    const mod = await import('@/lib/mockData/blog');
    return [...new Set(mod.BLOG_POSTS.flatMap((p) => p.categories))].sort();
  }
  return fetchBlogCategories();
}

export async function getBlogPost(slug) {
  if (shouldUseMockData()) {
    const mod = await import('@/lib/mockData/blog');
    const found = mod.BLOG_POSTS.find((p) => p.slug === slug);
    return found ? mockPost(found) : null;
  }

  const preview = await previewSecretParam();
  const suffix = preview ? `?previewSecret=${encodeURIComponent(preview)}` : '';
  try {
    return await fetchBlogPost(slug, suffix);
  } catch (err) {
    if (err.status === 404) return null;
    throw err;
  }
}
