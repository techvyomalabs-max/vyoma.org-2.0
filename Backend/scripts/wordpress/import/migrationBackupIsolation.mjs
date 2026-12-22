// Backup-destination guard for migration scripts under automated tests.
//
// Several migration scripts write a pre-change JSON backup to a fixed,
// persistent location (an evidence directory outside the repository, or
// Backend/scripts/reports inside it). When their test suites exercise the
// commit path, those writes must never reach a real location. This module
// makes that fail closed:
//
//   - Outside the automated test runner every function here is a no-op, so
//     command-line migrations behave exactly as before.
//   - Inside it, a backup directory must lie strictly inside the system
//     temporary directory (never the temporary directory itself), checked
//     both lexically and after resolving symbolic links and junctions on the
//     nearest existing ancestor, and a backup file must not already exist
//     (no overwrite, and no write through a pre-existing link).
//
// Tests therefore pass a directory they own, created with
// fs.mkdtempSync(path.join(os.tmpdir(), '<prefix>-')).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// True inside an automated test process. Node's test runner sets
// NODE_TEST_CONTEXT in every test-file process, and child processes started
// by a test inherit it with the rest of the environment; NODE_ENV=test and
// a --test flag on this process cover the remaining ways tests are run. A
// normal command-line migration matches none of these.
export function isAutomatedTestProcess({ env = process.env, execArgv = process.execArgv } = {}) {
  return Boolean(env.NODE_TEST_CONTEXT) || env.NODE_ENV === 'test' || (Array.isArray(execArgv) && execArgv.includes('--test'));
}

export class MigrationBackupDestinationError extends Error {
  constructor(target, reason) {
    super(
      `Refusing to write a migration backup to "${target}" while running under the automated test runner (${reason}). ` +
        'Tests must pass a test-owned directory created with fs.mkdtempSync(path.join(os.tmpdir(), ...)).'
    );
    this.name = 'MigrationBackupDestinationError';
    this.code = 'MIGRATION_BACKUP_DESTINATION_REFUSED';
  }
}

function comparable(p, platform) {
  const resolved = path.resolve(p);
  return platform === 'win32' ? resolved.toLowerCase() : resolved;
}

// Strictly inside: the same path as the root is NOT inside it.
function isStrictlyInside(candidate, root, platform) {
  const rel = path.relative(comparable(root, platform), comparable(candidate, platform));
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

// Canonical form of a path that may not exist yet: resolves links and
// junctions on its nearest existing ancestor and re-appends the rest, so a
// not-yet-created directory beneath a redirected parent is judged by where
// it would really be created.
function canonicalPath(p) {
  let current = path.resolve(p);
  const rest = [];
  for (;;) {
    let exists = true;
    try {
      fs.lstatSync(current);
    } catch {
      exists = false;
    }
    if (exists) return path.join(fs.realpathSync.native(current), ...rest);
    const parent = path.dirname(current);
    if (parent === current) return path.join(current, ...rest);
    rest.unshift(path.basename(current));
    current = parent;
  }
}

// Returns backupDir unchanged when allowed; throws when refused.
export function assertMigrationBackupDirAllowed(backupDir, { env, execArgv, tmpRoot = os.tmpdir(), platform = process.platform } = {}) {
  if (!isAutomatedTestProcess({ env, execArgv })) return backupDir;
  if (typeof backupDir !== 'string' || backupDir.trim() === '') throw new MigrationBackupDestinationError(String(backupDir), 'no directory given');
  // Lexical check first, so a persistent location is refused without even
  // being inspected on disk.
  if (!isStrictlyInside(backupDir, tmpRoot, platform)) throw new MigrationBackupDestinationError(backupDir, 'not inside the temporary directory');
  if (!isStrictlyInside(canonicalPath(backupDir), canonicalPath(tmpRoot), platform)) {
    throw new MigrationBackupDestinationError(backupDir, 'resolves outside the temporary directory');
  }
  return backupDir;
}

// Checks the backup FILE immediately before it is written: its directory
// must be allowed and the file must not exist yet, so a test can never
// overwrite an existing file or write through a pre-existing link.
export function assertMigrationBackupFileAllowed(backupPath, options = {}) {
  if (!isAutomatedTestProcess({ env: options.env, execArgv: options.execArgv })) return backupPath;
  if (typeof backupPath !== 'string' || backupPath.trim() === '') throw new MigrationBackupDestinationError(String(backupPath), 'no file given');
  assertMigrationBackupDirAllowed(path.dirname(backupPath), options);
  let existing = null;
  try {
    existing = fs.lstatSync(backupPath);
  } catch {
    existing = null;
  }
  if (existing) throw new MigrationBackupDestinationError(backupPath, existing.isSymbolicLink() ? 'the file is a link' : 'the file already exists');
  return backupPath;
}
