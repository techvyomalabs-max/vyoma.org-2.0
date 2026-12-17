// Forces a genuine browser "Save As" download for a PDF that's hosted on a
// different origin than this site (the HTML `download` attribute on an
// <a> tag is silently ignored by every browser for a cross-origin URL —
// confirmed the root cause of "Download buttons open the PDF instead of
// downloading it" across every Credibility/Newsletter document, since none
// of those files are hosted on this site's own origin).
//
// Fetches the remote file server-side (no CORS restriction applies to a
// server-to-server fetch) and streams it back with a real
// Content-Disposition: attachment header, which is the only way to force a
// download of a resource that lives on another origin.
//
// SECURITY: this must never become an open proxy. Only an approved set of
// document sources may be fetched -- a fixed legacy hostname allowlist (the
// original WordPress/LMS hosts) plus the exact, currently-configured media
// CDN origin (mediaPublicOrigin(), derived from AWS_S3_PUBLIC_URL) -- never
// a hardcoded CloudFront hostname and never a wildcard/subdomain match.
// Anything else is rejected before any network request is made, closing off
// SSRF (e.g. fetching internal/private network addresses or cloud metadata
// endpoints through this endpoint).
import { mediaPublicOrigin } from '../../config/env.js';

const LEGACY_ALLOWED_HOSTNAMES = new Set(['vyoma.org', 'vyomalabs-lms.b-cdn.net']);
const MAX_REDIRECTS = 3;

// Pure, dependency-injected validator (configuredOrigin is passed in rather
// than read from the module-level singleton) so tests can exercise the
// "configured"/"unconfigured CDN" branches directly without mutating
// process-wide env state. The real call site below always passes the live
// mediaPublicOrigin() value.
//
// Credentials and a non-default port are rejected for EVERY source,
// including the legacy hostnames -- no legitimate document URL in this
// project has ever used either, so this only closes an SSRF/credential-leak
// vector, never a real compatibility break. The legacy hostnames are
// matched by hostname only (any http/https scheme, as before); the
// configured CDN origin is matched by exact origin equality (scheme + host
// + port together), which inherently rejects HTTP downgrade, unexpected
// ports, and any lookalike or wildcard subdomain.
export function isApprovedDocumentSource(target, { configuredOrigin } = {}) {
  if (target.protocol !== 'http:' && target.protocol !== 'https:') return false;
  if (target.username || target.password) return false;
  if (target.port !== '') return false;
  if (LEGACY_ALLOWED_HOSTNAMES.has(target.hostname)) return true;
  if (configuredOrigin && target.origin === configuredOrigin) return true;
  return false;
}

// Cancels a fetch Response's body stream once it's known it will never be
// read (a redirect response, a rejected redirect, or a final non-ok
// response) -- without this, an upstream connection whose body is simply
// never consumed can be left open/unreleased by the underlying HTTP client.
// Deliberately swallows any rejection from cancel() itself (e.g. the body
// was already closed) so a cleanup failure can never surface as an
// unhandled promise rejection or interfere with the connect-timeout logic
// above/below this call.
async function cancelUnusedBody(response) {
  if (!response?.body) return;
  try {
    await response.body.cancel();
  } catch {
    // Best-effort cleanup only -- nothing to recover from or report here.
  }
}

