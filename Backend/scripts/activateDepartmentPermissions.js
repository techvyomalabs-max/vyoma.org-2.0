import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { connectDb, disconnectDb } from '../src/config/db.js';
import { RoleModel } from '../src/modules/auth/role.model.js';
import { DEPARTMENT_ROLE_DEFINITIONS } from '../src/modules/auth/roleDefinitions.js';
import {
  DEPARTMENT_GRANT_SETS, GRANT_SET_STATUS, validateGrantSets, isExactPermissionSet,
} from '../src/modules/auth/departmentPermissionGrants.js';
import {
  LOCAL_PERMISSION_ENVIRONMENT, assertLocalDatabaseTarget, currentPermissionEnvironment, verifyPermissionEnvironment,
} from '../src/modules/auth/departmentPermissionEnvironment.js';
import { recordAudit } from '../src/modules/audit/audit.service.js';

// Controlled activation of an approved department permission grant set.
//
//   node scripts/activateDepartmentPermissions.js --role <roleKey> --grant-set <version> [--confirm]
//
// Safeguards:
// - Dry run unless --confirm is given; the dry run reports exactly what
//   would be added and writes nothing.
// - Only a grant set that is 'approved' AND approved for the 'local'
//   environment can be activated. Proposed sets are refused.
// - The permission environment must be verified as local: the environment
//   variable DEPARTMENT_PERMISSION_ENVIRONMENT=local, a non-production
//   runtime, a single local mongodb:// host with a named, non-protected
//   database, and a live connection that matches it exactly
//   (departmentPermissionEnvironment.js).
// - The stored role must exist (this script never creates roles) and must
//   hold EXACTLY the previous approved grant set (exact set comparison: no
//   duplicates, nothing missing, nothing extra); any other stored state
//   (drift, skipped version, manual edit) is refused.
// - Insert-preserving: permissions are only added ($addToSet), never removed.
//   The update is conditional on the exact stored permission array, so a
//   concurrent change makes it match nothing and the run is refused.
// - Idempotent: a role already exactly at the target grant set is a no-op.
// - Core roles (super_admin, admin) are never touched; wildcards,
//   non-grantable and blocked permissions are rejected by validateGrantSets().
// Removal is done by scripts/deactivateDepartmentPermissions.js.

export const ACTIVATION_ENVIRONMENT = LOCAL_PERMISSION_ENVIRONMENT;

export class ActivationRefusedError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ActivationRefusedError';
  }
}

function refuse(message) {
  throw new ActivationRefusedError(message);
}

// Kept for existing callers: the shared local target check, refusing with
// this script's error type.
export function assertLocalActivationTarget(uri) {
  try {
    return assertLocalDatabaseTarget(uri);
  } catch (err) {
    return refuse(err.message.replace(/^Limited to a local database/, 'Activation is limited to a local database'));
  }
}

export function planActivation({ roleKey, version, storedRole, grantSets = DEPARTMENT_GRANT_SETS, environment = ACTIVATION_ENVIRONMENT }) {
  const problems = validateGrantSets(grantSets);
  if (problems.length) refuse(`Grant-set table is invalid: ${problems.join('; ')}`);

  const sets = Object.prototype.hasOwnProperty.call(grantSets, roleKey) ? grantSets[roleKey] : null;
  if (!sets) refuse(`"${roleKey}" is not a department role with grant sets; core roles are never changed by this tool.`);

  const target = sets.find((grantSet) => grantSet.version === version);
  if (!target) refuse(`${roleKey} has no grant set v${version}.`);
  if (target.status !== GRANT_SET_STATUS.APPROVED) refuse(`${roleKey} v${version} is "${target.status}", not approved; it cannot be activated.`);

  if (!storedRole) refuse(`Role "${roleKey}" does not exist in this database; provision roles first (this tool never creates roles).`);
  const definition = DEPARTMENT_ROLE_DEFINITIONS.find((role) => role.key === roleKey);
  if (storedRole.mfaRequired !== false || (definition && storedRole.name !== definition.name)) {
    refuse(`Stored role "${roleKey}" differs from its definition (name or mfaRequired); review it before activating.`);
  }
  const stored = Array.isArray(storedRole.permissions) ? storedRole.permissions : [];
  if (stored.some((permission) => typeof permission !== 'string' || permission.includes('*'))) {
    refuse(`Stored role "${roleKey}" holds a wildcard or malformed permission; review it before activating.`);
  }

  if (isExactPermissionSet(stored, target.permissions)) {
    return { action: 'noop', roleKey, version, toAdd: [], expectedStored: stored, targetPermissions: [...target.permissions] };
  }

  if (!target.approvedEnvironments.includes(environment)) {
    refuse(`${roleKey} v${version} is not approved for the "${environment}" environment.`);
  }
  const previous = sets.find((grantSet) => grantSet.version === version - 1);
  if (!previous || previous.status !== GRANT_SET_STATUS.APPROVED) refuse(`${roleKey} v${version} has no approved previous grant set.`);
  if (!isExactPermissionSet(stored, previous.permissions)) {
    refuse(
      `Stored permissions of "${roleKey}" are not exactly v${previous.version} ` +
        `([${[...stored].sort().join(', ')}]); unexpected differences must be reviewed before activation.`
    );
  }

  return {
    action: 'add',
    roleKey,
    version,
    toAdd: target.permissions.filter((permission) => !stored.includes(permission)),
    expectedStored: stored,
    targetPermissions: [...target.permissions],
  };
}

