'use client';

import { useState } from 'react';
import { fieldLabel } from '@/lib/blogConflict';

// Shown when a blog save, publish, unpublish, restore or slug change was
// refused because someone else changed the post since it was loaded, or
// because the editor's version of the post could not be confirmed (a
// write sent without a revision token, 428 PRECONDITION_REQUIRED). The
// edits on screen are never discarded here: the user can copy them, keep
// them (their next save then deliberately replaces the latest version), or
// explicitly discard them and load the latest version.
export function BlogConflictNotice({ conflict, busy, onKeepEdits, onDiscardEdits, getEditsText }) {
  const [copyState, setCopyState] = useState(null);
  const [fallbackText, setFallbackText] = useState(null);
  if (!conflict) return null;

  const copyEdits = async () => {
    const text = getEditsText();
    try {
      await navigator.clipboard.writeText(text);
      setCopyState('Your edits were copied to the clipboard.');
      setFallbackText(null);
    } catch {
      // Clipboard access can be refused; show the text so it can be copied by hand.
      setCopyState('Copy the text below by hand.');
      setFallbackText(text);
    }
  };

  const changed = conflict.changedFields || [];
  const heading =
    conflict.code === 'PRECONDITION_REQUIRED'
      ? 'The version of this post you are editing could not be confirmed.'
      : 'This post was changed by someone else since you loaded it.';
  return (
    <div role="alert" className="mb-4 rounded-md border border-admin-destructive/30 bg-red-50 px-4 py-3 font-sans text-sm text-charcoal">
      <p className="font-semibold text-admin-destructive">{heading}</p>
      <p className="mt-1">
        Your edits are still on screen and nothing was saved.
        {changed.length ? ` Changed in the latest version: ${changed.map(fieldLabel).join(', ')}.` : ''}
        {conflict.latestStatus ? ` The latest version is ${conflict.latestStatus === 'published' ? 'published' : 'not published'}.` : ''}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={copyEdits}
          className="rounded-md border border-charcoal/30 bg-white px-3 py-1 font-semibold text-charcoal hover:bg-sky-mist focus-visible:outline focus-visible:outline-2 focus-visible:outline-vyoma-blue"
        >
          Copy my edits
        </button>
        <button
          type="button"
          disabled={!!busy}
          onClick={onKeepEdits}
          className="rounded-md border border-charcoal/30 bg-white px-3 py-1 font-semibold text-charcoal hover:bg-sky-mist focus-visible:outline focus-visible:outline-2 focus-visible:outline-vyoma-blue disabled:opacity-60"
        >
          Keep my edits (my next save replaces the latest)
        </button>
        <button
          type="button"
          disabled={!!busy}
          onClick={onDiscardEdits}
          className="rounded-md border border-vyoma-blue/40 bg-white px-3 py-1 font-semibold text-vyoma-blue hover:bg-soft-blue focus-visible:outline focus-visible:outline-2 focus-visible:outline-vyoma-blue disabled:opacity-60"
        >
          Discard my edits and load the latest
        </button>
      </div>
      {copyState && (
        <p role="status" className="mt-2 text-xs text-charcoal/70">
          {copyState}
        </p>
      )}
      {fallbackText && (
        <textarea readOnly value={fallbackText} rows={6} aria-label="Your unsaved edits" className="mt-2 w-full rounded-md border border-[var(--border-subtle)] p-2 font-mono text-xs" />
      )}
    </div>
  );
}
