// Regression coverage for GET /api/v1/public/documents/download
// (documents.controller.js) -- a public, unauthenticated route protected only
// by its hostname allowlist/SSRF guards, no database involved at all, so this
// file uses a minimal createApp() + app.listen(0) harness with no
// mongodb-memory-server (none of this route's behavior touches Mongo).
//
// Validation/rejection paths (missing/invalid url, unsupported protocol,
// disallowed hostname) are exercised via real HTTP requests to the real app
// -- none of them ever reach fetch(), so nothing needs mocking for those.
// The ALLOWED_HOSTNAMES success/failure paths that DO reach fetch() mock
// globalThis.fetch with node:test's built-in mock API (the same technique
// already established by s3.adapter.test.js for S3Client.prototype.send) so
// no real external request is ever made.
//
// IMPORTANT: globalThis.fetch is a single process-wide binding, so mocking it
// intercepts BOTH the controller's own internal upstream fetch AND this
// test's outer HTTP call to its own local server -- there's no way to tell
// them apart by identity. `realFetch` is captured once, before any mocking,
// specifically so every outer "make a request to our own test server" call
// below always uses the real implementation, leaving only the controller's
// internal call to be seen by whatever mock a given test installs.
//
// AWS_S3_PUBLIC_URL is set here, before any module that reads it is
// imported, so this file's real HTTP endpoint runs with a CONFIGURED media
// CDN origin for its whole lifetime -- env.js reads the variable once at
// import time, and node --test runs every test file in its own process, so
// this never leaks into any other test file (the exact same documented
// pattern already used by mediaPublicUrl.test.js). The "unconfigured CDN"
// scenario is covered separately below via the exported, dependency-
// injected isApprovedDocumentSource() helper, called directly with
// configuredOrigin: null, since a single process can't be both configured
// and unconfigured at once.
//
// createApp (and, transitively, documents.controller.js/env.js) MUST be
// imported dynamically, after the line above -- a static `import` is
// hoisted and evaluated before any other top-level statement in this same
// module, so a static import here would see AWS_S3_PUBLIC_URL still unset
// regardless of textual order (confirmed the hard way: every "configured
// CDN" success-path test below failed with a static import, since
// mediaPublicOrigin() had already frozen in at null by the time the env
// var assignment ran).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.AWS_S3_PUBLIC_URL = 'https://d1234abcd.cloudfront.net';

const { createApp } = await import('../../app.js');
const { isApprovedDocumentSource } = await import('./documents.controller.js');

const CONFIGURED_CDN_ORIGIN = 'https://d1234abcd.cloudfront.net';
const realFetch = globalThis.fetch;

let server;
let baseUrl;

test.before(async () => {
  const app = createApp();
  server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

async function download(query) {
  const res = await realFetch(`${baseUrl}/api/v1/public/documents/download${query}`);
  const body = await res.json().catch(() => null);
  return { res, body };
}

// --- Validation paths: never reach fetch(), no mocking needed ---

test('rejects a missing url query parameter with 400', async () => {
  const { res, body } = await download('');
  assert.equal(res.status, 400);
  assert.equal(body.success, false);
  assert.equal(body.message, 'Missing url query parameter.');
});

test('rejects an empty url query parameter with 400', async () => {
  const { res, body } = await download('?url=');
  assert.equal(res.status, 400);
  assert.equal(body.message, 'Missing url query parameter.');
});

test('rejects a malformed url with 400', async () => {
  const { res, body } = await download('?url=not-a-valid-url');
  assert.equal(res.status, 400);
  assert.equal(body.message, 'Invalid url.');
});

test('rejects a non-http(s) protocol (e.g. file:) with 400', async () => {
  const { res, body } = await download(`?url=${encodeURIComponent('file:///etc/passwd')}`);
  assert.equal(res.status, 400);
  assert.equal(body.message, 'Only http(s) URLs are supported.');
});

test('rejects a disallowed hostname with 403, closing off SSRF to arbitrary hosts', async () => {
  const { res, body } = await download(`?url=${encodeURIComponent('https://evil.example.com/file.pdf')}`);
  assert.equal(res.status, 403);
  assert.equal(body.message, 'This host is not an approved document source.');
});

test('rejects an internal/private-network host disguised as a normal URL, before any fetch is attempted', async () => {
  const { res, body } = await download(`?url=${encodeURIComponent('http://169.254.169.254/latest/meta-data/')}`);
  assert.equal(res.status, 403);
  assert.equal(body.message, 'This host is not an approved document source.');
});

// --- Allowed-hostname paths: reach fetch(), mocked -- no real network call ---

test('streams a successful upstream response with the correct headers, from an allowlisted hostname', async (t) => {
  const upstreamBytes = Buffer.from('%PDF-1.4 fake pdf content');
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url, 'https://vyoma.org/wp-content/uploads/newsletter.pdf');
    return new Response(upstreamBytes, {
      status: 200,
      headers: { 'content-type': 'application/pdf', 'content-length': String(upstreamBytes.length) },
    });
  });

  const res = await realFetch(`${baseUrl}/api/v1/public/documents/download?url=${encodeURIComponent('https://vyoma.org/wp-content/uploads/newsletter.pdf')}`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'application/pdf');
  assert.equal(res.headers.get('content-disposition'), 'attachment; filename="newsletter.pdf"');
  assert.equal(res.headers.get('content-length'), String(upstreamBytes.length));
  const bodyBuffer = Buffer.from(await res.arrayBuffer());
  assert.ok(bodyBuffer.equals(upstreamBytes));
});

