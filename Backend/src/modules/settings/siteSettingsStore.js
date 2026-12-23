import mongoose from 'mongoose';
import { SiteSettingsModel, SITE_SETTINGS_KEY } from './setting.model.js';

// The single access point for the site settings singleton. Every read and
// write of SiteSettings resolves the same document here.
//
// Resolution: the document carrying singletonKey; otherwise (a database
// that predates the key) the oldest existing document. Read-only lookups
// never write. ensureSiteSettings() is the only path that may create the
// document or assign the key:
// - an existing document without the key is adopted (the key is added to
//   the oldest one; nothing else on it changes), so existing settings are
//   never replaced by defaults;
// - only when no document exists at all is one created, with a fixed _id
//   and the key, so concurrent first requests collide on the database's
//   unique _id (and, once it has been built, on the unique singletonKey
//   index) instead of creating two documents; a duplicate-key error is
//   answered by reading again. Correctness does not depend on that index.

// Fixed _id for a settings document created by this store ("sitesettings"
// in hex).
export const SITE_SETTINGS_ID = new mongoose.Types.ObjectId('7369746573657474696e6773');

const MAX_ATTEMPTS = 5;
const CANDIDATES = Object.freeze({ $or: [{ singletonKey: SITE_SETTINGS_KEY }, { singletonKey: { $exists: false } }] });
// A string sorts after a missing value, so descending puts the keyed
// document first; then oldest first.
const RESOLUTION_ORDER = Object.freeze({ singletonKey: -1, _id: 1 });

export function isDuplicateKeyError(err) {
  return err?.code === 11000 || err?.code === 11001 || err?.codeName === 'DuplicateKey';
}

// Read-only. Returns the settings document (lean by default) or null.
// `select` is an optional Mongoose projection.
export function findSiteSettings({ lean = true, select } = {}) {
  let query = SiteSettingsModel.findOne(CANDIDATES).sort(RESOLUTION_ORDER);
  if (select) query = query.select(select);
  return lean ? query.lean() : query;
}

// Read-only. The filter that addresses the resolved settings document for
// raw collection writes (approval fencing and evidence release); when no
// document exists it matches nothing.
export async function siteSettingsTargetFilter() {
  const ref = await SiteSettingsModel.collection.findOne(CANDIDATES, { sort: RESOLUTION_ORDER, projection: { _id: 1 } });
  return ref ? { _id: ref._id } : { singletonKey: SITE_SETTINGS_KEY };
}

function loadById(id, lean) {
  const query = SiteSettingsModel.findById(id);
  return lean ? query.lean() : query;
}

// Returns the settings document, creating it (schema defaults plus
// `insertValues`, applied only on creation) when none exists. Hydrated by
// default; `lean: true` for a plain object.
export async function ensureSiteSettings({ lean = false, insertValues } = {}) {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const ref = await SiteSettingsModel.collection.findOne(CANDIDATES, { sort: RESOLUTION_ORDER, projection: { _id: 1, singletonKey: 1 } });
      if (ref) {
        if (ref.singletonKey !== SITE_SETTINGS_KEY) {
          // Adopt the existing document: only the key is added (raw write,
          // so updatedAt and every other field stay unchanged).
          // eslint-disable-next-line no-await-in-loop
          await SiteSettingsModel.collection.updateOne({ _id: ref._id, singletonKey: { $exists: false } }, { $set: { singletonKey: SITE_SETTINGS_KEY } });
        }
        // eslint-disable-next-line no-await-in-loop
        const doc = await loadById(ref._id, lean);
        if (doc) return doc;
        continue;
      }
      const created = SiteSettingsModel.findOneAndUpdate(
        { _id: SITE_SETTINGS_ID, singletonKey: SITE_SETTINGS_KEY },
        insertValues ? { $setOnInsert: insertValues } : {},
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      // eslint-disable-next-line no-await-in-loop
      return lean ? await created.lean() : await created;
    } catch (err) {
      // Another request created or adopted the document first: read again.
      if (!isDuplicateKeyError(err) || attempt === MAX_ATTEMPTS) throw err;
    }
  }
  throw new Error('The site settings document could not be resolved.');
}

// Applies a $set to the settings document (created first when none exists)
// and returns the updated document. Hydrated by default.
export async function updateSiteSettings(set, { lean = false } = {}) {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    // eslint-disable-next-line no-await-in-loop
    const current = await ensureSiteSettings({ lean: true });
    const query = SiteSettingsModel.findOneAndUpdate({ _id: current._id }, { $set: set }, { new: true });
    // eslint-disable-next-line no-await-in-loop
    const doc = lean ? await query.lean() : await query;
    if (doc) return doc;
  }
  throw new Error('The site settings document could not be updated.');
}
