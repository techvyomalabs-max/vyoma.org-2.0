import { PUBLIC_CONTACT_EMAIL } from './publicContact.js';

// Shared helper so every page sets a canonical URL consistently (HLD Section
// 11: "Generate per-page title, description, canonical URL... from CMS
// data"). Next.js does not auto-derive canonical from metadataBase + route —
// it must be supplied per page, so this centralizes the shape.
//
// `title` is omitted entirely when falsy, rather than included as an
// explicit `title: undefined` — Next.js treats an explicit `undefined`
// value as "no title for this route," which drops the rendered <title> tag
// instead of inheriting the root layout's title template/default (verified:
// pages passing a literal string always rendered correctly; the 4 pages
// that passed `SEO?.title || undefined` did not). Confirmed safe for every
// other current caller — each already always passes a truthy title (either
// a literal string, or its own `SEO?.title || <realFallback>`), so this
// only changes behavior for a route that would otherwise end up with no
// title key, which was always the bug, never the intent.
export function pageMetadata({ path, title, description }) {
  return {
    ...(title ? { title } : {}),
    description,
    alternates: { canonical: path },
  };
}

// --- JSON-LD -----------------------------------------------------------
// Matches root layout's metadataBase (app/layout.js) — not re-read from
// there to avoid a layout->lib import cycle; both are the site's one real
// public origin.
const SITE_URL = 'https://vyoma.org';
const SITE_NAME = 'Vyoma Linguistic Labs Foundation';

// Same slug set/order Footer.jsx already renders from Settings.socialLinks —
// `socialLinks` is whatever services/settingsService.js's getPublicSettings()
// returned (real data, or {} in USE_MOCK/offline mode); a platform with no
// configured URL (e.g. LinkedIn while null) is simply omitted, never
// fabricated, exactly like the Footer's own existing behavior.
const SOCIAL_SLUGS = ['facebook', 'youtube', 'instagram', 'x', 'linkedin'];

// Site-wide identity — only verified, already-public values: the real site
// name (used elsewhere as the root <title>/openGraph siteName), the real
// origin, the one logo file that exists in the repo, and whichever social
// links are currently configured (never all five — only the ones actually
// set), plus the organisation's confirmed public contact email (QA Bug 4,
// lib/publicContact.js). No address/telephone/identifier is included: none
// is verified as intended for public structured data.
export function organizationJsonLd(socialLinks = {}) {
  const sameAs = SOCIAL_SLUGS.map((slug) => socialLinks?.[slug]).filter(Boolean);
  const data = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: SITE_NAME,
    url: SITE_URL,
    logo: `${SITE_URL}/images/logo-white.png`,
    email: PUBLIC_CONTACT_EMAIL,
  };
  if (sameAs.length) data.sameAs = sameAs;
  return data;
}

// Includes SearchAction wired to Vyoma's live Smart Site Search (/search?q=).
export function websiteJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE_NAME,
    url: SITE_URL,
    potentialAction: {
      '@type': 'SearchAction',
      target: `${SITE_URL}/search?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };
}

// FAQPage structured data for rich search snippets and Generative Engine citations.
export function faqPageJsonLd(groups = []) {
  const mainEntity = [];
  for (const g of Array.isArray(groups) ? groups : []) {
    for (const item of Array.isArray(g?.items) ? g.items : []) {
      if (!item || item.active === false || !item.q || !item.a) continue;
      mainEntity.push({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.a,
        },
      });
    }
  }
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity,
  };
}

// `items`: [{name, path}], root-first. Purely derived from the page's own
// real route — no invented labels.
export function breadcrumbJsonLd(items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: `${SITE_URL}${item.path}`,
    })),
  };
}

// One BlogPosting per published post. Every optional field is included only
// when a real value exists — never written as null/undefined/empty string,
// matching the same "absent means absent" rule already applied to the
// Newsletter migration's `url` field.
export function articleJsonLd({ title, description, canonicalPath, imageUrl, author, publishedAt }) {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: title,
    mainEntityOfPage: `${SITE_URL}${canonicalPath}`,
  };
  if (description) data.description = description;
  if (imageUrl) data.image = imageUrl;
  if (author) data.author = { '@type': 'Person', name: author };
  if (publishedAt) data.datePublished = new Date(publishedAt).toISOString();
  return data;
}

// Renders a JSON-LD object as <script> props. Escapes `<` so embedded
// content (e.g. a post title containing "</script>") can never break out of
// the script tag — standard practice for dangerouslySetInnerHTML'd JSON,
// not a sign any current content is untrusted (blog body/title are already
// sanitized/admin-authored).
export function jsonLdScriptProps(data) {
  return { dangerouslySetInnerHTML: { __html: JSON.stringify(data).replace(/</g, '\\u003c') } };
}
