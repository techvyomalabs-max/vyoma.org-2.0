import {
  getAboutContent,
  getFaqContent,
  getImpactContent,
  getOurWorkContent,
} from '@/services/pageService';
import { getDonationSchemes } from '@/services/donationService';
import { getBlogPosts } from '@/services/blogService';
import { toActiveContentArray } from '@/lib/contentArrays';

export const dynamic = 'force-dynamic';

const SITE_URL = 'https://vyoma.org';

export async function GET() {
  const sections = [
    '# Vyoma Linguistic Labs Foundation — Full Knowledge Reference (GEO)',
    '',
    `Source: ${SITE_URL} | Index: ${SITE_URL}/llms.txt | Sitemap: ${SITE_URL}/sitemap.xml`,
    '',
    'Vyoma Linguistic Labs Foundation is an Indian non-profit (80G & FCRA registered) dedicated to making Sanskrit and Indian Knowledge Systems freely accessible worldwide through digital platforms (sanskritfromhome.org, Digital Sanskrit OTT), research, publications, and AI-enabled language tools.',
  ];

  const [about, work, impact, faq, schemes, blog] = await Promise.all([
    getAboutContent().catch(() => ({})),
    getOurWorkContent().catch(() => ({})),
    getImpactContent().catch(() => ({})),
    getFaqContent().catch(() => ({})),
    getDonationSchemes().catch(() => []),
    getBlogPosts({ page: 1, limit: 15 }).catch(() => ({ data: [] })),
  ]);

  const timeline = toActiveContentArray(about?.TIMELINE_FULL);
  if (timeline.length) {
    sections.push('', `## History & Milestones (${SITE_URL}/about/our-story)`);
    timeline.forEach((t) => sections.push(`- ${t.year === '[TBC]' ? 'Upcoming' : t.year}: ${t.text}`));
  }

  const board = toActiveContentArray(about?.BOARD);
  if (board.length) {
    sections.push('', `## Management Board (${SITE_URL}/people/leadership)`);
    board.forEach((b) => sections.push(`- ${b.name} — ${b.role}${b.bio ? ` (${b.bio})` : ''}`));
  }

  const schools = toActiveContentArray(work?.SCHOOLS);
  if (schools.length) {
    sections.push('', `## Seven Schools of Vyoma — व्योम-वाग्विज्ञान-विद्यापीठम् (${SITE_URL}/our-work)`);
    schools.forEach((s) => sections.push(`- ${s.name}${s.sanskritName ? ` (${s.sanskritName})` : ''}: ${s.body}`));
  }

  const impactList = toActiveContentArray(impact?.IMPACT);
  if (impactList.length) {
    sections.push('', `## Measurable Impact (${SITE_URL}/impact)`);
    impactList.forEach((m) => sections.push(`- ${m.label}: ${m.value}`));
  }

  const faqGroups = toActiveContentArray(faq?.FAQ_GROUPS);
  if (faqGroups.length) {
    sections.push('', `## Frequently Asked Questions (${SITE_URL}/faq)`);
    faqGroups.forEach((g) => {
      sections.push('', `### ${g.group}`);
      toActiveContentArray(g.items).forEach((qa) => {
        if (qa?.q && qa?.a) {
          sections.push(`Q: ${qa.q}`);
          sections.push(`A: ${qa.a}`);
        }
      });
    });
  }

  const activeSchemes = Array.isArray(schemes) ? schemes.filter((s) => s.active !== false) : [];
  if (activeSchemes.length) {
    sections.push('', `## Donation & Seva Schemes (${SITE_URL}/donate)`);
    activeSchemes.forEach((s) => {
      sections.push(`- ${s.name} (${SITE_URL}/donate/${s.slug}): ${s.body || ''}`);
    });
  }

  const posts = Array.isArray(blog?.data) ? blog.data : [];
  if (posts.length) {
    sections.push('', `## Published Blog Posts (${SITE_URL}/blog)`);
    posts.forEach((p) => {
      if (p?.slug && p?.title) {
        sections.push(`- ${p.title} (${SITE_URL}/blog/${p.slug})${p.excerpt ? `: ${p.excerpt}` : ''}`);
      }
    });
  }

  return new Response(`${sections.join('\n')}\n`, {
    status: 200,
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Cache-Control': 'public, max-age=300, stale-while-revalidate=600',
    },
  });
}
