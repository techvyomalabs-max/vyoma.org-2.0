// STEP 6 — Gmail API mail transport regression coverage. All network calls
// are mocked (global fetch is swapped per-test and restored in `finally`) --
// no real Google endpoint is ever contacted and no real email is ever sent.
// Mutates the already-imported `env.gmailOAuth`/`env.mailProvider` directly,
// same established pattern as config/env.test.js's withOverrides(), rather
// than re-importing modules with different process.env values (env.js
// builds its `env` object once at import time).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { env } from '../config/env.js';
import {
  sendViaGmailApi,
  isGmailApiConfigured,
  _resetGmailApiMailerStateForTests,
  _setTimeoutsForTests,
  _expireCachedTokenForTests,
} from './gmailApiMailer.js';
import { sendMail } from './mailer.js';

const TRUSTED_TOKEN_URI = 'https://oauth2.googleapis.com/token';
const VALID_GMAIL_OAUTH = Object.freeze({
  clientId: 'test-client-id.apps.googleusercontent.com',
  clientSecret: 'test-client-secret',
  refreshToken: 'test-refresh-token',
  tokenUri: TRUSTED_TOKEN_URI,
  user: 'tech.vyomalabs@gmail.com',
});

async function withGmailOAuth(overrides, fn) {
  const backup = { ...env.gmailOAuth };
  Object.assign(env.gmailOAuth, VALID_GMAIL_OAUTH, overrides);
  try {
    return await fn();
  } finally {
    Object.assign(env.gmailOAuth, backup);
    _resetGmailApiMailerStateForTests();
    _setTimeoutsForTests();
  }
}

async function withMailProvider(value, fn) {
  const backup = env.mailProvider;
  env.mailProvider = value;
  try {
    return await fn();
  } finally {
    env.mailProvider = backup;
  }
}

function installMockFetch(handler) {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    const callIndex = calls.length;
    calls.push({ url: String(url), options });
    return handler(String(url), options, callIndex);
  };
  return { calls, restore: () => { globalThis.fetch = original; } };
}

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function abortAwareHang(options) {
  return new Promise((_resolve, reject) => {
    options.signal.addEventListener('abort', () => {
      const err = new Error('The operation was aborted.');
      err.name = 'AbortError';
      reject(err);
    });
  });
}

function decodeRaw(raw) {
  const b64 = raw.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(b64, 'base64').toString('utf8');
}

// --- isGmailApiConfigured() ---

test('isGmailApiConfigured is false when any of the 5 required vars is missing', async () => {
  await withGmailOAuth({ clientId: null }, async () => {
    assert.equal(isGmailApiConfigured(), false);
  });
  await withGmailOAuth({ tokenUri: null }, async () => {
    assert.equal(isGmailApiConfigured(), false);
  });
});

test('isGmailApiConfigured is true when all 5 required vars are set', async () => {
  await withGmailOAuth({}, async () => {
    assert.equal(isGmailApiConfigured(), true);
  });
});

// --- Missing configuration ---

test('missing configuration: returns gmail_api_not_configured and makes NO network call', async () => {
  await withGmailOAuth({ refreshToken: null }, async () => {
    const mock = installMockFetch(() => { throw new Error('fetch should never be called'); });
    try {
      const result = await sendViaGmailApi({ to: 'donor@example.test', subject: 'Hi', html: '<p>hi</p>' });
      assert.deepEqual(result, { sent: false, reason: 'gmail_api_not_configured' });
      assert.equal(mock.calls.length, 0);
    } finally {
      mock.restore();
    }
  });
});

// --- Untrusted token endpoint (requirement #6) ---

test('a GMAIL_OAUTH_TOKEN_URI that does not match the trusted Google endpoint is refused, with no network call', async () => {
  await withGmailOAuth({ tokenUri: 'https://attacker.example/steal-tokens' }, async () => {
    const mock = installMockFetch(() => { throw new Error('fetch should never be called'); });
    try {
      const result = await sendViaGmailApi({ to: 'donor@example.test', subject: 'Hi', html: '<p>hi</p>' });
      assert.equal(result.sent, false);
      assert.equal(result.reason, 'gmail_api_not_configured');
      assert.equal(mock.calls.length, 0);
    } finally {
      mock.restore();
    }
  });
});

