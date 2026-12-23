import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from './app.js';

// Confirmed via GitHub's own Deployments API during investigation: this is
// this project's REAL production Vercel hostname.
const vercelProductionOrigin = 'https://vyoma-org-2-0.vercel.app';
// Every real preview deployment is "vyoma-org-2-0-<hash>-techvyomalabs-
// 8263s-projects.vercel.app" -- a representative, realistic example, not a
// literal fixed value the app special-cases.
const vercelPreviewOrigin = 'https://vyoma-org-2-0-cxcs1ohql-techvyomalabs-8263s-projects.vercel.app';
const localhostOrigin = 'http://localhost:3000';
const blockedOrigin = 'https://untrusted.example';
// An UNRELATED project hosted on the same shared *.vercel.app namespace --
// this must stay blocked. If this ever started passing, the CORS policy
// would have silently widened from "this project's own deployments" to
// "anyone who has ever used Vercel," a real credential-exposure regression.
const unrelatedVercelOrigin = 'https://someone-elses-app.vercel.app';
// A hostname that merely CONTAINS the project slug without being a real
// prefix match -- must also stay blocked, so the check can never be
// satisfied by appending the slug anywhere convenient.
const spoofedVercelOrigin = 'https://evil-vyoma-org-2-0-fake.vercel.app';
// Correct project slug and hash shape, but a DIFFERENT team suffix -- must
// stay blocked. Proves the check requires the exact verified team suffix,
// not just "starts with our project name" (a similarly-prefixed project
// under an unrelated Vercel team/account must never be trusted).
const wrongTeamVercelOrigin = 'https://vyoma-org-2-0-cxcs1ohql-someother-team-projects.vercel.app';
// Otherwise-exact preview hostname, but with an explicit, unexpected port --
// must stay blocked. Vercel always serves on the default HTTPS port; an
// explicit port is never legitimate here.
const portedVercelOrigin = 'https://vyoma-org-2-0.vercel.app:8443';
// Otherwise-exact preview hostname, but plain http -- must stay blocked.
const insecureVercelOrigin = 'http://vyoma-org-2-0.vercel.app';
// A structurally invalid origin string -- must be rejected cleanly (no
// throw, no accidental allow) rather than crash the CORS check.
const malformedOrigin = 'not-a-valid-origin-string';

let server;
let baseUrl;

test.before(async () => {
  const app = createApp();

  server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

async function preflight(origin) {
  return fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'OPTIONS',
    headers: {
      Origin: origin,
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type',
    },
  });
}

test('Vercel production origin (vyoma-org-2-0.vercel.app) is allowed', async () => {
  const res = await preflight(vercelProductionOrigin);

  assert.equal(res.status, 204);
  assert.equal(
    res.headers.get('access-control-allow-origin'),
    vercelProductionOrigin
  );
  assert.equal(
    res.headers.get('access-control-allow-credentials'),
    'true'
  );
});

test('Vercel preview origin (vyoma-org-2-0-<hash>-<team>.vercel.app) is allowed, even though its exact hostname is never in CORS_ORIGIN', async () => {
  const res = await preflight(vercelPreviewOrigin);

  assert.equal(res.status, 204);
  assert.equal(
    res.headers.get('access-control-allow-origin'),
    vercelPreviewOrigin
  );
  assert.equal(
    res.headers.get('access-control-allow-credentials'),
    'true'
  );
});

test('an unrelated project on the same shared *.vercel.app namespace is NOT allowed (narrow scope, not "allow all Vercel")', async () => {
  const res = await preflight(unrelatedVercelOrigin);
  assert.notEqual(
    res.headers.get('access-control-allow-origin'),
    unrelatedVercelOrigin
  );
});

test('a hostname that merely contains the project slug without a real prefix match is NOT allowed', async () => {
  const res = await preflight(spoofedVercelOrigin);
  assert.notEqual(
    res.headers.get('access-control-allow-origin'),
    spoofedVercelOrigin
  );
});

test('a preview-shaped hostname under a DIFFERENT (unverified) team suffix is NOT allowed', async () => {
  const res = await preflight(wrongTeamVercelOrigin);
  assert.notEqual(
    res.headers.get('access-control-allow-origin'),
    wrongTeamVercelOrigin
  );
});

test('an exact trusted hostname with an unexpected explicit port is NOT allowed', async () => {
  const res = await preflight(portedVercelOrigin);
  assert.notEqual(
    res.headers.get('access-control-allow-origin'),
    portedVercelOrigin
  );
});

test('an exact trusted hostname over plain http (not https) is NOT allowed', async () => {
  const res = await preflight(insecureVercelOrigin);
  assert.notEqual(
    res.headers.get('access-control-allow-origin'),
    insecureVercelOrigin
  );
});

test('a structurally malformed Origin header is rejected cleanly, never crashes the CORS check', async () => {
  const res = await preflight(malformedOrigin);
  assert.ok(res.status === 204 || res.status === 200, 'the server must still respond, not 500');
  assert.notEqual(res.headers.get('access-control-allow-origin'), malformedOrigin);
});

test('localhost:3000 frontend origin is allowed', async () => {
  const res = await preflight(localhostOrigin);

  assert.equal(res.status, 204);
  assert.equal(
    res.headers.get('access-control-allow-origin'),
    localhostOrigin
  );
  assert.equal(
    res.headers.get('access-control-allow-credentials'),
    'true'
  );
});

test('untrusted origin is not allowed', async () => {
  const res = await preflight(blockedOrigin);

  assert.notEqual(
    res.headers.get('access-control-allow-origin'),
    blockedOrigin
  );
});

// Downloads: the allowed frontend may read the server-chosen filename
// (Content-Disposition); nothing else about the policy changes.
async function simpleGet(origin) {
  return fetch(`${baseUrl}/api/v1/health`, { headers: { Origin: origin } });
}

test('an allowed origin may read Content-Disposition (download filenames) and only that extra header is exposed', async () => {
  const res = await simpleGet(localhostOrigin);
  assert.equal(res.headers.get('access-control-allow-origin'), localhostOrigin);
  assert.equal(res.headers.get('access-control-allow-credentials'), 'true');
  assert.equal(res.headers.get('access-control-expose-headers'), 'Content-Disposition');
});

test('an untrusted origin still gets no CORS approval at all, so the exposed header list gives it nothing', async () => {
  const res = await simpleGet(blockedOrigin);
  assert.equal(res.headers.get('access-control-allow-origin'), null);
  assert.equal(res.headers.get('access-control-allow-credentials'), null);
});

test('preflight for an allowed origin is unchanged by the exposed header', async () => {
  const res = await preflight(localhostOrigin);
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('access-control-allow-origin'), localhostOrigin);
  assert.equal(res.headers.get('access-control-allow-credentials'), 'true');
});