test('allows the second allowlisted hostname (vyomalabs-lms.b-cdn.net)', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(Buffer.from('ok'), { status: 200, headers: { 'content-type': 'application/pdf' } }));

  const res = await realFetch(`${baseUrl}/api/v1/public/documents/download?url=${encodeURIComponent('https://vyomalabs-lms.b-cdn.net/course/syllabus.pdf')}`);
  assert.equal(res.status, 200);
});

test('sanitizes a filename containing a quote/CR/LF before placing it in Content-Disposition', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(Buffer.from('ok'), { status: 200, headers: { 'content-type': 'application/pdf' } }));

  const maliciousPath = encodeURIComponent('evil".pdf');
  const res = await realFetch(`${baseUrl}/api/v1/public/documents/download?url=https://vyoma.org/${maliciousPath}`);
  assert.equal(res.status, 200);
  const disposition = res.headers.get('content-disposition');
  assert.ok(!disposition.includes('evil".pdf'), 'a raw double quote must not survive into the header value');
  assert.match(disposition, /^attachment; filename="evil_\.pdf"$/);
});

test('returns 502 when the upstream responds with a non-ok status', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(Buffer.from('not found'), { status: 404 }));

  const { res, body } = await download(`?url=${encodeURIComponent('https://vyoma.org/missing.pdf')}`);
  assert.equal(res.status, 502);
  assert.equal(body.message, 'Document source responded with 404.');
});

test('returns 502 when the upstream fetch itself fails (network error/timeout)', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('simulated network failure');
  });

  const { res, body } = await download(`?url=${encodeURIComponent('https://vyoma.org/unreachable.pdf')}`);
  assert.equal(res.status, 502);
  assert.equal(body.message, 'Could not reach the document source.');
});

test('falls back to application/pdf when the upstream omits a content-type header', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(Buffer.from('ok'), { status: 200 }));

  const res = await realFetch(`${baseUrl}/api/v1/public/documents/download?url=${encodeURIComponent('https://vyoma.org/no-content-type.pdf')}`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'application/pdf');
});

test('a stream error after headers are sent destroys the response instead of crashing the process', async (t) => {
  // Build a ReadableStream whose body errors out partway through, exercising
  // the documented 'error' listener that was added specifically because an
  // unhandled stream error previously crashed the whole backend process.
  const erroringBody = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array([1, 2, 3]));
      queueMicrotask(() => controller.error(new Error('simulated mid-stream failure')));
    },
  });
  t.mock.method(globalThis, 'fetch', async () => new Response(erroringBody, { status: 200, headers: { 'content-type': 'application/pdf' } }));

  // The request must settle (either a partial body or a connection reset),
  // not hang, and -- the real regression this guards -- must not take the
  // whole test process down with it.
  await assert.doesNotReject(async () => {
    try {
      const res = await realFetch(`${baseUrl}/api/v1/public/documents/download?url=${encodeURIComponent('https://vyoma.org/flaky.pdf')}`);
      await res.arrayBuffer().catch(() => null);
    } catch {
      // A reset/aborted connection surfacing as a fetch-level rejection is an
      // acceptable outcome here too -- the only unacceptable outcome is the
      // server process itself crashing, which a subsequent request proves.
    }
  });

  // The server must still be alive and serving normally afterward.
  const healthy = await realFetch(`${baseUrl}/api/v1/health`);
  assert.equal(healthy.status, 200);
});

