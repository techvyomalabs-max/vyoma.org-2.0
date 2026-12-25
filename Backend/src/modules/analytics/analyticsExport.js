import PDFDocument from 'pdfkit';
import { csvRow } from '../../utils/csv.js';
import { buildXlsx } from '../../utils/xlsxWriter.js';

// Analytics report exports (CSV, Excel, PDF). Every export is rendered from
// the same report body the dashboard shows (buildModuleReport), so filters
// and figures are identical; nothing is recomputed or invented here.
// Exports carry aggregate figures only.

export const EXPORT_FORMATS = Object.freeze({
  csv: { contentType: 'text/csv; charset=utf-8', extension: 'csv' },
  xlsx: { contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', extension: 'xlsx' },
  pdf: { contentType: 'application/pdf', extension: 'pdf' },
});

const UNIT = { percent: ' (%)', duration: ' (seconds)' };
const round = (v, dp) => Math.round(v * 10 ** dp) / 10 ** dp;

// A value in export units: percentages as 0-100, durations in seconds.
export function exportValue(value, format) {
  if (value === null || value === undefined || (typeof value === 'number' && !Number.isFinite(value))) return null;
  if (typeof value !== 'number') return String(value);
  switch (format) {
    case 'percent':
      return round(value * 100, 2);
    case 'duration':
      return Math.round(value);
    case 'decimal':
    case 'amount':
      return round(value, 2);
    default:
      return value;
  }
}

function filtersText(filters = {}) {
  const parts = Object.entries(filters).map(([k, v]) => `${k}: ${v}`);
  return parts.length ? parts.join('; ') : 'None';
}

// Report body -> { meta: [[label, value]], tables: [{ title, header, rows }], notes: [] }.
export function reportTables(body) {
  const comparing = Boolean(body.range?.previous);
  const tables = [];
  for (const s of body.sections || []) {
    if (s.type === 'cards') {
      tables.push({
        title: s.title,
        header: ['Metric', 'Value', ...(comparing ? ['Previous period', 'Change (%)'] : [])],
        rows: s.cards.map((c) => [`${c.label}${UNIT[c.format] || ''}`, exportValue(c.value, c.format), ...(comparing ? [exportValue(c.previous, c.format), exportValue(c.changePercent, 'decimal')] : [])]),
      });
    } else if (s.type === 'trend') {
      tables.push({
        title: s.title,
        header: ['Date', ...s.series.map((x) => `${x.label}${UNIT[x.format] || ''}`)],
        rows: s.points.map((p) => [p.date, ...s.series.map((x) => exportValue(p.values[x.key], x.format))]),
      });
    } else if (s.type === 'bars') {
      tables.push({ title: s.title, header: ['Item', 'Value'], rows: s.items.map((i) => [i.label, exportValue(i.value, 'number')]) });
    } else if (s.type === 'table') {
      const previousCols = comparing ? s.columns.filter((c) => s.rows.some((r) => r[`${c.key}__previous`] !== undefined)) : [];
      const hasChange = comparing && s.rows.some((r) => 'changePercent' in r);
      tables.push({
        title: s.title,
        header: [
          ...s.columns.map((c) => `${c.label}${UNIT[c.format] || ''}`),
          ...previousCols.map((c) => `${c.label} (previous period)${UNIT[c.format] || ''}`),
          ...(hasChange ? ['Change (%)'] : []),
        ],
        rows: s.rows.map((r) => [
          ...s.columns.map((c) => (c.format === 'text' ? (r[c.key] ?? '') : exportValue(r[c.key], c.format))),
          ...previousCols.map((c) => exportValue(r[`${c.key}__previous`], c.format)),
          ...(hasChange ? [exportValue(r.changePercent, 'decimal')] : []),
        ]),
      });
    } else if (s.type === 'funnel') {
      tables.push({
        title: s.title,
        header: ['Step', 'Users', 'Completion rate (%)', 'Abandonments', 'Abandonment rate (%)'],
        rows: s.steps.map((st) => [st.name, exportValue(st.activeUsers, 'number'), exportValue(st.completionRate, 'percent'), exportValue(st.abandonments, 'number'), exportValue(st.abandonmentRate, 'percent')]),
      });
    } else if (s.type === 'status') {
      tables.push({ title: s.title, header: ['Item', 'State', 'Detail'], rows: s.items.map((i) => [i.label, i.state, i.detail || '']) });
    } else if (s.type === 'links') {
      tables.push({ title: s.title, header: ['Report', 'Address'], rows: s.items.map((i) => [i.label, i.href]) });
    }
  }
  const meta = [
    ['Report', body.title],
    ['Period', body.range ? `${body.range.current.startDate} to ${body.range.current.endDate}` : 'Last 30 minutes'],
    ['Compared with', body.range?.previous ? `${body.range.previous.startDate} to ${body.range.previous.endDate}` : 'No comparison'],
    ['Filters', filtersText(body.filters)],
    ['Generated', body.generatedAt],
    ['Source', body.module === 'seo-search-console' ? 'Google Search Console (aggregate figures)' : 'Google Analytics 4 (aggregate figures); verified donation amounts from website records where shown'],
    ['Verification', body.verification?.message || ''],
  ];
  const notes = [
    ...(body.notices || []).map((n) => `Notice: ${n.message}`),
    ...(body.sections || []).filter((s) => typeof s.note === 'string' && s.note).map((s) => `${s.title}: ${s.note}`),
    ...(body.unavailable || []).map((u) => `Not available: ${u.feature}. ${u.reason}`),
  ];
  return { meta, tables, notes };
}

export function renderCsv(body) {
  const { meta, tables, notes } = reportTables(body);
  let out = '﻿';
  for (const m of meta) out += csvRow(m);
  for (const t of tables) {
    out += '\r\n';
    out += csvRow([t.title]);
    out += csvRow(t.header);
    for (const r of t.rows) out += csvRow(r);
  }
  if (notes.length) {
    out += '\r\n';
    for (const n of notes) out += csvRow([n]);
  }
  return Buffer.from(out, 'utf8');
}

export function renderXlsx(body) {
  const { meta, tables, notes } = reportTables(body);
  return buildXlsx([
    { name: 'Summary', rows: [['Item', 'Value'], ...meta, [], ...notes.map((n) => [n])], headerRows: 1 },
    ...tables.map((t) => ({ name: t.title, rows: [t.header, ...t.rows], headerRows: 1 })),
  ]);
}

// --- PDF -------------------------------------------------------------------------------------
//
// Built-in PDF fonts (Helvetica, as for receipts) cover Western European
// characters only: diacritics are reduced to the base letter and other
// characters print as '?'. CSV and Excel keep the original text.
export function pdfSafe(text) {
  return String(text ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^ -~ -ÿ]/g, '?');
}

