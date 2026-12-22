import crypto from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { ContentModel } from './content.model.js';
import { ContentRevisionModel } from './contentRevision.model.js';

// CMS-006: the public media pages (events, gallery, newsletter, press,
// resources, testimonials, what-sanskrit, where-iks) read the bare 'media'
// content record, while every editor -- core editors (which mirror to
// 'media'), department section publishing and approved changes -- writes
// 'pages/media' first. 'pages/media' is the AUTHORITATIVE record; 'media' is
// a legacy public twin that department publishing never updated.
//
// Correction: a public request for 'media' is served from 'pages/media'
// whenever that cannot hide an independent edit:
//   - the legacy 'media' data equals the current 'pages/media' data; or
//   - it still has the fingerprint recorded on 'pages/media' when the two
//     were last known to be in sync -- every publish of 'pages/media'
//     records it (publicTwinBaseline) in the same atomic update, but only
//     while the twin is in sync or unchanged since the previous record; or
//   - it equals one of the committed earlier versions of 'pages/media'.
// Then 'media' is merely a stale mirror. If
// 'media' holds values that never existed in 'pages/media' (an independent
// edit through the legacy generic editor), that is a CONFLICT: 'media' keeps
// being served exactly as before and the conflict is reported for a core
// administrator to reconcile. Nothing is copied, overwritten or deleted.
//
// CMS_MEDIA_PUBLIC_SOURCE=legacy restores the previous behaviour (always
// serve 'media') without a code change.

export const PUBLIC_TWINS = Object.freeze({ media: 'pages/media' });
const TWIN_OF_SOURCE = Object.freeze(Object.fromEntries(Object.entries(PUBLIC_TWINS).map(([twin, source]) => [source, twin])));
const HISTORY_LIMIT = 50;
// Committed and historical revisions only (same rule as contentConcurrency
// VISIBLE_REVISION_FILTER; inlined to avoid an import cycle with the caches).
const VISIBLE_REVISION_FILTER = Object.freeze({ state: { $nin: ['pending', 'abandoned'] } });

export function twinModeFromEnv(source = process.env) {
  return source.CMS_MEDIA_PUBLIC_SOURCE === 'legacy' ? 'legacy' : 'authoritative';
}

// Public types whose cached responses depend on `type` (for invalidation).
export function publicTypesDependingOn(type) {
  return TWIN_OF_SOURCE[type] ? [type, TWIN_OF_SOURCE[type]] : [type];
}

function canonicalJson(value) {
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value === undefined ? null : value);
}

export function twinFingerprint(data) {
  return crypto.createHash('sha256').update(canonicalJson(data ?? null)).digest('hex');
}

// True when the twin's data equals a committed earlier version of the
// authoritative record (it is then an old mirror, not an independent edit).
async function twinMatchesCommittedHistory(sourceType, twinData) {
  const history = await ContentRevisionModel.find({ contentType: sourceType, ...VISIBLE_REVISION_FILTER }, { data: 1 })
    .sort({ version: -1 })
    .limit(HISTORY_LIMIT)
    .lean();
  return history.some((rev) => isDeepStrictEqual(rev.data ?? null, twinData ?? null));
}

// The single classification used both to serve public requests and to decide
// what a publish may record (CMS-008), so the two can never disagree:
// 'in-sync' | 'source-newer' (fingerprint or committed-history match) | 'conflict'.
async function classifyTwin(sourceType, twin, source) {
  if (isDeepStrictEqual(twin.data ?? null, source.data ?? null)) return 'in-sync';
  if (source.publicTwinBaseline?.fingerprint && source.publicTwinBaseline.fingerprint === twinFingerprint(twin.data)) return 'source-newer';
  return (await twinMatchesCommittedHistory(sourceType, twin.data)) ? 'source-newer' : 'conflict';
}

// Called by every publish of an authoritative record (before its atomic
// content write): the fingerprint of the twin to record with the publish,
// or null when the twin is in conflict (then nothing is recorded and the
// twin keeps being served). Not a twin source -> null.
// CMS-008: a fingerprint is recorded only when the twin is already safe to
// replace by the same rule the public resolver applies (in sync, unchanged
// since the recorded fingerprint, or an old mirror of a committed version).
// A conflicting twin is NEVER fingerprinted, so ordinary publishing cannot
// turn a conflict into a replacement; only explicit reconciliation can.
// Recording for an old mirror keeps that decision stable after the matching
// revision is pruned (otherwise the public page would flip back to the
// stale legacy copy).
export async function twinBaselineForPublish(type) {
  const twinType = TWIN_OF_SOURCE[type];
  if (!twinType) return null;
  const [twin, source] = await Promise.all([
    ContentModel.findOne({ type: twinType }, { data: 1 }).lean(),
    ContentModel.findOne({ type }, { data: 1, publicTwinBaseline: 1 }).lean(),
  ]);
  if (!twin || !source) return null;
  const state = await classifyTwin(type, twin, source);
  return state === 'conflict' ? null : { fingerprint: twinFingerprint(twin.data), recordedAt: new Date().toISOString() };
}

// Pipeline / update fields for a publish of `type` (empty when nothing to record).
export function twinBaselineSet(baseline) {
  return baseline ? { publicTwinBaseline: { $literal: baseline } } : {};
}

function sectionDiff(a, b) {
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  return [...keys].filter((k) => !isDeepStrictEqual(a?.[k], b?.[k])).sort();
}

