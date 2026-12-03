import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

// Gmail API transport (STEP 6) — an alternative to SMTP for environments
// (e.g. Render Free) where outbound SMTP ports are commonly blocked but
// HTTPS/443 is always available. Selected via MAIL_PROVIDER=gmail-api
// (mailer.js is the single dispatch point; this module never checks
// MAIL_PROVIDER itself). Credentials come from the OAuth loopback
// authorization flow (Backend/.migration-data/gmailOAuthAuthorize*.ps1) —
// this module only ever reads them from env vars, never from disk.
//
// Security invariants (do not relax without re-reading this comment):
// - The token endpoint is ALWAYS the hardcoded GOOGLE_TOKEN_ENDPOINT below,
//   never a value taken from an env var at call time. GMAIL_OAUTH_TOKEN_URI
//   is only used to fail closed if it doesn't match — a misconfigured or
//   tampered env var can never redirect where the refresh token is sent.
// - No log line in this file ever includes a recipient address, subject
//   line, email body/attachment content, client secret, refresh token,
//   access token, authorization code, or Google's own raw error/
//   error_description text — every log line is built from a FIXED set of
//   our own sanitized reason codes plus the HTTP status number and
//   provider name only (see logInfo/logFailure below). Google's raw error
//   text is read only to decide whether the one safe 401 retry applies; it
//   is never retained in anything that reaches a log line or a returned
//   `reason` value.
// - A send is retried at most once, and ONLY on HTTP 401 with a
//   forced-fresh token (the request is provably rejected before Gmail ever
//   queues the message, so a retry cannot create a duplicate). Timeouts and
//   5xx/network errors are never retried automatically — the send's true
//   outcome is ambiguous in those cases, and a blind retry could send the
//   same email twice.
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GMAIL_SEND_ENDPOINT = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';

const DEFAULT_TOKEN_REFRESH_TIMEOUT_MS = 10_000;
const DEFAULT_SEND_TIMEOUT_MS = 20_000;
let TOKEN_REFRESH_TIMEOUT_MS = DEFAULT_TOKEN_REFRESH_TIMEOUT_MS;
let SEND_TIMEOUT_MS = DEFAULT_SEND_TIMEOUT_MS;
// Refresh this long before actual expiry so a token already in use by an
// in-flight send doesn't expire mid-request.
const EXPIRY_SAFETY_MARGIN_MS = 60_000;

// Module-level cache — intentional single shared state per process, exactly
// like mailer.js's existing SMTP `transporter` singleton. `refreshPromise`
// is the concurrency guard: concurrent sendViaGmailApi() calls that all
// find no valid cached token await the SAME in-flight refresh instead of
// each starting their own.
let cachedAccessToken = null;
let cachedExpiresAt = 0;
let refreshPromise = null;

export function isGmailApiConfigured() {
  const g = env.gmailOAuth;
  return !!(g.clientId && g.clientSecret && g.refreshToken && g.tokenUri && g.user);
}

function isTokenEndpointTrusted() {
  return env.gmailOAuth.tokenUri === GOOGLE_TOKEN_ENDPOINT;
}

class MailerError extends Error {
  constructor(reason, { httpStatus } = {}) {
    super(reason);
    this.reason = reason;
    this.httpStatus = httpStatus;
  }
}

// Every log line goes through here — the single, deliberately narrow
// choke point that makes "no content ever leaks into a log" an invariant
// of the FORMAT, not something each call site has to remember to uphold.
// `fields` only ever accepts `reason` (one of this module's own fixed
// strings) and `httpStatus` (a number) — never a recipient, subject, or
// raw upstream error text.
function formatLogLine(action, { reason, httpStatus } = {}) {
  const parts = [`[gmail-api-mailer] provider=gmail-api action=${action}`];
  if (reason) parts.push(`reason=${reason}`);
  if (httpStatus != null) parts.push(`status=${httpStatus}`);
  return parts.join(' ');
}
function logInfo(action, fields) {
  console.log(formatLogLine(action, fields));
}
function logFailure(action, fields) {
  console.error(formatLogLine(action, fields));
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// Performs the actual token-endpoint POST. Never called directly by
// callers other than getAccessToken() below — always go through the cache
// and the concurrency guard.
async function requestNewAccessToken() {
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: env.gmailOAuth.refreshToken,
    client_id: env.gmailOAuth.clientId,
    client_secret: env.gmailOAuth.clientSecret,
  });

  let res;
  try {
    res = await fetchWithTimeout(
      GOOGLE_TOKEN_ENDPOINT,
      { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString() },
      TOKEN_REFRESH_TIMEOUT_MS
    );
  } catch (err) {
    if (err.name === 'AbortError') throw new MailerError('gmail_token_refresh_timeout');
    throw new MailerError('gmail_token_refresh_failed');
  }

  let json;
  try {
    json = await res.json();
  } catch {
    json = {};
  }

  // Google's error/error_description for a refresh failure (e.g.
  // "invalid_grant" for a revoked or expired-after-7-days External Testing
  // token) is read only to decide this is a refresh failure — its text is
  // deliberately discarded here, never carried into the thrown error or any
  // log line. Only our own fixed reason code and the HTTP status survive.
  if (!res.ok) {
    throw new MailerError('gmail_token_refresh_failed', { httpStatus: res.status });
  }
  if (!json.access_token) {
    throw new MailerError('gmail_token_refresh_failed', { httpStatus: res.status });
  }

  cachedAccessToken = json.access_token;
  cachedExpiresAt = Date.now() + Math.max(0, (Number(json.expires_in) || 0) * 1000 - EXPIRY_SAFETY_MARGIN_MS);
  return cachedAccessToken;
}

