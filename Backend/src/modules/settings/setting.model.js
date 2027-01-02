import mongoose from 'mongoose';

// Explicit schema, not a generic key/value store — per Week 2 instruction,
// this must not become an arbitrary settings bag, and must never be able to
// hold a secret/credential (there is deliberately no field shape here that
// could hold one; JWT/Razorpay/SMTP/AWS/OAuth secrets live only in env vars,
// see src/config/env.js, never in this collection). A singleton document:
// every read/write goes through siteSettingsStore.js, which resolves the one
// document carrying singletonKey (or, for a database that predates the key,
// the oldest existing document, which the store adopts on a write path).
export const SITE_SETTINGS_KEY = 'site';

const siteSettingsSchema = new mongoose.Schema(
  {
    // Fixed singleton key. Once the unique index below has been built, the
    // database also refuses a second keyed document. Never returned in
    // responses (select: false) and never changed once set.
    singletonKey: { type: String, enum: [SITE_SETTINGS_KEY], immutable: true, select: false },
    contactInboxEmail: { type: String, default: null },
    socialLinks: {
      linkedin: { type: String, default: null },
      x: { type: String, default: null },
      youtube: { type: String, default: null },
      instagram: { type: String, default: null },
      facebook: { type: String, default: null },
    },
    donationBankDetails: {
      indiaAccountName: { type: String, default: null },
      indiaBankName: { type: String, default: null },
      fcraAccountName: { type: String, default: null },
      fcraBankName: { type: String, default: null },
      // Optional account details (bankDetails.js validates their formats).
      // Unset -> "Provided on request" on the Donate page.
      indiaAccountNumber: { type: String, default: null },
      indiaBranch: { type: String, default: null },
      indiaIfsc: { type: String, default: null },
      fcraAccountNumber: { type: String, default: null },
      fcraBranch: { type: String, default: null },
      fcraIfsc: { type: String, default: null },
      fcraSwift: { type: String, default: null },
    },
    // Phase D decision: kept deliberately separate from contactInboxEmail —
    // a different operational purpose (bank-transfer/receipt confirmations
    // routed to finance, not the general contact inbox).
    financeContactEmail: { type: String, default: null },
    maintenanceMode: { type: Boolean, default: false },
    // APR-001: ids of the most recent approval applications (capped), written
    // in the same atomic update as the approved change. Never part of any
    // public or department response.
    recentOperationIds: { type: [String], default: undefined },
    // Fence epoch (RCV-005) for approval operations: advanced by recovery;
    // approval writes match only the epoch captured at claim.
    fenceEpoch: { type: Number },
  },
  // autoIndex is off: starting a server never builds this model's index on
  // its own. Duplicate prevention does not depend on it (a created document
  // uses the fixed _id, unique by MongoDB's default _id index, and adoption
  // keys only a document that has no key yet). Building the index below is
  // an explicit, approved deployment step (SiteSettingsModel.createIndexes()).
  { timestamps: true, autoIndex: false }
);

// Partial: only documents that carry the key are indexed, so building the
// index never fails because of an existing document without it.
siteSettingsSchema.index(
  { singletonKey: 1 },
  { name: 'singletonKey_unique', unique: true, partialFilterExpression: { singletonKey: { $exists: true } } }
);

export const SiteSettingsModel = mongoose.model('SiteSettings', siteSettingsSchema);

// The explicit allowlist of top-level keys a PUT may touch — enforced in
// settings.controller.js in addition to (not instead of) the schema itself,
// so an unrecognized key is a clear 422, not a silently-dropped no-op.
export const ALLOWED_TOP_LEVEL_KEYS = ['contactInboxEmail', 'socialLinks', 'donationBankDetails', 'financeContactEmail', 'maintenanceMode'];

// Phase D: the subset of the above that's safe and intended for the public
// read endpoint (GET /public/settings) — deliberately an explicit allowlist,
// not "everything," so a future sensitive field added to this model doesn't
// silently become public just by existing here.
//
// contactInboxEmail is deliberately NOT public (QA Bug 4): it is the
// internal recipient for contact-form submissions and may be an
// individual's inbox. The public site shows the organisational address
// from Frontend/lib/publicContact.js instead. Admins still read and edit it
// through the authenticated admin settings endpoints.
export const PUBLIC_KEYS = ['socialLinks', 'donationBankDetails', 'financeContactEmail'];