export async function activateGrantSet({
  roleKey,
  version,
  confirm = false,
  grantSets = DEPARTMENT_GRANT_SETS,
  environment = ACTIVATION_ENVIRONMENT,
  verifiedEnvironment = currentPermissionEnvironment(),
  actor = { _id: null, email: 'cli:activate-department-permissions' },
}) {
  if (verifiedEnvironment !== environment) {
    refuse(`The permission environment is not verified as "${environment}" (DEPARTMENT_PERMISSION_ENVIRONMENT, a local database and a matching live connection are required); nothing was read or written.`);
  }
  const storedRole = await RoleModel.findOne({ key: roleKey }).lean();
  const plan = planActivation({ roleKey, version, storedRole, grantSets, environment });
  if (plan.action === 'noop') return { ...plan, written: false, dryRun: !confirm };
  if (!confirm) return { ...plan, written: false, dryRun: true };

  // Conditional on the exact stored array (order and content) and the
  // expected MFA flag: any concurrent change makes this match nothing.
  const result = await RoleModel.updateOne(
    { _id: storedRole._id, key: roleKey, permissions: plan.expectedStored, mfaRequired: false },
    { $addToSet: { permissions: { $each: plan.toAdd } } }
  );
  if (result.matchedCount !== 1) refuse(`"${roleKey}" changed while activating; nothing was written. Re-run the dry run.`);

  const after = await RoleModel.findById(storedRole._id).lean();
  if (!isExactPermissionSet(after.permissions, plan.targetPermissions)) {
    refuse(`Post-activation check failed for "${roleKey}": stored permissions do not equal v${version}. Review immediately.`);
  }

  await recordAudit({
    actor,
    action: 'roles.permissions_activated',
    targetType: 'Role',
    targetId: storedRole._id,
    details: { roleKey, version, added: plan.toAdd, environment },
  });
  return { ...plan, written: true, dryRun: false, storedAfter: after.permissions };
}

// Shared by the activation and deactivation commands: verifies the target
// before connecting and the live connection afterwards.
//
// Automatic collection and index creation are switched off for the whole
// run, so connecting never writes to the database by itself: a dry run (or a
// refused run) leaves it exactly as it was, and a confirmed run writes only
// the role update and its audit entry. Indexes remain the server's job. The
// previous process-wide settings are restored afterwards.
export async function withVerifiedLocalDatabase(run, { mongodbUri = env.mongodbUri, onRefuse = refuse } = {}) {
  let target;
  try {
    target = assertLocalDatabaseTarget(mongodbUri);
  } catch (err) {
    return onRefuse(err.message);
  }
  const previous = { autoIndex: mongoose.get('autoIndex'), autoCreate: mongoose.get('autoCreate') };
  mongoose.set('autoIndex', false);
  mongoose.set('autoCreate', false);
  try {
    await connectDb();
    try {
      const conn = RoleModel.db;
      const verified = verifyPermissionEnvironment({ connection: conn });
      if (verified.environment !== LOCAL_PERMISSION_ENVIRONMENT) {
        return onRefuse(`The permission environment could not be verified as local (${verified.problem}); set DEPARTMENT_PERMISSION_ENVIRONMENT=local for a local database. Nothing was written.`);
      }
      return await run(target);
    } finally {
      await disconnectDb();
    }
  } finally {
    mongoose.set('autoIndex', previous.autoIndex);
    mongoose.set('autoCreate', previous.autoCreate);
  }
}

function parseArgs(argv) {
  const args = { confirm: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--confirm') args.confirm = true;
    else if (argv[i] === '--role') args.roleKey = argv[++i];
    else if (argv[i] === '--grant-set') args.version = Number(argv[++i]);
    else refuse(`Unknown argument "${argv[i]}".`);
  }
  if (!args.roleKey || !Number.isInteger(args.version)) refuse('Usage: --role <roleKey> --grant-set <version> [--confirm]');
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  await withVerifiedLocalDatabase(async (target) => {
    const outcome = await activateGrantSet(args);
    console.log(JSON.stringify({ target: `${target.host}:${target.port}/${target.dbName}`, ...outcome }, null, 2));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(`[activate-department-permissions] ${err.name === 'ActivationRefusedError' ? 'refused' : 'failed'}: ${err.message}`);
      process.exit(1);
    });
}
