import nodemailer from 'nodemailer';
import { env, isSmtpConfigured } from '../config/env.js';
import { sendViaGmailApi } from './gmailApiMailer.js';

// SMTP provider is still an open decision (Week 3 Decision D5, not yet
// resolved) — this file only changes what happens once SMTP_* env vars are
// actually set; with none set, behavior is unchanged from the original stub
// (log only, never throws, same return shape).
//
// Log privacy: SMTP log lines carry only fixed fields (provider, action,
// reason and, on failure, a safe error classification). A recipient
// address, subject, message body, attachment, report content, credential or
// provider error text never appears in a log line. Provider error messages
// are deliberately not logged: SMTP server responses can echo addresses,
// message content or authentication details.
let transporter = null;

const SAFE_ERROR_CODE = /^[A-Z_]{2,40}$/;

// Only a symbolic error code (e.g. ECONNREFUSED, EAUTH, ETIMEDOUT) and a
// numeric SMTP response code survive; anything else is dropped.
function safeErrorClassification(err) {
  const parts = [];
  const code = err && typeof err.code === 'string' ? err.code : null;
  if (code && SAFE_ERROR_CODE.test(code)) parts.push(`code=${code}`);
  const responseCode = err ? err.responseCode : undefined;
  if (Number.isInteger(responseCode) && responseCode >= 100 && responseCode <= 999) parts.push(`status=${responseCode}`);
  return parts;
}

// `summary` is always one of this module's own fixed strings.
function formatSmtpLogLine(summary, action, reason, extra = []) {
  return [`[mailer] ${summary}`, 'provider=smtp', `action=${action}`, `reason=${reason}`, ...extra].join(' ');
}

function getTransporter() {
  if (!isSmtpConfigured()) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.port === 465,
      auth: { user: env.smtp.user, pass: env.smtp.pass },
    });
  }
  return transporter;
}

async function sendViaSmtp({ to, subject, html, text, replyTo, attachments }) {
  if (!isSmtpConfigured()) {
    console.log(formatSmtpLogLine('SMTP not configured — email not sent.', 'send', 'smtp_not_configured'));
    return { sent: false, reason: 'smtp_not_configured' };
  }

  try {
    const info = await getTransporter().sendMail({ from: env.smtp.from, to, subject, html, text, replyTo, attachments });
    return { sent: true, messageId: info.messageId };
  } catch (err) {
    // Never log err.message or the transporter config: provider error text
    // can contain addresses, message content or authentication details.
    console.error(formatSmtpLogLine('send failed.', 'send', 'send_failed', safeErrorClassification(err)));
    return { sent: false, reason: 'send_failed' };
  }
}

// STEP 6 — single dispatch point for MAIL_PROVIDER. Absent/unset preserves
// today's SMTP-only behavior exactly (requirement: backward compatibility).
// An unrecognized value fails closed with its own distinct reason code
// rather than silently falling back to either transport — a typo'd
// MAIL_PROVIDER must never look like a successful, silently-degraded send.
function resolveMailProvider() {
  const raw = env.mailProvider;
  if (!raw) return 'smtp';
  if (raw === 'smtp' || raw === 'gmail-api') return raw;
  return 'invalid';
}

export async function sendMail({ to, subject, html, text, replyTo, attachments }) {
  const provider = resolveMailProvider();
  if (provider === 'invalid') {
    console.error(`[mailer] MAIL_PROVIDER="${env.mailProvider}" is not recognized (expected "smtp" or "gmail-api") — email NOT sent.`);
    return { sent: false, reason: 'mail_provider_invalid' };
  }
  if (provider === 'gmail-api') {
    return sendViaGmailApi({ to, subject, html, text, replyTo, attachments });
  }
  return sendViaSmtp({ to, subject, html, text, replyTo, attachments });
}
