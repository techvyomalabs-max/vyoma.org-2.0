// Generic CMS reference-update utility for Vyoma.org 2.0 -- the consolidated
// counterpart to teamCmsReferenceMigration.mjs, generalized beyond the
// Core Team/Leadership roster shape so it can target ANY ContentModel field
// path, a Blog post's featured image or inline body HTML, or a Donation
// Scheme record.
//
// Compatibility with teamCmsReferenceMigration.mjs's existing exports was
// checked explicitly, not assumed:
//   REUSED UNCHANGED (genuinely generic, no roster-shape assumption):
//     validateFreshDbBackupEvidence, assertNoConcurrentChange,
//     reconcileAmbiguousWrite, verifyDraftMatches, writeContentBackup
//     (compatible with any ContentModel/BlogPostModel document, since both
//     share the same {data, draftData, status, updatedAt} shape).
//   NOT REUSED (hardcoded to BOARD/ADVISORS/COMMITTEE/CORE_TEAMS):
//     buildLiveEntryIndex, matchLedgerToLive, applyMatchesToContent,
//     assertOnlyImagesChanged -- replaced below by generic, field-PATH-based
//     equivalents (getByPath/setByPath/applyFieldPathUpdates/
//     assertOnlyFieldPathsChanged) that make no assumption about the
//     document's internal shape at all.
//   NOT APPLICABLE to Donation Schemes specifically: DonationSchemeModel has
//     no draftData/status field at all (confirmed in
//     Backend/src/modules/donations/donationScheme.model.js) -- there is no
//     draft/publish separation for this model. writeDonationSchemeBackup
//     (below) is a deliberately separate, simpler backup writer for this
//     one model; the draft/publish helpers above are never used for it.
//
// This script never connects to MongoDB or AWS, never calls the live Admin
// API (no client is constructed or invoked here), and performs no writes of
// any kind -- it only exports functions for a future, separately-approved
// execution step to call, exactly like teamCmsReferenceMigration.mjs's own
// exports are called by its own main().

import {
  validateFreshDbBackupEvidence,
  assertNoConcurrentChange,
  writeContentBackup,
  reconcileAmbiguousWrite,
  verifyDraftMatches,
} from './teamCmsReferenceMigration.mjs';

export { validateFreshDbBackupEvidence, assertNoConcurrentChange, writeContentBackup, reconcileAmbiguousWrite, verifyDraftMatches };

// --- Generic field-path get/set (requirement: "selective reference
// updates" across structurally different CMS content) ----------------------
// Path syntax: "AWARDS_ITEMS[3].image.url", "GALLERY_ALBUMS[0].photos[2].url".
function parsePath(pathStr) {
  const out = [];
  const re = /([^.[\]]+)|\[(\d+)\]/g;
  let m;
  while ((m = re.exec(pathStr))) out.push(m[1] !== undefined ? m[1] : Number(m[2]));
  return out;
}

export function getByPath(obj, pathStr) {
  let cur = obj;
  for (const part of parsePath(pathStr)) {
    if (cur == null) return undefined;
    cur = cur[part];
  }
  return cur;
}

// Returns a NEW object with `value` set at `pathStr` -- never mutates `obj`.
// Throws if an intermediate path segment doesn't exist, rather than silently
// creating a new structure (a wrong/stale field path must fail loudly, never
// invent a new field).
export function setByPath(obj, pathStr, value) {
  const clone = structuredClone(obj);
  const parts = parsePath(pathStr);
  let cur = clone;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const part = parts[i];
    if (cur == null || !(part in cur)) {
      throw new Error(`Field path "${pathStr}" does not exist in the supplied content (failed at "${part}").`);
    }
    cur = cur[part];
  }
  const lastPart = parts[parts.length - 1];
  if (cur == null || !(lastPart in cur)) {
    throw new Error(`Field path "${pathStr}" does not exist in the supplied content (failed at "${lastPart}").`);
  }
  cur[lastPart] = value;
  return clone;
}

// Applies a batch of {fieldPath, newValue} updates to one content document,
// returning the computed next state. Every update is applied to an
// independent clone each time, so an earlier update in the batch can never
// accidentally be lost by a later one operating on stale data.
export function applyFieldPathUpdates(contentData, updates) {
  let next = contentData;
  for (const update of updates) {
    next = setByPath(next, update.fieldPath, update.newValue);
  }
  return next;
}

// Proves, structurally, that ONLY the exact listed field paths changed
// between `before` and `after` -- by reverting each listed path on a clone
// of `after` back to its value in `before`, then deep-comparing the
// reverted clone to `before` in full. If anything else changed, the
// reverted clone will not match `before` exactly.
export function assertOnlyFieldPathsChanged(before, after, updates) {
  let reverted = after;
  for (const update of updates) {
    const beforeValue = getByPath(before, update.fieldPath);
    try {
      reverted = setByPath(reverted, update.fieldPath, beforeValue);
    } catch (err) {
      return { ok: false, reason: err.message };
    }
  }
  const matches = JSON.stringify(reverted) === JSON.stringify(before);
  return matches ? { ok: true } : { ok: false, reason: 'A field outside the approved update list changed between before and after.' };
}