// Decides which record serves a public request for `type`.
// Returns { type: <record to read>, state } where state is one of
// 'not-a-twin' | 'legacy-mode' | 'in-sync' | 'source-newer' | 'conflict' |
// 'twin-missing' | 'source-missing'.
export async function resolvePublicContentType(type, { previewing = false, env = process.env } = {}) {
  const source = PUBLIC_TWINS[type];
  if (!source) return { type, state: 'not-a-twin' };
  if (twinModeFromEnv(env) === 'legacy') return { type, state: 'legacy-mode' };
  const statusFilter = previewing ? {} : { status: { $ne: 'draft' } };
  const [twin, primary] = await Promise.all([
    ContentModel.findOne({ type, ...statusFilter }, { data: 1, draftData: 1 }).lean(),
    ContentModel.findOne({ type: source, ...statusFilter }, { data: 1, draftData: 1, publicTwinBaseline: 1 }).lean(),
  ]);
  if (!primary) return { type, state: 'source-missing' };
  if (!twin) return { type: source, state: 'twin-missing' };
  const state = await classifyTwin(source, twin, primary);
  if (state !== 'conflict') return { type: source, state };
  return { type, state: 'conflict', differingSections: sectionDiff(twin.data, primary.data) };
}

// Read-only start-up report (never changes data): which twins are in a
// conflict state that needs a core administrator's reconciliation.
export async function reportPublicTwinState({ logger = console } = {}) {
  const results = [];
  for (const twin of Object.keys(PUBLIC_TWINS)) {
    // eslint-disable-next-line no-await-in-loop
    const decision = await resolvePublicContentType(twin);
    results.push({ twin, ...decision });
    if (decision.state === 'conflict') {
      logger.warn(
        `[content] public '${twin}' differs from its authoritative record '${PUBLIC_TWINS[twin]}' in sections ` +
          `[${decision.differingSections.join(', ')}] with values never published there; '${twin}' keeps being served ` +
          'until a core administrator reconciles them (CMS-006).'
      );
    }
  }
  return results;
}

// CMS-007: read-only reconciliation report for a public twin. It never writes,
// copies or deletes anything; it only describes, per section, how the legacy
// twin differs from its authoritative record so a core administrator can
// decide. Reconciliation itself is a separate, explicitly approved action.
//
// Per section:
//   authoritativePublished  -- 'pages/media' data (what editors publish)
//   authoritativeDraft      -- a pending draft value for the section, if any
//   legacy                  -- the twin's published data
//   legacyMatchesRevision   -- the newest committed version whose section value
//                              equals the legacy value (an old mirror), or null
//   recommendation:
//     'none'                       values are identical
//     'adopt-authoritative'        legacy is an old mirror of a committed version
//     'review-with-pending-draft'  differs and the authoritative section has a pending draft
//     'manual-review'              legacy holds a value never published in the
//                                  authoritative record (an independent edit):
//                                  keep it (re-publish it through the authoritative
//                                  editor) or adopt the authoritative value
const RECONCILIATION_HISTORY_LIMIT = 20;

export async function buildTwinReconciliationReport(twinType = 'media') {
  const sourceType = PUBLIC_TWINS[twinType];
  if (!sourceType) throw new Error(`'${twinType}' is not a public twin`);
  const [twin, source, history] = await Promise.all([
    ContentModel.findOne({ type: twinType }, { data: 1, status: 1, updatedAt: 1 }).lean(),
    ContentModel.findOne({ type: sourceType }, { data: 1, draftData: 1, status: 1, updatedAt: 1, publicTwinBaseline: 1 }).lean(),
    ContentRevisionModel.find({ contentType: sourceType, ...VISIBLE_REVISION_FILTER }, { version: 1, data: 1, action: 1, createdAt: 1, publishedByEmail: 1 })
      .sort({ version: -1 })
      .limit(RECONCILIATION_HISTORY_LIMIT)
      .lean(),
  ]);
  const decision = await resolvePublicContentType(twinType);
  const latest = history[0];
  const report = {
    twin: twinType,
    authoritative: sourceType,
    generatedAt: new Date().toISOString(),
    state: decision.state,
    servedFrom: decision.type,
    fingerprintRecorded: Boolean(source?.publicTwinBaseline?.fingerprint),
    fingerprintMatchesLegacy: Boolean(twin && source?.publicTwinBaseline?.fingerprint === twinFingerprint(twin.data)),
    latestRevision: latest ? { version: latest.version, action: latest.action, createdAt: latest.createdAt, publishedByEmail: latest.publishedByEmail ?? null } : null,
    revisionsExamined: history.length,
    sections: [],
  };
  if (!twin || !source) return report;
  const draft = source.draftData && typeof source.draftData === 'object' ? source.draftData : {};
  for (const section of sectionDiff(twin.data, source.data)) {
    const legacy = twin.data?.[section];
    const match = history.find((rev) => isDeepStrictEqual(rev.data?.[section], legacy));
    const hasDraft = Object.prototype.hasOwnProperty.call(draft, section) && !isDeepStrictEqual(draft[section], source.data?.[section]);
    let recommendation = 'manual-review';
    if (match) recommendation = 'adopt-authoritative';
    else if (hasDraft) recommendation = 'review-with-pending-draft';
    report.sections.push({
      section,
      authoritativePublished: source.data?.[section] ?? null,
      authoritativeDraft: hasDraft ? draft[section] : null,
      legacy: legacy ?? null,
      legacyMatchesRevision: match ? { version: match.version, createdAt: match.createdAt } : null,
      recommendation,
    });
  }
  return report;
}