// --- Success path + MIME generation (requirement #8) ---

test('success: refreshes a token, sends via the official Gmail endpoint, generates valid UTF-8 multipart MIME with Reply-To and an attachment', async () => {
  await withGmailOAuth({}, async () => {
    const mock = installMockFetch((url, options) => {
      if (url === TRUSTED_TOKEN_URI) {
        return jsonResponse(200, { access_token: 'fake-access-token-1', expires_in: 3600 });
      }
      if (url === 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send') {
        assert.equal(options.headers.Authorization, 'Bearer fake-access-token-1');
        const body = JSON.parse(options.body);
        const mime = decodeRaw(body.raw);
        assert.match(mime, /Devanagari/);
        assert.match(mime, /Content-Type: multipart\/alternative/);
        assert.match(mime, /Content-Type: multipart\/mixed/);
        assert.match(mime, /Reply-To: noreply@vyoma\.org/);
        assert.match(mime, /filename="?note\.txt"?/);
        assert.match(mime, new RegExp(`From: ${VALID_GMAIL_OAUTH.user}`));
        return jsonResponse(200, { id: 'gmail-msg-id-123' });
      }
      throw new Error(`unexpected URL in test: ${url}`);
    });
    try {
      const result = await sendViaGmailApi({
        to: 'donor@example.test',
        subject: 'नमस्ते Receipt',
        html: '<p>HTML Devanagari: संस्कृतम्</p>',
        text: 'Plain Devanagari: संस्कृतम्',
        replyTo: 'noreply@vyoma.org',
        attachments: [{ filename: 'note.txt', content: 'hello', contentType: 'text/plain' }],
      });
      assert.deepEqual(result, { sent: true, messageId: 'gmail-msg-id-123' });
      assert.equal(mock.calls.length, 2);
    } finally {
      mock.restore();
    }
  });
});

// --- Token caching ---

test('token caching: a second send within the validity window does NOT refresh again', async () => {
  await withGmailOAuth({}, async () => {
    let tokenCalls = 0;
    const mock = installMockFetch((url) => {
      if (url === TRUSTED_TOKEN_URI) { tokenCalls++; return jsonResponse(200, { access_token: 'cached-token', expires_in: 3600 }); }
      return jsonResponse(200, { id: 'msg-' + tokenCalls });
    });
    try {
      await sendViaGmailApi({ to: 'a@example.test', subject: 'S1', html: '<p>1</p>' });
      await sendViaGmailApi({ to: 'b@example.test', subject: 'S2', html: '<p>2</p>' });
      assert.equal(tokenCalls, 1, 'expected exactly one token refresh across two sends within the validity window');
    } finally {
      mock.restore();
    }
  });
});

test('token expiry: a send after the cached token has expired triggers a fresh refresh', async () => {
  await withGmailOAuth({}, async () => {
    let tokenCalls = 0;
    const mock = installMockFetch((url) => {
      if (url === TRUSTED_TOKEN_URI) { tokenCalls++; return jsonResponse(200, { access_token: `token-${tokenCalls}`, expires_in: 3600 }); }
      return jsonResponse(200, { id: 'msg' });
    });
    try {
      await sendViaGmailApi({ to: 'a@example.test', subject: 'S1', html: '<p>1</p>' });
      _expireCachedTokenForTests();
      await sendViaGmailApi({ to: 'b@example.test', subject: 'S2', html: '<p>2</p>' });
      assert.equal(tokenCalls, 2, 'expected a second refresh after the cached token was expired');
    } finally {
      mock.restore();
    }
  });
});

// --- Concurrency protection (requirement #7) ---

