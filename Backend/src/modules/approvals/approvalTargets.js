import crypto from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { SiteSettingsModel } from '../settings/setting.model.js';
import { BANK_ACCOUNT_KEYS, BANK_DETAIL_KEYS, normalizeBankDetail } from '../settings/bankDetails.js';
import { ensureSiteSettings, findSiteSettings, siteSettingsTargetFilter } from '../settings/siteSettingsStore.js';
import { ContentModel } from '../content/content.model.js';
import { sanitizeLegalBody } from '../content/sanitizeLegalBody.js';
import { LEGAL_CONTENT_TYPES, legalFieldError, validateLegalContent } from '../content/legalContent.js';
import {
  publishWithRevision,
  operationPipelineSet,
  operationPushUpdate,
  fenceEpochFilter,
  currentFenceEpoch,
  operationFencedError,
  fenceOperation,
  releaseOperationEvidence,
} from '../content/contentConcurrency.js';
import { pruneOldRevisions } from '../content/content.admin.controller.js';
import { invalidatePublicContentCache } from '../content/publicContentCache.js';
import { invalidateOptimizationCache } from '../../middleware/optimizationEngine.js';
import { notifySeoSyncForContentType } from '../seo/seoSync.service.js';
import { DonationSchemeModel } from '../donations/donationScheme.model.js';
import {
  validateSchemeProposal,
  schemeState,
  isSchemeNoOp,
  unchangedSchemeConditions,
  isSchemeSlug,
} from '../donations/donationSchemeChanges.js';

// Approval-controlled targets and how a reviewed proposal is validated,
// versioned and applied. Every change-controlled resource in
// departmentScopes.js CHANGE_CONTROLLED_RESOURCES belongs to exactly one
// target here (enforced by tests). Proposed inactive CMS ownership and CSR
// are not targets.
//
// Settings and CMS are separate, independent targets: settings hold the
// bank account and bank NAMES (no account numbers, IFSC or SWIFT codes are
// stored anywhere); the CMS BANK_TRANSFER section holds only the heading
// and foreign-donor note shown around them. Neither is derived from the
// other, so no synchronisation is needed.
//
// Donation schemes ('finance.donation-scheme') are a KEYED target: one
// target definition, applied to one existing scheme per request. The
// request carries the scheme's permanent slug as `targetRef`, and at most
// one request per scheme can be active (activeTargetKeyFor). The proposable
// fields and their validation live in donations/donationSchemeChanges.js;
// slug, payment configuration and image are never proposable.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BANK_KEYS = BANK_DETAIL_KEYS;
const MAX_PROPOSAL_BYTES = 250 * 1024;

export const APPROVAL_TARGETS = Object.freeze({
  'finance.donation-bank-details': Object.freeze({ department: 'finance', permission: 'settings:finance:change-request', kind: 'settings', field: 'donationBankDetails', resources: ['settings.donationBankDetails'] }),
  'finance.finance-contact-email': Object.freeze({ department: 'finance', permission: 'settings:finance:change-request', kind: 'settings', field: 'financeContactEmail', resources: ['settings.financeContactEmail'] }),
  'finance.bank-transfer-section': Object.freeze({ department: 'finance', permission: 'cms:change-request', kind: 'cms', type: 'pages/donate', sections: ['BANK_TRANSFER'], resources: ['cms.pages/donate.BANK_TRANSFER'] }),
  // Retired (QA, 28 Dec 2026): public form notifications are routed centrally
  // (forms/publicFormRouting.js), so Settings.contactInboxEmail no longer
  // routes any mail. No new request is accepted and no pending one can be
  // approved; existing requests stay readable, rejectable and cancellable.
  'marketing.contact-inbox-email': Object.freeze({ department: 'marketing', permission: 'settings:marketing:change-request', kind: 'settings', field: 'contactInboxEmail', resources: ['settings.contactInboxEmail'], retired: true }),
  'hr.privacy-policy': Object.freeze({ department: 'hr', permission: 'cms:change-request', kind: 'cms', type: 'pages/privacy', sections: ['TITLE', 'BODY', 'EFFECTIVE_DATE'], resources: ['cms.pages/privacy.TITLE', 'cms.pages/privacy.BODY', 'cms.pages/privacy.EFFECTIVE_DATE'] }),
  'hr.terms-and-conditions': Object.freeze({ department: 'hr', permission: 'cms:change-request', kind: 'cms', type: 'pages/terms', sections: ['TITLE', 'BODY', 'EFFECTIVE_DATE'], resources: ['cms.pages/terms.TITLE', 'cms.pages/terms.BODY', 'cms.pages/terms.EFFECTIVE_DATE'] }),
  'hr.volunteer-apply-url': Object.freeze({ department: 'hr', permission: 'cms:change-request', kind: 'cms', type: 'pages/join-us', sections: ['VOLUNTEER_APPLY_URL'], resources: ['cms.pages/join-us.VOLUNTEER_APPLY_URL'] }),
  'finance.donation-scheme': Object.freeze({ department: 'finance', permission: 'donation-schemes:manage', kind: 'donation-scheme', keyed: true, resources: ['donations.scheme-fields'] }),
});

