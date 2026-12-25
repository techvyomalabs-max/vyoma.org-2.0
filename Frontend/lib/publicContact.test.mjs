// QA Bug 4: the Contact page published Settings.contactInboxEmail -- the
// INTERNAL contact-form recipient, which held an individual's inbox. Public
// pages now use the confirmed organisational address from one constant.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PUBLIC_CONTACT_EMAIL } from './publicContact.js';
import { organizationJsonLd } from './seo.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8');
// Code only: explanatory comments may name the internal setting.
const code = (rel) => read(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

test('the public contact email is the confirmed organisational address', () => {
  assert.equal(PUBLIC_CONTACT_EMAIL, 'support@vyomalabs.in');
});

test('the Contact page shows and links the public constant, never the internal inbox setting', () => {
  const src = read('app/(public)/contact/page.js');
  assert.match(src, /import \{ PUBLIC_CONTACT_EMAIL \} from '@\/lib\/publicContact';/);
  assert.match(src, /href=\{`mailto:\$\{PUBLIC_CONTACT_EMAIL\}`\}/);
  assert.doesNotMatch(code('app/(public)/contact/page.js'), /contactInboxEmail/);
});

test('no public page or public component renders Settings.contactInboxEmail', () => {
  const roots = ['app/(public)', 'components/layout', 'components/sections', 'components/common'];
  const offenders = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(path.join(FRONTEND, dir), { withFileTypes: true })) {
      const rel = path.join(dir, e.name);
      if (e.isDirectory()) walk(rel);
      else if (/\.(js|jsx|mjs)$/.test(e.name) && !/\.test\.mjs$/.test(e.name) && /contactInboxEmail/.test(code(rel))) offenders.push(rel);
    }
  };
  roots.forEach((r) => fs.existsSync(path.join(FRONTEND, r)) && walk(r));
  assert.deepEqual(offenders, []);
});

test('Organization structured data carries the public contact email', () => {
  assert.equal(organizationJsonLd({}).email, 'support@vyomalabs.in');
});

test('the fallback Terms and Privacy text already uses only the organisational address', () => {
  for (const rel of ['lib/mockData/terms.js', 'lib/mockData/privacy.js']) {
    const emails = [...new Set(read(rel).match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z.]{2,}/g) || [])].map((e) => e.replace(/\.$/, ''));
    assert.deepEqual([...new Set(emails)], ['support@vyomalabs.in'], rel);
  }
});
