import PDFDocument from 'pdfkit';
import { env } from '../../config/env.js';

// Donation receipt PDF, attached to the email and sent as the WhatsApp
// document. Organisation lines come from ORG_* env vars and are simply left
// off when unset — the receipt never prints a placeholder PAN/80G number.

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
  'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function belowHundred(n) {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
}

function belowThousand(n) {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return [h ? `${ONES[h]} Hundred` : '', r ? belowHundred(r) : ''].filter(Boolean).join(' ');
}

// Indian numbering: crore / lakh / thousand.
export function integerToIndianWords(num) {
  let n = Math.floor(Math.abs(num));
  if (n === 0) return 'Zero';
  const parts = [];
  const crore = Math.floor(n / 1e7);
  n %= 1e7;
  const lakh = Math.floor(n / 1e5);
  n %= 1e5;
  const thousand = Math.floor(n / 1e3);
  n %= 1e3;
  if (crore) parts.push(`${integerToIndianWords(crore)} Crore`);
  if (lakh) parts.push(`${belowHundred(lakh)} Lakh`);
  if (thousand) parts.push(`${belowHundred(thousand)} Thousand`);
  if (n) parts.push(belowThousand(n));
  return parts.join(' ');
}

export function amountInWords(amount, currency = 'INR') {
  const whole = Math.floor(amount);
  const fraction = Math.round((amount - whole) * 100);
  if (currency === 'INR') {
    return `Rupees ${integerToIndianWords(whole)}${fraction ? ` and ${integerToIndianWords(fraction)} Paise` : ''} Only`;
  }
  return `${currency} ${integerToIndianWords(whole)}${fraction ? ` and ${fraction}/100` : ''} Only`;
}

export function formatAmount(amount, currency = 'INR') {
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency, minimumFractionDigits: 2 }).format(amount);
  } catch {
    return `${currency} ${Number(amount).toFixed(2)}`;
  }
}

export function formatDateIST(date) {
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}

