'use client';

import { useState } from 'react';
import { useAdminAuth } from '@/lib/AdminAuthContext';

// Orients the admin: which public page/section this form controls, and lets
// them jump straight to seeing it. "Preview draft" no longer carries any
// secret in a link — it calls enablePreview() (AdminAuthContext), which
// proves this is a real admin session server-to-server before Draft Mode
// turns on, then opens the real page in a new tab.
export function SectionEditorHeader({ pageName, sectionName, description, publicPath }) {
  const { enablePreview } = useAdminAuth();
  const [error, setError] = useState(null);

  const handlePreview = async () => {
    setError(null);
    try {
      const redirect = await enablePreview(publicPath);
      window.open(redirect, '_blank');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3 rounded-md border border-[var(--border-subtle)] bg-sky-mist/50 p-4 shadow-sm">
      <div>
        <p className="font-sans text-xs font-bold uppercase tracking-wide text-teal">
          {pageName} &middot; {sectionName}
        </p>
        {description && <p className="mt-1 font-sans text-sm text-charcoal/80">{description}</p>}
        {error && <p className="mt-1 font-sans text-xs font-medium text-admin-destructive">{error}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {publicPath && (
          <a
            href={publicPath}
            target="_blank"
            rel="noreferrer"
            className="rounded-md border border-vyoma-blue bg-white px-3 py-1.5 font-sans text-xs font-semibold text-vyoma-blue transition-colors duration-[var(--duration-fast)] hover:bg-vyoma-blue hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
          >
            View on website
          </a>
        )}
        <button
          type="button"
          onClick={handlePreview}
          className="cursor-pointer rounded-md border border-[var(--border-subtle)] bg-white px-3 py-1.5 font-sans text-xs font-semibold text-charcoal transition-colors duration-[var(--duration-fast)] hover:bg-sky-mist focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
        >
          Preview draft
        </button>
      </div>
    </div>
  );
}