// --- Configured CDN origin (mediaPublicOrigin()) -----------------------------

test('streams a successful upstream response from the configured media CDN origin, with correct headers and bytes', async (t) => {
  const upstreamBytes = Buffer.from('%PDF-1.4 cdn-hosted fake pdf content');
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(url, `${CONFIGURED_CDN_ORIGIN}/compliances/report.pdf`);
    assert.equal(opts.redirect, 'manual');
    return new Response(upstreamBytes, {
      status: 200,
      headers: { 'content-type': 'application/pdf', 'content-length': String(upstreamBytes.length) },
    });
  });

  const res = await realFetch(`${baseUrl}/api/v1/public/documents/download?url=${encodeURIComponent(`${CONFIGURED_CDN_ORIGIN}/compliances/report.pdf`)}`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-disposition'), 'attachment; filename="report.pdf"');
  assert.equal(res.headers.get('content-length'), String(upstreamBytes.length));
  const bodyBuffer = Buffer.from(await res.arrayBuffer());
  assert.ok(bodyBuffer.equals(upstreamBytes));
});

test('isApprovedDocumentSource rejects every source when no CDN origin is configured (except the legacy hostnames)', () => {
  assert.equal(isApprovedDocumentSource(new URL(`${CONFIGURED_CDN_ORIGIN}/x.pdf`), { configuredOrigin: null }), false);
  assert.equal(isApprovedDocumentSource(new URL('https://vyoma.org/x.pdf'), { configuredOrigin: null }), true);
});

test('rejects an unrelated CloudFront distribution that is not the configured origin', async () => {
  const { res, body } = await download(`?url=${encodeURIComponent('https://d9999unrelated.cloudfront.net/x.pdf')}`);
  assert.equal(res.status, 403);
  assert.equal(body.message, 'This host is not an approved document source.');
});

test('rejects a lookalike hostname that merely contains the configured CDN hostname as a substring', async () => {
  const { res, body } = await download(`?url=${encodeURIComponent(`https://${new URL(CONFIGURED_CDN_ORIGIN).hostname}.evil.com/x.pdf`)}`);
  assert.equal(res.status, 403);
  assert.equal(body.message, 'This host is not an approved document source.');

  const prefixLookalike = await download(`?url=${encodeURIComponent(`https://evil-${new URL(CONFIGURED_CDN_ORIGIN).hostname}/x.pdf`)}`);
  assert.equal(prefixLookalike.res.status, 403);
});

test('rejects HTTP downgrade for the configured CDN origin (https-only)', async () => {
  const { res, body } = await download(`?url=${encodeURIComponent(`http://${new URL(CONFIGURED_CDN_ORIGIN).hostname}/x.pdf`)}`);
  assert.equal(res.status, 403);
  assert.equal(body.message, 'This host is not an approved document source.');
});

test('rejects an unexpected port on the configured CDN origin', async () => {
  const { res, body } = await download(`?url=${encodeURIComponent(`https://${new URL(CONFIGURED_CDN_ORIGIN).hostname}:8443/x.pdf`)}`);
  assert.equal(res.status, 403);
  assert.equal(body.message, 'This host is not an approved document source.');
});

test('rejects embedded URL credentials, for both the configured CDN and a legacy hostname', async () => {
  const cdnWithCreds = await download(`?url=${encodeURIComponent(`https://user:pass@${new URL(CONFIGURED_CDN_ORIGIN).hostname}/x.pdf`)}`);
  assert.equal(cdnWithCreds.res.status, 403);

  const legacyWithCreds = await download(`?url=${encodeURIComponent('https://user:pass@vyoma.org/x.pdf')}`);
  assert.equal(legacyWithCreds.res.status, 403);
});

// --- Redirects ---------------------------------------------------------------

test('follows a single valid redirect from a legacy hostname to the configured CDN origin, re-validating the destination first', async (t) => {
  const finalBytes = Buffer.from('%PDF-1.4 redirected content');
  let callCount = 0;
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    callCount += 1;
    assert.equal(opts.redirect, 'manual');
    if (callCount === 1) {
      assert.equal(url, 'https://vyoma.org/old-location.pdf');
      return new Response(null, { status: 302, headers: { location: `${CONFIGURED_CDN_ORIGIN}/new-location.pdf` } });
    }
    assert.equal(url, `${CONFIGURED_CDN_ORIGIN}/new-location.pdf`);
    return new Response(finalBytes, { status: 200, headers: { 'content-type': 'application/pdf' } });
  });

  const res = await realFetch(`${baseUrl}/api/v1/public/documents/download?url=${encodeURIComponent('https://vyoma.org/old-location.pdf')}`);
  assert.equal(res.status, 200);
  assert.equal(callCount, 2);
  const bodyBuffer = Buffer.from(await res.arrayBuffer());
  assert.ok(bodyBuffer.equals(finalBytes));
});

test('rejects a redirect to an unapproved destination without ever fetching it', async (t) => {
  let fetchCallCount = 0;
  t.mock.method(globalThis, 'fetch', async (url) => {
    fetchCallCount += 1;
    assert.equal(url, 'https://vyoma.org/redirector.pdf');
    return new Response(null, { status: 302, headers: { location: 'https://evil.example.com/payload.pdf' } });
  });

  const { res, body } = await download(`?url=${encodeURIComponent('https://vyoma.org/redirector.pdf')}`);
  assert.equal(res.status, 502);
  assert.equal(body.message, 'Document source redirected to an unapproved destination.');
  assert.equal(fetchCallCount, 1, 'the unapproved destination must never be fetched');
});

test('handles a redirect response with a missing Location header safely', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 302, headers: {} }));

  const { res, body } = await download(`?url=${encodeURIComponent('https://vyoma.org/broken-redirect.pdf')}`);
  assert.equal(res.status, 502);
  assert.equal(body.message, 'Document source returned a redirect with no destination.');
});

