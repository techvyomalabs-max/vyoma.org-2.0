'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAdminAuth } from '@/lib/AdminAuthContext';

// Department section-level CMS editing (CMS-003), against the department
// content API:
//   GET  /admin/content?type=  -> { data, draftData, editableSections,
//                                   approvalSections, baseRevision, status }
//   PUT  /admin/content        -> body { type, data, baseRevision }
//                                 (only the role's editable sections)
//   POST /admin/content/publish -> body { type }
//
// Rules:
// - Only `editableSections` are ever sent; other sections are never part of
//   the request, so unrelated sections and other departments' pending
//   drafts are untouched.
// - `baseRevision` is always sent and replaced by the token each successful
//   write returns.
// - 409 CONTENT_CONFLICT / 428 PRECONDITION_REQUIRED: the edits on screen are
//   kept; the latest server version is loaded into `conflict.latest` for
//   comparison; nothing is retried. The user then either discards their
//   edits (takeLatest) or keeps them and adopts the latest token
//   (keepMineAgainstLatest) and saves again.
// - 403 APPROVAL_REQUIRED / SECTION_FORBIDDEN: reported; edits kept.
// - Publishing requires the edits on screen to be saved first.

function pick(source, keys) {
  const out = {};
  for (const key of keys) if (source && Object.prototype.hasOwnProperty.call(source, key)) out[key] = source[key];
  return out;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function useSectionEditor(type) {
  const { apiFetch } = useAdminAuth();
  const [view, setView] = useState(null);
  const [draft, setDraft] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(null);
  const [conflict, setConflict] = useState(null);
  const tokenRef = useRef(null);
  const syncedRef = useRef(null);

  const applyView = useCallback((next) => {
    const editable = Array.isArray(next.editableSections) ? next.editableSections : [];
    const working = pick(next.draftData ?? next.data ?? {}, editable);
    tokenRef.current = next.baseRevision;
    syncedRef.current = working;
    setView(next);
    setDraft(working);
    setConflict(null);
  }, []);

  const load = useCallback(async () => {
    if (!type) return;
    setLoading(true);
    setError(null);
    try {
      applyView(await apiFetch(`/admin/content?type=${encodeURIComponent(type)}`));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, applyView, type]);

  useEffect(() => {
    load();
  }, [load]);

  const setSection = (key, value) => {
    if (!view?.editableSections?.includes(key)) return; // read-only sections never change locally
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const dirty = draft !== null && !same(draft, syncedRef.current);

  const run = async (key, fn) => {
    setBusy(key);
    setActionError(null);
    setNotice(null);
    try {
      await fn();
    } catch (err) {
      setActionError(err);
      if (err?.status === 409 || err?.status === 428) {
        // Keep the edits; fetch the latest version for comparison only.
        const latest = await apiFetch(`/admin/content?type=${encodeURIComponent(type)}`).catch(() => null);
        setConflict({ code: err.code, latest });
      }
    } finally {
      setBusy(null);
    }
  };

  const save = () =>
    run('save', async () => {
      const editable = view?.editableSections || [];
      const response = await apiFetch('/admin/content', {
        method: 'PUT',
        body: { type, data: pick(draft, editable), baseRevision: tokenRef.current },
      });
      applyView(response);
      setNotice('Draft saved. The public page is unchanged until you publish.');
    });

  const publish = () => {
    if (dirty) {
      setActionError({ message: 'Save your changes before publishing.' });
      return Promise.resolve();
    }
    return run('publish', async () => {
      const response = await apiFetch('/admin/content/publish', { method: 'POST', body: { type } });
      applyView(response);
      setNotice(`Published: ${(response.publishedSections || []).join(', ') || 'your sections'}.`);
    });
  };

  // Conflict decisions (explicit, never automatic).
  const takeLatest = () => {
    if (conflict?.latest) applyView(conflict.latest);
    else load();
    setActionError(null);
  };
  const keepMineAgainstLatest = () => {
    if (!conflict?.latest) return;
    tokenRef.current = conflict.latest.baseRevision;
    setView(conflict.latest);
    setConflict(null);
    setActionError(null);
  };

  return {
    view,
    draft,
    editableSections: view?.editableSections || [],
    approvalSections: view?.approvalSections || [],
    // Last saved values of the editable sections (for unsaved indicators).
    synced: syncedRef.current,
    setSection,
    dirty,
    loading,
    error,
    actionError,
    notice,
    busy,
    conflict,
    save,
    publish,
    reload: load,
    takeLatest,
    keepMineAgainstLatest,
  };
}
