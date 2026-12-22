// Department media upload guidance: the frontend map must stay identical to
// the server's department upload rules (MEDIA_SCOPES) and filename/extension
// table (MEDIA_EXTENSIONS_BY_MIME). Both backend modules are imported
// directly so any drift fails here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEPARTMENT_MEDIA_UPLOAD_TYPES, MEDIA_UPLOAD_EXTENSIONS, departmentMediaUploadRules } from './departmentMediaRules.js';
import { MEDIA_SCOPES } from '../../Backend/src/modules/auth/departmentScopes.js';
import { MEDIA_EXTENSIONS_BY_MIME, sanitizeUploadFilename } from '../../Backend/src/modules/media/mediaFilename.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('the frontend upload types equal MEDIA_SCOPES for every department role', () => {
  const backend = Object.fromEntries(Object.values(MEDIA_SCOPES).map((scope) => [scope.department, [...scope.uploadMimeTypes].sort()]));
  const frontend = Object.fromEntries(Object.entries(DEPARTMENT_MEDIA_UPLOAD_TYPES).map(([d, types]) => [d, [...types].sort()]));
  assert.deepEqual(frontend, backend);
});

test('the extensions equal the server filename table for every allowed type', () => {
  for (const types of Object.values(DEPARTMENT_MEDIA_UPLOAD_TYPES)) {
    for (const type of types) assert.deepEqual([...MEDIA_UPLOAD_EXTENSIONS[type]], [...MEDIA_EXTENSIONS_BY_MIME[type]], type);
  }
  assert.deepEqual(Object.keys(MEDIA_UPLOAD_EXTENSIONS).sort(), [...new Set(Object.values(DEPARTMENT_MEDIA_UPLOAD_TYPES).flat())].sort(), 'no extra types');
});

test('Finance and Marketing: images plus PDF', () => {
  for (const department of ['finance', 'marketing']) {
    const rules = departmentMediaUploadRules(department);
    assert.equal(rules.accept, 'image/jpeg,image/png,image/webp,image/gif,application/pdf,.jpg,.jpeg,.png,.webp,.gif,.pdf');
    assert.equal(rules.label, 'File (JPEG, PNG, WebP or GIF image, or PDF)');
    assert.match(rules.hint, /\.pdf/);
    assert.doesNotMatch(rules.accept, /text\/plain|svg|audio/);
  }
});

test('HR and Blog Editor: images only', () => {
  for (const department of ['hr', 'blog']) {
    const rules = departmentMediaUploadRules(department);
    assert.equal(rules.accept, 'image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif');
    assert.equal(rules.label, 'Image (JPEG, PNG, WebP or GIF)');
    assert.doesNotMatch(rules.accept, /pdf/);
    assert.match(rules.hint, /Documents cannot be uploaded by your role\./);
  }
});

test('the double-extension guidance matches what the server refuses', () => {
  assert.match(departmentMediaUploadRules('finance').hint, /"photo\.pdf\.png"/);
  assert.deepEqual(sanitizeUploadFilename('photo.pdf.png', 'image/png'), { ok: false, reason: 'misleading double extension' });
});

test('unknown departments get no upload rules', () => {
  for (const value of ['core', '', null, undefined, '__proto__', 'constructor']) assert.equal(departmentMediaUploadRules(value), null, String(value));
});

test('the department media screen passes the rules; the core media screen keeps the defaults', () => {
  const dept = read('app/admin/departments/[department]/media/page.js');
  assert.match(dept, /const uploadRules = departmentMediaUploadRules\(department\);/);
  assert.match(dept, /accept=\{uploadRules\.accept\}/);
  assert.match(dept, /fileLabel=\{uploadRules\.label\}/);
  assert.match(dept, /hint=\{uploadRules\.hint\}/);
  const form = read('components/admin/media/MediaUploadForm.jsx');
  assert.match(form, /export const DEFAULT_ACCEPT = 'image\/jpeg,image\/png,image\/webp,image\/gif,image\/svg\+xml,application\/pdf,text\/plain,audio\/mpeg';/);
  assert.match(form, /export const DEFAULT_FILE_LABEL = 'File \(image, PDF, or text\)';/);
  assert.match(form, /accept: ACCEPT = DEFAULT_ACCEPT, fileLabel = DEFAULT_FILE_LABEL, hint = null/);
  const core = read('app/admin/media/page.js');
  assert.match(core, /<MediaUploadForm onUpload=\{handleUpload\} uploading=\{uploading\} error=\{uploadError\} errorCode=\{uploadErrorCode\} \/>/, 'core screen unchanged');
});
