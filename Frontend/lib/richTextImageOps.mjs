import { NodeSelection, TextSelection } from '@tiptap/pm/state';

/**
 * Inspect the current ProseMirror EditorState for a selected (or immediately
 * adjacent) inline image node so toolbar/modal controls survive focus loss.
 */
export function inspectSelectedImage(state) {
  if (!state?.selection || !state?.doc) return null;
  const { selection } = state;

  if (selection instanceof NodeSelection && selection.node?.type?.name === 'image') {
    return {
      pos: selection.from,
      src: selection.node.attrs?.src || '',
      alt: selection.node.attrs?.alt || '',
    };
  }

  if (selection.empty && selection.$from?.nodeAfter?.type?.name === 'image') {
    const node = selection.$from.nodeAfter;
    return {
      pos: selection.from,
      src: node.attrs?.src || '',
      alt: node.attrs?.alt || '',
    };
  }

  return null;
}

/**
 * Replace an existing image node at `target.pos` in-place (preserving position
 * across modal focus changes and updating any click-to-enlarge <a href> mark
 * that mirrored the old image URL), or insert a new image at `fallbackRange`.
 */
export function applyImageToEditor(editor, { src, alt = '', target = null, fallbackRange = null }) {
  const cleanSrc = String(src || '').trim();
  const cleanAlt = String(alt || '').trim();
  if (!editor || !cleanSrc) return false;

  const { state, view } = editor;
  const existing = target?.pos != null ? state.doc.nodeAt(target.pos) : null;

  if (existing && existing.type.name === 'image') {
    const prevSrc = existing.attrs?.src || '';
    const tr = state.tr.setNodeMarkup(target.pos, undefined, {
      ...existing.attrs,
      src: cleanSrc,
      alt: cleanAlt,
    });

    const linkType = state.schema.marks?.link;
    if (linkType && prevSrc) {
      const linkMark = existing.marks.find((m) => m.type === linkType && m.attrs?.href === prevSrc);
      if (linkMark) {
        const end = target.pos + existing.nodeSize;
        tr.removeMark(target.pos, end, linkMark);
        tr.addMark(target.pos, end, linkType.create({ ...linkMark.attrs, href: cleanSrc }));
      }
    }

    try {
      tr.setSelection(NodeSelection.create(tr.doc, target.pos));
    } catch {
      // Keep transaction selection if NodeSelection cannot wrap position
    }

    view.dispatch(tr);
    view.focus?.();
    return true;
  }

  if (fallbackRange && fallbackRange.from >= 0 && fallbackRange.to <= state.doc.content.size) {
    try {
      const tr = state.tr.setSelection(TextSelection.create(state.doc, fallbackRange.from, fallbackRange.to));
      view.dispatch(tr);
    } catch {
      // Fall back to current editor selection
    }
  }

  editor.chain().focus().setImage({ src: cleanSrc, alt: cleanAlt }).run();
  return true;
}

/**
 * Remove the image node at `target.pos` from the ProseMirror document.
 */
export function removeImageFromEditor(editor, target) {
  if (!editor || target?.pos == null) return false;
  const { state, view } = editor;
  const existing = state.doc.nodeAt(target.pos);
  if (!existing || existing.type.name !== 'image') return false;

  const tr = state.tr.delete(target.pos, target.pos + existing.nodeSize);
  view.dispatch(tr);
  view.focus?.();
  return true;
}
