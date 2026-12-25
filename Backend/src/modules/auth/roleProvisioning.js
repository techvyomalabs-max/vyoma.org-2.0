import { RoleModel } from './role.model.js';
import { ROLE_DEFINITIONS, DEPARTMENT_ROLE_KEYS } from './roleDefinitions.js';
import { grantSetsFor, isExactPermissionSet, isGrantSetApprovedFor } from './departmentPermissionGrants.js';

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
//
// Department roles: a stored permission list that EXACTLY equals one of the
// role's own grant sets approved for the verified permission environment
// (departmentPermissionGrants.js) is an approved state, not drift. The
// caller passes that environment explicitly, after the live database
// connection has been verified; without one (null, the default) only the
// baseline definition is accepted -- fail closed. Anything else (unknown or
// extra permissions, wildcards, a set approved only for another environment,
// core-role differences) is reported exactly as before.

const DUPLICATE_KEY_ERROR = 11000;

function sortedDifference(values, exclude) {
  return values.filter((value) => !exclude.includes(value)).sort();
}

// The grant set of a department role that its stored permissions exactly
// equal and that is approved for the given verified environment; null
// otherwise. Always null for core roles; with no environment only the
// baseline (version 1) can match. Exported for direct testing.
export function approvedGrantSetMatch(roleKey, storedPermissions, environment = null) {
  if (!DEPARTMENT_ROLE_KEYS.includes(roleKey)) return null;
  const sets = grantSetsFor(roleKey);
  if (!sets) return null;
  return (
    sets.find((grantSet) => isGrantSetApprovedFor(grantSet, environment) && isExactPermissionSet(storedPermissions, grantSet.permissions)) ||
    null
  );
}

// Pure comparison, exported for direct testing. `environment` is the
// verified permission environment, or null (fail closed).
export function detectRoleDrift(definitions, storedRoles, { environment = null } = {}) {
  const storedByKey = new Map(storedRoles.map((role) => [role.key, role]));
  const drift = [];

  for (const definition of definitions) {
    const stored = storedByKey.get(definition.key);
    if (!stored) continue;

    const storedPermissions = Array.isArray(stored.permissions) ? stored.permissions : [];
    // An exact match with an approved grant set becomes the reference for
    // the permission comparison; name and MFA are still compared with the
    // definition.
    const approvedSet = approvedGrantSetMatch(definition.key, stored.permissions, environment);
    const expectedPermissions = approvedSet ? approvedSet.permissions : definition.permissions;
    const extraPermissions = sortedDifference(storedPermissions, expectedPermissions);
    const missingPermissions = sortedDifference(expectedPermissions, storedPermissions);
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

export async function provisionRoles({ definitions = ROLE_DEFINITIONS, logger = console, environment = null } = {}) {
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
    drift: detectRoleDrift(definitions, storedRoles, { environment }),
    unrecognized: storedRoles.map((role) => role.key).filter((key) => !definedKeys.has(key)).sort(),
    // Department roles whose stored permissions exactly equal a grant set
    // above the baseline that is approved for the verified environment.
    approvedGrantSets: storedRoles
      .filter((role) => definedKeys.has(role.key))
      .map((role) => ({ key: role.key, grantSet: approvedGrantSetMatch(role.key, role.permissions, environment) }))
      .filter(({ grantSet }) => grantSet && grantSet.version > 1)
      .map(({ key, grantSet }) => ({ key, version: grantSet.version }))
      .sort((a, b) => a.key.localeCompare(b.key)),
  };

  logReport(report, logger);
  for (const { key, version } of report.approvedGrantSets) {
    logger.log?.(`[roles] stored role "${key}" matches grant set v${version}, approved for the verified "${environment}" permission environment.`);
  }
  return report;
}

export function formatProvisioningSummary({ inserted, existing }) {
  return `inserted [${inserted.join(', ') || 'none'}]; already present [${existing.join(', ') || 'none'}]`;
}
