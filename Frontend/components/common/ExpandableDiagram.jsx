'use client';

import { useEffect, useState } from 'react';

export function ExpandableDiagram({
  src,
  alt,
  caption = 'Click/Tap on the image to expand.',
  maxWidthClass = 'max-w-[780px]',
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!src) return null;

  return (
    <>
      <div className={`mx-auto w-full ${maxWidthClass}`}>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`Expand diagram: ${alt || 'illustration'}`}
          className="group block w-full overflow-hidden rounded-2xl border border-vyoma-blue/15 bg-gradient-to-b from-sky-mist/55 to-white p-3 shadow-card transition-all duration-[var(--duration-fast)] hover:-translate-y-0.5 hover:border-vyoma-blue/40 hover:shadow-hover sm:p-4"
        >
          <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-white p-1.5">
            <img
              src={src}
              alt={alt || ''}
              className="mx-auto h-auto w-full rounded-lg object-contain transition-transform duration-300 group-hover:scale-[1.01]"
            />
          </div>
          <div className="mt-3 flex items-center justify-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/20 bg-sky-tint/80 px-3.5 py-1 font-sans text-xs font-semibold text-vyoma-blue-deep transition-colors group-hover:bg-vyoma-blue group-hover:text-white">
              <span>{caption}</span>
              <span aria-hidden="true">↗</span>
            </span>
          </div>
        </button>
      </div>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={alt || 'Expanded diagram'}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[92vh] max-w-[94vw] overflow-auto rounded-2xl bg-white p-3 shadow-2xl sm:p-4"
          >
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="sticky top-2 float-right mb-2 rounded-full bg-vyoma-blue-deep px-4 py-1.5 font-sans text-xs font-semibold text-white shadow-xs hover:bg-vyoma-blue"
            >
              Close ×
            </button>
            <img src={src} alt={alt || ''} className="h-auto max-h-[82vh] w-auto max-w-full rounded-lg object-contain" />
          </div>
        </div>
      )}
    </>
  );
}
