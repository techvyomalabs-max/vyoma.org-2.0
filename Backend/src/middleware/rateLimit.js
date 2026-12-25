import rateLimit from 'express-rate-limit';
import { sendError } from '../utils/apiResponse.js';

// LLD Section 16: rate limiting on form and donation endpoints.
//
// `keyGenerator` is optional and defaults to express-rate-limit's own
// built-in behavior (keyed by req.ip) when omitted -- every existing caller
// of this factory passes no keyGenerator, so their behavior is completely
// unchanged. It exists for endpoints that sit behind authentication (e.g.
// media uploads), where keying by authenticated user id is more appropriate
// than by IP (see media.admin.routes.js's mediaUploadLimiter).
export function makeRateLimiter({ windowMs = 15 * 60 * 1000, max = 20, keyGenerator } = {}) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    ...(keyGenerator ? { keyGenerator } : {}),
    handler: (req, res) =>
      sendError(res, { status: 429, code: 'RATE_LIMITED', message: 'Too many requests. Please try again later.' }),
  });
}

// Same limiter as makeRateLimiter (same options, headers and error code and
// message), for callers that also tell the client when to try again: a 429
// carries a Retry-After header of at least 1 second (whole seconds until the
// caller's window resets) and the same value in the error body as
// fieldErrors.retryAfterSeconds. Opt-in only; used by the analytics routes.
// makeRateLimiter above, and every limiter built with it, is unchanged.
export function makeRetryAfterRateLimiter({ windowMs = 15 * 60 * 1000, max = 20, keyGenerator } = {}) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    ...(keyGenerator ? { keyGenerator } : {}),
    handler: (req, res) => {
      const retryAfterSeconds = retryAfterSecondsFor(req.rateLimit, windowMs);
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return sendError(res, {
        status: 429,
        code: 'RATE_LIMITED',
        message: 'Too many requests. Please try again later.',
        fieldErrors: { retryAfterSeconds },
      });
    },
  });
}

// Whole seconds until the window resets, never less than 1. Falls back to
// the full window when the store does not report a reset time.
export function retryAfterSecondsFor(info, windowMs, now = Date.now()) {
  const resetTime = info?.resetTime;
  const remainingMs = resetTime instanceof Date && Number.isFinite(resetTime.getTime()) ? resetTime.getTime() - now : windowMs;
  return Math.max(1, Math.ceil(remainingMs / 1000));
}
