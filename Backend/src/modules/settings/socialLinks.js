// Social link security (SET-001), shared by every settings path.
//
// The public site renders socialLinks as hrefs (Footer, Contact, Our Work,
// layout/seo JSON-LD sameAs) -- all through GET /api/v1/public/settings. A
// stored "javascript:" or other unsafe value would therefore become an
// executable link. Two controls:
//   1. isValidSocialLink(): every administrator update (core and department)
//      must save null or an https URL on the platform's own domain.
//   2. publicSocialLinks(): the public response never returns a stored value
//      that fails the same check (it is returned as null). Stored values are
//      never modified, so a historical unsafe value stays visible to core
//      administrators for correction but can no longer reach a public page.

// Supported platforms (settings.controller.js ALLOWED_SOCIAL_KEYS) and their
// own domains, including official short-link domains. A hostname matches
// only if it IS one of these domains or a subdomain of one ("www.",
// "m.", country subdomains) -- never by substring, so "linkedin.com.evil.example"
// or "evillinkedin.com" do not match. Internationalised look-alike hosts are
// normalised to punycode by the URL parser and so do not match either.
export const SOCIAL_LINK_DOMAINS = Object.freeze({
  linkedin: Object.freeze(['linkedin.com', 'lnkd.in']),
  x: Object.freeze(['x.com', 'twitter.com']),
  youtube: Object.freeze(['youtube.com', 'youtu.be']),
  instagram: Object.freeze(['instagram.com', 'instagr.am']),
  facebook: Object.freeze(['facebook.com', 'fb.com', 'fb.me']),
});

export const MAX_SOCIAL_LINK_LENGTH = 500;

export function isValidSocialLink(platform, value) {
  if (value === null) return true;
  if (typeof value !== 'string' || !value || value.length > MAX_SOCIAL_LINK_LENGTH || value !== value.trim()) return false;
  // Backslashes and whitespace are refused outright: WHATWG parsers treat
  // "https://linkedin.com\@evil.example" as linkedin.com, but other parsers
  // read the "@" as a credential separator and go to evil.example.
  if (/[\\\s]/.test(value)) return false;
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
  const domains = Object.prototype.hasOwnProperty.call(SOCIAL_LINK_DOMAINS, platform) ? SOCIAL_LINK_DOMAINS[platform] : [];
  const host = url.hostname.toLowerCase();
  return domains.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

// Public-response filter: same keys, any value that is not a valid link (or
// null) is replaced by null. Never mutates the stored document.
export function publicSocialLinks(links) {
  if (!links || typeof links !== 'object') return links;
  const out = {};
  for (const [platform, value] of Object.entries(links)) {
    out[platform] = value === null || value === undefined ? value ?? null : isValidSocialLink(platform, value) ? value : null;
  }
  return out;
}
