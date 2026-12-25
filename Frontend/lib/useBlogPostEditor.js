'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { useToast } from '@/components/admin/ui/Toast';
import { describeConflict, editableValueOf, editsAsText, hasUnsavedEdits, needsRevisionResolution, revisionOf, withBaseRevision } from './blogConflict.js';

const BLANK_FIELDS = { title: '', excerpt: '', body: '', featuredImage: null, author: '', categories: [], tags: [], seo: {} };

// Shared draft/preview/publish/revision-history logic for the Blog editor —
// same shape as lib/useContentEditor.js, adapted from "one document per
// type" to "one document per post, addressed by :id" (see
// blog.admin.controller.js). `slug` has its own dedicated changeSlug action
// rather than going through the general draft patch, since it's locked the
// moment the post is first published (Decision D-BLOG3).
//
// Concurrent editing (same contract as useContentEditor.js):
// - The admin GET returns `revision`, a token for the exact post state.
//   When present it is sent as `baseRevision` on every save, publish,
//   unpublish, restore and slug change, and replaced with the token each
//   successful write returns. A response without a token keeps the previous
//   request contract unchanged.
// - A 409 CONTENT_CONFLICT never discards the edits on screen and is never
//   retried automatically. `conflict` is set (with the fields someone else
//   changed, fetched for comparison only) and the user decides: discard
//   their edits and load the latest version, or keep their edits and adopt
//   the latest token so their NEXT save deliberately replaces it. Their
//   edits can also be copied as plain text at any time.
// - A 428 PRECONDITION_REQUIRED (a department session's write arrived
//   without a token, which the backend requires for the Blog Editor) is
//   handled the same way: nothing was written, the edits stay on screen,
//   and keeping them adopts the latest token for the next save.
// - Unpublishing and changing the slug do not change the post's content,
//   so they refresh the page state without replacing unsaved edits.
export function useBlogPostEditor(id) {
  const { apiFetch, syncFrontendCache } = useAdminAuth();
  const toast = useToast();
  const [doc, setDoc] = useState(null);
  const [draftValue, setDraftValue] = useState(null);
  const [revisions, setRevisions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);
  const [conflict, setConflict] = useState(null);
  // Latest revision token (undefined = the server sent none).
  const revisionRef = useRef(undefined);
  // The value last confirmed saved on (or loaded from) the server.
  const lastSyncedValueRef = useRef(null);
  const draftRef = useRef(null);
  draftRef.current = draftValue;

  const load = useCallback(
    async ({ preserveEdits = false } = {}) => {
      const keepEdits = preserveEdits && hasUnsavedEdits(draftRef.current, lastSyncedValueRef.current);
      if (!keepEdits) setLoading(true);
      setError(null);
      try {
        const [postDoc, revisionList] = await Promise.all([apiFetch(`/admin/blog/${id}`), apiFetch(`/admin/blog/${id}/revisions`)]);
        revisionRef.current = revisionOf(postDoc);
        setDoc(postDoc);
        if (!keepEdits) {
          const value = editableValueOf(postDoc, BLANK_FIELDS);
          setDraftValue(value);
          lastSyncedValueRef.current = value;
          setConflict(null);
        }
        setRevisions(revisionList);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    },
    [apiFetch, id]
  );

  useEffect(() => {
    load();
  }, [load]);

  // Warns before a reload/close would silently discard unsaved edits.
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleBeforeUnload = (event) => {
      if (!hasUnsavedEdits(draftValue, lastSyncedValueRef.current)) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [draftValue]);

  const setFieldValue = (key, value) => setDraftValue((prev) => ({ ...prev, [key]: value }));

  const adoptToken = (response) => {
    const token = revisionOf(response);
    if (token) revisionRef.current = token;
  };

  // Fetches the latest version for comparison only: neither the edits on
  // screen nor the token are changed by it.
  const recordConflict = async (err) => {
    let latest = null;
    try {
      latest = await apiFetch(`/admin/blog/${id}`);
    } catch {
      latest = null;
    }
    setConflict(describeConflict({ message: err.message, latest, loadedValue: lastSyncedValueRef.current, blank: BLANK_FIELDS, code: err.code }));
  };

  const runAction = async (key, fn, successMessage) => {
    setBusy(key);
    try {
      await fn();
      if (successMessage) toast.success(successMessage);
    } catch (err) {
      if (needsRevisionResolution(err)) await recordConflict(err);
      toast.error(err.message);
    } finally {
      setBusy(null);
    }
  };

  // Saves exactly what is on screen against the current token.
  const putDraft = async () => {
    const sent = draftValue;
    adoptToken(await apiFetch(`/admin/blog/${id}`, { method: 'PUT', body: withBaseRevision(sent, revisionRef.current) }));
    lastSyncedValueRef.current = sent;
  };

  // A POST carrying only the token, or no body at all without one (the
  // previous request contract).
  const tokenOnlyPost = () => {
    const body = withBaseRevision(undefined, revisionRef.current);
    return body ? { method: 'POST', body } : { method: 'POST' };
  };

  const saveDraft = (validate) => {
    const validationError = validate?.(draftValue);
    if (validationError) return toast.error(validationError);
    return runAction(
      'draft',
      async () => {
        await putDraft();
        await load();
      },
      'Draft saved. The public page is unchanged.'
    );
  };

  const publish = (validate) => {
    const validationError = validate?.(draftValue);
    if (validationError) return toast.error(validationError);
    return runAction(
      'publish',
      async () => {
        // Always persist exactly what's currently on screen *first* — same
        // fix as lib/useContentEditor.js's publish(). The publish endpoint
        // only promotes whatever draftData is already stored server-side; it
        // is never sent the in-memory draftValue. "Save draft" and "Publish"
        // are two independent buttons with no enforced order, so clicking
        // Publish without an immediately-preceding successful Save silently
        // re-published stale, previously-saved data — discarding any newer
        // edit with no warning, while still showing a "Published" success
        // toast. Mirroring saveDraft's own PUT here closes that gap: publish
        // now always reflects the current draftValue, regardless of whether
        // "Save draft" was clicked beforehand. The publish then carries the
        // token that save returned, so it publishes exactly that draft.
        await putDraft();
        adoptToken(await apiFetch(`/admin/blog/${id}/publish`, tokenOnlyPost()));
        await syncFrontendCache?.('clear').catch(() => {});
        await load();
      },
      'Published — now live on the public site.'
    );
  };

  const unpublish = () =>
    runAction(
      'unpublish',
      async () => {
        adoptToken(await apiFetch(`/admin/blog/${id}/unpublish`, tokenOnlyPost()));
        await syncFrontendCache?.('clear').catch(() => {});
        await load({ preserveEdits: true });
      },
      'Unpublished — hidden from the public site.'
    );

  const restore = (revision) =>
    runAction(
      revision._id,
      async () => {
        await apiFetch(`/admin/blog/${id}/revisions/restore`, {
          method: 'POST',
          body: withBaseRevision({ revisionId: revision._id }, revisionRef.current),
        });
        await syncFrontendCache?.('clear').catch(() => {});
        await load();
      },
      `Restored version ${revision.version}.`
    );

  const changeSlug = (slug) =>
    runAction(
      'slug',
      async () => {
        adoptToken(await apiFetch(`/admin/blog/${id}/slug`, { method: 'PATCH', body: withBaseRevision({ slug }, revisionRef.current) }));
        await load({ preserveEdits: true });
      },
      'Slug updated.'
    );

  // Conflict resolution, always an explicit user decision.
  // reloadLatest() discards the edits on screen and loads the latest version.
  const reloadLatest = () => runAction('conflict', () => load());

  // keepEditsAgainstLatest() keeps the edits on screen and adopts the latest
  // token, so the NEXT save deliberately replaces the latest version.
  const keepEditsAgainstLatest = () =>
    runAction('conflict', async () => {
      const [latest, revisionList] = await Promise.all([apiFetch(`/admin/blog/${id}`), apiFetch(`/admin/blog/${id}/revisions`)]);
      revisionRef.current = revisionOf(latest);
      lastSyncedValueRef.current = editableValueOf(latest, BLANK_FIELDS);
      setDoc(latest);
      setRevisions(revisionList);
      setConflict(null);
    });

  const unsavedEdits = hasUnsavedEdits(draftValue, lastSyncedValueRef.current);
  const editsText = () => editsAsText(draftValue);

  return {
    doc,
    draftValue,
    setFieldValue,
    revisions,
    loading,
    error,
    busy,
    saveDraft,
    publish,
    unpublish,
    restore,
    changeSlug,
    conflict,
    reloadLatest,
    keepEditsAgainstLatest,
    unsavedEdits,
    editsText,
  };
}
