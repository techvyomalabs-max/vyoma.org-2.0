import { cache } from 'react';
import { draftMode } from 'next/headers';
import { apiRequest } from './apiClient.js';
import { shouldUseMockData } from '../lib/apiConfig.js';

// Deduplicates generateMetadata() + Page() calls for the same content type
// within a single Next.js server render pass.
const fetchPublicContent = cache((type, suffix) => apiRequest(`/public/${type}${suffix}`));

// LLD 7.2: GET /api/v1/public/:type — generic published-content reader.
// TODO: once the Content module (LLD Section 7) is live, every mock import
// below is replaced by a call to getPublicContent(type).
//
// Task 7L: shouldUseMockData() is called fresh on every invocation (never
// cached at module-import time) and is categorically false in production,
// regardless of NEXT_PUBLIC_API_BASE_URL -- see lib/apiConfig.js.

// This module only ever runs in a Server Component (confirmed: no 'use
// client' file imports pageService/contentService) — safe to call
// draftMode() and read the server-only DRAFT_MODE_SECRET here. When an
// admin's "Preview draft" link has enabled Draft Mode, this asks the
// backend for draftData instead of the published data (see
// content.controller.js's `previewSecret` handling) — otherwise identical
// to a normal visitor's request.
export async function getPublicContent(type, mockLoader) {
  if (shouldUseMockData()) return mockLoader();

  // draftMode() throws when called outside a real request (e.g. from
  // generateStaticParams at build time, which every dynamic-route page using
  // this same function does) — there's no request to be "in preview" for at
  // build time anyway, so that case always means "not previewing."
  let isEnabled = false;
  try {
    isEnabled = (await draftMode()).isEnabled;
  } catch {
    isEnabled = false;
  }

  const secret = process.env.DRAFT_MODE_SECRET;
  // CMS-02: previously, an admin with Draft Mode genuinely enabled
  // (isEnabled true) but a missing/unset DRAFT_MODE_SECRET silently fell
  // through to a normal published-content request -- the admin would see
  // the live site with no error or indication that preview never actually
  // engaged. Logged loudly here (server-side only, never exposed to the
  // browser) so this exact misconfiguration is immediately diagnosable
  // from the Frontend's own server logs instead of looking like a content
  // bug.
  if (isEnabled && !secret) {
    console.warn(
      `[contentService] Draft Mode is enabled but DRAFT_MODE_SECRET is not set -- "${type}" will be served as published content, not the saved draft, until this is configured.`
    );
  }
  const suffix = isEnabled && secret ? `?previewSecret=${encodeURIComponent(secret)}` : '';
  return fetchPublicContent(type, suffix);
}
