// Shared single source of truth for detecting a background-removed photo
// purely from its URL (local-dev processed-photo storage), never by name —
// so this automatically covers every processed photo, present or future,
// and automatically excludes anyone still on their original source URL,
// with no maintained exclusion list. Previously duplicated identically in
// app/(public)/about/leadership/page.js and app/(public)/about/core-team/
// page.js; now also used by ImageField.jsx (BUG-06) to skip re-processing
// a photo that's already a transparent derivative.
export function isProcessedPhoto(url) {
  return typeof url === 'string' && url.includes('/local-media/processed/');
}
