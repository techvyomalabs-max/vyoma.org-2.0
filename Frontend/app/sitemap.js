import { getDonationSchemes } from '@/services/donationService';
import { getBlogPosts } from '@/services/blogService';

// Read published content at request time. A failed read must fail the whole
// request so consumers cannot mistake a partial sitemap for unpublication.
export const dynamic = 'force-dynamic';

const BASE_URL = 'https://vyoma.org';

// LLD Section 11: "Generate XML sitemap from published canonical routes /
// content." Only public, indexable routes are listed — no /admin.
const STATIC_ROUTES = [
  '/',
  '/about',
  '/about/our-story',
  '/about/roadmap',
  '/people/leadership',
  '/people/core-team',
  '/people/volunteers',
  '/about/patrons',
  '/our-work',
  '/our-work/current',
  '/our-work/all',
  '/impact',
  '/credibility',
  '/credibility/collaterals',
  '/credibility/annual-reports',
  '/credibility/social-impact-report',
  '/credibility/compliances-registrations',
  '/credibility/awards-recognition',
  '/media',
  '/blog',
  '/media/what-sanskrit',
  '/media/where-iks',
  '/media/press',
  '/media/events',
  '/media/testimonials',
  '/media/newsletter',
  '/media/gallery',
  '/join-us',
  '/join-us/internship',
  '/join-us/csr-projects',
  '/join-us/corpus-fund',
  '/join-us/careers',
  '/donate',
  '/faq',
  '/contact',
  '/privacy',
  '/terms',
];

async function publishedPosts() {
  const posts = [];
  let total;
  for (let page = 1; ; page++) {
    const { items, meta } = await getBlogPosts({ page, limit: 50, sitemap: true });
    if (!Array.isArray(items) || meta?.page !== page || meta.limit !== 50 ||
        !Number.isSafeInteger(meta.total) || meta.total < 0 ||
        (total !== undefined && meta.total !== total) ||
        items.length !== Math.min(50, meta.total - posts.length)) {
      throw new Error('Incomplete or changing public blog listing');
    }
    total = meta.total;
    posts.push(...items);
    if (posts.length === total) return posts;
  }
}

export default async function sitemap() {
  const [schemes, posts] = await Promise.all([getDonationSchemes({ sitemap: true }), publishedPosts()]);
  const entries = [
    ...STATIC_ROUTES.map((path) => ({
      url: BASE_URL + path,
      changeFrequency: path === '/' ? 'weekly' : 'monthly',
      priority: path === '/' ? 1 : 0.7,
    })),
    ...schemes.map(({ slug }) => ({
      url: BASE_URL + '/donate/' + segment(slug),
      changeFrequency: 'monthly',
      priority: 0.6,
    })),
    ...posts.map(({ slug, publishedAt }) => ({
      url: BASE_URL + '/blog/' + segment(slug),
      ...(publishedAt && { lastModified: new Date(publishedAt) }),
      changeFrequency: 'monthly',
      priority: 0.5,
    })),
  ];
  if (new Set(entries.map((entry) => entry.url)).size !== entries.length) {
    throw new Error('Duplicate sitemap destination');
  }
  return entries;
}

function segment(slug) {
  if (typeof slug !== 'string' || !slug.trim() || slug === '.' || slug === '..' || /[/?#]/.test(slug)) {
    throw new Error('Invalid public slug');
  }
  return encodeURIComponent(slug);
}
