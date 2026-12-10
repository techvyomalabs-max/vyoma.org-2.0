import 'dotenv/config';

const SUPPORTED_NODE_ENVS = ['development', 'staging', 'production'];

// The single, centralized place this application decides what "deployment
// mode" it's running in -- every other environment-gated check (mock-content
// seeding, the MongoDB persistent-URI requirement, the production JWT-secret
// requirement, cookie `secure` flags, etc.) reads env.nodeEnv below, which is
// always this function's validated result. No other file re-derives or
// re-interprets NODE_ENV on its own.
//
// An unset or unrecognized NODE_ENV is a FATAL configuration error by
// default: the previous behavior (silently defaulting an unset NODE_ENV to
// 'development') meant that forgetting to set NODE_ENV in a staging or
// production deployment -- the single most ordinary kind of deployment
// oversight, not an exotic misconfiguration -- silently bypassed every
// environment-gated safety check in this app at once (mock-content seeding,
// the MongoDB in-memory-fallback guard, and the pre-existing production
// JWT-secret requirement), each of which was specifically built to prevent
// dangerous silent behavior. Confirmed as a material risk during
// staging-readiness review.
//
// ALLOW_LOCAL_DEV_DEFAULTS=true is a narrow, explicit opt-in that restores
// today's "works with zero .env setup" local convenience -- but ONLY when
// NODE_ENV is genuinely unset or blank:
//   - It is NEVER consulted once NODE_ENV is set to anything at all, valid
//     or not -- an explicit staging/production value can never be
//     overridden by it, and an invalid value is never rescued by it.
//   - It cannot itself select staging or production -- its only effect is
//     resolving an absent NODE_ENV to 'development'.
//
// Exposed as a standalone, dependency-injectable function (an optional
// `source` defaulting to `process.env`) specifically so it can be
// unit-tested directly with controlled inputs, independent of env.js's own
// module-load-time evaluation.
export function resolveNodeEnv(source = process.env) {
  const raw = source.NODE_ENV;

  if (raw === undefined || raw === '') {
    if (source.ALLOW_LOCAL_DEV_DEFAULTS === 'true') {
      return 'development';
    }
    throw new Error(
      'NODE_ENV is not set. Set it explicitly to one of: development, staging, production. ' +
        'For local development without a full .env setup, set ALLOW_LOCAL_DEV_DEFAULTS=true instead.'
    );
  }

  if (!SUPPORTED_NODE_ENVS.includes(raw)) {
    throw new Error(`NODE_ENV="${raw}" is not a supported value. Supported values: ${SUPPORTED_NODE_ENVS.join(', ')}.`);
  }

  return raw;
}

// Task 7D.5 — Express's `trust proxy` setting (unset by default, i.e. "do
// not trust any proxy", exactly today's existing behavior) controls what
// req.ip resolves to, which express-rate-limit's default keyGenerator (used
// by every rate limiter in this app that doesn't pass its own, e.g. the
// public forms/donations limiters and the auth login/forgot-password
// limiters) relies on entirely. Deployed behind any reverse proxy (a load
// balancer, nginx, a PaaS's own edge) with this left unset, req.ip resolves
// to the PROXY's own address for every request, collapsing every distinct
// visitor into one shared rate-limit bucket per endpoint -- once any single
// user/bot trips a limiter, every OTHER visitor is blocked too, a
// self-inflicted denial of service. Accepts a small non-negative integer
// (the number of reverse-proxy hops in front of this app -- see Express's
// own "trust proxy" docs) via TRUST_PROXY; left unset or invalid, this
// resolves to `false` (trust nothing), identical to this app's behavior
// before this setting existed, so no deployment's behavior changes until
// its operator explicitly sets this to match their actual proxy topology.
// A standalone, dependency-injectable function (same pattern as
// resolveNodeEnv above) so it can be unit-tested directly with controlled
// inputs.
export function resolveTrustProxy(source = process.env) {
  const parsed = Number.parseInt(source.TRUST_PROXY ?? '', 10);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : false;
}

