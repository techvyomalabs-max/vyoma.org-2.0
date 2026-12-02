import { escapeHtml } from '../../utils/htmlEscape.js';

// Shared branded email shell (MAIL-01/02) -- used by every outbound email
// this app sends (form notifications, password reset, donation receipts),
// so there is exactly one place that defines "what a Vyoma email looks
// like," not one copy per caller. Table-based layout + inline CSS only, no
// external stylesheet/font/script/image -- the one layout technique that
// renders consistently across Gmail (web + mobile) and Outlook (desktop,
// which strips <style> blocks and most modern CSS but always respects
// inline styles on <table>/<td>).
//
// Brand colors (Frontend/app/globals.css) -- kept as literal hex here
// because email clients do not support CSS custom properties.
export const BRAND = Object.freeze({
  blue: '#0f62b3',
  blueDeep: '#0b4d8f',
  amberGold: '#c9922a',
  skyMist: '#e6eef5',
  charcoal: '#2c2c2a',
  white: '#ffffff',
  mutedBorder: '#d7e0ea',
});

const FONT_STACK = "Arial, Helvetica, 'Segoe UI', sans-serif";

export function formatIstDateTime(date = new Date()) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date) + ' IST';
}

// Escapes, then turns embedded newlines (textarea content) into <br> --
// escapeHtml runs FIRST so a literal "<br>" typed by a submitter can never
// survive as real markup; only newlines THIS function inserts become <br>.
function renderMultilineHtml(value) {
  return escapeHtml(value).replace(/\r\n|\r|\n/g, '<br>');
}

// `fields`: an ordered array of { label, value, multiline? }. A field whose
// value is empty/null/undefined is skipped entirely (MAIL-02 "handle
// optional fields gracefully") rather than rendered as a blank row.
export function renderFieldRowsHtml(fields) {
  return fields
    .filter((f) => f.value !== undefined && f.value !== null && String(f.value).trim() !== '')
    .map(
      (f) => `
        <tr>
          <td style="padding:10px 14px;background:${BRAND.skyMist};font-family:${FONT_STACK};font-size:13px;font-weight:bold;color:${BRAND.blue};border:1px solid ${BRAND.mutedBorder};vertical-align:top;white-space:nowrap;">${escapeHtml(f.label)}</td>
          <td style="padding:10px 14px;font-family:${FONT_STACK};font-size:14px;color:${BRAND.charcoal};border:1px solid ${BRAND.mutedBorder};">${f.multiline ? renderMultilineHtml(String(f.value)) : escapeHtml(String(f.value))}</td>
        </tr>`
    )
    .join('');
}

export function renderFieldRowsText(fields) {
  return fields
    .filter((f) => f.value !== undefined && f.value !== null && String(f.value).trim() !== '')
    .map((f) => `${f.label}: ${String(f.value)}`)
    .join('\n');
}

// `bodyHtml` is pre-built (e.g. by renderFieldRowsHtml wrapped in a table,
// or simple escaped paragraphs) -- this function only supplies the
// surrounding branded shell, never touches user content itself.
export function renderEmailHtml({ heading, intro, bodyHtml, closing, footerNote }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(heading)}</title>
</head>
<body style="margin:0;padding:0;background:${BRAND.skyMist};">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.skyMist};padding:24px 0;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:${BRAND.white};border-radius:8px;overflow:hidden;">
          <tr>
            <td style="background:${BRAND.blue};padding:20px 28px;">
              <span style="font-family:${FONT_STACK};font-size:18px;font-weight:bold;color:${BRAND.white};">Vyoma Linguistic Labs Foundation</span>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <h1 style="margin:0 0 14px 0;font-family:${FONT_STACK};font-size:20px;font-weight:bold;color:${BRAND.blue};">${escapeHtml(heading)}</h1>
              <p style="margin:0 0 20px 0;font-family:${FONT_STACK};font-size:15px;line-height:1.5;color:${BRAND.charcoal};">${escapeHtml(intro)}</p>
              ${bodyHtml}
              <p style="margin:22px 0 0 0;font-family:${FONT_STACK};font-size:15px;line-height:1.5;color:${BRAND.charcoal};">${escapeHtml(closing)}</p>
            </td>
          </tr>
          <tr>
            <td style="background:${BRAND.skyMist};padding:16px 28px;border-top:1px solid ${BRAND.mutedBorder};">
              <p style="margin:0;font-family:${FONT_STACK};font-size:12px;color:${BRAND.charcoal};opacity:0.75;">${escapeHtml(footerNote || 'Vyoma Linguistic Labs Foundation — vyoma.org')}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderEmailText({ heading, intro, bodyText, closing, footerNote }) {
  return [heading, '', intro, '', bodyText, '', closing, '', '---', footerNote || 'Vyoma Linguistic Labs Foundation — vyoma.org'].join('\n');
}
