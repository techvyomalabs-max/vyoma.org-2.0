// Regression tests for the migration backup-destination guard
// (scripts/wordpress/import/migrationBackupIsolation.mjs). Everything here
// works inside directories this file creates under the system temporary
// directory and removes afterwards; persistent locations are only ever
// passed as strings and refused before they are inspected on disk.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  isAutomatedTestProcess,
  assertMigrationBackupDirAllowed,
  assertMigrationBackupFileAllowed,
  MigrationBackupDestinationError,
} from '../../../scripts/wordpress/import/migrationBackupIsolation.mjs';
import { writeContentBackup } from '../../../scripts/wordpress/import/teamCmsReferenceMigration.mjs';

const GUARD_MODULE = fileURLToPath(new URL('../../../scripts/wordpress/import/migrationBackupIsolation.mjs', import.meta.url));
const IMPORT_DIR = path.dirname(GUARD_MODULE);
const REPORTS_DIR = fileURLToPath(new URL('../../../scripts/reports/', import.meta.url));
const PERSISTENT_DESTINATIONS = [
  'E:\\vyoma-migration-backups',
  'C:\\Users\\Dell\\vyoma-migration-backups',
  REPORTS_DIR,
];
const OUTSIDE_TESTS = { env: {}, execArgv: [] };

const ownedDirs = new Set();
after(() => {
  for (const dir of ownedDirs) fs.rmSync(dir, { recursive: true, force: true });
});
function ownedDir(label) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `migration-backup-isolation-${label}-`));
  ownedDirs.add(dir);
  return dir;
}

const refused = (fn) => assert.throws(fn, (err) => err instanceof MigrationBackupDestinationError && err.code === 'MIGRATION_BACKUP_DESTINATION_REFUSED');

test('the automated test runner is detected in this process, and a plain command-line process is not', () => {
  assert.equal(isAutomatedTestProcess(), true);
  assert.equal(isAutomatedTestProcess(OUTSIDE_TESTS), false);
  assert.equal(isAutomatedTestProcess({ env: { NODE_ENV: 'test' }, execArgv: [] }), true);
  assert.equal(isAutomatedTestProcess({ env: {}, execArgv: ['--test'] }), true);
  assert.equal(isAutomatedTestProcess({ env: { NODE_ENV: 'development' }, execArgv: [] }), false);
});

test('persistent backup destinations are refused under the test runner', () => {
  for (const destination of PERSISTENT_DESTINATIONS) {
    refused(() => assertMigrationBackupDirAllowed(destination));
    refused(() => assertMigrationBackupFileAllowed(path.join(destination, 'example-migration-backup-2026-01-01T00-00-00-000Z.json')));
  }
});

test('the temporary directory itself, empty values and non-strings are refused', () => {
  refused(() => assertMigrationBackupDirAllowed(os.tmpdir()));
  refused(() => assertMigrationBackupDirAllowed(`${os.tmpdir()}${path.sep}`));
  refused(() => assertMigrationBackupDirAllowed(''));
  refused(() => assertMigrationBackupDirAllowed('   '));
  refused(() => assertMigrationBackupDirAllowed(undefined));
  refused(() => assertMigrationBackupDirAllowed(null));
  refused(() => assertMigrationBackupFileAllowed(''));
});

test('path traversal out of the temporary directory is refused', () => {
  const dir = ownedDir('traversal');
  refused(() => assertMigrationBackupDirAllowed(path.join(dir, '..', '..', 'escaped')));
  refused(() => assertMigrationBackupDirAllowed(`${dir}${path.sep}..${path.sep}..${path.sep}..${path.sep}escaped`));
  refused(() => assertMigrationBackupDirAllowed(path.join(os.tmpdir(), '..', 'escaped')));
  refused(() => assertMigrationBackupFileAllowed(path.join(dir, '..', '..', 'escaped.json')));
});

test('a test-owned temporary directory and a not-yet-existing directory beneath it are accepted', () => {
  const dir = ownedDir('valid');
  assert.equal(assertMigrationBackupDirAllowed(dir), dir);
  const nested = path.join(dir, 'not', 'created', 'yet');
  assert.equal(assertMigrationBackupDirAllowed(nested), nested);
  assert.equal(fs.existsSync(nested), false, 'the guard never creates anything');
  const file = path.join(dir, 'example-migration-backup.json');
  assert.equal(assertMigrationBackupFileAllowed(file), file);
});