// FP-01 pre-commit security check — FRONTEND_PUBLIC_URL is used to build a
// real, clickable link in the forgot-password email (auth.controller.js's
// buildPasswordResetEmailHtml()); an attacker-controlled or accidentally-
// insecure value here would put a real reset token on an http:// URL,
// sendable in plaintext over the network. Two distinct failure modes, by
// design:
//  - UNSET: a supported, "softer" state (the feature is simply off, the
//    email falls back to showing the raw token) -- never a thrown error,
//    only a loud boot-time console.warn outside development (see below),
//    so a real deployment's operator sees it immediately without the app
//    refusing to start over an optional feature.
//  - SET but invalid (malformed, or not HTTPS outside local dev) -- a hard,
//    fail-fast configuration error (the same "throw at boot, never guess"
//    rule resolveNodeEnv() above already establishes for this file): this
//    represents an active misconfiguration, not an unconfigured feature,
//    and must never silently produce an insecure reset link.
// Exposed standalone (same pattern as resolveNodeEnv/resolveTrustProxy
// above) so it's directly unit-testable with controlled inputs.
export function resolveFrontendPublicUrl(source = process.env, nodeEnv = resolveNodeEnv(source)) {
  const raw = source.FRONTEND_PUBLIC_URL;
  if (raw === undefined || raw === '') return null;

  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`FRONTEND_PUBLIC_URL="${raw}" is not a valid absolute URL.`);
  }
  const isLocalhost = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  const isHttps = url.protocol === 'https:';
  const isLocalDevHttp = url.protocol === 'http:' && isLocalhost && nodeEnv === 'development';
  if (!isHttps && !isLocalDevHttp) {
    throw new Error(
      `FRONTEND_PUBLIC_URL="${raw}" must use HTTPS. Plain HTTP is only permitted for localhost in local development (NODE_ENV=development).`
    );
  }
  // Never built from a request header (Origin/Host/X-Forwarded-*) -- always
  // this one explicit, operator-configured, validated env var.
  return raw.replace(/\/+$/, '');
}