test('concurrent sends with no cached token share ONE in-flight refresh, not one per send', async () => {
  await withGmailOAuth({}, async () => {
    let tokenCalls = 0;
    const mock = installMockFetch(async (url) => {
      if (url === TRUSTED_TOKEN_URI) {
        tokenCalls++;
        // Small artificial delay so concurrent callers genuinely overlap
        // while this refresh is in flight.
        await new Promise((r) => setTimeout(r, 20));
        return jsonResponse(200, { access_token: 'shared-token', expires_in: 3600 });
      }
      return jsonResponse(200, { id: 'msg' });
    });
    try {
      await Promise.all([
        sendViaGmailApi({ to: 'a@example.test', subject: 'S1', html: '<p>1</p>' }),
        sendViaGmailApi({ to: 'b@example.test', subject: 'S2', html: '<p>2</p>' }),
        sendViaGmailApi({ to: 'c@example.test', subject: 'S3', html: '<p>3</p>' }),
      ]);
      assert.equal(tokenCalls, 1, 'expected exactly one token refresh shared across 3 concurrent sends');
    } finally {
      mock.restore();
    }
  });
});

// --- Log privacy (final security correction): recipient, subject, and raw
// Google error text must never appear in ANY console.log/console.error
// line, across every failure path, not just the one above. ---

test('log privacy: no recipient address, subject line, or raw Google error text appears in any log line, across every failure path', async () => {
  await withGmailOAuth({}, async () => {
    const DISTINCTIVE_RECIPIENT = 'should-never-be-logged@example.test';
    const DISTINCTIVE_SUBJECT = 'TOTALLY-SECRET-SUBJECT-TEXT';
    const originalLog = console.log;
    const originalError = console.error;
    const allLines = [];
    console.log = (...a) => allLines.push(a.join(' '));
    console.error = (...a) => allLines.push(a.join(' '));

    async function run(fetchHandler) {
      const mock = installMockFetch(fetchHandler);
      try {
        return await sendViaGmailApi({ to: DISTINCTIVE_RECIPIENT, subject: DISTINCTIVE_SUBJECT, html: '<p>hi</p>' });
      } finally {
        mock.restore();
        _resetGmailApiMailerStateForTests();
      }
    }

    try {
      // Not configured.
      await withGmailOAuth({ clientId: null }, () => run(() => { throw new Error('must not be called'); }));

      // Token refresh rejected (distinctive raw Google text).
      await run((url) => (url === TRUSTED_TOKEN_URI
        ? jsonResponse(400, { error: 'invalid_grant', error_description: 'VERY-SECRET-GOOGLE-TEXT' })
        : jsonResponse(200, { id: 'x' })));

      // Send rejected with a distinctive Google error message (e.g. "invalid sender").
      await run((url) => (url === TRUSTED_TOKEN_URI
        ? jsonResponse(200, { access_token: 'tok', expires_in: 3600 })
        : jsonResponse(400, { error: { code: 400, message: 'SECRET-INVALID-SENDER-DETAIL' } })));

      // Send timeout.
      _setTimeoutsForTests({ sendMs: 100 });
      await run((url, options) => (url === TRUSTED_TOKEN_URI ? jsonResponse(200, { access_token: 'tok', expires_in: 3600 }) : abortAwareHang(options)));
      _setTimeoutsForTests();

      const joined = allLines.join('\n');
      assert.ok(!joined.includes(DISTINCTIVE_RECIPIENT), 'recipient address must never appear in any log line');
      assert.ok(!joined.includes(DISTINCTIVE_SUBJECT), 'subject line must never appear in any log line');
      assert.ok(!joined.includes('VERY-SECRET-GOOGLE-TEXT'), "Google's raw error_description must never appear in any log line");
      assert.ok(!joined.includes('SECRET-INVALID-SENDER-DETAIL'), "Google's raw error.message must never appear in any log line");
      assert.ok(joined.includes('reason=gmail_api_not_configured'), 'expected fixed sanitized reason codes to still be present');
      assert.ok(joined.includes('reason=gmail_send_timeout'));
    } finally {
      console.log = originalLog;
      console.error = originalError;
    }
  });
});

// --- Revoked / invalid refresh token ---

