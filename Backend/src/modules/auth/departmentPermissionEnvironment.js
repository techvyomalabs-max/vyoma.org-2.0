import { assertSafeMongoConnectionUri } from '../../config/protectedDbGuard.js';

// The permission environment decides which approved department grant sets
// may widen the permission cap (departmentPermissionGrants.js). Version 1
// (dashboard only) applies everywhere; any later version applies ONLY where
// it is approved for the environment this server has verified itself to be.
//
// Fail closed: anything other than a fully verified environment gives NO
// environment, and so the dashboard-only cap:
//   - DEPARTMENT_PERMISSION_ENVIRONMENT missing, empty or not a known value;
//   - 'local' declared while NODE_ENV is 'production';
//   - 'local' declared but MONGODB_URI is not a single local mongodb:// host
//     with a named, non-protected database;
//   - the live database connection does not match that URI (checked once the
//     server is connected, see verifyPermissionEnvironment);
//   - the configuration changed after verification.
// A local approval therefore can never widen permissions on a server that is
// connected to anything other than a local database.

export const PERMISSION_ENVIRONMENT_VARIABLE = 'DEPARTMENT_PERMISSION_ENVIRONMENT';
export const LOCAL_PERMISSION_ENVIRONMENT = 'local';
// Environments a grant set may be approved for. Only 'local' exists until
// another environment is separately approved (it would need its own
// verification rule here).
export const KNOWN_PERMISSION_ENVIRONMENTS = Object.freeze([LOCAL_PERMISSION_ENVIRONMENT]);

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

export class LocalTargetError extends Error {
  constructor(message) {
    super(message);
    this.name = 'LocalTargetError';
  }
}

// A single local mongodb:// host with a named, non-protected database.
// Returns { host, port, dbName } or throws LocalTargetError.
export function assertLocalDatabaseTarget(uri) {
  let parsed;
  try {
    parsed = new URL(uri);
  } catch {
    throw new LocalTargetError('The MongoDB connection string is missing or cannot be parsed.');
  }
  if (parsed.protocol !== 'mongodb:') throw new LocalTargetError(`Only a local mongodb:// target is allowed (got "${parsed.protocol}").`);
  if (parsed.host.includes(',')) throw new LocalTargetError('Multi-host connection strings are not allowed.');
  if (!LOCAL_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new LocalTargetError(`Limited to a local database until another environment is approved (host "${parsed.hostname}").`);
  }
  let dbName;
  try {
    dbName = assertSafeMongoConnectionUri(uri, { label: 'permission environment' });
  } catch (err) {
    throw new LocalTargetError(err.message);
  }
  return { host: parsed.hostname.toLowerCase().replace(/^\[|\]$/g, ''), port: Number(parsed.port || 27017), dbName };
}

// What the configuration declares: { environment, target, problem }.
export function declaredPermissionEnvironment(source = process.env) {
  const raw = source[PERMISSION_ENVIRONMENT_VARIABLE];
  if (raw === undefined || raw === '') return { environment: null, target: null, problem: 'not-set' };
  if (!KNOWN_PERMISSION_ENVIRONMENTS.includes(raw)) return { environment: null, target: null, problem: 'invalid-value' };
  if (source.NODE_ENV === 'production') return { environment: null, target: null, problem: 'production-runtime' };
  try {
    return { environment: LOCAL_PERMISSION_ENVIRONMENT, target: assertLocalDatabaseTarget(source.MONGODB_URI), problem: null };
  } catch {
    return { environment: null, target: null, problem: 'not-a-local-database' };
  }
}

const targetKey = (t) => `${t.host}:${t.port}/${t.dbName}`;
const normaliseHost = (h) => String(h || '').toLowerCase().replace(/^\[|\]$/g, '');

let verified = null; // { environment, key } once the live connection matched

// Called once the database is connected (server start, CLI tools). Compares
// the live connection with the declared local target; only a match verifies
// the environment. Returns { environment, problem }.
export function verifyPermissionEnvironment({ connection, source = process.env } = {}) {
  verified = null;
  const declared = declaredPermissionEnvironment(source);
  if (!declared.environment) return { environment: null, problem: declared.problem };
  if (!connection || normaliseHost(connection.host) !== declared.target.host || connection.name !== declared.target.dbName) {
    return { environment: null, problem: 'connection-mismatch' };
  }
  const port = Number(connection.port || 27017);
  if (port !== declared.target.port) return { environment: null, problem: 'connection-mismatch' };
  verified = { environment: declared.environment, key: targetKey(declared.target) };
  return { environment: declared.environment, problem: null };
}

// The environment the cap may use right now: the verified one, and only while
// the configuration still declares exactly what was verified. Otherwise null.
export function currentPermissionEnvironment(source = process.env) {
  if (!verified) return null;
  const declared = declaredPermissionEnvironment(source);
  if (declared.environment !== verified.environment || !declared.target || targetKey(declared.target) !== verified.key) return null;
  return verified.environment;
}

export function describePermissionEnvironment(source = process.env) {
  const current = currentPermissionEnvironment(source);
  if (current) return `department permission environment: ${current} (verified ${verified.key}); grant sets approved for "${current}" apply`;
  const { problem } = declaredPermissionEnvironment(source);
  const reason = problem || (verified ? 'configuration changed since verification' : 'not verified');
  return `department permission environment: none (${reason}); dashboard-only permission cap`;
}

export function resetPermissionEnvironmentForTests() {
  verified = null;
}