export const env = {
  port: Number(process.env.PORT) || 4000,
  nodeEnv: resolveNodeEnv(),
  trustProxy: resolveTrustProxy(),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:3000',
  // QA Bug 7 Stage C: this server's own externally-reachable base URL --
  // needed only to build a real, working URL for a MongoDB-stored
  // processed image (see photoProcessing/backgroundRemoval.service.js's
  // Mongo storage branch and processedImage.routes.js), since that code
  // runs in a background worker with no incoming request to derive a host
  // from. Deliberately no hardcoded fallback of any kind (not localhost,
  // not a guess) -- the same "throw a clear, actionable error rather than
  // silently using a wrong URL" rule this file's own resolveApiBase()-style
  // callers already follow elsewhere in this app (see
  // Frontend/lib/apiConfig.js's resolveApiBase() for the established
  // precedent of this exact pattern on the other side of this codebase).
  // Unset until an operator explicitly configures it for a given
  // deployment -- the Mongo storage branch below throws a clear
  // NOT_CONFIGURED-style error until then, never a localhost URL.
  backendPublicUrl: process.env.BACKEND_PUBLIC_URL || null,
  // FP-01 — the admin Frontend's own public base URL, used to build a
  // real, clickable password-reset link (auth.controller.js's
  // buildPasswordResetEmailHtml()). Validated by resolveFrontendPublicUrl()
  // above -- see its own comment for the unset-vs-invalid distinction.
  frontendPublicUrl: resolveFrontendPublicUrl(),
  mongodbUri: process.env.MONGODB_URI || null,
  // 'true' | 'false' | null (unset) -- see isMockContentSeedAllowed() below.
  allowMockContentSeed: process.env.ALLOW_MOCK_CONTENT_SEED ?? null,
  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID || null,
    keySecret: process.env.RAZORPAY_KEY_SECRET || null,
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || null,
    // Hosted Payment Pages (pages.razorpay.com/pl_.../view) whose payments are
    // donations. The webhook is account-wide, so a payment from any other page
    // or product on the same Razorpay account never gets a donation receipt.
    donationPageIds: (process.env.RAZORPAY_DONATION_PAGE_IDS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    // Subset of the above that are FCRA (foreign / NRI) pages -- their
    // receipts never carry the 80G line, whatever currency was charged.
    fcraPageIds: (process.env.RAZORPAY_FCRA_PAGE_IDS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  },
  // WhatsApp Cloud API (Meta). Unset = the WhatsApp receipt is not sent and
  // is recorded as failed (retryable via the admin "Resend receipt" action);
  // the email receipt is unaffected.
  whatsapp: {
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || null,
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN || null,
    graphVersion: process.env.WHATSAPP_GRAPH_VERSION || 'v23.0',
    templateName: process.env.WHATSAPP_DONATION_TEMPLATE || 'donation_receipt',
    templateLanguage: process.env.WHATSAPP_TEMPLATE_LANGUAGE || 'en',
    defaultCountryCode: process.env.WHATSAPP_DEFAULT_COUNTRY_CODE || '91',
  },
  // Printed on the donation receipt PDF. Any unset line is left off the PDF
  // (never a placeholder) -- fill these from the 80G/12A certificates.
  org: {
    name: process.env.ORG_LEGAL_NAME || 'Vyoma Linguistic Labs Foundation',
    address: process.env.ORG_ADDRESS || null,
    pan: process.env.ORG_PAN || null,
    reg80G: process.env.ORG_80G_REG_NO || null,
    reg80GDate: process.env.ORG_80G_REG_DATE || null,
    email: process.env.ORG_CONTACT_EMAIL || null,
    website: process.env.ORG_WEBSITE || 'https://vyoma.org',
    receiptPrefix: process.env.RECEIPT_PREFIX || 'VLLF',
    signatory: process.env.RECEIPT_SIGNATORY || null,
  },
  // Shared with the Frontend's DRAFT_MODE_SECRET (same value) — gates
  // draftData exposure on the public content route for CMS "Preview draft"
  // links only. Not a third-party credential.
  previewSecret: process.env.PREVIEW_SECRET || null,
  // BUG-06 Stage B incident: Render confirmed an out-of-memory restart
  // during a real background-removal run on the TEST tier. This is a
  // server-enforced kill switch, default OFF everywhere (TEST, staging,
  // production) until an operator explicitly sets this to 'true' -- e.g.
  // once AWS hosting with adequate memory heads is available. Checked in
  // enqueuePhotoProcessing() (photoProcessing.admin.controller.js), the
  // single entry point both the admin UI's manual "Remove Background"
  // button AND the automatic post-upload trigger (ImageField.jsx) call --
  // disabling it here disables both at once, server-side, regardless of
  // what the Frontend does or doesn't show. Normal photo uploads/selection
  // (ImageField.jsx's handleSelect/onChange) are a completely separate
  // code path and are never affected. The processing pipeline itself
  // (backgroundRemoval.service.js) is untouched -- re-enabling this one
  // flag is the only step needed to restore it later.
  backgroundRemovalEnabled: process.env.BACKGROUND_REMOVAL_ENABLED === 'true',
  s3: {
    region: process.env.AWS_REGION || null,
    bucket: process.env.AWS_S3_BUCKET || null,
    accessKeyId: process.env.AWS_ACCESS_KEY_ID || null,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || null,
    // Optional CDN (CloudFront) origin that serves this bucket, e.g.
    // https://d1234abcd.cloudfront.net or https://media.vyoma.org. When set,
    // new uploads get links on this origin instead of the direct S3 URL, so
    // the bucket itself can stay private (CloudFront Origin Access Control).
    // Unset = old behaviour (direct public S3 links). See mediaPublicOrigin().
    publicUrl: process.env.AWS_S3_PUBLIC_URL || null,
  },
  smtp: {
    host: process.env.SMTP_HOST || null,
    port: process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : null,
    user: process.env.SMTP_USER || null,
    pass: process.env.SMTP_PASS || null,
    from: process.env.SMTP_FROM || null,
  },
  // STEP 6 — Gmail API alternative mail transport (HTTPS/443, works on
  // Render Free where outbound SMTP ports are commonly blocked). Absent/
  // unset MAIL_PROVIDER preserves existing SMTP-only behavior exactly —
  // see mailer.js's resolveMailProvider(). Variable names match what
  // gmailOAuthRenderTransfer.ps1 copies into Render's environment settings.
  mailProvider: process.env.MAIL_PROVIDER || null,
  gmailOAuth: {
    clientId: process.env.GMAIL_OAUTH_CLIENT_ID || null,
    clientSecret: process.env.GMAIL_OAUTH_CLIENT_SECRET || null,
    refreshToken: process.env.GMAIL_OAUTH_REFRESH_TOKEN || null,
    tokenUri: process.env.GMAIL_OAUTH_TOKEN_URI || null,
    user: process.env.GMAIL_OAUTH_USER || null,
  },
  auth: {
    // Dev-only fallback secrets so the app still boots without an .env file;
    // never used to sign anything if NODE_ENV=production (see isAuthSecretConfigured).
    accessTokenSecret: process.env.JWT_ACCESS_SECRET || 'dev-insecure-access-secret',
    refreshTokenSecret: process.env.JWT_REFRESH_SECRET || 'dev-insecure-refresh-secret',
    accessTokenTtl: process.env.JWT_ACCESS_TTL || '15m',
    refreshTokenTtlDays: Number(process.env.JWT_REFRESH_TTL_DAYS) || 30,
    mfaTokenTtl: process.env.JWT_MFA_TTL || '5m',
    mfaIssuer: process.env.MFA_ISSUER || 'Vyoma.org Admin',
  },
  // AUTH-01 (security correction, STEP 59B) — shared secret the Frontend's
  // same-origin auth proxy (Frontend/lib/authProxy.js) attaches to its own
  // outbound call to this Backend, so trustedProxyClientIp.js can verify a
  // request genuinely came through that trusted proxy (identity-based)
  // rather than merely arriving in the right TRUST_PROXY-counted position
  // (which a direct caller could fabricate just as easily). Configured
  // identically on both deployments; never logged, never read from
  // anywhere but this one env var. Left unconfigured (null) here is a
  // fully supported state — see trustedProxyClientIp.js's own header
  // comment for the graceful-degradation behavior that results.
  authProxySharedSecret: process.env.AUTH_PROXY_SHARED_SECRET || null,
};

// FP-01 pre-commit security check — "production must not silently send an
// unusable reset email when FRONTEND_PUBLIC_URL is missing." Unset is a
// supported, non-fatal state (see resolveFrontendPublicUrl() above), but it
// must never be a SILENT one outside local development: this fires once,
// loudly, at boot, so an operator deploying to TEST/staging/production sees
// it immediately in the deployment's own logs, rather than only discovering
// it the first time a real user requests a password reset. Never fires
// during a normal local dev boot or the test suite (both resolve
// env.nodeEnv to 'development').
if (!env.frontendPublicUrl && env.nodeEnv !== 'development') {
  console.warn(
    '[env] FRONTEND_PUBLIC_URL is not set. Forgot-password emails will show a raw reset token instead of a clickable link until this is configured.'
  );
}

export const isRazorpayConfigured = () => !!(env.razorpay.keyId && env.razorpay.keySecret);
// Normalises AWS_S3_PUBLIC_URL to a bare https origin (no path, query or
// trailing slash). Anything else -- http, a path, credentials, garbage --
// is refused (null), so a typo never produces broken or insecure media links:
// uploads simply keep using direct S3 links and a warning is logged once.
export function parseMediaPublicOrigin(raw) {
  if (!raw) return null;
  let u;
  try {
    u = new URL(String(raw).trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash) return null;
  if (u.pathname !== '/' && u.pathname !== '') return null;
  return u.origin;
}
const MEDIA_PUBLIC_ORIGIN = parseMediaPublicOrigin(env.s3.publicUrl);
if (env.s3.publicUrl && !MEDIA_PUBLIC_ORIGIN) {
  console.warn(
    '[env] AWS_S3_PUBLIC_URL is ignored: it must be a plain https origin such as https://d1234abcd.cloudfront.net (no path). Media links will use the direct S3 URL.'
  );
}
export const mediaPublicOrigin = () => MEDIA_PUBLIC_ORIGIN;
export const mediaPublicHostname = () => (MEDIA_PUBLIC_ORIGIN ? new URL(MEDIA_PUBLIC_ORIGIN).hostname : null);

export const isS3Configured = () => !!(env.s3.region && env.s3.bucket && env.s3.accessKeyId && env.s3.secretAccessKey);
export const isBackgroundRemovalEnabled = () => env.backgroundRemovalEnabled;
// SMTP_FROM is required alongside the connection settings -- a transporter
// with host/port/user/pass but no "from" address would attempt to send with
// a null From header, which real SMTP servers/providers typically reject.
export const isSmtpConfigured = () => !!(env.smtp.host && env.smtp.port && env.smtp.user && env.smtp.pass && env.smtp.from);
export const isWhatsAppConfigured = () => !!(env.whatsapp.phoneNumberId && env.whatsapp.accessToken);
export const isAuthSecretConfigured = () => !!(process.env.JWT_ACCESS_SECRET && process.env.JWT_REFRESH_SECRET);

// Guards server.js's auto-seed-on-empty-Content startup behavior. Defaults
// to true only in development (NODE_ENV unset or 'development') -- the
// local "zero external setup" convenience this project has always had.
// Staging (any NODE_ENV value other than 'development'/'production')
// defaults to false, but ALLOW_MOCK_CONTENT_SEED can explicitly override
// either default there, in either direction, for the rare case a staging
// environment genuinely wants the mock dataset, or a local dev wants to
// start from a deliberately empty database.
//
// Production is an ABSOLUTE floor with NO override, by design -- mirroring
// isAuthSecretConfigured()'s existing "production never gets an escape
// hatch" pattern in this same file. ALLOW_MOCK_CONTENT_SEED=true is
// deliberately NOT honored when NODE_ENV === 'production': an operational
// accident that empties a production Content collection (a bad migration, a
// bug) should surface as an obviously empty site, not get silently papered
// over with misleading placeholder content because a staging-oriented env
// var was left set.
export const isMockContentSeedAllowed = () => {
  if (env.nodeEnv === 'production') return false;
  if (env.allowMockContentSeed === 'true') return true;
  if (env.allowMockContentSeed === 'false') return false;
  return env.nodeEnv === 'development';
};
