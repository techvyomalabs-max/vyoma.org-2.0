import { Router } from 'express';
import { sendSuccess } from '../../utils/apiResponse.js';
import { makeRateLimiter } from '../../middleware/rateLimit.js';
import { getFirewallStats } from '../../middleware/securityFirewall.js';
import { getSpamStats } from '../../middleware/spamShield.js';
import { getOptimizationStats } from '../../middleware/optimizationEngine.js';
import { getSeoSyncStatus, resolveIndexNowKey, syncUrlsToInternet } from './seoSync.service.js';
import { BlogPostModel } from '../blog/blogPost.model.js';
import { DonationSchemeModel } from '../donations/donationScheme.model.js';

export const seoPublicRouter = Router();
const syncLimiter = makeRateLimiter({ windowMs: 15 * 60 * 1000, max: 5 });

// GET /api/v1/public/seo/status — non-sensitive SEO/GEO + protection telemetry
seoPublicRouter.get('/seo/status', (_req, res) => {
  return sendSuccess(res, {
    seoGeo: getSeoSyncStatus(),
    engines: {
      firewall: getFirewallStats(),
      spamShield: getSpamStats(),
      optimizationBalancer: getOptimizationStats(),
    },
  });
});

// GET /api/v1/public/seo/indexnow-key — public verification key lookup for Frontend proxy
seoPublicRouter.get('/seo/indexnow-key', (_req, res) => {
  return sendSuccess(res, { key: resolveIndexNowKey() });
});

// POST /api/v1/public/seo/sync — triggers a bounded full-site SEO & GEO index sync
seoPublicRouter.post('/seo/sync', syncLimiter, async (_req, res, next) => {
  try {
    const [posts, schemes] = await Promise.all([
      BlogPostModel.find({ status: 'published' }).select('slug').limit(100).lean(),
      DonationSchemeModel.find({ active: { $ne: false } }).select('slug').limit(50).lean(),
    ]);

    const paths = [
      '/',
      '/about',
      '/about/our-story',
      '/about/roadmap',
      '/about/leadership',
      '/about/core-team',
      '/about/patrons',
      '/our-work',
      '/our-work/current',
      '/our-work/all',
      '/impact',
      '/credibility',
      '/media',
      '/media/blog',
      '/join-us',
      '/join-us/volunteer',
      '/donate',
      '/faq',
      '/contact',
      '/sitemap.xml',
      '/llms.txt',
      '/llms-full.txt',
      ...posts.filter((p) => p?.slug).map((p) => `/media/blog/${p.slug}`),
      ...schemes.filter((s) => s?.slug).map((s) => `/donate/${s.slug}`),
    ];

    const record = await syncUrlsToInternet(paths, { reason: 'full-site-sync' });
    return sendSuccess(res, record);
  } catch (err) {
    next(err);
  }
});
