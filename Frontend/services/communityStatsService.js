import { cache } from 'react';
import { apiRequest } from './apiClient.js';
import { shouldUseMockData } from '../lib/apiConfig.js';

// GET /api/v1/public/community-stats -- live learner and course counts from
// Sanskrit From Home (Backend/src/modules/communityStats/sfhStats.js).
// Never throws: any problem returns nulls, and pages keep their CMS values.
const fetchCommunityStats = cache(async () => {
  try {
    const data = await apiRequest('/public/community-stats');
    return {
      learners: Number.isFinite(data?.learners) ? data.learners : null,
      courses: Number.isFinite(data?.courses) ? data.courses : null,
    };
  } catch {
    return { learners: null, courses: null };
  }
});

export async function getCommunityStats() {
  if (shouldUseMockData()) return { learners: null, courses: null };
  return fetchCommunityStats();
}
