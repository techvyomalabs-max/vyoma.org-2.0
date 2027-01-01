import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeHtmlEntities, formatEventParagraphs } from './textFormat.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

test('decodeHtmlEntities decodes named, nbsp, and numeric entities cleanly', () => {
  const input = 'Session on\u00a0&quot;Overview of Indian Knowledge Systems&quot; &amp; IKS &#39;Bharat&#39; &#8212; live';
  assert.equal(
    decodeHtmlEntities(input),
    'Session on "Overview of Indian Knowledge Systems" & IKS \'Bharat\' — live',
  );
});

test('formatEventParagraphs joins mid-sentence wraps and preserves metadata rows and paragraph breaks', () => {
  const raw =
    'As part of the course on &quot;Overview of\nIndian Knowledge Systems&quot; delivered online.\n\nSecond paragraph line one\nline two.\nDate of Session: 9 July 2026\nTime: 10:00 AM';
  assert.deepEqual(formatEventParagraphs(raw), [
    'As part of the course on "Overview of Indian Knowledge Systems" delivered online.',
    'Second paragraph line one line two.',
    'Date of Session: 9 July 2026',
    'Time: 10:00 AM',
  ]);
});

test('EventCard wires ExpandableText and HTML entity formatting cleanly', () => {
  const src = fs.readFileSync(path.join(rootDir, 'components/sections/media/EventCard.jsx'), 'utf8');
  assert.match(src, /<ExpandableText/);
  assert.match(src, /formatEventParagraphs\(event\.note\)/);
  assert.match(src, /decodeHtmlEntities\(event\.title\)/);
});