// PDFKit's built-in Helvetica has no ₹ glyph, so amounts in the PDF use "Rs.".
function pdfAmount(amount, currency) {
  return currency === 'INR' ? `Rs. ${Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : formatAmount(amount, currency);
}

// Receipt template version: bump whenever the printed layout or wording of
// renderReceiptPdf() changes, so every stored receipt records which
// template produced it.
export const RECEIPT_TEMPLATE_VERSION = 'donation-receipt-v1';

// Everything printed on a receipt, captured once at issuance (FIN-001):
// organisation details, scheme/purpose label, donor details, amount,
// currency, payment date, transaction id, 80G eligibility and the template
// version. Later changes to settings, CMS content, scheme names or the
// donation record never alter an issued receipt.
export function buildReceiptSnapshot(donation, { purpose, org = env.org, issuedAt = new Date() } = {}) {
  const currency = donation.currency || 'INR';
  const pick = (value) => (typeof value === 'string' && value.trim() ? value : null);
  return {
    templateVersion: RECEIPT_TEMPLATE_VERSION,
    receiptNo: donation.receipt?.receiptNo || null,
    issuedAt: new Date(issuedAt).toISOString(),
    paidAt: new Date(donation.paidAt || donation.updatedAt || issuedAt).toISOString(),
    org: {
      name: org.name,
      address: pick(org.address),
      pan: pick(org.pan),
      email: pick(org.email),
      website: pick(org.website),
      reg80G: pick(org.reg80G),
      reg80GDate: pick(org.reg80GDate),
      signatory: pick(org.signatory),
    },
    donor: {
      name: pick(donation.donor?.name),
      address: pick(donation.donor?.address),
      pan: pick(donation.donor?.pan),
      email: pick(donation.donor?.email),
      phone: pick(donation.donor?.phone),
    },
    amount: donation.amount,
    currency,
    fcra: Boolean(donation.fcra),
    is80GEligible: currency === 'INR' && !donation.fcra,
    purpose: purpose || 'Donation',
    paymentMode: 'Online (Razorpay)',
    transactionId: donation.razorpayPaymentId || null,
  };
}

// Renders a receipt PDF from a snapshot ONLY -- never from current settings,
// CMS content or the donation record -- so the printed information is always
// exactly what was captured at issuance.
export function renderReceiptPdf(snapshot) {
  const { org, donor } = snapshot;
  const currency = snapshot.currency;
  const is80GEligible = snapshot.is80GEligible;
  const paidAt = new Date(snapshot.paidAt);
  const donation = { donor, amount: snapshot.amount, receipt: { receiptNo: snapshot.receiptNo }, razorpayPaymentId: snapshot.transactionId };
  const purpose = snapshot.purpose;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 50,
      info: { Title: `Donation Receipt ${snapshot.receiptNo || ''}`, CreationDate: new Date(snapshot.issuedAt) },
    });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const blue = '#1F3A68';
    const left = 50;
    const width = doc.page.width - 100;

    // Header
    doc.fillColor(blue).font('Helvetica-Bold').fontSize(18).text(org.name, left, 50, { width, align: 'center' });
    doc.font('Helvetica').fontSize(9).fillColor('#333333');
    const headerLines = [
      org.address,
      [org.pan && `PAN: ${org.pan}`, org.email, org.website].filter(Boolean).join('   |   '),
      org.reg80G && `80G Registration No.: ${org.reg80G}${org.reg80GDate ? ` (dated ${org.reg80GDate})` : ''}`,
    ].filter(Boolean);
    headerLines.forEach((line) => doc.text(line, { width, align: 'center' }));

    doc.moveDown(0.8);
    doc.moveTo(left, doc.y).lineTo(left + width, doc.y).strokeColor(blue).lineWidth(1.5).stroke();
    doc.moveDown(0.8);

    doc.fillColor(blue).font('Helvetica-Bold').fontSize(14).text('DONATION RECEIPT', { width, align: 'center' });
    doc.moveDown(1);

    // Receipt details table
    const rows = [
      ['Receipt No.', donation.receipt?.receiptNo || '-'],
      ['Date', formatDateIST(paidAt)],
      ['Received from', donation.donor?.name || '-'],
      donation.donor?.address && ['Address', donation.donor.address],
      donation.donor?.pan && ['Donor PAN', donation.donor.pan.toUpperCase()],
      donation.donor?.email && ['Email', donation.donor.email],
      donation.donor?.phone && ['Phone', `+${donation.donor.phone}`],
      ['Amount', pdfAmount(donation.amount, currency)],
      ['Amount in words', amountInWords(donation.amount, currency)],
      ['Purpose', purpose || 'Donation'],
      ['Mode of payment', snapshot.paymentMode],
      donation.razorpayPaymentId && ['Transaction ID', donation.razorpayPaymentId],
    ].filter(Boolean);

    const labelW = 140;
    doc.fontSize(10.5);
    for (const [label, value] of rows) {
      const y = doc.y;
      doc.font('Helvetica-Bold').fillColor('#333333').text(label, left, y, { width: labelW });
      doc.font('Helvetica').fillColor('#000000').text(String(value), left + labelW, y, { width: width - labelW });
      doc.moveDown(0.45);
    }

    doc.moveDown(1);
    doc.font('Helvetica').fontSize(10).fillColor('#333333');
    if (is80GEligible && org.reg80G) {
      doc.text(
        `This donation is eligible for deduction under Section 80G of the Income-tax Act, 1961, subject to the conditions specified therein. ` +
          `The certificate of donation (Form 10BE) will be issued after the statement of donations (Form 10BD) is filed${donation.donor?.pan ? '' : '; please share your PAN with us so your donation can be reported'}.`,
        left,
        doc.y,
        { width, align: 'justify' }
      );
      doc.moveDown(0.6);
    }
    doc.text(`We gratefully acknowledge your generous contribution towards the work of ${org.name}.`, { width });

    doc.moveDown(3);
    doc.font('Helvetica-Bold').text(`For ${org.name}`, left, doc.y, { width, align: 'right' });
    if (org.signatory) doc.font('Helvetica').text(org.signatory, { width, align: 'right' });
    doc.font('Helvetica').text('Authorised Signatory', { width, align: 'right' });

    doc.moveDown(3);
    doc.fontSize(8.5).fillColor('#777777').text('This is a computer-generated receipt and does not require a physical signature.', left, doc.y, { width, align: 'center' });

    doc.end();
  });
}

/**
 * Existing entry point, unchanged in behaviour: renders a receipt for a
 * donation using the CURRENT organisation details. Issued receipts are
 * never rendered this way after issuance (see receiptArtifact.service.js).
 * @param {object} donation  lean or hydrated Donation document (needs receipt.receiptNo)
 * @param {object} [opts]    { purpose } — human label for what the donation was for
 * @returns {Promise<Buffer>}
 */
export function buildReceiptPdf(donation, { purpose } = {}) {
  return renderReceiptPdf(buildReceiptSnapshot(donation, { purpose }));
}
