import { pathToFileURL } from 'node:url';
import { RoleModel } from '../src/modules/auth/role.model.js';
import { DEPARTMENT_ROLE_DEFINITIONS } from '../src/modules/auth/roleDefinitions.js';
import {
  DEPARTMENT_GRANT_SETS, GRANT_SET_STATUS, validateGrantSets, isExactPermissionSet,
} from '../src/modules/auth/departmentPermissionGrants.js';
import { LOCAL_PERMISSION_ENVIRONMENT, currentPermissionEnvironment } from '../src/modules/auth/departmentPermissionEnvironment.js';
import { recordAudit } from '../src/modules/audit/audit.service.js';
import { withVerifiedLocalDatabase } from './activateDepartmentPermissions.js';

// Controlled rollback of a department role's stored permissions to an
// earlier grant set (normally version 1, dashboard only).
//
//   node scripts/deactivateDepartmentPermissions.js --role <roleKey> --to-grant-set <version> [--confirm]
//
// Safeguards:
// - Dry run unless --confirm is given; the dry run reports exactly what
//   would be removed and writes nothing.
// - Local only: the same verified local permission environment as activation
//   (environment variable, non-production runtime, local named
//   non-protected database, matching live connection).
// - Exact state: the stored permissions must EXACTLY equal one grant set
//   version above the target (no duplicates, nothing missing, nothing extra,
//   no wildcard or malformed entry). Any other stored state is refused for
//   review; this tool never guesses which permissions to remove.
// - The target must be version 1 or a set approved for the local
//   environment, and every target permission must already be stored (the
//   rollback only removes).
// - Atomic: one update conditional on the role id, key, MFA flag and the
//   exact stored array, so a concurrent change makes it match nothing.
// - Idempotent: a role already exactly at the target is a no-op.
// - Audited ('roles.permissions_deactivated'); super_admin and admin, and
//   any role without grant sets, are never touched.
// Effect on sessions: department permissions are re-read and capped on every
// request, so the next request of any existing session already has the
// reduced set (see requireAuth).

export class DeactivationRefusedError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DeactivationRefusedError';
  }
}

function refuse(message) {
  throw new DeactivationRefusedError(message);
}

export function planDeactivation({ roleKey, toVersion, storedRole, grantSets = DEPARTMENT_GRANT_SETS, environment = LOCAL_PERMISSION_ENVIRONMENT }) {
  const problems = validateGrantSets(grantSets);
  if (problems.length) refuse(`Grant-set table is invalid: ${problems.join('; ')}`);

  const sets = Object.prototype.hasOwnProperty.call(grantSets, roleKey) ? grantSets[roleKey] : null;
  if (!sets) refuse(`"${roleKey}" is not a department role with grant sets; core roles are never changed by this tool.`);

  const target = sets.find((grantSet) => grantSet.version === toVersion);
  if (!target) refuse(`${roleKey} has no grant set v${toVersion}.`);
  const targetAllowed = target.version === 1
    ? target.status === GRANT_SET_STATUS.APPROVED
    : target.status === GRANT_SET_STATUS.APPROVED && target.approvedEnvironments.includes(environment);
  if (!targetAllowed) refuse(`${roleKey} v${toVersion} is not the baseline or approved for "${environment}"; roll back to v1 or an approved set.`);

  if (!storedRole) refuse(`Role "${roleKey}" does not exist in this database.`);
  const definition = DEPARTMENT_ROLE_DEFINITIONS.find((role) => role.key === roleKey);
  if (storedRole.mfaRequired !== false || (definition && storedRole.name !== definition.name)) {
    refuse(`Stored role "${roleKey}" differs from its definition (name or mfaRequired); review it before changing permissions.`);
  }
  const stored = storedRole.permissions;
  if (!Array.isArray(stored) || stored.some((p) => typeof p !== 'string' || !p || p.includes('*'))) {
    refuse(`Stored role "${roleKey}" holds a wildcard or malformed permission list; review it before changing permissions.`);
  }

  if (isExactPermissionSet(stored, target.permissions)) {
    return { action: 'noop', roleKey, fromVersion: toVersion, toVersion, toRemove: [], expectedStored: stored, targetPermissions: [...target.permissions] };
  }

  // The stored role must be exactly one known version above the target.
  const current = sets.find((grantSet) => grantSet.version > toVersion && isExactPermissionSet(stored, grantSet.permissions));
  if (!current) {
    refuse(
      `Stored permissions of "${roleKey}" ([${[...stored].sort().join(', ')}]) are not exactly any grant set above v${toVersion}; ` +
        'unexpected differences must be reviewed. Nothing was changed.'
    );
  }
  const missing = target.permissions.filter((p) => !stored.includes(p));
  if (missing.length) refuse(`Rolling back would add [${missing.join(', ')}]; this tool only removes permissions.`);

  return {
    action: 'remove',
    roleKey,
    fromVersion: current.version,
    toVersion,
    toRemove: stored.filter((p) => !target.permissions.includes(p)).sort(),
    expectedStored: stored,
    targetPermissions: [...target.permissions],
  };
}

