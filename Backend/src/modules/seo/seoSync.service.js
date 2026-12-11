import crypto from 'node:crypto';
import { env } from '../../config/env.js';

const DEFAULT_SITE_URL = 'https://vyoma.org';
const CONTENT_TYPE_TO_ROUTES = {
  'pages/home': ['/'],
  'pages/about': ['/about', '/about/our-story', '/about/roadmap', '/about/leadership', '/about/core-team', '/about/patrons'],
  'pages/our-work': ['/our-work', '/our-work/current', '/our-work/all'],
  'pages/impact': ['/impact'],
  'pages/credibility': [
    '/credibility',
    '/credibility/collaterals',
    '/credibility/annual-reports',
    '/credibility/social-impact-report',
    '/credibility/compliances-registrations',
    '/credibility/awards-recognition',
  ],
  'pages/media': ['/media', '/media/press', '/media/events', '/media/testimonials', '/media/newsletter', '/media/gallery', '/media/resources'],
  'pages/join-us': ['/join-us', '/join-us/volunteer', '/join-us/internship', '/join-us/csr-projects', '/join-us/corpus-fund', '/join-us/careers'],
  'pages/donate': ['/donate'],
  'pages/faq': ['/faq'],
  'pages/contact': ['/contact'],
  'pages/privacy': ['/privacy'],
  'pages/terms': ['/terms'],
};

const MAX_HISTORY = 25;
const syncState = {
  lastSyncAt: null,
  lastReason: null,
  lastStatus: 'idle',
  totalSyncs: 0,
  totalUrlsSubmitted: 0,
  history: [],
};

export function resolvePublicSiteUrl() {
  const raw = process.env.PUBLIC_SITE_URL || DEFAULT_SITE_URL;
  return String(raw).replace(/\/+$/, '');
}

export function resolveIndexNowKey() {
  if (process.env.INDEXNOW_KEY && process.env.INDEXNOW_KEY.trim()) {
    return process.env.INDEXNOW_KEY.trim();
  }
  // Stable deterministic verification key derived from the site URL when no
  // explicit key env var is supplied.
  return crypto.createHash('sha256').update(`vyoma-indexnow:${resolvePublicSiteUrl()}`).digest('hex').slice(0, 32);
}

export function routesForContentType(contentType) {
  return CONTENT_TYPE_TO_ROUTES[contentType] || ['/'];
}

export function normalizeCanonicalUrls(pathsOrUrls = [], siteUrl = resolvePublicSiteUrl()) {
  const unique = new Set();
  for (const item of pathsOrUrls) {
    if (!item || typeof item !== 'string') continue;
    if (/^https?:\/\//i.test(item)) unique.add(item);
    else unique.add(`${siteUrl}${item.startsWith('/') ? item : `/${item}`}`);
  }
  return Array.from(unique);
}

/**
 * Submits updated canonical URLs to IndexNow + pings sitemap & llms.txt GEO
 * manifests so search and AI engines refresh promptly. Never throws into caller
 * HTTP handlers.
 */
export async function syncUrlsToInternet(pathsOrUrls = ['/'], { reason = 'manual', fetchImpl = global.fetch } = {}) {
  const siteUrl = resolvePublicSiteUrl();
  const host = new URL(siteUrl).hostname;
  const key = resolveIndexNowKey();
  const urlList = normalizeCanonicalUrls(pathsOrUrls, siteUrl);
  const nowIso = new Date().toISOString();

  // Skip external network calls during automated tests unless test injected fetchImpl.
  const isDefaultTestEnv = env.nodeEnv === 'test' && fetchImpl === global.fetch;
  if (isDefaultTestEnv || typeof fetchImpl !== 'function') {
    const record = {
      at: nowIso,
      reason,
      urlCount: urlList.length,
      urls: urlList.slice(0, 10),
      mode: 'queued-local',
      indexNowStatus: null,
    };
    syncState.lastSyncAt = nowIso;
    syncState.lastReason = reason;
    syncState.lastStatus = 'queued-local';
    syncState.totalSyncs += 1;
    syncState.totalUrlsSubmitted += urlList.length;
    if (syncState.history.length >= MAX_HISTORY) syncState.history.shift();
    syncState.history.push(record);
    return record;
  }

  let indexNowStatus = null;
  let sitemapWarmOk = false;

  try {
    const res = await fetchImpl('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host,
        key,
        keyLocation: `${siteUrl}/${key}.txt`,
        urlList,
      }),
      signal: AbortSignal.timeout(4000),
    });
    indexNowStatus = res.status;
  } catch {
    indexNowStatus = 'unreachable';
  }

  // Warm public SEO & GEO manifests (best-effort) if site is reachable
  try {
    const [sm, llms] = await Promise.all([
      fetchImpl(`${siteUrl}/sitemap.xml`, { method: 'HEAD', signal: AbortSignal.timeout(3000) }).catch(() => null),
      fetchImpl(`${siteUrl}/llms.txt`, { method: 'HEAD', signal: AbortSignal.timeout(3000) }).catch(() => null),
    ]);
    sitemapWarmOk = !!(sm?.ok || llms?.ok);
  } catch {
    sitemapWarmOk = false;
  }

  const ok = typeof indexNowStatus === 'number' && indexNowStatus >= 200 && indexNowStatus < 300;
  const record = {
    at: nowIso,
    reason,
    urlCount: urlList.length,
    urls: urlList.slice(0, 10),
    mode: ok ? 'synced' : 'best-effort',
    indexNowStatus,
    sitemapWarmOk,
  };

  syncState.lastSyncAt = nowIso;
  syncState.lastReason = reason;
  syncState.lastStatus = record.mode;
  syncState.totalSyncs += 1;
  syncState.totalUrlsSubmitted += urlList.length;
  if (syncState.history.length >= MAX_HISTORY) syncState.history.shift();
  syncState.history.push(record);

  return record;
}

export function notifySeoSyncForContentType(contentType) {
  const routes = routesForContentType(contentType);
  // Also include sitemap & llms.txt discovery URLs
  syncUrlsToInternet([...routes, '/sitemap.xml', '/llms.txt'], { reason: `content:${contentType}` }).catch(() => {});
}

export function notifySeoSyncForBlog(slug, action = 'published') {
  const paths = ['/media/blog', '/sitemap.xml', '/llms.txt'];
  if (slug) paths.unshift(`/media/blog/${slug}`);
  syncUrlsToInternet(paths, { reason: `blog:${action}:${slug || 'unknown'}` }).catch(() => {});
}

export function getSeoSyncStatus() {
  const siteUrl = resolvePublicSiteUrl();
  return {
    status: 'active',
    siteUrl,
    sitemapUrl: `${siteUrl}/sitemap.xml`,
    geoManifestUrl: `${siteUrl}/llms.txt`,
    geoFullUrl: `${siteUrl}/llms-full.txt`,
    indexNowKeyPreview: `${resolveIndexNowKey().slice(0, 6)}...`,
    lastSyncAt: syncState.lastSyncAt,
    lastReason: syncState.lastReason,
    lastStatus: syncState.lastStatus,
    totalSyncs: syncState.totalSyncs,
    totalUrlsSubmitted: syncState.totalUrlsSubmitted,
    recentHistory: syncState.history.slice(-5),
  };
}

export function resetSeoSyncState() {
  syncState.lastSyncAt = null;
  syncState.lastReason = null;
  syncState.lastStatus = 'idle';
  syncState.totalSyncs = 0;
  syncState.totalUrlsSubmitted = 0;
  syncState.history = [];
}
