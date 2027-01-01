import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as frontendWork from '../../../lib/mockData/ourWork.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const gridSrc = fs.readFileSync(path.join(__dirname, 'SchoolsGrid.jsx'), 'utf8');
const backendSeedSrc = fs.readFileSync(
  path.resolve(__dirname, '../../../../Backend/scripts/seedData/ourWork.js'),
  'utf8'
);

const EXPECTED_SCHOOLS = [
  { tag: 'SOL', name: 'School of Linguistics (SOL)', sanskritName: 'भाषा-विभागः' },
  { tag: 'SOAE', name: 'School of Anoupacharika Samskrita Education (SOAE)', sanskritName: 'अनौपचारिक-संस्कृतशिक्षण-विभागः' },
  { tag: 'SOS', name: 'School of Shastras (SOS)', sanskritName: 'शास्त्र-विभागः' },
  { tag: 'SIKS', name: 'School of Indian Knowledge Systems (SIKS)', sanskritName: 'भारतीय-ज्ञान-विभागः' },
  { tag: 'SOFT', name: 'School of Foundational Traditions and Values (SOFT)', sanskritName: 'बाल-गुरुकुलम्' },
  { tag: 'SOT', name: 'School of Technology (SOT)', sanskritName: 'तन्त्रज्ञान-प्रयोग-विभागः' },
  { tag: 'SOIL', name: 'School of Inclusive Learning (SOIL)', sanskritName: 'समन्वय-शिक्षण-विभागः' },
];

test('Frontend mockData/ourWork.js carries the approved Samskrita university name and 7 revised schools', () => {
  assert.equal(frontendWork.INSTITUTION_SANSKRIT_NAME, 'व्योम-वाग्विज्ञान-विद्यापीठम्');
  assert.equal(frontendWork.SCHOOLS.length, 7);
  assert.deepEqual(
    frontendWork.SCHOOLS.map((s) => ({ tag: s.tag, name: s.name, sanskritName: s.sanskritName })),
    EXPECTED_SCHOOLS
  );
});

test('Backend seedData/ourWork.js includes the exact same Samskrita name and all 7 Vibhaga names', () => {
  assert.ok(backendSeedSrc.includes('व्योम-वाग्विज्ञान-विद्यापीठम्'));
  for (const s of EXPECTED_SCHOOLS) {
    assert.ok(backendSeedSrc.includes(s.name), `Missing ${s.name} in Backend seedData/ourWork.js`);
    assert.ok(backendSeedSrc.includes(s.sanskritName), `Missing ${s.sanskritName} in Backend seedData/ourWork.js`);
  }
});

test('SchoolsGrid.jsx renders the approved Samskrita banner, each school sanskritName, and distinct SVG icons for all 7 schools', () => {
  assert.match(gridSrc, /व्योम-वाग्विज्ञान-विद्यापीठम्/);
  assert.match(gridSrc, /s\.sanskritName/);
  for (const key of ['SOL', 'SOAE', 'SOS', 'SIKS', 'SOFT', 'SOT', 'SOIL']) {
    assert.ok(gridSrc.includes(`case '${key}':`), `Expected icon branch for ${key}`);
  }
});