export async function downloadDocument(req, res) {
  const rawUrl = req.query.url;
  if (typeof rawUrl !== 'string' || !rawUrl) {
    return res.status(400).json({ success: false, message: 'Missing url query parameter.' });
  }

  let target;
  try {
    target = new URL(rawUrl);
  } catch {
    return res.status(400).json({ success: false, message: 'Invalid url.' });
  }

  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    return res.status(400).json({ success: false, message: 'Only http(s) URLs are supported.' });
  }
  if (!isApprovedDocumentSource(target, { configuredOrigin: mediaPublicOrigin() })) {
    return res.status(403).json({ success: false, message: 'This host is not an approved document source.' });
  }

  // The abort bounds how long we wait for the upstream server to start
  // responding (connect + headers) across the ENTIRE redirect chain -- one
  // shared timer, not reset per hop, so a chain of slow/malicious redirects
  // can't extend the total wait past this single bound. It is cleared as
  // soon as a final (non-redirect) response is received, so a large,
  // slow-but-still-downloading file is never killed mid-stream by this same
  // timer (a real bug caught in testing: reusing one timeout across the
  // whole fetch+stream lifetime aborted a legitimate in-progress 5MB
  // download, which in turn crashed the whole process -- see below).
  const connectTimeout = new AbortController();
  const timeoutId = setTimeout(() => connectTimeout.abort(), 20000);

  let upstream;
  let currentUrl = target;
  try {
    for (let hop = 0; ; hop += 1) {
      if (hop > MAX_REDIRECTS) {
        clearTimeout(timeoutId);
        return res.status(502).json({ success: false, message: 'Too many redirects from the document source.' });
      }

      let response;
      try {
        response = await fetch(currentUrl.toString(), { signal: connectTimeout.signal, redirect: 'manual' });
      } catch {
        clearTimeout(timeoutId);
        return res.status(502).json({ success: false, message: 'Could not reach the document source.' });
      }

      if (response.status < 300 || response.status >= 400) {
        upstream = response;
        break;
      }

      // Redirect response: validate the destination before ever following
      // it. A missing or malformed Location header is treated as a safe
      // upstream failure, never as "no redirect" (which would otherwise
      // fall through and try to stream a 3xx body as if it were the file).
      // The redirect response's own body is never read in any outcome here
      // (followed, rejected, or malformed), so it is always cancelled
      // before this iteration ends.
      const location = response.headers.get('location');
      if (!location) {
        await cancelUnusedBody(response);
        clearTimeout(timeoutId);
        return res.status(502).json({ success: false, message: 'Document source returned a redirect with no destination.' });
      }
      let nextUrl;
      try {
        nextUrl = new URL(location, currentUrl);
      } catch {
        await cancelUnusedBody(response);
        clearTimeout(timeoutId);
        return res.status(502).json({ success: false, message: 'Document source returned a malformed redirect destination.' });
      }
      if (!isApprovedDocumentSource(nextUrl, { configuredOrigin: mediaPublicOrigin() })) {
        await cancelUnusedBody(response);
        clearTimeout(timeoutId);
        return res.status(502).json({ success: false, message: 'Document source redirected to an unapproved destination.' });
      }
      await cancelUnusedBody(response);
      currentUrl = nextUrl;
    }
  } catch {
    clearTimeout(timeoutId);
    return res.status(502).json({ success: false, message: 'Could not reach the document source.' });
  }
  clearTimeout(timeoutId);

  if (!upstream.ok || !upstream.body) {
    await cancelUnusedBody(upstream);
    return res.status(502).json({ success: false, message: `Document source responded with ${upstream.status}.` });
  }

  const filenameFromUrl = decodeURIComponent(target.pathname.split('/').pop() || 'document.pdf');
  const safeFilename = filenameFromUrl.replace(/[\r\n"]/g, '_');

  res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
  const contentLength = upstream.headers.get('content-length');
  if (contentLength) res.setHeader('Content-Length', contentLength);

  const { Readable } = await import('node:stream');
  const nodeStream = Readable.fromWeb(upstream.body);

  // CRITICAL: an unhandled 'error' on a Readable crashes the entire Node
  // process, not just this request (confirmed — a dropped/slow upstream
  // connection took the whole backend down during testing). This listener
  // is what makes that impossible: any stream failure now just ends this
  // one response instead.
  nodeStream.on('error', () => {
    if (!res.headersSent) res.status(502).json({ success: false, message: 'Download interrupted.' });
    else res.destroy();
  });
  res.on('error', () => nodeStream.destroy());

  nodeStream.pipe(res);
}
