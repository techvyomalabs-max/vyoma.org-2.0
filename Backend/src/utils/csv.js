// CSV encoding for administrator exports.
//
// - Every cell is quoted; embedded quotes are doubled, so commas, quotes and
//   multi-line values stay inside their cell (RFC 4180).
// - Formula injection: a text cell whose first character is =, +, -, @, tab
//   or carriage return (or that starts with one after leading whitespace) is
//   prefixed with an apostrophe, so spreadsheet software shows it as text and
//   never evaluates it. Numbers are written as numbers.
// - Cells are length-limited so one value cannot inflate an export.

export const MAX_CELL_LENGTH = 5000;
const FORMULA_TRIGGER = /^[\s]*[=+\-@\t\r]/;

export function csvCell(value) {
  if (value === null || value === undefined) return '""';
  if (typeof value === 'number') return Number.isFinite(value) ? `"${value}"` : '""';
  if (typeof value === 'boolean') return value ? '"yes"' : '"no"';
  let text = value instanceof Date ? value.toISOString() : String(value);
  if (text.length > MAX_CELL_LENGTH) text = `${text.slice(0, MAX_CELL_LENGTH)}…`;
  if (FORMULA_TRIGGER.test(text) || /^[\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function csvRow(values) {
  return `${values.map(csvCell).join(',')}\r\n`;
}