test('Windows and Linux path handling', () => {
  const dir = ownedDir('case');
  if (process.platform === 'win32') {
    // NTFS is case-insensitive: a differently cased spelling of the same
    // owned directory is the same directory and is accepted.
    assert.equal(assertMigrationBackupDirAllowed(dir.toUpperCase()), dir.toUpperCase());
    // A drive-letter destination is absolute on Windows and refused.
    refused(() => assertMigrationBackupDirAllowed('E:\\vyoma-migration-backups'));
  } else {
    // On Linux and macOS a Windows drive path is a RELATIVE name that would
    // create a folder beside the working directory; it is refused because
    // it does not resolve inside the temporary directory.
    assert.equal(path.isAbsolute('E:\\vyoma-migration-backups'), false);
    refused(() => assertMigrationBackupDirAllowed('E:\\vyoma-migration-backups'));
    // Linux paths are case-sensitive: an upper-cased spelling is another
    // path and is refused unless it really lies inside the temporary root.
    if (dir.toUpperCase() !== dir) refused(() => assertMigrationBackupDirAllowed(dir.toUpperCase(), { platform: 'linux' }));
  }
});

test('a link or junction inside the temporary root that points outside it is refused, including paths not yet created beneath it', (t) => {
  const base = ownedDir('links');
  const root = path.join(base, 'root');
  const outside = path.join(base, 'outside');
  fs.mkdirSync(root);
  fs.mkdirSync(outside);
  const link = path.join(root, 'redirected');
  try {
    fs.symlinkSync(outside, link, process.platform === 'win32' ? 'junction' : 'dir');
  } catch (err) {
    return t.skip(`directory links cannot be created here (${err.code}); covered by the canonical-path check`);
  }
  // Lexically inside `root`, canonically outside it.
  refused(() => assertMigrationBackupDirAllowed(link, { tmpRoot: root }));
  refused(() => assertMigrationBackupDirAllowed(path.join(link, 'new', 'deeper'), { tmpRoot: root }));
  refused(() => assertMigrationBackupFileAllowed(path.join(link, 'backup.json'), { tmpRoot: root }));
  // A real sub-directory of the same root is still accepted.
  const real = path.join(root, 'real', 'new');
  assert.equal(assertMigrationBackupDirAllowed(real, { tmpRoot: root }), real);
  fs.unlinkSync(link);
});

test('an existing backup file, or a link in the file position, is never written to', (t) => {
  const dir = ownedDir('files');
  const existing = path.join(dir, 'existing-migration-backup.json');
  fs.writeFileSync(existing, '{}\n');
  refused(() => assertMigrationBackupFileAllowed(existing));
  assert.equal(fs.readFileSync(existing, 'utf8'), '{}\n', 'the existing file is untouched');

  const outsideTarget = path.join(ownedDir('file-target'), 'target.json');
  fs.writeFileSync(outsideTarget, 'original\n');
  const fileLink = path.join(dir, 'linked-migration-backup.json');
  try {
    fs.symlinkSync(outsideTarget, fileLink, 'file');
  } catch (err) {
    return t.skip(`file links need extra privileges here (${err.code}); an existing path is refused either way`);
  }
  refused(() => assertMigrationBackupFileAllowed(fileLink));
  assert.equal(fs.readFileSync(outsideTarget, 'utf8'), 'original\n');
});

test('outside the test runner the guard is a no-op, so command-line migrations keep their behaviour', () => {
  for (const destination of PERSISTENT_DESTINATIONS) {
    assert.equal(assertMigrationBackupDirAllowed(destination, OUTSIDE_TESTS), destination);
    const file = path.join(destination, 'example-migration-backup.json');
    assert.equal(assertMigrationBackupFileAllowed(file, OUTSIDE_TESTS), file);
  }
});

test('writeContentBackup refuses a persistent directory before creating or writing anything', () => {
  refused(() => writeContentBackup('E:\\vyoma-migration-backups', 'pages/about', { data: {}, draftData: null, status: 'published' }));
  const dir = ownedDir('content-backup');
  const { backupPath } = writeContentBackup(dir, 'pages/about', { data: { a: 1 }, draftData: null, status: 'published' });
  assert.equal(path.dirname(backupPath), dir);
});