export function isRetiredTarget(targetKey) {
  return targetFor(targetKey)?.retired === true;
}

export function targetFor(targetKey) {
  return typeof targetKey === 'string' && Object.prototype.hasOwnProperty.call(APPROVAL_TARGETS, targetKey) ? APPROVAL_TARGETS[targetKey] : null;
}

// A keyed target needs a valid targetRef (a scheme slug); every other target
// must not have one.
export function isValidTargetRef(targetKey, targetRef) {
  const target = targetFor(targetKey);
  if (!target) return false;
  if (!target.keyed) return targetRef === undefined || targetRef === null;
  return isSchemeSlug(targetRef);
}

// The value of the request's unique `activeTargetKey` while it is pending or
// applying: one active request per target, or per scheme for a keyed target.
export function activeTargetKeyFor(targetKey, targetRef) {
  return targetFor(targetKey)?.keyed ? `${targetKey}:${targetRef}` : targetKey;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function canonicalJson(value) {
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (isPlainObject(value)) return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  return JSON.stringify(value === undefined ? null : value);
}

const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');

function isSafeHttpsUrl(value) {
  if (typeof value !== 'string' || !value || value.length > 500 || /[\\\s]/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && Boolean(url.hostname);
  } catch {
    return false;
  }
}

const fail = (reason) => ({ ok: false, reason });
const optionalText = (value, max) => value === null || (typeof value === 'string' && value.length <= max);

// Validates and normalises a proposed value. Never echoes the value in the
// reason. Used at submission AND again immediately before applying.
export function validateProposal(targetKey, proposed) {
  const target = targetFor(targetKey);
  if (!target) return fail('unknown target');
  let size;
  try {
    size = Buffer.byteLength(JSON.stringify(proposed ?? null), 'utf8');
  } catch {
    return fail('the proposed value is not valid JSON');
  }
  if (size > MAX_PROPOSAL_BYTES) return fail('the proposed value is too large');

  switch (targetKey) {
    case 'finance.donation-bank-details': {
      if (!isPlainObject(proposed)) return fail('an object of bank detail fields is required');
      const keys = Object.keys(proposed);
      if (!keys.length || keys.some((k) => !BANK_KEYS.includes(k))) return fail(`allowed fields: ${BANK_KEYS.join(', ')}`);
      const value = {};
      for (const key of keys) {
        if (BANK_ACCOUNT_KEYS.includes(key)) {
          const result = normalizeBankDetail(key, proposed[key]);
          if (!result.ok) return fail(result.error);
          value[key] = result.value;
          continue;
        }
        const v = typeof proposed[key] === 'string' ? proposed[key].trim() : proposed[key];
        if (!optionalText(v, 200) || v === '') return fail('each bank detail must be text of up to 200 characters, or null');
        value[key] = v;
      }
      return { ok: true, value };
    }
    case 'finance.finance-contact-email':
    case 'marketing.contact-inbox-email': {
      if (proposed === null) return { ok: true, value: null };
      if (typeof proposed !== 'string' || proposed.length > 254 || !EMAIL_RE.test(proposed.trim())) return fail('a valid email address or null is required');
      return { ok: true, value: proposed.trim() };
    }
    case 'finance.bank-transfer-section': {
      if (!isPlainObject(proposed) || !isPlainObject(proposed.BANK_TRANSFER) || Object.keys(proposed).length !== 1) {
        return fail('{ BANK_TRANSFER: { heading, foreignNote } } is required');
      }
      const section = proposed.BANK_TRANSFER;
      const keys = Object.keys(section);
      if (!keys.length || keys.some((k) => !['heading', 'foreignNote'].includes(k))) return fail('allowed fields: heading, foreignNote');
      if (keys.some((k) => typeof section[k] !== 'string' || section[k].length > 2000)) return fail('each field must be text of up to 2000 characters');
      return { ok: true, value: { BANK_TRANSFER: { ...section } } };
    }
    case 'hr.privacy-policy':
    case 'hr.terms-and-conditions': {
      if (!isPlainObject(proposed)) return fail('an object of legal page sections is required');
      const keys = Object.keys(proposed);
      if (!keys.length || keys.some((k) => !target.sections.includes(k))) return fail(`allowed sections: ${target.sections.join(', ')}`);
      const value = {};
      for (const key of keys) {
        const v = proposed[key];
        if (key === 'BODY') {
          if (typeof v !== 'string' || v.length > 200000) return fail('BODY must be text');
          value.BODY = sanitizeLegalBody(v);
        } else {
          if (typeof v !== 'string' || v.length > 300) return fail(`${key} must be text of up to 300 characters`);
          value[key] = v;
        }
        // The same legal rules as direct CMS edits (blank/near-empty body
        // after sanitization, blank or over-long title/effective date).
        // Runs at submission and again immediately before approval applies.
        const legalError = legalFieldError(key, value[key]);
        if (legalError) return fail(legalError.replace(/\.$/, ''));
      }
      return { ok: true, value };
    }
    case 'hr.volunteer-apply-url': {
      if (!isPlainObject(proposed) || Object.keys(proposed).length !== 1 || !('VOLUNTEER_APPLY_URL' in proposed)) {
        return fail('{ VOLUNTEER_APPLY_URL } is required');
      }
      const v = proposed.VOLUNTEER_APPLY_URL;
      if (v !== null && !isSafeHttpsUrl(v)) return fail('VOLUNTEER_APPLY_URL must be an https URL or null');
      return { ok: true, value: { VOLUNTEER_APPLY_URL: v } };
    }
    case 'finance.donation-scheme':
      return validateSchemeProposal(proposed);
    default:
      return fail('unknown target');
  }
}

// --- Current state, version and comparisons -----------------------------------------

function pick(source, keys) {
  const out = {};
  if (!isPlainObject(source)) return out;
  for (const key of keys) if (Object.prototype.hasOwnProperty.call(source, key)) out[key] = source[key];
  return out;
}

// Reads the target's current state. For settings, the stored field (or the
// schema default when no settings document exists); for CMS, the target
// sections in published data and in the pending draft; for a donation
// scheme, every versioned field of the scheme named by targetRef (read raw,
// so the internal evidence fields are available and nothing is defaulted).
export async function readTargetState(targetKey, targetRef) {
  const target = targetFor(targetKey);
  if (target.kind === 'donation-scheme') {
    const doc = isSchemeSlug(targetRef) ? await DonationSchemeModel.collection.findOne({ slug: targetRef }) : null;
    return { target, doc, current: schemeState(doc), operationIds: doc?.recentOperationIds || [], fenceEpoch: currentFenceEpoch(doc) };
  }
  if (target.kind === 'settings') {
    const doc = await findSiteSettings();
    const source = doc || new SiteSettingsModel().toObject();
    return { target, doc, current: source[target.field] ?? null, operationIds: doc?.recentOperationIds || [], fenceEpoch: currentFenceEpoch(doc) };
  }
  const doc = await ContentModel.findOne({ type: target.type }).lean();
  return {
    target,
    doc,
    current: doc ? { published: pick(doc.data, target.sections), draft: doc.draftData == null ? null : pick(doc.draftData, target.sections) } : null,
    operationIds: doc?.recentOperationIds || [],
    fenceEpoch: currentFenceEpoch(doc),
  };
}

export function targetVersion(targetKey, current) {
  return sha256(canonicalJson({ targetKey, current }));
}

export function proposalFingerprint({ targetKey, proposedValue, baseVersion }) {
  return sha256(canonicalJson({ targetKey, proposedValue, baseVersion }));
}

// True when applying the proposal would change nothing.
export function isNoOp(targetKey, current, proposed) {
  const target = targetFor(targetKey);
  if (target.kind === 'donation-scheme') return isSchemeNoOp(current, proposed);
  if (target.kind === 'settings') {
    if (target.field === 'donationBankDetails') return Object.keys(proposed).every((k) => isDeepStrictEqual((current || {})[k] ?? null, proposed[k]));
    return isDeepStrictEqual(current ?? null, proposed);
  }
  if (!current) return false;
  return Object.keys(proposed).every(
    (k) => isDeepStrictEqual(current.published[k], proposed[k]) && (current.draft === null || isDeepStrictEqual(current.draft[k], proposed[k]))
  );
}

// APR-001: whether one of this request's application attempts reached the
// target. Decided ONLY by durable operation identity written atomically with
// the change -- never by comparing values, so an identical value written
// independently by another administrator is not mistaken for this approval.
export function isAttributablyApplied(state, operationIds) {
  const evidence = new Set(state?.operationIds || []);
  return (operationIds || []).some((id) => id && evidence.has(id));
}

async function targetDocument(target, targetRef) {
  if (target.kind === 'donation-scheme') {
    if (!isSchemeSlug(targetRef)) throw new Error('A donation scheme target needs a valid scheme slug.');
    return { collection: DonationSchemeModel.collection, filter: { slug: targetRef } };
  }
  return target.kind === 'settings'
    ? { collection: SiteSettingsModel.collection, filter: await siteSettingsTargetFilter() }
    : { collection: ContentModel.collection, filter: { type: target.type } };
}

// RCV-003: fences one application attempt on its target, so a delayed write
// of that attempt can never land after the request is released or settled.
// Returns 'fenced', 'applied' (the attempt's write landed first) or 'missing'.
export async function fenceAttempt(targetKey, operationId, targetRef) {
  const { collection, filter } = await targetDocument(targetFor(targetKey), targetRef);
  return fenceOperation(collection, filter, operationId);
}

// RCV-002: removes a finalised request's evidence from its target.
export async function releaseRequestEvidence(request) {
  const { collection, filter } = await targetDocument(targetFor(request.targetKey), request.targetRef);
  await releaseOperationEvidence(collection, filter, [request.applyOperationId, ...(request.priorOperationIds || [])]);
}

// --- Application ------------------------------------------------------------------------

const MAX_APPLY_ATTEMPTS = 3;

// Applies an approved proposal only while the target still has the reviewed
// base version. Returns 'applied', 'stale' or (Privacy/Terms only) 'invalid'
// when the resulting document would be blank or invalid; nothing is written then. Throws on unexpected errors
// (nothing is partially applied: each path is a single conditional write,
// CMS revisions are written first and removed if the write does not match).
export async function applyProposal(request) {
  const { targetKey, proposedValue, baseVersion, targetRef } = request;
  const target = targetFor(targetKey);
  for (let attempt = 1; attempt <= MAX_APPLY_ATTEMPTS; attempt += 1) {
    // eslint-disable-next-line no-await-in-loop
    const state = await readTargetState(targetKey, targetRef);
    // RCV-003/RCV-005: the target was fenced after this attempt captured its
    // epoch (at claim); it must not write. A request claimed without a
    // captured epoch is treated the same way. The caller releases or settles
    // the attempt from the evidence.
    if (!Number.isInteger(request.targetFenceEpoch) || state.fenceEpoch !== request.targetFenceEpoch) throw operationFencedError();
    if (targetVersion(targetKey, state.current) !== baseVersion) return 'stale';

    if (target.kind === 'donation-scheme') {
      // One conditional write: it matches only while every versioned field
      // still holds the value read above (the reviewed version), the attempt
      // has not been fenced and its evidence is not already present; the
      // evidence is written in the same update. Slug, payment configuration
      // and image are never in proposedValue (validated again before this).
      const { doc } = state;
      if (!doc) return 'stale';
      // eslint-disable-next-line no-await-in-loop
      const result = await DonationSchemeModel.collection.updateOne(
        {
          _id: doc._id,
          slug: targetRef,
          recentOperationIds: { $ne: request.applyOperationId },
          ...fenceEpochFilter(request.targetFenceEpoch),
          $expr: { $and: unchangedSchemeConditions(doc) },
        },
        { $set: { ...proposedValue, updatedAt: new Date() }, ...operationPushUpdate(request.applyOperationId) }
      );
      if (result.matchedCount === 1) return 'applied';
      continue;
    }

    if (target.kind === 'settings') {
      let { doc } = state;
      if (!doc) {
        // eslint-disable-next-line no-await-in-loop
        doc = await ensureSiteSettings({ lean: true });
        continue;
      }
      const set = target.field === 'donationBankDetails'
        ? Object.fromEntries(Object.entries(proposedValue).map(([k, v]) => [`donationBankDetails.${k}`, v]))
        : { [target.field]: proposedValue };
      // eslint-disable-next-line no-await-in-loop
      const result = await SiteSettingsModel.collection.updateOne(
        {
          _id: doc._id,
          recentOperationIds: { $ne: request.applyOperationId },
          ...fenceEpochFilter(request.targetFenceEpoch),
          $expr: { $eq: [{ $ifNull: [`$${target.field}`, null] }, { $literal: doc[target.field] ?? null }] },
        },
        { $set: { ...set, updatedAt: new Date() }, ...operationPushUpdate(request.applyOperationId) }
      );
      if (result.matchedCount === 1) return 'applied';
      continue;
    }

    const { doc } = state;
    if (!doc) return 'stale';
    const published = isPlainObject(doc.data) ? doc.data : {};
    const nextData = { ...published, ...proposedValue };
    // Privacy/Terms: the merged document that would go live must pass the
    // same validation as a direct publish (defence in depth: each proposed
    // section was already validated at submission and re-validated before
    // this attempt was applied).
    if (LEGAL_CONTENT_TYPES.has(target.type) && validateLegalContent(nextData)) return 'invalid';
    const conditions = [
      { $eq: [{ $ifNull: ['$data', null] }, { $literal: doc.data ?? null }] },
      { $eq: [{ $ifNull: ['$status', null] }, { $literal: doc.status ?? null }] },
    ];
    const draftSets = {};
    if (doc.draftData == null) {
      conditions.push({ $eq: [{ $ifNull: ['$draftData', null] }, null] });
    } else {
      for (const section of Object.keys(proposedValue)) {
        const value = doc.draftData[section];
        conditions.push(value === undefined ? { $eq: [{ $type: `$draftData.${section}` }, 'missing'] } : { $eq: [`$draftData.${section}`, { $literal: value }] });
        draftSets[`draftData.${section}`] = { $literal: proposedValue[section] };
      }
    }
    const clearedMarkers = Object.fromEntries(Object.keys(proposedValue).map((s) => [`draftSectionMeta.${s}`, '$$REMOVE']));
    // eslint-disable-next-line no-await-in-loop
    const outcome = await publishWithRevision({
      operationId: request.applyOperationId,
      // The approval request is finalised after this returns; its evidence is
      // released then (RCV-002).
      retainEvidence: true,
      fenceEpoch: request.targetFenceEpoch,
      contentId: doc._id,
      contentType: target.type,
      revisionFields: {
        data: nextData,
        action: 'publish',
        publishedBy: request.reviewedBy,
        publishedByEmail: request.reviewedByEmail,
        details: { scope: 'approval', requestId: String(request._id), targetKey, sections: Object.keys(proposedValue) },
      },
      applyContentWrite: async (operationId, fence) =>
        (
          await ContentModel.collection.updateOne({ _id: doc._id, ...fence, $expr: { $and: conditions } }, [
            { $set: { data: { $literal: nextData }, ...draftSets, ...clearedMarkers, updatedAt: '$$NOW', ...operationPipelineSet(operationId) } },
          ])
        ).matchedCount === 1,
    });
    if (outcome) {
      // eslint-disable-next-line no-await-in-loop
      await pruneOldRevisions(target.type);
      invalidatePublicContentCache(target.type);
      invalidateOptimizationCache(`/public/${target.type}`);
      notifySeoSyncForContentType(target.type);
      return 'applied';
    }
  }
  const err = new Error('The target kept changing while the approval was being applied.');
  err.code = 'APPLY_CONTENTION';
  throw err;
}
