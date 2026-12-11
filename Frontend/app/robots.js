// LLD Section 11 / HLD SEO + GEO section: search & AI crawler directives.
// Explicitly welcomes Search & Generative Engine (GEO) crawlers on public routes
// and llms.txt manifests while keeping /admin and internal /api routes disallowed.
export default function robots() {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/llms.txt', '/llms-full.txt'],
        disallow: ['/admin', '/api/'],
      },
      {
        userAgent: ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'PerplexityBot', 'Google-Extended', 'ClaudeBot', 'Applebot-Extended', 'anthropic-ai'],
        allow: ['/', '/llms.txt', '/llms-full.txt'],
        disallow: ['/admin', '/api/'],
      },
    ],
    sitemap: 'https://vyoma.org/sitemap.xml',
    host: 'https://vyoma.org',
  };
}
