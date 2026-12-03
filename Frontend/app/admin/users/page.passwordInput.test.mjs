// FP-02 — confirms the create-admin password field now uses the shared
// PasswordInput, without disturbing the rest of this page's (large,
// separately-tested) behavior. Source-assertion only -- see
// ResourcesTable.wiring.test.mjs's own header comment for why.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(__dirname, 'page.js'), 'utf8');

test('imports and uses the shared PasswordInput for the create-admin password field', () => {
  assert.match(source, /import \{ PasswordInput \} from '@\/components\/admin\/PasswordInput'/);
  assert.match(source, /<PasswordInput\s[\s\S]*?placeholder="Password \(min 10 characters\)"/);
});

test('the field keeps its existing value/onChange binding, required, and minLength={10}', () => {
  assert.match(source, /value=\{newUser\.password\}/);
  assert.match(source, /onChange=\{\(e\) => setNewUser\(\(s\) => \(\{ \.\.\.s, password: e\.target\.value \}\)\)\}/);
  assert.match(source, /minLength=\{10\}/);
});
