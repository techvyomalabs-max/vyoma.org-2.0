import { RoleModel } from './role.model.js';
import { ROLE_DEFINITIONS } from './roleDefinitions.js';

// Insert-only, idempotent role provisioning.
//
// For each definition, a role record is inserted only when no record with
// that key exists. An existing record is never modified, in any field:
// - The write is a single upsert whose only operator is $setOnInsert, so it
//   is a no-op when the key already exists.
// - Mongoose's automatic timestamps are disabled for this call (they would
//   otherwise add a `$set: { updatedAt }` that touches existing records);
//   createdAt/updatedAt are set inside $setOnInsert instead.
// - Concurrent initialisation (several processes starting at once) is safe:
//   the unique index on `key` rejects a second insert of the same key, and
//   that duplicate-key error is treated as "already exists".
//
// After inserting, stored records are compared with their definitions and
// any difference is reported, never corrected. Differences that would grant
// more access than the approved definition are logged at error level so
// they cannot pass unnoticed. No user/administrator records are read or
// written here.

const DUPLICATE_KEY_ERROR = 11000;

function sortedDifference(values, exclude) {
  return values.filter((value) => !exclude.includes(value)).sort();
}

// Pure comparison, exported for direct testing.
export function detectRoleDrift(definitions, storedRoles) {
  const storedByKey = new Map(storedRoles.map((role) => [role.key, role]));
  const drift = [];

  for (const definition of definitions) {
    const stored = storedByKey.get(definition.key);
    if (!stored) continue;

    const storedPermissions = Array.isArray(stored.permissions) ? stored.permissions : [];
    const extraPermissions = sortedDifference(storedPermissions, definition.permissions);
    const missingPermissions = sortedDifference(definition.permissions, storedPermissions);
    const storedMfaRequired = Boolean(stored.mfaRequired);
    const mfaRequiredDiffers = storedMfaRequired !== definition.mfaRequired;
    const nameDiffers = stored.name !== definition.name;

    if (!extraPermissions.length && !missingPermissions.length && !mfaRequiredDiffers && !nameDiffers) continue;

    // A definition holding '*' already grants everything, so extra stored
    // entries cannot widen it. Otherwise any extra permission, or a weaker
    // MFA requirement than defined, grants more than was approved.
    const widensPermissions = extraPermissions.length > 0 && !definition.permissions.includes('*');
    const weakensMfa = definition.mfaRequired && !storedMfaRequired;

    drift.push({
      key: definition.key,
      extraPermissions,
      missingPermissions,
      mfaRequired: { expected: definition.mfaRequired, stored: storedMfaRequired },
      name: { expected: definition.name, stored: stored.name },
      privilegeExpanding: widensPermissions || weakensMfa,
    });
  }

  return drift;
}

function logReport({ drift, unrecognized }, logger) {
  for (const entry of drift) {
    const details =
      `extra permissions: [${entry.extraPermissions.join(', ')}], ` +
      `missing permissions: [${entry.missingPermissions.join(', ')}], ` +
      `mfaRequired expected ${entry.mfaRequired.expected} / stored ${entry.mfaRequired.stored}`;
    if (entry.privilegeExpanding) {
      logger.error(
        `[roles] SECURITY REVIEW REQUIRED: stored role "${entry.key}" grants more access than its approved definition (${details}). ` +
          'The stored record was not modified; review and correct it manually.'
      );
    } else {
      logger.warn(`[roles] stored role "${entry.key}" differs from its definition (${details}). The stored record was not modified.`);
    }
  }
  if (unrecognized.length) {
    logger.warn(`[roles] stored roles with no definition (left unchanged): ${unrecognized.join(', ')}`);
  }
}

export async function provisionRoles({ definitions = ROLE_DEFINITIONS, logger = console } = {}) {
  const inserted = [];
  const existing = [];

  // Wait for the unique index on `key`, which Mongoose otherwise builds in
  // the background. On a brand-new database this is what makes concurrent
  // initialisation safe. A failure here is reported but not fatal: the
  // insert-only guarantee below does not depend on the index, only the
  // duplicate-prevention under concurrency does.
  try {
    await RoleModel.init();
  } catch (err) {
    logger.error(`[roles] unique index on roles.key could not be confirmed (${err?.name || 'Error'}); concurrent initialisation is not protected.`);
  }

  for (const definition of definitions) {
    const now = new Date();
    try {
      // eslint-disable-next-line no-await-in-loop
      const result = await RoleModel.updateOne(
        { key: definition.key },
        {
          $setOnInsert: {
            name: definition.name,
            permissions: [...definition.permissions],
            mfaRequired: definition.mfaRequired,
            createdAt: now,
            updatedAt: now,
          },
        },
        { upsert: true, timestamps: false }
      );
      if (result.upsertedCount === 1) inserted.push(definition.key);
      else existing.push(definition.key);
    } catch (err) {
      if (err?.code !== DUPLICATE_KEY_ERROR) throw err;
      existing.push(definition.key);
    }
  }

  const storedRoles = await RoleModel.find({}, { key: 1, name: 1, permissions: 1, mfaRequired: 1 }).lean();
  const definedKeys = new Set(definitions.map((definition) => definition.key));
  const report = {
    inserted,
    existing,
    drift: detectRoleDrift(definitions, storedRoles),
    unrecognized: storedRoles.map((role) => role.key).filter((key) => !definedKeys.has(key)).sort(),
  };

  logReport(report, logger);
  return report;
}

export function formatProvisioningSummary({ inserted, existing }) {
  return `inserted [${inserted.join(', ') || 'none'}]; already present [${existing.join(', ') || 'none'}]`;
}