test('revoked refresh token (invalid_grant): returns gmail_token_refresh_failed, does not retry, never logs the refresh token', async () => {
  await withGmailOAuth({}, async () => {
    let tokenCalls = 0;
    const mock = installMockFetch((url) => {
      if (url === TRUSTED_TOKEN_URI) { tokenCalls++; return jsonResponse(400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }); }
      throw new Error('send endpoint should never be reached if the token refresh failed');
    });
    const originalError = console.error;
    const loggedLines = [];
    console.error = (...args) => loggedLines.push(args.join(' '));
    try {
      const result = await sendViaGmailApi({ to: 'donor@example.test', subject: 'Hi', html: '<p>hi</p>' });
      assert.deepEqual(result, { sent: false, reason: 'gmail_token_refresh_failed' });
      assert.equal(tokenCalls, 1);
      const logged = loggedLines.join('\n');
      assert.ok(!logged.includes(VALID_GMAIL_OAUTH.refreshToken), 'refresh token value must never be logged');
      assert.ok(!logged.includes(VALID_GMAIL_OAUTH.clientSecret), 'client secret must never be logged');
      assert.ok(!logged.includes('invalid_grant'), 'raw Google error code must never be logged');
      assert.ok(!logged.includes('expired or revoked'), 'raw Google error_description text must never be logged');
    } finally {
      console.error = originalError;
      mock.restore();
    }
  });
});

// --- Network timeout (ambiguous outcome — must NOT retry) ---

test('send network timeout: aborts within the bounded timeout, returns gmail_send_timeout, and does not retry', async () => {
  await withGmailOAuth({}, async () => {
    _setTimeoutsForTests({ sendMs: 150 });
    let sendCalls = 0;
    const mock = installMockFetch((url, options) => {
      if (url === TRUSTED_TOKEN_URI) return jsonResponse(200, { access_token: 'tok', expires_in: 3600 });
      sendCalls++;
      return abortAwareHang(options);
    });
    const started = Date.now();
    try {
      const result = await sendViaGmailApi({ to: 'donor@example.test', subject: 'Hi', html: '<p>hi</p>' });
      assert.deepEqual(result, { sent: false, reason: 'gmail_send_timeout' });
      assert.ok(Date.now() - started < 2000, 'should resolve quickly once the bounded test timeout fires, not hang');
      assert.equal(sendCalls, 1, 'a timeout must not be retried automatically (ambiguous outcome)');
    } finally {
      mock.restore();
    }
  });
});

test('token refresh timeout: aborts within the bounded timeout and returns gmail_token_refresh_timeout', async () => {
  await withGmailOAuth({}, async () => {
    _setTimeoutsForTests({ tokenRefreshMs: 150 });
    const mock = installMockFetch((url, options) => {
      if (url === TRUSTED_TOKEN_URI) return abortAwareHang(options);
      throw new Error('send endpoint should never be reached');
    });
    const started = Date.now();
    try {
      const result = await sendViaGmailApi({ to: 'donor@example.test', subject: 'Hi', html: '<p>hi</p>' });
      assert.deepEqual(result, { sent: false, reason: 'gmail_token_refresh_timeout' });
      assert.ok(Date.now() - started < 2000);
    } finally {
      mock.restore();
    }
  });
});

// --- Invalid sender / other 4xx API errors (no retry) ---

test('Gmail API 400 (e.g. invalid sender): returns gmail_api_error, no retry', async () => {
  await withGmailOAuth({}, async () => {
    let sendCalls = 0;
    const mock = installMockFetch((url) => {
      if (url === TRUSTED_TOKEN_URI) return jsonResponse(200, { access_token: 'tok', expires_in: 3600 });
      sendCalls++;
      return jsonResponse(400, { error: { code: 400, message: 'Invalid sender' } });
    });
    try {
      const result = await sendViaGmailApi({ to: 'donor@example.test', subject: 'Hi', html: '<p>hi</p>' });
      assert.deepEqual(result, { sent: false, reason: 'gmail_api_error' });
      assert.equal(sendCalls, 1);
    } finally {
      mock.restore();
    }
  });
});

// --- 401 on send: the ONE safe, non-ambiguous retry case ---

