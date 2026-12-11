/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    staleTimes: {
      dynamic: 30,
      static: 180,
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
};

export default nextConfig;
