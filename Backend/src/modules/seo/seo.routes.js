import { Router } from 'express';
import { sendSuccess, sendError } from '../../utils/apiResponse.js';
import { makeRateLimiter } from '../../middleware/rateLimit.js';
import { requirePermission } from '../../middleware/requireRole.js';
import { denyDepartmentRoles } from '../../middleware/denyDepartmentRoles.js';
import { getFirewallStats } from '../../middleware/securityFirewall.js';
import { getSpamStats } from '../../middleware/spamShield.js';
import { getOptimizationStats } from '../../middleware/optimizationEngine.js';
import { getSeoSyncStatus, isSeoSyncEnabled, resolveIndexNowKey, syncUrlsToInternet } from './seoSync.service.js';
import { BlogPostModel } from '../blog/blogPost.model.js';
import { DonationSchemeModel } from '../donations/donationScheme.model.js';

// Public: only the IndexNow verification key, and only when SEO sync is
// enabled for this server (production). Everything else is admin-only.
export const seoPublicRouter = Router();
// Mounted under /api/v1/admin/seo (requireAuth already applied there).
export const seoAdminRouter = Router();
const syncLimiter = makeRateLimiter({ windowMs: 15 * 60 * 1000, max: 5 });

// GET /api/v1/admin/seo/status — non-sensitive SEO/GEO + protection telemetry
seoAdminRouter.get('/status', denyDepartmentRoles, requirePermission('settings:read'), (_req, res) => {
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
  if (!isSeoSyncEnabled()) return sendError(res, { status: 404, code: 'NOT_FOUND', message: 'Not found.' });
  return sendSuccess(res, { key: resolveIndexNowKey() });
});

// POST /api/v1/admin/seo/sync — triggers a bounded full-site SEO & GEO index sync
seoAdminRouter.post('/sync', denyDepartmentRoles, requirePermission('settings:write'), syncLimiter, async (_req, res, next) => {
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
