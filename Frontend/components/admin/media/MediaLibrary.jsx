'use client';

import { canShareWithBlog, isSharedWithBlog } from '@/lib/mediaSharing';

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// A deleted item's storageKey may already be gone from S3 (or S3 may not be
// configured at all yet) — the row disappearing from this list is still the
// correct signal either way, since it always reflects the metadata record.
export function MediaLibrary({ items, onDelete, onToggleBlogSharing, sharingId = null }) {
  if (!items.length) {
    return <p className="font-sans text-sm text-charcoal/60">No media uploaded yet.</p>;
  }

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
      {items.map((m) => (
        <div key={m._id} className="flex flex-col gap-2 rounded-md border border-[var(--border-subtle)] p-3">
          <div className="flex h-24 items-center justify-center overflow-hidden rounded bg-sky-mist">
            {m.kind === 'image' && m.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={m.url} alt={m.altText || m.filename} className="h-full w-full object-cover" />
            ) : (
              <span className="font-sans text-xs font-semibold uppercase text-vyoma-blue">{m.kind}</span>
            )}
          </div>
          <p className="truncate font-sans text-xs font-semibold text-charcoal" title={m.filename}>
            {m.filename}
          </p>
          <p className="font-sans text-xs text-charcoal/60">{formatSize(m.size)}</p>
          {isSharedWithBlog(m) && (
            <span className="w-fit rounded-pill bg-green-100 px-2 py-0.5 font-sans text-[11px] font-semibold text-green-800">Shared with Blog Editor</span>
          )}
          {/* Sharing is offered only when the caller passes onToggleBlogSharing
              (core media screen) and only for images; department screens never
              pass it, and the server restricts sharing to core administrators. */}
          {onToggleBlogSharing && canShareWithBlog(m) && (
            <button
              type="button"
              disabled={sharingId === m._id}
              aria-pressed={isSharedWithBlog(m)}
              onClick={() => onToggleBlogSharing(m, !isSharedWithBlog(m))}
              className="rounded-md border border-vyoma-blue/40 px-2 py-1 font-sans text-xs font-semibold text-vyoma-blue hover:bg-sky-mist/40 disabled:opacity-60"
            >
              {sharingId === m._id ? 'Saving…' : isSharedWithBlog(m) ? 'Stop sharing with Blog' : 'Share with Blog Editor'}
            </button>
          )}
          {/* Shown only when the caller allows deletion (core media screen);
              department screens never pass onDelete, so departmental users
              never see a permanent-delete control. */}
          {onDelete && (
            <button
              onClick={() => onDelete(m._id)}
              className="rounded-md border border-red-300 px-2 py-1 font-sans text-xs font-semibold text-red-600 hover:bg-red-50"
            >
              Delete
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
