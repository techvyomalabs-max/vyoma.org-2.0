import { env, isWhatsAppConfigured } from '../config/env.js';

// WhatsApp Cloud API (Meta Graph API) — same approach as DSG's
// backend/utils/whatsapp.js: upload the PDF as media, then send an approved
// template whose Document header carries it. Business-initiated messages
// outside the 24-hour window must be templates, so there is no free-text
// fallback. Like mailer.js, this never throws: failures come back as
// `{ sent: false, reason }` and never include the access token.

const maskPhone = (p) => (p ? `${'*'.repeat(Math.max(0, p.length - 4))}${p.slice(-4)}` : '');

// Digits only, with country code; a bare 10-digit number gets the default code.
export function normalizeWhatsAppNumber(phone, defaultCountry = env.whatsapp.defaultCountryCode) {
  if (!phone) return '';
  let digits = String(phone).replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10) digits = `${defaultCountry}${digits}`;
  return digits.length >= 11 && digits.length <= 15 ? digits : '';
}

const graphUrl = (path) =>
  `https://graph.facebook.com/${env.whatsapp.graphVersion}/${env.whatsapp.phoneNumberId}/${path}`;

// Meta rejects empty or multi-line template parameters.
const textParam = (value) => ({ type: 'text', text: String(value ?? '').replace(/\s+/g, ' ').trim() || '-' });

async function graphPost(path, body, isJson) {
  const res = await fetch(graphUrl(path), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.whatsapp.accessToken}`,
      ...(isJson ? { 'Content-Type': 'application/json' } : {}),
    },
    body: isJson ? JSON.stringify(body) : body,
    signal: AbortSignal.timeout(20000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || `HTTP ${res.status}`;
    const code = data?.error?.code ? ` (code ${data.error.code})` : '';
    throw new Error(`${msg}${code}`);
  }
  return data;
}

async function uploadPdf(buffer, filename) {
  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', 'application/pdf');
  form.append('file', new Blob([buffer], { type: 'application/pdf' }), filename);
  const data = await graphPost('media', form, false);
  return data.id;
}

/**
 * Send the donation receipt template with the PDF as its Document header.
 * Template body params, in order: {{1}} donor name, {{2}} amount, {{3}} receipt no.
 */
export async function sendDonationReceiptWhatsApp({ to, donorName, amountText, receiptNo, pdfBuffer, filename }) {
  if (!isWhatsAppConfigured()) {
    console.log(`[whatsapp] not configured — skipping donation receipt to +${maskPhone(to)}`);
    return { sent: false, reason: 'whatsapp_not_configured' };
  }
  if (!to) return { sent: false, reason: 'no_valid_phone' };

  try {
    const mediaId = await uploadPdf(pdfBuffer, filename);
    const data = await graphPost(
      'messages',
      {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'template',
        template: {
          name: env.whatsapp.templateName,
          language: { code: env.whatsapp.templateLanguage },
          components: [
            { type: 'header', parameters: [{ type: 'document', document: { id: mediaId, filename } }] },
            { type: 'body', parameters: [textParam(donorName), textParam(amountText), textParam(receiptNo)] },
          ],
        },
      },
      true
    );
    const messageId = data?.messages?.[0]?.id || null;
    console.log(`[whatsapp] donation receipt ${receiptNo} sent to +${maskPhone(to)}`);
    return { sent: true, messageId };
  } catch (err) {
    console.error(`[whatsapp] donation receipt ${receiptNo} to +${maskPhone(to)} failed — ${err.message}`);
    return { sent: false, reason: String(err.message).slice(0, 300) };
  }
}
