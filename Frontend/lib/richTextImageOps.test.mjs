import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>');
global.window = dom.window;
global.document = dom.window.document;
global.DOMParser = dom.window.DOMParser;
global.Node = dom.window.Node;
global.Element = dom.window.Element;
global.HTMLElement = dom.window.HTMLElement;
Object.defineProperty(global, 'navigator', { value: dom.window.navigator, configurable: true });

const { Editor } = await import('@tiptap/core');
const { NodeSelection } = await import('@tiptap/pm/state');
const { blogEditorExtensions } = await import('../components/admin/cms/blog/richTextEditorExtensions.mjs');
const { applyImageToEditor, inspectSelectedImage, removeImageFromEditor } = await import('./richTextImageOps.mjs');
const { looksLikeTrustedImageHost } = await import('./blogImageHost.mjs');

function findFirstImagePos(doc) {
  let found = null;
  doc.descendants((node, pos) => {
    if (found == null && node.type.name === 'image') {
      found = pos;
      return false;
    }
    return true;
  });
  return found;
}

test('applyImageToEditor replaces selected inline image in-place even after selection shifts (e.g. MediaPicker modal focus)', () => {
  const editor = new Editor({
    element: dom.window.document.body,
    extensions: blogEditorExtensions,
    content: '<p>Intro <img src="https://vyoma.org/wp-content/uploads/old.jpg" alt="Old alt"> outro</p>',
  });

  const imgPos = findFirstImagePos(editor.state.doc);
  assert.notEqual(imgPos, null);
  editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, imgPos)));
  const target = inspectSelectedImage(editor.state);
  assert.equal(target?.src, 'https://vyoma.org/wp-content/uploads/old.jpg');

  // Simulate modal stealing focus and collapsing cursor to start of document
  editor.commands.setTextSelection(1);

  const ok = applyImageToEditor(editor, {
    src: 'https://vyoma.org/wp-content/uploads/new.jpg',
    alt: 'Updated alt',
    target,
  });
  assert.equal(ok, true);

  const html = editor.getHTML();
  assert.equal((html.match(/<img\b/gi) || []).length, 1, 'must replace in-place without duplicating image');
  assert.match(html, /src="https:\/\/vyoma\.org\/wp-content\/uploads\/new\.jpg"/);
  assert.match(html, /alt="Updated alt"/);
  assert.doesNotMatch(html, /old\.jpg/);
  editor.destroy();
});

test('applyImageToEditor updates click-to-enlarge wrapper <a href> when it matched old image URL, while preserving unrelated links', () => {
  const editor = new Editor({
    element: dom.window.document.body,
    extensions: blogEditorExtensions,
    content:
      '<p><a href="https://vyoma.org/wp-content/uploads/old-thumb.jpg"><img src="https://vyoma.org/wp-content/uploads/old-thumb.jpg" alt="Thumb"></a></p>' +
      '<p><a href="https://vyoma.org/courses"><img src="https://vyoma.org/wp-content/uploads/banner.jpg" alt="Banner"></a></p>',
  });

  // 1. Replace thumbnail wrapped in self-link
  const firstPos = findFirstImagePos(editor.state.doc);
  editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, firstPos)));
  const firstTarget = inspectSelectedImage(editor.state);
  applyImageToEditor(editor, {
    src: 'https://vyoma.org/wp-content/uploads/new-thumb.jpg',
    alt: 'New thumb',
    target: firstTarget,
  });

  let html = editor.getHTML();
  assert.doesNotMatch(html, /old-thumb\.jpg/);
  assert.match(html, /href="https:\/\/vyoma\.org\/wp-content\/uploads\/new-thumb\.jpg"/);

  // 2. Replace banner wrapped in course link — course href must stay intact
  let secondPos = null;
  let seen = 0;
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === 'image') {
      seen += 1;
      if (seen === 2) secondPos = pos;
    }
  });
  editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, secondPos)));
  const secondTarget = inspectSelectedImage(editor.state);
  applyImageToEditor(editor, {
    src: 'https://vyoma.org/wp-content/uploads/new-banner.jpg',
    alt: 'New banner',
    target: secondTarget,
  });

  html = editor.getHTML();
  assert.match(html, /href="https:\/\/vyoma\.org\/courses"/);
  assert.match(html, /src="https:\/\/vyoma\.org\/wp-content\/uploads\/new-banner\.jpg"/);
  editor.destroy();
});

test('removeImageFromEditor removes the targeted image cleanly', () => {
  const editor = new Editor({
    element: dom.window.document.body,
    extensions: blogEditorExtensions,
    content: '<p>Keep text <img src="https://vyoma.org/wp-content/uploads/remove-me.jpg" alt="Temp"></p>',
  });

  const pos = findFirstImagePos(editor.state.doc);
  editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos)));
  const target = inspectSelectedImage(editor.state);
  assert.equal(removeImageFromEditor(editor, target), true);
  assert.equal((editor.getHTML().match(/<img\b/gi) || []).length, 0);
  assert.match(editor.getHTML(), /Keep text/);
  editor.destroy();
});

test('looksLikeTrustedImageHost aligns with server sanitizer allowlist', () => {
  assert.equal(looksLikeTrustedImageHost('https://vyoma.org/wp-content/uploads/a.jpg'), true);
  assert.equal(looksLikeTrustedImageHost('https://www.vyoma.org/wp-content/uploads/a.jpg'), true);
  assert.equal(looksLikeTrustedImageHost('https://vyoma-media.s3.ap-south-1.amazonaws.com/uploads/x.png'), true);
  assert.equal(looksLikeTrustedImageHost('http://localhost:4000/local-media/uploads/x.png'), true);
  assert.equal(looksLikeTrustedImageHost('https://example.com/external.jpg'), false);
  assert.equal(looksLikeTrustedImageHost('not-a-url'), false);
});
