'use client';

import { useEffect, useState } from 'react';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { hasPermission } from '@/lib/adminAccess';
import { matchesMediaSearch } from '@/lib/sectionFields';
import { Tabs } from './Tabs';


// The picker behind every Image/Logo/PDF/Document/Excel field. Two tabs:
// "Media Library" (the normal, permanent workflow — browse/upload/select an
// already-managed file) and "External URL" (an explicitly temporary fallback
// for while AWS S3 isn't configured — see s3.adapter.js). Once S3 is live,
// nothing here changes; uploads in the Library tab simply start succeeding
// instead of showing the "not connected" notice.
export function MediaPicker({ open, onClose, onSelect, accept }) {
  const { apiFetch, profile } = useAdminAuth();
  // Department sessions upload only with media:department:upload (the
  // server enforces it and the allowed types); core sessions are unchanged.
  const canUpload = !profile?.department || hasPermission(profile, 'media:department:upload');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [tab, setTab] = useState('library');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [externalUrl, setExternalUrl] = useState('');
  const [externalUrlError, setExternalUrlError] = useState(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setNotice(null);
    const acceptKinds = accept ? (Array.isArray(accept) ? accept : [accept]) : null;
    const term = appliedSearch.trim();
    apiFetch(term && profile?.department ? `/admin/media?q=${encodeURIComponent(term)}` : '/admin/media')
      .then((list) => setItems(acceptKinds ? list.filter((m) => acceptKinds.includes(m.kind)) : list))
      .catch((err) => setNotice(err.message))
      .finally(() => setLoading(false));
  }, [open, accept, apiFetch, appliedSearch, profile?.department]);

  if (!open) return null;

  // What is shown: the authorised list, narrowed by the search term.
  const visibleItems = items.filter((m) => matchesMediaSearch(m, appliedSearch));

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setNotice(null);
    try {
      const body = new FormData();
      body.append('file', file);
      const doc = await apiFetch('/admin/media', { method: 'POST', body });
      setItems((prev) => [doc, ...prev]);
      const acceptKinds = accept ? (Array.isArray(accept) ? accept : [accept]) : null;
      if (!acceptKinds || acceptKinds.includes(doc.kind)) {
        onSelect({ mediaId: doc._id, url: doc.url, filename: doc.filename, mimeType: doc.mimeType, size: doc.size });
      }
    } catch (err) {
      if (err.code === 'MEDIA_NOT_CONFIGURED') {
        setNotice('File storage isn’t connected yet. Pick an already-uploaded file below, or use the External URL tab for now.');
      } else {
        setNotice(err.message);
      }
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleUseExternal = () => {
    const value = externalUrl.trim();
    if (!value) return;
    // Must be a real absolute URL or a site-relative path — anything else
    // would silently become a broken image/document link on the public
    // page with no indication why.
    if (!/^https?:\/\//i.test(value) && !value.startsWith('/')) {
      setExternalUrlError('Enter a full https:// URL, or a path starting with "/".');
      return;
    }
    setExternalUrlError(null);
    onSelect({ url: value, filename: value.split('/').pop() });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <div className="flex max-h-[80vh] w-full max-w-2xl flex-col rounded-md bg-white p-5 shadow-lg">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-sans text-base font-bold text-charcoal">Choose a file</h2>
          <button type="button" onClick={onClose} className="font-sans text-sm text-charcoal/60">
            Close
          </button>
        </div>

        <Tabs
          tabs={[
            { key: 'library', label: 'Media Library' },
            { key: 'external', label: 'External URL (temporary)' },
          ]}
          active={tab}
          onChange={setTab}
        />

        {notice && <p className="mb-3 font-sans text-sm text-amber-700">{notice}</p>}

        {tab === 'library' && (
          <div className="flex-1 overflow-y-auto">
            <form
              role="search"
              className="mb-3 flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                setAppliedSearch(search);
              }}
            >
              <label className="flex flex-col font-sans text-xs font-semibold text-charcoal/80">
                Search file name or alt text
                <input type="search" value={search} maxLength={100} onChange={(e) => setSearch(e.target.value)} className="mt-1 w-56 rounded-md border border-[var(--border-subtle)] px-2 py-1 text-sm" />
              </label>
              <button type="submit" className="rounded-md border border-vyoma-blue/40 px-3 py-1 font-sans text-sm font-semibold text-vyoma-blue">
                Search
              </button>
            </form>
            {canUpload && (
              <label className="mb-3 inline-block cursor-pointer rounded-md border border-vyoma-blue px-3 py-1.5 font-sans text-sm font-semibold text-vyoma-blue">
                {uploading ? 'Uploading…' : 'Upload new file'}
                <input
                  type="file"
                  accept={accept === 'image' ? 'image/*' : undefined}
                  onChange={handleUpload}
                  disabled={uploading}
                  className="hidden"
                />
              </label>
            )}
            {loading && <p className="font-sans text-sm text-charcoal/60">Loading…</p>}
            {!loading && !visibleItems.length && (
              <p className="font-sans text-sm text-charcoal/60">{appliedSearch ? 'No files match your search.' : 'No files uploaded yet.'}</p>
            )}
            <div className="grid grid-cols-3 gap-2">
              {visibleItems.map((m) => (
                <button
                  key={m._id}
                  type="button"
                  onClick={() => onSelect({ mediaId: m._id, url: m.url, filename: m.filename, mimeType: m.mimeType, size: m.size })}
                  className="flex flex-col items-center gap-1 rounded-md border border-[var(--border-subtle)] p-2 text-left hover:border-vyoma-blue"
                >
                  {m.kind === 'image' && m.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={m.url} alt={m.filename} className="h-16 w-full rounded object-cover" />
                  ) : (
                    <span className="flex h-16 w-full items-center justify-center rounded bg-sky-mist font-sans text-xs font-semibold uppercase text-vyoma-blue">
                      {m.kind}
                    </span>
                  )}
                  <span className="w-full truncate font-sans text-xs text-charcoal" title={m.filename}>
                    {m.filename}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {tab === 'external' && (
          <div className="flex-1">
            <p className="mb-2 font-sans text-xs text-charcoal/60">
              Temporary fallback only, while file storage isn&apos;t connected. Once it is, use Media Library instead.
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={externalUrl}
                onChange={(e) => {
                  setExternalUrl(e.target.value);
                  setExternalUrlError(null);
                }}
                placeholder="https://…"
                className="flex-1 rounded-md border border-[var(--border-subtle)] px-2.5 py-2 font-sans text-sm text-charcoal"
              />
              <button
                type="button"
                onClick={handleUseExternal}
                disabled={!externalUrl.trim()}
                className="rounded-md bg-vyoma-blue px-3.5 py-2 font-sans text-sm font-semibold text-white disabled:opacity-50"
              >
                Use this URL
              </button>
            </div>
            {externalUrlError && <p className="mt-2 font-sans text-xs text-red-600">{externalUrlError}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
