'use client';

import { useState } from 'react';

/** Truncates text at a word boundary without cutting words in half. */
export function buildPreviewText(fullText, maxChars = 175) {
  const normalized = String(fullText || '').replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxChars) return { truncated: false, preview: normalized };
  const slice = normalized.slice(0, maxChars);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace > Math.floor(maxChars * 0.6) ? slice.slice(0, lastSpace) : slice;
  return { truncated: true, preview: `${cut.replace(/[,:;.\s]+$/, '')}…` };
}

/** Displays a compact preview with a Read more / Show less toggle when content exceeds maxChars. */
export function ExpandableText({
  paragraphs = [],
  maxChars = 175,
  className = 'font-sans text-[14.5px] leading-relaxed text-charcoal/85',
}) {
  const [expanded, setExpanded] = useState(false);
  const items = Array.isArray(paragraphs)
    ? paragraphs.map((p) => String(p || '').trim()).filter(Boolean)
    : [String(paragraphs || '').trim()].filter(Boolean);

  if (items.length === 0) return null;

  const combined = items.join(' ');
  const { truncated, preview } = buildPreviewText(combined, maxChars);

  return (
    <div>
      {expanded || !truncated ? (
        <div className="space-y-2.5">
          {items.map((p, idx) => (
            <p key={idx} className={`m-0 ${className}`}>
              {p}
            </p>
          ))}
        </div>
      ) : (
        <p className={`m-0 ${className}`}>{preview}</p>
      )}

      {truncated && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className="mt-2.5 inline-flex cursor-pointer items-center gap-1 rounded-full border border-vyoma-blue/25 bg-sky-tint/70 px-3 py-1 font-sans text-xs font-semibold text-vyoma-blue transition-colors hover:border-vyoma-blue hover:bg-vyoma-blue hover:!text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vyoma-blue"
        >
          <span>{expanded ? 'Show less ↑' : 'Read more →'}</span>
        </button>
      )}
    </div>
  );
}
