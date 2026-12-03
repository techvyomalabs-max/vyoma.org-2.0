import nodemailer from 'nodemailer';
import { env, isSmtpConfigured } from '../config/env.js';
import { sendViaGmailApi } from './gmailApiMailer.js';

// SMTP provider is still an open decision (Week 3 Decision D5, not yet
// resolved) — this file only changes what happens once SMTP_* env vars are
// actually set; with none set, behavior is unchanged from the original stub
// (log only, never throws, same return shape). No credentials are ever
// logged, only the recipient/subject, same as before.
let transporter = null;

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
    console.log(`[mailer] SMTP not configured — logging instead of sending. to=${to} subject="${subject}"`);
    return { sent: false, reason: 'smtp_not_configured' };
  }

  try {
    const info = await getTransporter().sendMail({ from: env.smtp.from, to, subject, html, text, replyTo, attachments });
    return { sent: true, messageId: info.messageId };
  } catch (err) {
    // Log only the error message, never the transporter config — the
    // message itself does not include the SMTP password.
    console.error(`[mailer] send failed: to=${to} subject="${subject}" — ${err.message}`);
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
