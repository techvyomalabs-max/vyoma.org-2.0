import PDFDocument from 'pdfkit';
import { csvRow } from '../../utils/csv.js';
import { pdfSafe } from '../analytics/analyticsExport.js';

// CSV and PDF renderings of a financial report (financeReports.service.js).
// Both are built from the same table model as each other and from the same
// report body the screen shows, so the figures are identical everywhere.
// Aggregate figures only: the report body holds no donor data to render.
// Every monetary row carries its own currency; no row adds currencies.

export const REPORT_FORMATS = Object.freeze({
  csv: { contentType: 'text/csv; charset=utf-8', extension: 'csv' },
  pdf: { contentType: 'application/pdf', extension: 'pdf' },
});

const RECEIPT_LABELS = Object.freeze({ notRecorded: 'not recorded' });
const label = (key) => RECEIPT_LABELS[key] ?? key;

export function reportTables(report) {
  const meta = [
    ['Report', 'Financial summary'],
    ['Period', `${report.range.from} to ${report.range.to} (${report.range.days} days, India Standard Time, inclusive)`],
    ['Transactions basis', report.basis.transactions],
    ['Successful donations basis', report.basis.successful],
    ['Successful statuses', report.successfulStatuses.join(', ')],
    ['Generated', report.generatedAt],
  ];

  const tables = [
    {
      title: 'Successful donations by currency',
      header: ['Currency', 'Successful donations', 'Amount'],
      rows: report.successful.byCurrency.map((e) => [e.currency, e.donations, e.amount]),
    },
    {
      title: 'Payment status (transactions created in the period)',
      header: ['Status', 'Successful', 'Currency', 'Transactions', 'Amount'],
      rows: report.transactions.byStatus.flatMap((s) =>
        s.byCurrency.length ? s.byCurrency.map((e) => [s.status, s.successful, e.currency, e.count, e.amount]) : [[s.status, s.successful, null, 0, null]]
      ),
    },
    {
      title: 'Transactions by status',
      header: ['Status', 'Transactions'],
      rows: [...report.transactions.byStatus.map((s) => [s.status, s.count]), ['All statuses', report.transactions.count]],
    },
    {
      title: 'Successful donations by scheme',
      header: ['Scheme', 'Scheme name', 'Currency', 'Successful donations', 'Amount'],
      rows: report.schemes.flatMap((s) => s.byCurrency.map((e) => [s.schemeSlug ?? '(no scheme recorded)', s.schemeName, e.currency, e.donations, e.amount])),
    },
    {
      title: 'Receipt delivery (successful donations)',
      header: ['Measure', 'State', 'Donations'],
      rows: [
        ['Successful donations', 'all', report.receipts.ofSuccessfulDonations],
        ['Receipt number issued', 'yes', report.receipts.issued],
        ...Object.entries(report.receipts.status).map(([k, v]) => ['Receipt', label(k), v]),
        ...Object.entries(report.receipts.emailDelivery).map(([k, v]) => ['Email delivery', label(k), v]),
        ...Object.entries(report.receipts.whatsappDelivery).map(([k, v]) => ['WhatsApp delivery', label(k), v]),
      ],
    },
  ];

  const notes = [...report.excluded];
  for (const [part, cut] of Object.entries(report.truncated || {})) {
    if (cut) notes.push(`The ${part} table reached its size limit and is incomplete; choose a shorter period.`);
  }
  return { meta, tables, notes };
}

export function renderReportCsv(report) {
  const { meta, tables, notes } = reportTables(report);
  let out = '﻿'; // byte-order mark, so spreadsheet software reads UTF-8
  for (const m of meta) out += csvRow(m);
  for (const t of tables) {
    out += '\r\n';
    out += csvRow([t.title]);
    out += csvRow(t.header);
    for (const r of t.rows) out += csvRow(r);
  }
  out += '\r\n';
  for (const n of notes) out += csvRow([n]);
  return Buffer.from(out, 'utf8');
}

function display(value) {
  if (value === null || value === undefined || value === '') return '-';
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (typeof value === 'number') return value.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  return pdfSafe(value);
}

// Built-in Helvetica (as for receipts and analytics exports): characters it
// cannot show are simplified or printed as '?'; the CSV keeps the original.
export function renderReportPdf(report) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: pdfSafe(`Financial summary ${report.range.from} to ${report.range.to}`), Producer: 'Vyoma admin reports' } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    const left = doc.page.margins.left;
    const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const ensure = (h) => {
      if (doc.y + h > doc.page.height - doc.page.margins.bottom) doc.addPage();
    };
    const { meta, tables, notes } = reportTables(report);

    doc.font('Helvetica-Bold').fontSize(16).fillColor('#0b3d6e').text('Financial summary', left, 40, { width });
    doc.moveDown(0.4).font('Helvetica').fontSize(9).fillColor('#333333');
    for (const [k, v] of meta) doc.text(`${pdfSafe(k)}: ${pdfSafe(v)}`, { width });

    for (const t of tables) {
      ensure(50);
      doc.moveDown(0.8).font('Helvetica-Bold').fontSize(11).fillColor('#0b3d6e').text(pdfSafe(t.title), left, doc.y, { width });
      doc.moveDown(0.3).fillColor('#222222');
      const colW = width / t.header.length;
      const rowH = 13;
      const drawRow = (cells, bold) => {
        ensure(rowH);
        const y = doc.y;
        doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8);
        cells.forEach((c, i) => doc.text(display(c), left + i * colW, y, { width: colW - 4, height: rowH, lineBreak: false, ellipsis: true }));
        doc.y = y + rowH;
      };
      drawRow(t.header, true);
      if (!t.rows.length) drawRow(['None in this period'], false);
      for (const r of t.rows) drawRow(r, false);
      doc.x = left;
    }

    ensure(40);
    doc.moveDown(0.8).font('Helvetica-Bold').fontSize(10).fillColor('#0b3d6e').text('Notes', left, doc.y, { width });
    doc.font('Helvetica').fontSize(8).fillColor('#333333');
    for (const n of notes) {
      ensure(14);
      doc.text(pdfSafe(n), left, doc.y, { width });
    }
    doc.end();
  });
}
