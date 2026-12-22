'use client';

import { useEffect, useRef, useState } from 'react';

// Core media screen defaults (unchanged). Department screens pass their own
// accept list, label and hint from lib/departmentMediaRules.js.
export const DEFAULT_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,image/svg+xml,application/pdf,text/plain,audio/mpeg';
export const DEFAULT_FILE_LABEL = 'File (image, PDF, or text)';
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml']);

// MED-01: a selected file previously had no visible confirmation at all
// before upload (no preview, no filename, no way to back out) -- only the
// native file-input's own tiny label. This builds a real local preview
// from the selected File itself (URL.createObjectURL, revoked whenever the
// selection changes or the component unmounts, so nothing leaks), shows
// filename/size/type, and lets the admin remove/replace the selection
// before ever uploading anything.
function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function MediaUploadForm({ onUpload, uploading, error, errorCode, accept: ACCEPT = DEFAULT_ACCEPT, fileLabel = DEFAULT_FILE_LABEL, hint = null }) {
  const [file, setFile] = useState(null);
  const [altText, setAltText] = useState('');
  const [objectUrl, setObjectUrl] = useState(null);
  const inputRef = useRef(null);

  // Revoked on every change (a new file picked, cleared, or the form
  // unmounting) -- never left dangling, never accumulating.
  useEffect(() => {
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [objectUrl]);

  const selectFile = (picked) => {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    if (!picked) {
      setFile(null);
      setObjectUrl(null);
      return;
    }
    setFile(picked);
    setObjectUrl(IMAGE_TYPES.has(picked.type) ? URL.createObjectURL(picked) : null);
  };

  const clearSelection = () => {
    selectFile(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) return;
    await onUpload({ file, altText });
    selectFile(null);
    setAltText('');
    e.target.reset();
  };

  // MED-01: the server already distinguishes "storage isn't configured at
  // all" (MEDIA_NOT_CONFIGURED, a deployment/environment gap) from a real
  // per-upload failure (validation, size limit, content-type mismatch) --
  // this just gives that distinction its own, clearer visual treatment
  // instead of both looking like an identical red error.
  const isStorageNotConfigured = errorCode === 'MEDIA_NOT_CONFIGURED';

  return (
    <form onSubmit={handleSubmit} className="mb-6 flex flex-col gap-3 rounded-md border border-[var(--border-subtle)] p-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label className="font-sans text-xs font-semibold text-charcoal/70">{fileLabel}</label>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            onChange={(e) => selectFile(e.target.files?.[0] || null)}
            className="font-sans text-sm text-charcoal"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="font-sans text-xs font-semibold text-charcoal/70">Alt text (optional)</label>
          <input
            type="text"
            value={altText}
            onChange={(e) => setAltText(e.target.value)}
            className="rounded-md border border-[var(--border-subtle)] px-3 py-1.5 font-sans text-sm text-charcoal"
          />
        </div>
        <button
          type="submit"
          disabled={!file || uploading}
          className="rounded-md bg-vyoma-blue px-4 py-2 font-sans text-sm font-semibold text-white disabled:opacity-60"
        >
          {uploading ? 'Uploading…' : 'Upload'}
        </button>
      </div>
      {hint && <p className="font-sans text-xs text-charcoal/70">{hint}</p>}

      {file && (
        <div className="flex items-center gap-3 rounded-md border border-[var(--border-subtle)] bg-sky-mist/40 p-2.5">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-white">
            {objectUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- a local
              // blob: object URL for an unsaved selection, never a real
              // uploaded asset; next/image cannot optimize a blob: URL.
              <img src={objectUrl} alt="Selected file preview" className="h-full w-full object-contain" />
            ) : (
              <span className="px-1 text-center font-sans text-[10px] uppercase text-charcoal/50">{file.type?.split('/')[1] || 'file'}</span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate font-sans text-sm font-semibold text-charcoal">{file.name}</div>
            <div className="font-sans text-xs text-charcoal/60">{formatFileSize(file.size)}</div>
          </div>
          <button
            type="button"
            onClick={clearSelection}
            disabled={uploading}
            className="rounded-md border border-red-300 px-2.5 py-1 font-sans text-xs font-semibold text-red-600 disabled:opacity-50"
          >
            Remove
          </button>
        </div>
      )}

      {error && (
        <p
          className={`font-sans text-sm ${isStorageNotConfigured ? 'rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-amber-800' : 'text-red-600'}`}
        >
          {isStorageNotConfigured ? `Upload storage isn't configured yet: ${error}` : error}
        </p>
      )}
    </form>
  );
}