// `forceRefresh` bypasses the cache entirely — used exactly once, for the
// single-retry-on-401 path below.
async function getAccessToken({ forceRefresh = false } = {}) {
  if (!isTokenEndpointTrusted()) {
    throw new MailerError('gmail_api_not_configured');
  }
  if (!forceRefresh && cachedAccessToken && Date.now() < cachedExpiresAt) {
    return cachedAccessToken;
  }
  if (forceRefresh) {
    cachedAccessToken = null;
    cachedExpiresAt = 0;
  }
  if (!refreshPromise) {
    refreshPromise = requestNewAccessToken().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

async function buildRawMimeMessage({ to, subject, html, text, replyTo, attachments }) {
  const transporter = nodemailer.createTransport({ streamTransport: true, newline: 'unix', buffer: true });
  const info = await transporter.sendMail({
    from: env.gmailOAuth.user,
    to,
    subject,
    html,
    text,
    replyTo,
    attachments,
  });
  return info.message.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function postToGmail(raw, accessToken) {
  return fetchWithTimeout(
    GMAIL_SEND_ENDPOINT,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw }),
    },
    SEND_TIMEOUT_MS
  );
}

export async function sendViaGmailApi({ to, subject, html, text, replyTo, attachments }) {
  if (!isGmailApiConfigured()) {
    logInfo('send', { reason: 'gmail_api_not_configured' });
    return { sent: false, reason: 'gmail_api_not_configured' };
  }

  let raw;
  try {
    raw = await buildRawMimeMessage({ to, subject, html, text, replyTo, attachments });
  } catch {
    logFailure('mime_build', { reason: 'gmail_mime_build_failed' });
    return { sent: false, reason: 'gmail_mime_build_failed' };
  }

  let accessToken;
  try {
    accessToken = await getAccessToken();
  } catch (err) {
    const reason = err.reason || 'gmail_token_refresh_failed';
    logFailure('token_refresh', { reason, httpStatus: err.httpStatus });
    return { sent: false, reason };
  }

  let res;
  try {
    res = await postToGmail(raw, accessToken);
  } catch (err) {
    // Ambiguous outcome (timeout/network error) — never retried
    // automatically, since the send may or may not have actually queued.
    const reason = err.name === 'AbortError' ? 'gmail_send_timeout' : 'gmail_send_network_error';
    logFailure('send', { reason });
    return { sent: false, reason };
  }

  if (res.status === 401) {
    // Provably rejected before any message was queued — safe to refresh and
    // retry exactly once, unlike a timeout or 5xx.
    logInfo('retry_after_401', {});
    let freshToken;
    try {
      freshToken = await getAccessToken({ forceRefresh: true });
    } catch (err) {
      const reason = err.reason || 'gmail_token_refresh_failed';
      logFailure('token_refresh', { reason, httpStatus: err.httpStatus });
      return { sent: false, reason };
    }
    try {
      res = await postToGmail(raw, freshToken);
    } catch (err) {
      const reason = err.name === 'AbortError' ? 'gmail_send_timeout' : 'gmail_send_network_error';
      logFailure('retry_send', { reason });
      return { sent: false, reason };
    }
  }

  if (!res.ok) {
    // A 401 that survives the one forced-refresh retry above is a distinct,
    // more informative failure mode than a first-attempt 401 (handled by
    // the retry branch above and never reaching here) or a plain 4xx
    // content/validation error (e.g. 400 invalid sender) — the refresh call
    // itself succeeded, but Gmail's send API still rejected the resulting
    // token (e.g. Gmail API not enabled for the project, account suspended,
    // insufficient scope). Google's own error body is intentionally never
    // read here — only the HTTP status is used or logged.
    const reason = res.status === 401 ? 'gmail_auth_failed_after_retry' : 'gmail_api_error';
    logFailure('send', { reason, httpStatus: res.status });
    return { sent: false, reason };
  }

  const json = await res.json().catch(() => ({}));
  return { sent: true, messageId: json.id };
}

// Test-only: resets module-level token cache state between tests. Never
// called from application code.
export function _resetGmailApiMailerStateForTests() {
  cachedAccessToken = null;
  cachedExpiresAt = 0;
  refreshPromise = null;
}

// Test-only: shortens the network timeouts so timeout-path tests don't have
// to wait out the real 10s/20s production values. Omitting a field (or
// calling with no args) restores that field's production default. Never
// called from application code.
export function _setTimeoutsForTests({ tokenRefreshMs, sendMs } = {}) {
  TOKEN_REFRESH_TIMEOUT_MS = tokenRefreshMs ?? DEFAULT_TOKEN_REFRESH_TIMEOUT_MS;
  SEND_TIMEOUT_MS = sendMs ?? DEFAULT_SEND_TIMEOUT_MS;
}

// Test-only: lets a test force the cached token to look expired without
// waiting out EXPIRY_SAFETY_MARGIN_MS / expires_in. Never called from
// application code.
export function _expireCachedTokenForTests() {
  cachedExpiresAt = 0;
}
