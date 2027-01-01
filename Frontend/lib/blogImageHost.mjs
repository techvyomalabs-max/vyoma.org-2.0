// Client-side check only, for immediate inline guidance in blog editors.
// The server sanitizer (Backend/src/modules/blog/sanitizeBody.js) remains the
// authoritative gate on which image hosts are permitted in saved blog bodies.
export function looksLikeTrustedImageHost(url) {
  if (!url || typeof url !== 'string') return false;
  try {
    const u = new URL(url.trim());
    return (
      /^(www\.)?vyoma\.org$/i.test(u.hostname) ||
      /\.s3\.[a-z0-9-]+\.amazonaws\.com$/i.test(u.hostname) ||
      u.pathname.startsWith('/api/v1/public/blog-inline-images/') ||
      (!!process.env.NEXT_PUBLIC_MEDIA_CDN_HOSTNAME &&
        u.protocol === 'https:' &&
        u.hostname.toLowerCase() === process.env.NEXT_PUBLIC_MEDIA_CDN_HOSTNAME.trim().toLowerCase()) ||
      ((u.hostname === 'localhost' || u.hostname === '127.0.0.1') && u.pathname.startsWith('/local-media/'))
    );
  } catch {
    return false;
  }
}