test('handles a redirect response with a malformed Location header safely', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 302, headers: { location: 'http://[not a valid url' } }));

  const { res, body } = await download(`?url=${encodeURIComponent('https://vyoma.org/malformed-redirect.pdf')}`);
  assert.equal(res.status, 502);
  assert.equal(body.message, 'Document source returned a malformed redirect destination.');
});

test('rejects a redirect chain that exceeds the 3-hop limit, making exactly 4 fetch attempts (one per permitted hop, 0-3) and no more', async (t) => {
  let fetchCallCount = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    fetchCallCount += 1;
    return new Response(null, { status: 302, headers: { location: 'https://vyoma.org/loop.pdf' } });
  });

  const { res, body } = await download(`?url=${encodeURIComponent('https://vyoma.org/loop.pdf')}`);
  assert.equal(res.status, 502);
  assert.equal(body.message, 'Too many redirects from the document source.');
  assert.equal(fetchCallCount, 4, 'exactly 4 fetch attempts are expected: hops 0, 1, 2 and 3, each redirecting again, before hop 4 is refused without a 5th fetch');
});

test('preserves the connect timeout across a redirect chain (a shared AbortSignal is passed to every hop)', async (t) => {
  const signals = [];
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    signals.push(opts.signal);
    if (signals.length === 1) return new Response(null, { status: 302, headers: { location: `${CONFIGURED_CDN_ORIGIN}/after-redirect.pdf` } });
    return new Response(Buffer.from('ok'), { status: 200, headers: { 'content-type': 'application/pdf' } });
  });

  const res = await realFetch(`${baseUrl}/api/v1/public/documents/download?url=${encodeURIComponent('https://vyoma.org/redirect-then-ok.pdf')}`);
  assert.equal(res.status, 200);
  assert.equal(signals.length, 2);
  assert.equal(signals[0], signals[1], 'the same AbortSignal instance must be reused across every hop of one redirect chain');
});

// --- Response-body cleanup ---------------------------------------------------
// ReadableStream.prototype.cancel is a real, spec-defined method on the Web
// stream a fetch Response exposes as .body -- these tests replace it with a
// node:test mock so each unread response's cleanup can be observed directly,
// without needing to inspect any underlying socket/connection state.

function responseWithTrackedBody(t, { status, headers = {} }) {
  const body = new ReadableStream({ start(controller) { controller.close(); } });
  let cancelCalled = false;
  t.mock.method(body, 'cancel', async (...args) => {
    cancelCalled = true;
    return ReadableStream.prototype.cancel.apply(body, args);
  });
  const response = new Response(body, { status, headers });
  return { response, wasCancelled: () => cancelCalled };
}

