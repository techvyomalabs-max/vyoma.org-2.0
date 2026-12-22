// Upload filename validation and sanitisation for every administrator
// upload (MEDIA-001 / MEDIA-002). Used by both the core and department
// media upload handlers before anything is stored; historical media records
// are never renamed.
//
// - The final extension must match the validated MIME type. The table
//   covers exactly the existing supported upload types (ALLOWED_MIME in
//   media.admin.controller.js); no format is added.
// - Path components, control characters, bidirectional/zero-width
//   formatting characters and reserved characters are removed; legitimate
//   Unicode (for example Devanagari) is kept, NFC-normalised.
// - A stem that itself ends in a known file extension ("invoice.pdf.png",
//   "x.php.jpg") is refused as a misleading double extension.
// - The result is limited to MAX_FILENAME_BYTES of UTF-8 (and
//   MAX_FILENAME_CHARS characters), truncated on code-point boundaries.
// The storage key built from the sanitised name keeps its existing
// uniqueness (timestamp + random bytes, see s3.adapter.js buildStorageKey).

export const MEDIA_EXTENSIONS_BY_MIME = Object.freeze({
  'image/jpeg': Object.freeze(['.jpg', '.jpeg']),
  'image/png': Object.freeze(['.png']),
  'image/webp': Object.freeze(['.webp']),
  'image/gif': Object.freeze(['.gif']),
  'application/pdf': Object.freeze(['.pdf']),
  'text/plain': Object.freeze(['.txt']),
  'text/csv': Object.freeze(['.csv']),
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': Object.freeze(['.xlsx']),
  'application/vnd.ms-excel': Object.freeze(['.xls']),
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': Object.freeze(['.docx']),
  'application/msword': Object.freeze(['.doc']),
  'audio/mpeg': Object.freeze(['.mp3']),
});

export const MAX_FILENAME_BYTES = 200;
export const MAX_FILENAME_CHARS = 120;

// eslint-disable-next-line no-control-regex
const UNSAFE_CHARACTERS = /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁩﻿<>:"|?*]/g;
const MISLEADING_INNER_EXTENSION =
  /\.(exe|bat|cmd|com|scr|pif|msi|dll|jar|js|mjs|cjs|vbs|vbe|wsf|wsh|ps1|psm1|sh|bash|zsh|php\d?|phtml|phar|asp|aspx|jsp|cgi|pl|py|rb|html?|xhtml|shtml|svg|svgz|xml|hta|lnk|reg|iso|img|zip|rar|7z|gz|tar|apk|app|dmg|pdf|docx?|docm|xlsx?|xlsm|pptx?|csv|txt|rtf|png|jpe?g|gif|webp|bmp|tiff?|ico|mp3|mp4|wav)$/i;

function truncateToLimits(stem, ext) {
  let chars = Array.from(stem);
  const extBytes = Buffer.byteLength(ext, 'utf8');
  while (chars.length && (chars.length + ext.length > MAX_FILENAME_CHARS || Buffer.byteLength(chars.join(''), 'utf8') + extBytes > MAX_FILENAME_BYTES)) {
    chars = chars.slice(0, -1);
  }
  return chars.join('').replace(/[.\s]+$/, '');
}

// Returns { ok: true, filename } or { ok: false, reason }.
export function sanitizeUploadFilename(originalName, mimeType) {
  if (typeof originalName !== 'string' || !originalName.trim()) return { ok: false, reason: 'a file name is required' };
  const base = originalName.normalize('NFC').split(/[\\/]/).pop();
  const cleaned = base
    .replace(UNSAFE_CHARACTERS, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\s]+/, '')
    .replace(/[.\s]+$/, '');
  const dot = cleaned.lastIndexOf('.');
  if (dot <= 0 || dot === cleaned.length - 1) return { ok: false, reason: 'a file extension is required' };
  const ext = cleaned.slice(dot).toLowerCase();
  const allowed = Object.prototype.hasOwnProperty.call(MEDIA_EXTENSIONS_BY_MIME, mimeType) ? MEDIA_EXTENSIONS_BY_MIME[mimeType] : [];
  if (!allowed.includes(ext)) return { ok: false, reason: `extension "${ext}" does not match type "${mimeType}"` };
  const rawStem = cleaned.slice(0, dot).replace(/[.\s]+$/, '');
  if (!rawStem) return { ok: false, reason: 'a file name is required' };
  if (MISLEADING_INNER_EXTENSION.test(rawStem)) return { ok: false, reason: 'misleading double extension' };
  const stem = truncateToLimits(rawStem, ext);
  if (!stem) return { ok: false, reason: 'a file name is required' };
  return { ok: true, filename: `${stem}${ext}` };
}