function display(value) {
  if (value === null || value === undefined || value === '') return '-';
  if (typeof value === 'number') return value.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  return pdfSafe(value);
}

const COLOURS = ['#0b5cad', '#d97706', '#15803d', '#9333ea', '#be123c', '#0e7490'];
const MAX_PDF_ROWS = 25;
const MAX_PDF_COLUMNS = 6;

export function renderPdf(body) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: pdfSafe(`${body.title} - website analytics`), Producer: 'Vyoma admin analytics' } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    const left = doc.page.margins.left;
    const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const bottom = () => doc.page.height - doc.page.margins.bottom;
    const ensure = (h) => {
      if (doc.y + h > bottom()) doc.addPage();
    };
    const { meta, tables, notes } = reportTables(body);

    doc.font('Helvetica-Bold').fontSize(16).fillColor('#0b3d6e').text(pdfSafe(`${body.title}: website analytics report`), left, 40, { width });
    doc.moveDown(0.4).font('Helvetica').fontSize(9).fillColor('#333333');
    for (const [k, v] of meta) doc.text(`${pdfSafe(k)}: ${pdfSafe(v)}`, { width });

    for (const s of body.sections || []) {
      ensure(60);
      doc.moveDown(0.8).font('Helvetica-Bold').fontSize(11).fillColor('#0b3d6e').text(pdfSafe(s.title), left, doc.y, { width });
      doc.moveDown(0.3).font('Helvetica').fontSize(8.5).fillColor('#222222');
      if (s.type === 'trend') drawTrend(doc, s, left, width, ensure);
      else if (s.type === 'bars' || s.type === 'funnel') drawBars(doc, s, left, width, ensure);
      if (s.type !== 'bars') {
        const t = tables.find((x) => x.title === s.title);
        if (t && s.type !== 'trend') drawTable(doc, t, left, width, ensure);
      }
    }
    if (notes.length) {
      ensure(40);
      doc.moveDown(0.8).font('Helvetica-Bold').fontSize(10).fillColor('#0b3d6e').text('Notes', left, doc.y, { width });
      doc.font('Helvetica').fontSize(8).fillColor('#333333');
      for (const n of notes) {
        ensure(14);
        doc.text(pdfSafe(n), left, doc.y, { width });
      }
    }
    ensure(30);
    doc.moveDown(0.8).font('Helvetica').fontSize(7.5).fillColor('#666666')
      .text('Aggregate figures only. Characters the built-in PDF font cannot show are simplified or shown as "?"; CSV and Excel exports keep the original text.', left, doc.y, { width });
    doc.end();
  });
}