test('cancels the redirect response body when the redirect destination is unapproved', async (t) => {
  const { response, wasCancelled } = responseWithTrackedBody(t, { status: 302, headers: { location: 'https://evil.example.com/payload.pdf' } });
  t.mock.method(globalThis, 'fetch', async () => response);

  const { res } = await download(`?url=${encodeURIComponent('https://vyoma.org/redirector-cleanup.pdf')}`);
  assert.equal(res.status, 502);
  assert.equal(wasCancelled(), true, 'the rejected redirect response body must be cancelled');
});

test('cancels the redirect response body when the Location header is missing', async (t) => {
  const { response, wasCancelled } = responseWithTrackedBody(t, { status: 302 });
  t.mock.method(globalThis, 'fetch', async () => response);

  const { res } = await download(`?url=${encodeURIComponent('https://vyoma.org/no-location-cleanup.pdf')}`);
  assert.equal(res.status, 502);
  assert.equal(wasCancelled(), true, 'a redirect response body must be cancelled even when the redirect itself is malformed');
});

test('cancels the redirect response body when a redirect is successfully followed', async (t) => {
  const { response: redirectResponse, wasCancelled } = responseWithTrackedBody(t, { status: 302, headers: { location: `${CONFIGURED_CDN_ORIGIN}/after-cleanup-redirect.pdf` } });
  let callCount = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    callCount += 1;
    if (callCount === 1) return redirectResponse;
    return new Response(Buffer.from('ok'), { status: 200, headers: { 'content-type': 'application/pdf' } });
  });

  const res = await realFetch(`${baseUrl}/api/v1/public/documents/download?url=${encodeURIComponent('https://vyoma.org/followed-cleanup-redirect.pdf')}`);
  assert.equal(res.status, 200);
  assert.equal(wasCancelled(), true, 'a followed redirect response body must still be cancelled -- it is never read either');
});

test('cancels the upstream response body when the final response is a non-ok status', async (t) => {
  const { response, wasCancelled } = responseWithTrackedBody(t, { status: 404 });
  t.mock.method(globalThis, 'fetch', async () => response);

  const { res, body } = await download(`?url=${encodeURIComponent('https://vyoma.org/missing-cleanup.pdf')}`);
  assert.equal(res.status, 502);
  assert.equal(body.message, 'Document source responded with 404.');
  assert.equal(wasCancelled(), true, 'an unsuccessful final response body must be cancelled rather than left unread');
});

test('a body whose cancel() itself rejects does not crash the request or produce an unhandled rejection', async (t) => {
  const body = new ReadableStream({ start(controller) { controller.close(); } });
  t.mock.method(body, 'cancel', async () => {
    throw new Error('simulated cancel() failure');
  });
  const response = new Response(body, { status: 404 });
  t.mock.method(globalThis, 'fetch', async () => response);

  const unhandledRejections = [];
  const onUnhandledRejection = (reason) => unhandledRejections.push(reason);
  process.on('unhandledRejection', onUnhandledRejection);
  try {
    const { res, body: jsonBody } = await download(`?url=${encodeURIComponent('https://vyoma.org/cancel-fails.pdf')}`);
    assert.equal(res.status, 502);
    assert.equal(jsonBody.message, 'Document source responded with 404.');
    // Give any stray unhandled rejection a tick to surface before asserting none did.
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(unhandledRejections.length, 0, 'a failing cancel() must never produce an unhandled promise rejection');
  } finally {
    process.removeListener('unhandledRejection', onUnhandledRejection);
  }
});

test('the successful streamed download path never cancels the body it is actually streaming back', async (t) => {
  const upstreamBytes = Buffer.from('%PDF-1.4 real content, must reach the client intact');
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(upstreamBytes);
      controller.close();
    },
  });
  let cancelCalled = false;
  t.mock.method(body, 'cancel', async (...args) => {
    cancelCalled = true;
    return ReadableStream.prototype.cancel.apply(body, args);
  });
  t.mock.method(globalThis, 'fetch', async () => new Response(body, { status: 200, headers: { 'content-type': 'application/pdf' } }));

  const res = await realFetch(`${baseUrl}/api/v1/public/documents/download?url=${encodeURIComponent('https://vyoma.org/real-stream.pdf')}`);
  assert.equal(res.status, 200);
  const bodyBuffer = Buffer.from(await res.arrayBuffer());
  assert.ok(bodyBuffer.equals(upstreamBytes));
  assert.equal(cancelCalled, false, 'the body actually being streamed to the client must never be cancelled');
});
