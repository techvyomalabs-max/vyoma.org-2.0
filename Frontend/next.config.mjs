// Optional media CDN (CloudFront) hostname, e.g. d1234abcd.cloudfront.net --
// must match the backend's AWS_S3_PUBLIC_URL. Exact hostname only (never a
// *.cloudfront.net wildcard: anyone can create a distribution, and next/image
// would then optimise their images on our server). Read at build time.
const MEDIA_CDN_HOSTNAME = (() => {
  const raw = (process.env.NEXT_PUBLIC_MEDIA_CDN_HOSTNAME || '').trim().toLowerCase();
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(raw) ? raw : null;
})();

/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    staleTimes: {
      dynamic: 60,
      static: 300,
    },
  },
  images: {
    minimumCacheTTL: 3600,
    // Matches the URL shape s3.adapter.js builds
    // (https://<bucket>.s3.<region>.amazonaws.com/<key>) once AWS_* env vars
    // are set — next/image refuses any host not explicitly allow-listed here.
    // vyoma.org (both protocols — the WXR export stores many real media
    // URLs as plain http://, and www/bare-domain both appear in source
    // data) is the legacy WordPress site these real Leadership/Core Team/
    // Awards photos are still hosted on, pending a future S3 re-host.
    remotePatterns: [
      { protocol: 'https', hostname: '*.s3.*.amazonaws.com' },
      ...(MEDIA_CDN_HOSTNAME ? [{ protocol: 'https', hostname: MEDIA_CDN_HOSTNAME }] : []),
      // The site's own media CloudFront distribution, also listed explicitly:
      // code (e.g. the About page) points at it directly, and this must keep
      // working on any deployment even if NEXT_PUBLIC_MEDIA_CDN_HOSTNAME
      // isn't set there.
      { protocol: 'https', hostname: 'd212p1v4mp4t9l.cloudfront.net' },
      { protocol: 'http', hostname: 'vyoma.org' },
      { protocol: 'https', hostname: 'vyoma.org' },
      { protocol: 'http', hostname: 'www.vyoma.org' },
      { protocol: 'https', hostname: 'www.vyoma.org' },
    ],
  },
  // FP-01 security check: /admin/reset-password carries the reset token in
  // its own URL query string (?token=...). A plain-text-looking token in a
  // URL can otherwise leak via the browser's own Referer header on any
  // outbound navigation/sub-resource request made from that page (clicking
  // "Back to login", an image/font load, etc.) -- a real header, enforced
  // by the browser itself, not something a <meta> tag or page-level
  // `metadata` export can fully replace, and these pages are Client
  // Components (`'use client'`), which cannot export `metadata` at all.
  // /admin/forgot-password carries no secret in its URL but is part of the
  // same flow, so it gets the same treatment for consistency, at no cost.
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
      {
        source: '/admin/reset-password',
        headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
      },
      {
        source: '/admin/forgot-password',
        headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
      },
    ];
  },
  // Audit Reports is withdrawn from the public website (mirrors
  // HIDDEN_CREDIBILITY_PATHS in lib/navConfig.js). Redirecting here gives a
  // real HTTP 307 before rendering; a page-level redirect() alone streams a
  // 200 + meta refresh because app/(public)/loading.js opens a Suspense
  // boundary first. Temporary (not 308) so the page can be restored
  // without browsers holding a cached permanent redirect.
  async redirects() {
    return [
      { source: '/credibility/audit-reports', destination: '/credibility', permanent: false },
      { source: '/media/blog', destination: '/blog', permanent: true },
      { source: '/media/blog/:path*', destination: '/blog/:path*', permanent: true },
      { source: '/where-iks', destination: '/media/where-iks', permanent: true },
      { source: '/what-sanskrit', destination: '/media/what-sanskrit', permanent: true },
      { source: '/where-sanskrit', destination: '/media/resources', permanent: true },
      { source: '/why-sanskrit', destination: '/blog/why-sanskrit-is-not-finished-it-is-alive', permanent: true },
    ];
  },
};

export default nextConfig;