test('a child process started by a test inherits the isolation context and is refused too', () => {
  const script = [
    `const g = await import(${JSON.stringify(pathToFileURL(GUARD_MODULE).href)});`,
    'let refusedPersistent = false;',
    "try { g.assertMigrationBackupDirAllowed('E:\\\\vyoma-migration-backups'); } catch (e) { refusedPersistent = e.code === 'MIGRATION_BACKUP_DESTINATION_REFUSED'; }",
    'console.log(JSON.stringify({ inTests: g.isAutomatedTestProcess(), refusedPersistent }));',
  ].join('\n');
  const inherited = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8', timeout: 20000 });
  assert.equal(inherited.status, 0, inherited.stderr);
  assert.deepEqual(JSON.parse(inherited.stdout.trim()), { inTests: true, refusedPersistent: true });

  // Documents the boundary: a child deliberately given an environment
  // without the test context is outside the guard. Tests that spawn
  // migration scripts must pass the environment through.
  const stripped = { ...process.env };
  delete stripped.NODE_TEST_CONTEXT;
  delete stripped.NODE_ENV;
  const isolated = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8', timeout: 20000, env: stripped });
  assert.equal(isolated.status, 0, isolated.stderr);
  assert.equal(JSON.parse(isolated.stdout.trim()).inTests, false);
});

test('test-owned directories are removed after a test file finishes, whether its tests pass or fail', () => {
  const work = ownedDir('cleanup');
  const record = path.join(work, 'created-dirs.txt');
  const fixture = path.join(work, 'cleanupFixture.test.mjs');
  fs.writeFileSync(
    fixture,
    [
      "import { test, after } from 'node:test';",
      "import fs from 'node:fs';",
      "import os from 'node:os';",
      "import path from 'node:path';",
      'const owned = [];',
      'after(() => { for (const d of owned) fs.rmSync(d, { recursive: true, force: true }); });',
      'function make(label) {',
      "  const d = fs.mkdtempSync(path.join(os.tmpdir(), `migration-backup-cleanup-${label}-`));",
      '  owned.push(d);',
      `  fs.appendFileSync(${JSON.stringify(record)}, d + '\\n');`,
      '  return d;',
      '}',
      "test('passes', () => { make('pass'); });",
      "test('fails', () => { make('fail'); throw new Error('expected failure'); });",
    ].join('\n')
  );
  // The fixture runs as a standalone test run (without this runner's
  // NODE_TEST_CONTEXT, which would make it report to a parent and exit 0),
  // so its own exit code shows that one of its tests failed. It only creates
  // temporary directories and never touches migration code.
  const standalone = { ...process.env };
  delete standalone.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ['--test', fixture], { encoding: 'utf8', timeout: 60000, cwd: work, env: standalone });
  assert.notEqual(run.status, 0, 'the fixture contains a failing test');
  const created = fs.readFileSync(record, 'utf8').trim().split(/\r?\n/);
  assert.equal(created.length, 2);
  for (const dir of created) assert.equal(fs.existsSync(dir), false, `${dir} was removed`);
});

test('each guarded script checks its backup directory before creating it and its backup file before writing it', () => {
  const scripts = {
    'teamCmsReferenceMigration.mjs': 'backupDir',
    'leadership-awards-images-migration.mjs': 'backupDir',
    'patrons-migration.mjs': 'backupDir',
    'patron-categories-unify-migration.mjs': 'backupDir',
    'where-sanskrit-migration.mjs': 'backupDir',
  };
  for (const [name, dirVar] of Object.entries(scripts)) {
    const source = fs.readFileSync(path.join(IMPORT_DIR, name), 'utf8');
    assert.match(source, /import \{ assertMigrationBackupDirAllowed, assertMigrationBackupFileAllowed \} from '\.\/migrationBackupIsolation\.mjs';/, `${name} imports the guard`);
    assert.match(
      source,
      new RegExp(`assertMigrationBackupDirAllowed\\(${dirVar}\\);\\r?\\n\\s*fs\\.mkdirSync\\(${dirVar}, \\{ recursive: true \\}\\);`),
      `${name}: directory checked immediately before it is created`
    );
    assert.match(source, /assertMigrationBackupFileAllowed\(backupPath\);\r?\n\s*fs\.writeFileSync\(backupPath/, `${name}: file checked immediately before it is written`);
    assert.equal(source.split('fs.writeFileSync(backupPath').length - 1, 1, `${name}: exactly one backup write`);
    assert.match(source, /if \(commit\) assertMigrationBackupDirAllowed\(backupDir\);/, `${name}: commit runs are checked before any database connection or API call`);
    assert.doesNotMatch(source, /fs\.mkdirSync\(BACKUP_(DIR|ROOT)/, `${name}: no backup is created directly in the persistent default`);
  }
});
