import { getHomeContent, getOurWorkContent, getImpactContent } from '@/services/pageService';
import { getDonationSchemes } from '@/services/donationService';
import { getBlogPosts } from '@/services/blogService';
import { toActiveContentArray } from '@/lib/contentArrays';

export const dynamic = 'force-dynamic';

const SITE_URL = 'https://vyoma.org';

export async function GET() {
  const lines = [
    '# Vyoma Linguistic Labs Foundation',
    '',
    '> Support India’s largest free Sanskrit e-learning platform, making Saṃskṛtam and Indian Knowledge Systems (IKS) accessible to all globally, with full 80G & FCRA financial transparency.',
    '',
    '## Organization Profile',
    `- Canonical Website: ${SITE_URL}`,
    '- Legal Entity: Vyoma Linguistic Labs Foundation (Non-Profit, India)',
    '- Tax & Compliance: Section 80G & FCRA Registered Non-Profit',
    '- Flagship Learning Portal: https://www.sanskritfromhome.org/',
    '- US Affiliate: https://vyomausa.org/',
    `- Extended AI Context: ${SITE_URL}/llms-full.txt`,
    `- XML Sitemap: ${SITE_URL}/sitemap.xml`,
    '',
    '## Key Public Sections',
    `- [Home](${SITE_URL}/): Overview of Vyoma’s mission, courses, and reach`,
    `- [About Us](${SITE_URL}/about): Mission, SSS consciousness philosophy, and ecosystem links`,
    `- [Our Story](${SITE_URL}/about/our-story): Milestones from 2010 through Digital Sanskrit OTT`,
    `- [Leadership](${SITE_URL}/about/leadership): Management Board, Advisory Board, and Working Committee`,
    `- [Core Team](${SITE_URL}/about/core-team): Scholars, AI engineers, linguists, and coordinators`,
    `- [Our Patrons](${SITE_URL}/about/patrons): Honour Roll, Patron Circles, Golden Wall, and Matching Partners`,
    `- [Seven Schools (Our Work)](${SITE_URL}/our-work): Future-facing Seven Schools of Sanskrit & IKS`,
    `- [Impact](${SITE_URL}/impact): Live open metrics across Input, Output, and Scale`,
    `- [Credibility & Reports](${SITE_URL}/credibility): Annual reports, audit reports, compliances, and awards`,
    `- [Donate](${SITE_URL}/donate): 80G tax-exempt giving schemes and CSR partnership opportunities`,
    `- [FAQ](${SITE_URL}/faq): Questions about donating, 80G receipts, volunteering, and Sanskrit learning`,
    `- [Search](${SITE_URL}/search): Full-site smart search with typo auto-correction`,
  ];

  try {
    const [impact, work, schemes, blog] = await Promise.all([
      getImpactContent().catch(() => ({})),
      getOurWorkContent().catch(() => ({})),
      getDonationSchemes().catch(() => []),
      getBlogPosts({ page: 1, limit: 10 }).catch(() => ({ data: [] })),
    ]);

    const impactItems = toActiveContentArray(impact?.IMPACT);
    if (impactItems.length) {
      lines.push('', '## Verified Impact Snapshot');
      impactItems.slice(0, 6).forEach((m) => lines.push(`- ${m.label}: ${m.value}`));
    }

    const schools = toActiveContentArray(work?.SCHOOLS);
    if (schools.length) {
      lines.push('', '## Seven Schools of Vyoma');
      schools.forEach((s) => lines.push(`- **${s.name}**: ${s.body}`));
    }

    const activeSchemes = Array.isArray(schemes) ? schemes.filter((s) => s.active !== false) : [];
    if (activeSchemes.length) {
      lines.push('', '## Active Donation Schemes');
      activeSchemes.slice(0, 12).forEach((s) => {
        lines.push(`- [${s.name}](${SITE_URL}/donate/${s.slug}): ${s.body || 'Support Sanskrit education'}`);
      });
    }

    const posts = Array.isArray(blog?.data) ? blog.data : [];
    if (posts.length) {
      lines.push('', '## Recent Blog Articles');
      posts.forEach((p) => {
        if (p?.slug && p?.title) lines.push(`- [${p.title}](${SITE_URL}/media/blog/${p.slug})`);
      });
    }
  } catch {
    // Graceful static core fallback when upstream backend is unreachable
  }

  // Also ensure home stats metadata is warm if requested
  await getHomeContent().catch(() => null);

  return new Response(`${lines.join('\n')}\n`, {
    status: 200,
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Cache-Control': 'public, max-age=300, stale-while-revalidate=600',
    },
  });
}
