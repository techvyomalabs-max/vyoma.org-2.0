'use client';

import { useState } from 'react';
import { RepeatableList } from '@/components/admin/ui/RepeatableList';
import { useAdminAuth } from '@/lib/AdminAuthContext';

const inputClass = 'w-full rounded-md border border-[var(--border-subtle)] px-2.5 py-1.5 font-sans text-sm text-charcoal';
// Matches GALLERY_ALBUMS' post-migration shape — {title, images:
// [{url, caption?, alt?, attachmentId?}]}. Photo count is deliberately NOT
// stored here — it's derived as images.length by the public page, so there
// is only one source of truth for how many photos an album has.
// `attachmentId` (present only on WordPress-migrated images) has no input
// here — it's preserved silently via object spread when other fields on
// the same image are edited, but is migration-only, not admin-editable.
const NEW_ALBUM = { title: '', images: [] };
const NEW_IMAGE = { url: '', caption: '', alt: '' };

// GAL-01: multi-file direct upload for an album, reusing the exact same
// /admin/media endpoint and FormData shape every other upload path in this
// app already uses (MediaUploadForm.jsx, MediaPicker.jsx) — no new storage
// provider. Uploads run one at a time (sequential, not Promise.all) so a
// slow/large file never races another's state update, and a failure on
// one file never loses an already-succeeded one: each resolved upload is
// appended to `results` immediately, and a failure is recorded in `errors`
// without stopping the remaining files.
function AlbumImageUploader({ onUploaded, disabled }) {
  const { apiFetch } = useAdminAuth();
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState([]);

  const handleFiles = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setUploading(true);
    setErrors([]);
    const results = [];
    const failures = [];
    // Sequential on purpose: this hits the same single admin upload
    // endpoint every other media upload in this app already shares, and
    // avoids an uncontrolled burst of concurrent requests/jobs for a
    // multi-file selection.
    for (const file of files) {
      try {
        const body = new FormData();
        body.append('file', file);
        // eslint-disable-next-line no-await-in-loop -- deliberate: real
        // sequential uploads, not fire-and-forget.
        const doc = await apiFetch('/admin/media', { method: 'POST', body });
        results.push({ url: doc.url, caption: '', alt: doc.filename || '' });
      } catch (err) {
        failures.push(err.code === 'MEDIA_NOT_CONFIGURED' ? 'File storage isn’t connected yet.' : `${file.name}: ${err.message}`);
      }
    }
    if (results.length) onUploaded(results);
    setErrors(failures);
    setUploading(false);
    e.target.value = '';
  };

  return (
    <div className="mb-2">
      <label
        className={`inline-block rounded-md border px-3 py-1.5 font-sans text-xs font-semibold ${
          disabled || uploading ? 'cursor-not-allowed border-[var(--border-subtle)] text-charcoal/40' : 'cursor-pointer border-vyoma-blue text-vyoma-blue'
        }`}
      >
        {uploading ? 'Uploading…' : 'Upload images'}
        <input type="file" accept="image/*" multiple onChange={handleFiles} disabled={disabled || uploading} className="hidden" />
      </label>
      {errors.map((msg, i) => (
        <p key={i} className="mt-1 font-sans text-xs text-red-600">
          {msg}
        </p>
      ))}
    </div>
  );
}

export function GalleryAlbumsForm({ value, onChange }) {
  return (
    <RepeatableList
      items={value}
      onChange={onChange}
      newItemTemplate={NEW_ALBUM}
      itemLabel={(item) => item.title || 'New album'}
      renderItem={(item, onItemChange) => (
        <div className="space-y-3">
          <input type="text" value={item.title} onChange={(e) => onItemChange({ ...item, title: e.target.value })} placeholder="Album title" className={inputClass} />
          <div className="rounded-md border border-[var(--border-subtle)] p-3">
            <div className="mb-2 font-sans text-xs font-bold text-charcoal/60">
              Images ({(item.images || []).length})
            </div>
            <AlbumImageUploader onUploaded={(uploaded) => onItemChange({ ...item, images: [...(item.images || []), ...uploaded] })} />
            <RepeatableList
              items={item.images || []}
              onChange={(images) => onItemChange({ ...item, images })}
              newItemTemplate={NEW_IMAGE}
              itemLabel={(img) => img.caption || img.url || 'New image'}
              renderItem={(img, onImgChange) => (
                <div className="flex gap-2.5">
                  {/* GAL-01: a real thumbnail preview for every image,
                      migrated or newly added -- object-contain (never
                      -cover) so no photo is ever cropped/distorted,
                      matching every existing admin thumbnail convention
                      (ImageField.jsx, MediaPicker.jsx) rather than a new
                      image component. */}
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-sky-mist">
                    {img.url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={img.url} alt={img.alt || img.caption || ''} className="h-full w-full object-contain" />
                    ) : (
                      <span className="font-sans text-[9px] text-charcoal/40">No image</span>
                    )}
                  </div>
                  <div className="flex-1 space-y-2">
                    <input type="text" value={img.url} onChange={(e) => onImgChange({ ...img, url: e.target.value })} placeholder="Image URL" className={inputClass} />
                    <input
                      type="text"
                      value={img.caption || ''}
                      onChange={(e) => onImgChange({ ...img, caption: e.target.value })}
                      placeholder="Caption (optional)"
                      className={inputClass}
                    />
                    <input
                      type="text"
                      value={img.alt || ''}
                      onChange={(e) => onImgChange({ ...img, alt: e.target.value })}
                      placeholder="Alt text (optional)"
                      className={inputClass}
                    />
                  </div>
                </div>
              )}
            />
          </div>
        </div>
      )}
    />
  );
}
