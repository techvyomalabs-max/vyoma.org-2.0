import { env as serverEnv, isSmtpConfigured } from '../../config/env.js';
import { sendMail as mailerSendMail } from '../../services/mailer.js';
import { isGmailApiConfigured } from '../../services/gmailApiMailer.js';
import { scheduledReportsEnabled, startAnalyticsReportScheduler } from './analyticsSchedules.js';
import { defaultAnalyticsDeps } from './analytics.routes.js';

// Scheduled analytics report delivery through the existing mailer
// (services/mailer.js: SMTP or the Gmail API, chosen by MAIL_PROVIDER).
//
// Safety:
//   - Nothing is sent unless ANALYTICS_SCHEDULED_REPORTS is exactly 'enabled'
//     (checked by the scheduler AND again here, at every delivery).
//   - Mail configuration is checked before the mailer is called, so an
//     unconfigured server fails the run with a safe error code instead of
//     reaching the mailer's "log instead of sending" path.
//   - One message per recipient, so administrators never see each other's
//     addresses.
//   - Never throws anything but an error carrying a fixed code (recorded on
//     the run); never logs addresses, subjects, report contents, credentials
//     or provider error text, only counts and codes.

// 'configured' | 'not-configured' | 'provider-invalid'. Reads only whether
// settings are present, never their values.
export function mailDeliveryState({ mailProvider = serverEnv.mailProvider, smtpConfigured = isSmtpConfigured, gmailApiConfigured = isGmailApiConfigured } = {}) {
  if (mailProvider && mailProvider !== 'smtp' && mailProvider !== 'gmail-api') return 'provider-invalid';
  const configured = mailProvider === 'gmail-api' ? gmailApiConfigured() : smtpConfigured();
  return configured ? 'configured' : 'not-configured';
}

const deliveryError = (code, deliveredCount = 0) => Object.assign(new Error('Scheduled report delivery failed'), { code, deliveredCount });

export function createReportMailDelivery({ sendMail = mailerSendMail, mailState = () => mailDeliveryState(), env = process.env, logger = console } = {}) {
  return async function deliver({ to, subject, text, attachments } = {}) {
    if (!scheduledReportsEnabled(env)) throw deliveryError('SCHEDULED_DELIVERY_DISABLED');
    const state = mailState();
    if (state !== 'configured') throw deliveryError(state === 'provider-invalid' ? 'MAIL_PROVIDER_INVALID' : 'MAIL_NOT_CONFIGURED');
    const recipients = [...new Set((Array.isArray(to) ? to : [to]).filter((a) => typeof a === 'string' && a.includes('@')))];
    if (!recipients.length) throw deliveryError('NO_AUTHORISED_RECIPIENTS');

    let delivered = 0;
    let failed = 0;
    for (const address of recipients) {
      let result;
      try {
        // eslint-disable-next-line no-await-in-loop
        result = await sendMail({ to: address, subject, text, attachments: (attachments || []).map((a) => ({ ...a })) });
      } catch {
        result = null;
      }
      if (result?.sent === true) delivered += 1;
      else failed += 1;
    }
    logger.log(`[analytics] scheduled report delivery: delivered=${delivered} failed=${failed}`);
    if (failed) throw deliveryError(delivered ? 'PARTIAL_DELIVERY' : 'MAIL_SEND_FAILED', delivered);
    return { delivered };
  };
}

// Server lifecycle entry point. Returns a handle whose stop() is awaited
// during graceful shutdown. Disabled (the default) starts nothing at all.
export function startScheduledAnalyticsReports({
  env = process.env,
  logger = console,
  deliver,
  deps,
  mailState = () => mailDeliveryState(),
  intervalMs,
} = {}) {
  if (!scheduledReportsEnabled(env)) {
    const configured = typeof env.ANALYTICS_SCHEDULED_REPORTS === 'string' && env.ANALYTICS_SCHEDULED_REPORTS !== '';
    logger.log(`[server] scheduled analytics report delivery: disabled${configured ? ' (unrecognised value)' : ' (default)'}`);
    return { enabled: false, stop: async () => {} };
  }
  const state = mailState();
  logger.log(`[server] scheduled analytics report delivery: enabled (mail ${state})`);
  if (state !== 'configured') logger.error('[server] scheduled analytics reports are enabled but mail is not configured; runs will fail until it is.');
  return startAnalyticsReportScheduler({
    deps: deps || (() => defaultAnalyticsDeps({ env })),
    deliver: deliver || createReportMailDelivery({ env, logger, mailState }),
    env,
    logger,
    ...(intervalMs ? { intervalMs } : {}),
  });
}
