import { Router } from 'express';
import { sendSuccess } from '../../utils/apiResponse.js';
import { getSfhStats } from './sfhStats.js';

// GET /api/v1/public/community-stats
// { learners, courses, updatedAt } from Sanskrit From Home, or nulls when it
// is not available (the pages then show their CMS / built-in values).
export const communityStatsPublicRouter = Router();

communityStatsPublicRouter.get('/community-stats', async (_req, res) => {
  try {
    const stats = await getSfhStats();
    // Real numbers can be cached for an hour; "not available yet" only briefly.
    res.setHeader('Cache-Control', stats ? 'public, max-age=3600' : 'public, max-age=300');
    return sendSuccess(res, stats
      ? { learners: stats.learners, courses: stats.courses, updatedAt: stats.fetchedAt }
      : { learners: null, courses: null, updatedAt: null });
  } catch {
    res.setHeader('Cache-Control', 'no-store');
    return sendSuccess(res, { learners: null, courses: null, updatedAt: null });
  }
});
