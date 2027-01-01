import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(__dirname, 'VolunteerPhotoShowcase.jsx'), 'utf8');

function extractFn(marker, nextMarker) {
  const start = src.indexOf(marker);
  const end = src.indexOf(nextMarker, start);
  return src.slice(start, end).replace('export function ', 'function ');
}

const formatVolunteerName = new Function(
  `${extractFn('export function formatVolunteerName', 'function shortStreamLabel')}\nreturn formatVolunteerName;`
)();
const sliceVisibleGroups = new Function(
  `${extractFn('export function sliceVisibleGroups', '// `text`')}\nreturn sliceVisibleGroups;`
)();

test('formatVolunteerName strips underscores, dashes, and dot-dash artifacts cleanly', () => {
  assert.equal(formatVolunteerName('Sahana_L'), 'Sahana L');
  assert.equal(formatVolunteerName('Nandini.-A.-P'), 'Nandini A P');
  assert.equal(formatVolunteerName('Sudha Srikant'), 'Sudha Srikant');
});

test('sliceVisibleGroups paginates volunteer groups strictly within limit while tracking totalInGroup', () => {
  const groups = [
    { title: 'Group A', members: [{ name: '1' }, { name: '2' }, { name: '3' }] },
    { title: 'Group B', members: [{ name: '4' }, { name: '5' }] },
  ];
  const page1 = sliceVisibleGroups(groups, 4);
  assert.equal(page1.length, 2);
  assert.equal(page1[0].members.length, 3);
  assert.equal(page1[0].totalInGroup, 3);
  assert.equal(page1[1].members.length, 1);
  assert.equal(page1[1].totalInGroup, 2);
});

test('VolunteerPhotoShowcase renders Load more controls for both Transformation Stories and Meet Our Volunteers', () => {
  assert.match(src, /Load more stories/);
  assert.match(src, /Load more volunteers/);
  assert.match(src, /Show fewer ↑/);
});