function drawTable(doc, t, left, width, ensure) {
  const cols = t.header.slice(0, MAX_PDF_COLUMNS);
  const colW = width / cols.length;
  const rowH = 13;
  const drawRow = (cells, bold) => {
    ensure(rowH);
    const y = doc.y;
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8);
    cells.forEach((c, i) => doc.text(display(c), left + i * colW, y, { width: colW - 4, height: rowH, lineBreak: false, ellipsis: true }));
    doc.y = y + rowH;
  };
  drawRow(cols, true);
  for (const r of t.rows.slice(0, MAX_PDF_ROWS)) drawRow(r.slice(0, MAX_PDF_COLUMNS), false);
  doc.x = left;
  if (t.rows.length > MAX_PDF_ROWS || t.header.length > MAX_PDF_COLUMNS) {
    doc.font('Helvetica-Oblique').fontSize(7.5).fillColor('#666666').text(`Showing ${Math.min(MAX_PDF_ROWS, t.rows.length)} of ${t.rows.length} rows and ${cols.length} of ${t.header.length} columns; the CSV and Excel exports contain all.`, left, doc.y, { width });
    doc.fillColor('#222222');
  }
}

function drawTrend(doc, s, left, width, ensure) {
  const h = 110;
  ensure(h + 30);
  const top = doc.y;
  const values = s.points.flatMap((p) => s.series.map((x) => p.values[x.key])).filter((v) => typeof v === 'number');
  const max = Math.max(...values, 0);
  doc.save().lineWidth(0.5).strokeColor('#999999').moveTo(left, top + h).lineTo(left + width, top + h).stroke().restore();
  const step = s.points.length > 1 ? width / (s.points.length - 1) : 0;
  s.series.forEach((x, i) => {
    doc.save().lineWidth(1.2).strokeColor(COLOURS[i % COLOURS.length]);
    let drawing = false;
    s.points.forEach((p, j) => {
      const v = p.values[x.key];
      if (typeof v !== 'number') {
        drawing = false; // a gap for unknown values, never drawn as zero
        return;
      }
      const px = left + j * step;
      const py = top + h - (max > 0 ? (v / max) * h : 0);
      if (drawing) doc.lineTo(px, py);
      else doc.moveTo(px, py);
      drawing = true;
    });
    doc.stroke().restore();
  });
  doc.font('Helvetica').fontSize(7).fillColor('#444444');
  if (s.points.length) {
    doc.text(s.points[0].date, left, top + h + 3, { lineBreak: false });
    doc.text(s.points[s.points.length - 1].date, left + width - 60, top + h + 3, { width: 60, align: 'right', lineBreak: false });
  }
  let lx = left;
  const ly = top + h + 14;
  s.series.forEach((x, i) => {
    doc.save().rect(lx, ly + 2, 10, 4).fill(COLOURS[i % COLOURS.length]).restore();
    doc.fillColor('#333333').text(pdfSafe(x.label), lx + 14, ly, { lineBreak: false });
    lx += 14 + doc.widthOfString(pdfSafe(x.label)) + 12;
  });
  doc.x = left;
  doc.y = ly + 14;
}

function drawBars(doc, s, left, width, ensure) {
  const items = s.type === 'funnel' ? s.steps.map((st) => ({ label: st.name, value: st.activeUsers })) : s.items.slice(0, 12);
  const max = Math.max(...items.map((i) => (typeof i.value === 'number' ? i.value : 0)), 0);
  const labelW = 150;
  const barW = width - labelW - 70;
  for (const item of items) {
    ensure(14);
    const y = doc.y;
    doc.font('Helvetica').fontSize(8).fillColor('#222222').text(pdfSafe(item.label), left, y, { width: labelW - 6, lineBreak: false, ellipsis: true });
    if (typeof item.value === 'number' && max > 0) doc.save().rect(left + labelW, y + 1, Math.max(1, (item.value / max) * barW), 8).fill('#0b5cad').restore();
    doc.fillColor('#222222').text(display(item.value), left + labelW + barW + 6, y, { width: 60, lineBreak: false });
    doc.y = y + 13;
  }
  doc.x = left;
}
