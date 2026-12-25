import crypto from 'node:crypto';
import { sendError } from '../utils/apiResponse.js';

const DISPOSABLE_DOMAINS = new Set([
  '10minutemail.com',
  'dispostable.com',
  'fakeinbox.com',
  'getnada.com',
  'guerrillamail.com',
  'maildrop.cc',
  'mailinator.com',
  'mintemail.com',
  'mohmal.com',
  'sharklasers.com',
  'temp-mail.org',
  'tempmail.com',
  'tempmailo.com',
  'throwawaymail.com',
  'trashmail.com',
  'yopmail.com',
]);

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi;
const SHORTENER_RE = /\b(?:bit\.ly|tinyurl\.com|t\.co|goo\.gl|ow\.ly|is\.gd|rb\.gy)\/\S+/i;
const SPAM_PHRASES_RE =
  /\b(?:buy\s+followers|crypto\s+giveaway|casino\s+bonus|seo\s+services|guaranteed\s+top\s+rank|viagra|cialis|whatsapp\s+hack|telegram\s+channel\s+join|free\s+bitcoin)\b/i;
const CHAR_FLOOD_RE = /(.)\1{9,}/;

const MIN_HUMAN_SUBMIT_MS = 900;
const DUPLICATE_WINDOW_MS = 5 * 60 * 1000;
const EMAIL_WINDOW_MS = 10 * 60 * 1000;
const EMAIL_MAX_IN_WINDOW = 4;

const duplicateFingerprints = new Map();
const emailHistory = new Map();
const stats = {
  checked: 0,
  blocked: 0,
  byReason: {},
};

function recordBlock(reason) {
  stats.blocked += 1;
  stats.byReason[reason] = (stats.byReason[reason] || 0) + 1;
}

function makeFingerprint(formKey, values = {}) {
  const email = String(values.email || '').trim().toLowerCase();
  const message = String(values.message || '').trim().toLowerCase();
  return crypto.createHash('sha256').update(`${formKey}::${email}::${message}`).digest('hex');
}

function pruneMap(map, ttlMs, now) {
  if (map.size < 1000) return;
  for (const [k, ts] of map.entries()) {
    const t = Array.isArray(ts) ? ts[ts.length - 1] : ts;
    if (now - t > ttlMs) map.delete(k);
  }
}

/**
 * Pure spam evaluation function for unit tests and form middleware.
 */
export function evaluateSubmissionSpam({ formKey = 'contact', body = {}, now = Date.now(), trackState = true } = {}) {
  const values = body?.values && typeof body.values === 'object' ? body.values : {};

  // 1. Honeypot fields (top-level or nested inside values)
  const hpCandidates = [body._hp, body.website_url, body.company_website, values._hp, values.website_url, values.company_website];
  if (hpCandidates.some((v) => typeof v === 'string' && v.trim().length > 0)) {
    return { allowed: false, status: 422, code: 'SPAM_HONEYPOT', reason: 'honeypot' };
  }

  // 2. Bot speed trap (when client provides render timestamp _ts)
  const renderedAt = Number(body._ts ?? values._ts);
  if (Number.isFinite(renderedAt) && renderedAt > 0) {
    const elapsed = now - renderedAt;
    if (elapsed >= 0 && elapsed < MIN_HUMAN_SUBMIT_MS) {
      return { allowed: false, status: 422, code: 'SPAM_TOO_FAST', reason: 'too_fast' };
    }
  }

  // 3. Disposable / throwaway email domain check
  const email = typeof values.email === 'string' ? values.email.trim().toLowerCase() : '';
  const domain = email.includes('@') ? email.split('@').pop() : '';
  if (domain && DISPOSABLE_DOMAINS.has(domain)) {
    return { allowed: false, status: 422, code: 'DISPOSABLE_EMAIL_BLOCKED', reason: 'disposable_email' };
  }

  // 4. Content signals (link stuffing, spam blasts, repeated character flood)
  const textCorpus = [values.name, values.organisation, values.message].filter((v) => typeof v === 'string').join(' ');
  const urls = textCorpus.match(URL_RE) || [];
  if (urls.length >= 2 || SHORTENER_RE.test(textCorpus)) {
    return { allowed: false, status: 422, code: 'SPAM_LINKS_DETECTED', reason: 'excess_links' };
  }
  if (SPAM_PHRASES_RE.test(textCorpus)) {
    return { allowed: false, status: 422, code: 'SPAM_CONTENT_DETECTED', reason: 'spam_keywords' };
  }
  if (CHAR_FLOOD_RE.test(textCorpus)) {
    return { allowed: false, status: 422, code: 'SPAM_CHAR_FLOOD', reason: 'char_flood' };
  }

  if (trackState && email) {
    // 5. Duplicate submission replay guard (newsletter has permanent DB-level deduplication returning 409 ALREADY_SUBSCRIBED)
    if (formKey !== 'newsletter') {
      pruneMap(duplicateFingerprints, DUPLICATE_WINDOW_MS, now);
      const fp = makeFingerprint(formKey, values);
      const prevSeen = duplicateFingerprints.get(fp);
      if (prevSeen && now - prevSeen < DUPLICATE_WINDOW_MS) {
        return { allowed: false, status: 429, code: 'SPAM_DUPLICATE_SUBMISSION', reason: 'duplicate_replay' };
      }
      duplicateFingerprints.set(fp, now);
    }

    // 6. Per-email flood window (protects across rotating IPs)
    pruneMap(emailHistory, EMAIL_WINDOW_MS, now);
    const history = (emailHistory.get(email) || []).filter((ts) => now - ts < EMAIL_WINDOW_MS);
    if (history.length >= EMAIL_MAX_IN_WINDOW) {
      return { allowed: false, status: 429, code: 'SPAM_EMAIL_RATE_LIMIT', reason: 'email_flood' };
    }

    history.push(now);
    emailHistory.set(email, history);
  }

  return { allowed: true };
}

export function spamShieldMiddleware(req, res, next) {
  stats.checked += 1;
  const verdict = evaluateSubmissionSpam({
    formKey: req.params?.formKey,
    body: req.body,
  });

  if (!verdict.allowed) {
    recordBlock(verdict.reason);
    const message =
      verdict.status === 429
        ? 'Too many similar submissions detected. Please wait a few minutes before trying again.'
        : 'Submission rejected by anti-spam protection. Please check your details and avoid promotional links.';
    return sendError(res, { status: verdict.status, code: verdict.code, message });
  }

  // Strip anti-spam trap/timing fields before controller persists values
  if (req.body && typeof req.body === 'object') {
    delete req.body._hp;
    delete req.body._ts;
    if (req.body.values && typeof req.body.values === 'object') {
      delete req.body.values._hp;
      delete req.body.values._ts;
    }
  }

  return next();
}

export function getSpamStats() {
  return {
    status: 'active',
    checked: stats.checked,
    blocked: stats.blocked,
    byReason: { ...stats.byReason },
  };
}

export function resetSpamState() {
  duplicateFingerprints.clear();
  emailHistory.clear();
  stats.checked = 0;
  stats.blocked = 0;
  stats.byReason = {};
}
