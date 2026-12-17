// Pure helpers for the media migration runner (no network, no prompts), kept
// separate so they can be unit-tested. See runMediaMigration.mjs.

import crypto from 'node:crypto';

// --- CSV --------------------------------------------------------------------

export function parseCsv(text) {
  const src = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  if (!rows.length) return [];
  const header = rows[0];
  return rows.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
}

export function toCsv(rows, columns) {
  const esc = (v) => {
    const s = v === undefined || v === null ? '' : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [columns.join(','), ...rows.map((r) => columns.map((c) => esc(r[c])).join(','))].join('\r\n') + '\r\n';
}

export function sha256Hex(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex').toUpperCase();
}

// --- Stable JSON comparison --------------------------------------------------

export function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, canonical(value[k])]),
    );
  }
  return value;
}

export function sameJson(a, b) {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

// --- Field paths ------------------------------------------------------------
// Manifest paths look like:
//   pages/media.data.GALLERY_ALBUMS.[1].images.[0].url
//   donationSchemes.guru-dakshina.image.url
// For content documents, everything after "<type>.data." is a path inside the
// document's `data` object; "[n]" segments are array indexes.

export function parseContentPath(type, exactFieldPath) {
  const prefix = `${type}.data.`;
  if (!exactFieldPath.startsWith(prefix)) {
    throw new Error(`Path "${exactFieldPath}" does not start with "${prefix}".`);
  }
  return exactFieldPath
    .slice(prefix.length)
    .split('.')
    .map((seg) => {
      const m = /^\[(\d+)\]$/.exec(seg);
      if (m) return Number(m[1]);
      if (!seg || seg.includes('[') || seg.includes(']')) throw new Error(`Bad path segment "${seg}" in "${exactFieldPath}".`);
      return seg;
    });
}

export function getAt(obj, segs) {
  let cur = obj;
  for (const s of segs) {
    if (cur === null || cur === undefined) return undefined;
    if (typeof s === 'number' && !Array.isArray(cur)) return undefined;
    cur = cur[s];
  }
  return cur;
}

export function setAt(obj, segs, value) {
  let cur = obj;
  for (let i = 0; i < segs.length - 1; i += 1) {
    cur = cur[segs[i]];
    if (cur === null || typeof cur !== 'object') throw new Error(`Path missing at segment ${i}.`);
  }
  cur[segs[segs.length - 1]] = value;
}

// The same legacy file is sometimes recorded with http:// and stored with
// https:// (or the reverse). Treat those two as the same reference -- nothing
// else (host, path, query) may differ.
export function sameLegacyUrl(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const strip = (u) => u.trim().replace(/^https?:\/\//i, '');
  return strip(a) === strip(b);
}

/**
 * Applies URL replacements to a copy of `data`.
 * updates: [{ segs, originalUrl, newUrl, label }]
 * Returns { next, changed, already, problems }:
 *  - changed: value was the legacy URL and is now the new URL
 *  - already: value already equals the new URL (re-run)
 *  - problems: value is neither (someone changed it, or the path is wrong)
 */
export function applyUrlUpdates(data, updates) {
  const next = structuredClone(data);
  let changed = 0;
  let already = 0;
  const problems = [];
  for (const u of updates) {
    const current = getAt(next, u.segs);
    if (current === u.newUrl) {
      already += 1;
    } else if (sameLegacyUrl(current, u.originalUrl)) {
      setAt(next, u.segs, u.newUrl);
      changed += 1;
    } else {
      problems.push({ label: u.label, found: current === undefined ? '(missing)' : String(current) });
    }
  }
  return { next, changed, already, problems };
}

// Paths whose values differ between two documents' data (for verifying that
// only the intended fields changed).
export function diffPaths(a, b, base = []) {
  if (sameJson(a, b)) return [];
  const isObj = (v) => v !== null && typeof v === 'object';
  if (!isObj(a) || !isObj(b) || Array.isArray(a) !== Array.isArray(b)) return [base.join('.')];
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  const out = [];
  for (const k of keys) out.push(...diffPaths(a[k], b[k], [...base, k]));
  return out;
}

// --- Blog body ----------------------------------------------------------------

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Replaces the href value of <a> tags pointing at originalUrl (http or
 * https) -- the "click to enlarge" links WordPress wraps around images --
 * with newUrl. Only the attribute value changes. Returns { html, count }.
 */
export function replaceAnchorHref(html, originalUrl, newUrl) {
  const pathPart = originalUrl.trim().replace(/^https?:\/\//i, '');
  const re = new RegExp(`(<a\\b[^>]*?\\bhref\\s*=\\s*)(["'])https?://${escapeRegex(pathPart)}\\2`, 'gi');
  let count = 0;
  const out = html.replace(re, (_m, pre, q) => {
    count += 1;
    return `${pre}${q}${newUrl}${q}`;
  });
  return { html: out, count };
}

/**
 * Replaces the src attribute value of <img> tags pointing at originalUrl
 * (http or https) with newUrl. Only the attribute value changes.
 * Returns { html, count }.
 */
export function replaceImgSrc(html, originalUrl, newUrl) {
  const pathPart = originalUrl.trim().replace(/^https?:\/\//i, '');
  const re = new RegExp(`(<img\\b[^>]*?\\bsrc\\s*=\\s*)(["'])https?://${escapeRegex(pathPart)}\\2`, 'gi');
  let count = 0;
  const out = html.replace(re, (_m, pre, q) => {
    count += 1;
    return `${pre}${q}${newUrl}${q}`;
  });
  return { html: out, count };
}