// --- Blog inline-body HTML substitution (requirement: never bypass the
// blog structural-change guard) ----------------------------------------------
// Mirrors blog.admin.controller.js's own STRUCTURAL_TAGS list exactly (that
// file does not export it, so it is redeclared here -- must be kept in sync
// by hand if that list ever changes; documented as a known limitation).
const STRUCTURAL_TAGS = ['table', 'tr', 'td', 'img', 'h1', 'h2', 'h3', 'h4', 'h6', 'hr', 'sup', 'u', 'ins', 'mark', 'figure', 'div', 'blockquote', 'ul', 'ol', 'li', 'a'];

function structuralTagCounts(html) {
  const counts = {};
  for (const raw of String(html || '').match(/<[a-zA-Z][a-zA-Z0-9]*[^>]*>/g) || []) {
    const name = (raw.match(/^<\s*([a-zA-Z0-9]+)/) || [])[1]?.toLowerCase();
    if (name && STRUCTURAL_TAGS.includes(name)) counts[name] = (counts[name] || 0) + 1;
  }
  return counts;
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Replaces ONLY the exact `src="oldUrl"` (or single-quoted) occurrence(s) --
// nothing else in the surrounding HTML is touched, so no tag is added or
// removed and the blog structural-change guard is never a concern for this
// specific kind of edit.
export function replaceImageSrcInHtml(html, oldUrl, newUrl) {
  const pattern = new RegExp(`(src=["'])${escapeRegExp(oldUrl)}(["'])`, 'g');
  return html.replace(pattern, `$1${newUrl}$2`);
}

// Independent proof (not just "we only did a string substitution, trust
// us") that the structural tag counts are unchanged before/after -- the
// same counting convention the live guard itself uses.
export function assertHtmlStructurePreserved(beforeHtml, afterHtml) {
  const before = structuralTagCounts(beforeHtml);
  const after = structuralTagCounts(afterHtml);
  const allTags = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const tag of allTags) {
    if ((before[tag] || 0) !== (after[tag] || 0)) {
      return { ok: false, reason: `<${tag}> count changed (${before[tag] || 0} -> ${after[tag] || 0}) -- would trip the blog structural-change guard.` };
    }
  }
  return { ok: true };
}

// --- Confidence gate (requirement: "Do not allow LOW or ambiguous
// confidence mappings to proceed automatically to CMS writes") -------------
// A reference-mapping row only becomes write-eligible once BOTH its record
// identifier is HIGH confidence AND its FieldPath has been replaced with a
// real, live-verified path -- the placeholder string this project's own
// mediaInventory.mjs writes for every row until that reconciliation happens.
// Throws (never silently filters) so a caller cannot accidentally proceed
// with a partially-reconciled batch.
export const UNRECONCILED_FIELD_PATH_PLACEHOLDER = 'requires live reconciliation';

export function assertReferenceRowsWriteEligible(rows) {
  const blocked = rows.filter((row) => {
    const confidence = row.RecordIdentifierConfidence ?? row.recordIdentifierConfidence;
    const fieldPath = row.FieldPath ?? row.fieldPath;
    return confidence !== 'HIGH' || !fieldPath || fieldPath === UNRECONCILED_FIELD_PATH_PLACEHOLDER;
  });
  if (blocked.length > 0) {
    const sample = blocked.slice(0, 5).map((r) => `${r.OriginalURL ?? r.originalUrl} (confidence=${r.RecordIdentifierConfidence ?? r.recordIdentifierConfidence}, fieldPath=${r.FieldPath ?? r.fieldPath})`);
    throw new Error(`${blocked.length} reference row(s) are not write-eligible -- HIGH confidence and a live-reconciled field path are both required before a CMS write. Examples: ${sample.join('; ')}`);
  }
  return { ok: true, count: rows.length };
}

// Non-throwing variant for reporting: splits rows into write-eligible vs.
// blocked without raising, so a caller can display both buckets.
export function partitionReferenceRowsByWriteEligibility(rows) {
  const eligible = [];
  const blocked = [];
  for (const row of rows) {
    try {
      assertReferenceRowsWriteEligible([row]);
      eligible.push(row);
    } catch {
      blocked.push(row);
    }
  }
  return { eligible, blocked };
}

// --- Donation Scheme backup (separate, simpler shape -- NO draft/status) --
// DonationSchemeModel documents are {_id, slug, title, image, ...} only --
// confirmed in Backend/src/modules/donations/donationScheme.model.js, no
// draftData/status field exists. writeContentBackup (reused above) assumes
// that shape and is NOT used here; this is a deliberately separate, simpler
// backup writer for this one model.
import fs from 'node:fs';
import path from 'node:path';

export function writeDonationSchemeBackup(backupDir, scheme) {
  fs.mkdirSync(backupDir, { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(backupDir, `donation-scheme-backup-${scheme.slug}-${timestamp}.json`);
  const payload = { _id: scheme._id, slug: scheme.slug, image: scheme.image ?? null, updatedAt: scheme.updatedAt ?? null };
  fs.writeFileSync(backupPath, JSON.stringify(payload, null, 2) + '\n');
  return { backupPath, payload };
}