test('Gmail API 401 on send: forces exactly one fresh token refresh and retries exactly once, then succeeds', async () => {
  await withGmailOAuth({}, async () => {
    let tokenCalls = 0;
    let sendCalls = 0;
    const mock = installMockFetch((url, options) => {
      if (url === TRUSTED_TOKEN_URI) {
        tokenCalls++;
        return jsonResponse(200, { access_token: `token-${tokenCalls}`, expires_in: 3600 });
      }
      sendCalls++;
      if (sendCalls === 1) {
        assert.equal(options.headers.Authorization, 'Bearer token-1');
        return jsonResponse(401, { error: { code: 401, message: 'Invalid Credentials' } });
      }
      assert.equal(options.headers.Authorization, 'Bearer token-2');
      return jsonResponse(200, { id: 'msg-after-retry' });
    });
    try {
      const result = await sendViaGmailApi({ to: 'donor@example.test', subject: 'Hi', html: '<p>hi</p>' });
      assert.deepEqual(result, { sent: true, messageId: 'msg-after-retry' });
      assert.equal(tokenCalls, 2, 'expected the initial refresh plus exactly one forced refresh after the 401');
      assert.equal(sendCalls, 2, 'expected exactly one retry, not a retry storm');
    } finally {
      mock.restore();
    }
  });
});

test('Gmail API 401 persists even after the forced refresh: fails cleanly, still only one retry', async () => {
  await withGmailOAuth({}, async () => {
    let sendCalls = 0;
    const mock = installMockFetch((url) => {
      if (url === TRUSTED_TOKEN_URI) return jsonResponse(200, { access_token: 'tok', expires_in: 3600 });
      sendCalls++;
      return jsonResponse(401, { error: { code: 401, message: 'Invalid Credentials' } });
    });
    try {
      const result = await sendViaGmailApi({ to: 'donor@example.test', subject: 'Hi', html: '<p>hi</p>' });
      assert.deepEqual(result, { sent: false, reason: 'gmail_auth_failed_after_retry' });
      assert.equal(sendCalls, 2, 'initial attempt plus exactly one retry, never more');
    } finally {
      mock.restore();
    }
  });
});

// --- mailer.js dispatch (MAIL_PROVIDER) ---

test('dispatch: MAIL_PROVIDER unset uses the existing SMTP path unchanged (backward compatibility)', async () => {
  await withMailProvider(null, async () => {
    const originalLog = console.log;
    const logged = [];
    console.log = (...a) => logged.push(a.join(' '));
    try {
      const result = await sendMail({ to: 'donor@example.test', subject: 'Hi', html: '<p>hi</p>' });
      // No SMTP_* env vars are set in this test run, so this must take the
      // pre-existing "log instead of sending" branch, exactly as before.
      assert.equal(result.sent, false);
      assert.equal(result.reason, 'smtp_not_configured');
      assert.ok(logged.some((l) => l.includes('[mailer] SMTP not configured')));
    } finally {
      console.log = originalLog;
    }
  });
});

test('dispatch: MAIL_PROVIDER=smtp behaves identically to it being unset', async () => {
  await withMailProvider('smtp', async () => {
    const result = await sendMail({ to: 'donor@example.test', subject: 'Hi', html: '<p>hi</p>' });
    assert.equal(result.sent, false);
    assert.equal(result.reason, 'smtp_not_configured');
  });
});

test('dispatch: MAIL_PROVIDER=gmail-api routes to the Gmail API path', async () => {
  await withMailProvider('gmail-api', async () => {
    await withGmailOAuth({ clientId: null }, async () => {
      // Not configured -> the Gmail-specific reason code, proving dispatch
      // actually reached gmailApiMailer and not the SMTP path.
      const result = await sendMail({ to: 'donor@example.test', subject: 'Hi', html: '<p>hi</p>' });
      assert.equal(result.sent, false);
      assert.equal(result.reason, 'gmail_api_not_configured');
    });
  });
});

test('dispatch: an unrecognized MAIL_PROVIDER value fails closed instead of silently falling back to either transport', async () => {
  await withMailProvider('typo-value', async () => {
    const result = await sendMail({ to: 'donor@example.test', subject: 'Hi', html: '<p>hi</p>' });
    assert.deepEqual(result, { sent: false, reason: 'mail_provider_invalid' });
  });
});
