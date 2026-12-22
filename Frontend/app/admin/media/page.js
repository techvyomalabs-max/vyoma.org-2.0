'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { RequireAdminAuth } from '@/components/admin/RequireAdminAuth';
import { MediaUploadForm } from '@/components/admin/media/MediaUploadForm';
import { MediaLibrary } from '@/components/admin/media/MediaLibrary';
import { sharingRequestBody } from '@/lib/mediaSharing';

function MediaPageContent() {
  const { apiFetch } = useAdminAuth();
  const [state, setState] = useState({ loading: true, error: null, items: [] });
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const [uploadErrorCode, setUploadErrorCode] = useState(null);

  const load = useCallback(() => {
    setState((s) => ({ ...s, loading: true, error: null }));
    apiFetch('/admin/media')
      .then((items) => setState({ loading: false, error: null, items }))
      .catch((err) => setState({ loading: false, error: err.message, items: [] }));
  }, [apiFetch]);

  useEffect(() => {
    load();
  }, [load]);

  const handleUpload = async ({ file, altText }) => {
    setUploading(true);
    setUploadError(null);
    setUploadErrorCode(null);
    try {
      const body = new FormData();
      body.append('file', file);
      if (altText) body.append('altText', altText);
      await apiFetch('/admin/media', { method: 'POST', body });
      load();
    } catch (err) {
      setUploadError(err.message);
      setUploadErrorCode(err.code);
    } finally {
      setUploading(false);
    }
  };

  // Explicitly share (or stop sharing) an image with the Blog Editor.
  const [sharingId, setSharingId] = useState(null);
  const [sharingError, setSharingError] = useState(null);
  const handleToggleBlogSharing = async (item, share) => {
    setSharingId(item._id);
    setSharingError(null);
    try {
      const updated = await apiFetch(`/admin/media/${item._id}/sharing`, { method: 'PATCH', body: sharingRequestBody(share) });
      setState((s) => ({ ...s, items: s.items.map((m) => (m._id === item._id ? { ...m, ...updated } : m)) }));
    } catch (err) {
      setSharingError(err.message);
    } finally {
      setSharingId(null);
    }
  };

  const handleDelete = async (id) => {
    try {
      await apiFetch(`/admin/media/${id}`, { method: 'DELETE' });
      setState((s) => ({ ...s, items: s.items.filter((m) => m._id !== id) }));
    } catch (err) {
      setState((s) => ({ ...s, error: err.message }));
    }
  };

  return (
    <div className="mx-auto mt-10 max-w-[900px] px-4 pb-16">
      <h1 className="mb-4 font-sans text-h2 font-bold text-vyoma-blue">Media</h1>
      <MediaUploadForm onUpload={handleUpload} uploading={uploading} error={uploadError} errorCode={uploadErrorCode} />
      {state.loading && <p className="font-sans text-sm text-charcoal/60">Loading…</p>}
      {state.error && <p className="font-sans text-sm text-red-600">{state.error}</p>}
      {sharingError && (
        <p role="alert" className="font-sans text-sm text-red-600">
          {sharingError}
        </p>
      )}
      {!state.loading && !state.error && (
        <MediaLibrary items={state.items} onDelete={handleDelete} onToggleBlogSharing={handleToggleBlogSharing} sharingId={sharingId} />
      )}
    </div>
  );
}

export default function AdminMediaPage() {
  return (
    <RequireAdminAuth>
      <MediaPageContent />
    </RequireAdminAuth>
  );
}
