import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(__dirname, 'ExpandableText.jsx'), 'utf8');

function extractBuildPreview() {
  const start = src.indexOf('export function buildPreviewText');
  const end = src.indexOf('export function ExpandableText', start);
  const body = src.slice(start, end).replace('export function buildPreviewText', 'function buildPreviewText');
  return new Function(`${body}\nreturn buildPreviewText;`)();
}

const buildPreviewText = extractBuildPreview();

test('buildPreviewText keeps short text unchanged without ellipsis', () => {
  assert.deepEqual(buildPreviewText('Short bio text here.', 180), {
    truncated: false,
    preview: 'Short bio text here.',
  });
});

test('buildPreviewText truncates long text cleanly at a word boundary with ellipsis', () => {
  const longText =
    'A dedicated learner and volunteer at Vyoma, has enriched her Sanskrit learning journey through our courses in Vyakarana, Sahitya, Chanting, and extensive product testing for Language Lab packages.';
  const res = buildPreviewText(longText, 120);
  assert.equal(res.truncated, true);
  assert.ok(res.preview.endsWith('…'));
  assert.ok(res.preview.length <= 122);
});

test('ExpandableText wires Read more / Show less toggle and aria-expanded', () => {
  assert.match(src, /aria-expanded=\{expanded\}/);
  assert.match(src, /Show less ↑/);
  assert.match(src, /Read more →/);
});