export async function deactivateGrantSet({
  roleKey,
  toVersion,
  confirm = false,
  grantSets = DEPARTMENT_GRANT_SETS,
  environment = LOCAL_PERMISSION_ENVIRONMENT,
  verifiedEnvironment = currentPermissionEnvironment(),
  actor = { _id: null, email: 'cli:deactivate-department-permissions' },
}) {
  if (verifiedEnvironment !== environment) {
    refuse(`The permission environment is not verified as "${environment}"; nothing was read or written.`);
  }
  const storedRole = await RoleModel.findOne({ key: roleKey }).lean();
  const plan = planDeactivation({ roleKey, toVersion, storedRole, grantSets, environment });
  if (plan.action === 'noop') return { ...plan, written: false, dryRun: !confirm };
  if (!confirm) return { ...plan, written: false, dryRun: true };

  const result = await RoleModel.updateOne(
    { _id: storedRole._id, key: roleKey, permissions: plan.expectedStored, mfaRequired: false },
    { $set: { permissions: plan.targetPermissions } }
  );
  if (result.matchedCount !== 1) refuse(`"${roleKey}" changed while rolling back; nothing was written. Re-run the dry run.`);

  const after = await RoleModel.findById(storedRole._id).lean();
  if (!isExactPermissionSet(after.permissions, plan.targetPermissions)) {
    refuse(`Post-rollback check failed for "${roleKey}": stored permissions do not equal v${toVersion}. Review immediately.`);
  }

  await recordAudit({
    actor,
    action: 'roles.permissions_deactivated',
    targetType: 'Role',
    targetId: storedRole._id,
    details: { roleKey, fromVersion: plan.fromVersion, toVersion, removed: plan.toRemove, environment },
  });
  return { ...plan, written: true, dryRun: false, storedAfter: after.permissions };
}

function parseArgs(argv) {
  const args = { confirm: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--confirm') args.confirm = true;
    else if (argv[i] === '--role') args.roleKey = argv[++i];
    else if (argv[i] === '--to-grant-set') args.toVersion = Number(argv[++i]);
    else refuse(`Unknown argument "${argv[i]}".`);
  }
  if (!args.roleKey || !Number.isInteger(args.toVersion)) refuse('Usage: --role <roleKey> --to-grant-set <version> [--confirm]');
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  await withVerifiedLocalDatabase(
    async (target) => {
      const outcome = await deactivateGrantSet(args);
      console.log(JSON.stringify({ target: `${target.host}:${target.port}/${target.dbName}`, ...outcome }, null, 2));
    },
    { onRefuse: refuse }
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(`[deactivate-department-permissions] ${err.name === 'DeactivationRefusedError' ? 'refused' : 'failed'}: ${err.message}`);
      process.exit(1);
    });
}
