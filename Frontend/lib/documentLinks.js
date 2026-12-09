// Shared helpers for any page that links out to an externally-hosted
// document (Credibility's DocBlocks, Newsletter's archive/latest issue).
//
// Some entries point at an online flipbook viewer (an external CDN
// `index.html` page) rather than an actual PDF file. Detected by file
// extension (the only reliable signal already present in the data, no new
// field needed): a URL ending in `.pdf` is a genuine PDF; anything else
// (flipbook viewers, any other non-PDF external link) is not, and must
// never be labeled "Download" — the HTML `download` attribute has no
// effect on it regardless, so doing so just reopens the same viewer,
// silently mislabeling it as a downloadable document.
import { resolveApiBase } from './apiConfig.js';
export function isPdfUrl(url) {
  return /\.pdf($|\?)/i.test(url || '');
}

// LINK-01 — an exact allowlist, not a general URL-shape check. These eight
// paths (the Credibility "Compliances & Registrations" page's statutory
// filings) are served straight from this app's own public/ directory,
// unlike every other document here (per this file's own header comment,
// always on vyoma.org or a CDN). The download-proxy below exists
// SPECIFICALLY to work around the browser's cross-origin `download`-
// attribute limitation -- it was never meant to handle a same-origin
// asset, and the Backend's own download endpoint correctly rejects a bare
// relative path with 400 (it requires an absolute, externally-resolvable
// URL for its own SSRF validation -- see Backend/src/modules/documents,
// untouched by this fix).
//
// A prior version of this check classified any string starting with a
// single "/" as same-origin. That is unsound: a path such as
// "/\evil.com/x.pdf" also starts with a single "/", but browsers
// normalize the backslash during navigation and resolve it as a
// protocol-relative URL to a *different* origin entirely -- silently
// bypassing the Backend proxy's own validation for a value that was never
// actually local. An exact allowlist of the only eight paths this
// branch is meant to serve has no such ambiguity: anything with a
// backslash, a "//" prefix, control characters, percent-encoded path
// manipulation, "..", an unexpected query string or fragment, or a non-
// path scheme (`javascript:`, `data:`, ...) simply never equals one of
// these literal strings, and falls through to the validated proxy below.
const APPROVED_LOCAL_DOWNLOAD_PATHS = new Set([
  '/documents/registrations/fcra-registration.pdf',
  '/documents/registrations/fcra-renewal-2022.pdf',
  '/documents/registrations/80g-renewal.pdf',
  '/documents/registrations/12a-renewal.pdf',
  '/documents/registrations/ngo-darpan.pdf',
  '/documents/registrations/msme-registration.pdf',
  '/documents/registrations/certificate-of-incorporation.pdf',
  '/documents/registrations/csr-registration.pdf',
]);

export function isApprovedLocalDownloadUrl(url) {
  return typeof url === 'string' && APPROVED_LOCAL_DOWNLOAD_PATHS.has(url);
}

// Even for a genuine PDF, `download` is silently ignored by every browser
// when the href is cross-origin (every document here is hosted on
// vyoma.org or a CDN, never this site's own origin) — a plain `<a download>`
// just reopens the PDF in a new tab, identical to "View". Routing through
// the backend's download-proxy (Backend/src/modules/documents) makes it
// fetch the file server-side and stream it back with a real
// Content-Disposition: attachment header, which is the only way to force a
// save-as download of a cross-origin file.
// Task 7L: uses the same resolveApiBase() every other caller uses
// (lib/apiConfig.js) instead of its own independent copy of the
// `process.env.NEXT_PUBLIC_API_BASE_URL || '/api/v1'` fallback -- in
// production, a missing configuration now throws a clear error instead of
// silently building a download link against the wrong origin.
export function downloadUrlFor(url) {
  const apiBase = resolveApiBase();
  return `${apiBase}/public/documents/download?url=${encodeURIComponent(url)}`;
}
