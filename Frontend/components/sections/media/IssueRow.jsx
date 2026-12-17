import { isPdfUrl, downloadUrlFor } from '@/lib/documentLinks';
import { SmartImage } from '@/components/common/SmartImage';

// `url` is optional — absent/blank means this issue has no known PDF or
// flipbook destination (e.g. the one legacy issue with only a cover image,
// no readable document at all), so no action renders rather than a dead
// "#" link.
//
// Not every issue's `url` is a real PDF — 2 of the 12 migrated issues are
// external CDN flipbook viewer pages (index.html), which this previously
// unconditionally labeled "Download PDF ↓" even though there's no PDF to
// download. A flipbook now shows "Read online" only; a genuine PDF shows
// "Read online" (opens it) + "Download" (forced save-as, via the
// download-proxy — a plain cross-origin `download` attribute is silently
// ignored by every browser, which was the other half of this bug: even the
// 10 genuine PDFs never actually downloaded, they just reopened in a tab).
// `cover` is optional — only one legacy issue (Vol. 1, Dec 2011) has a
// verified original cover image; every other issue renders without a
// thumbnail rather than a fabricated placeholder.
function EditionIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20" />
      <path d="M8 7h8" />
      <path d="M8 11h6" />
    </svg>
  );
}

export function IssueRow({ label, title, url, cover, special = false }) {
  return (
    <article className="group flex h-full flex-col justify-between gap-4 rounded-2xl border border-vyoma-blue/15 bg-white p-5 shadow-[0_8px_24px_-12px_rgba(0,51,136,0.14)] transition-all duration-300 ease-[var(--ease-standard)] hover:-translate-y-1 hover:border-vyoma-blue/40 hover:shadow-[0_18px_38px_-14px_rgba(0,51,136,0.22)] motion-reduce:transition-none motion-reduce:hover:translate-y-0">
      <div>
        <div
          aria-hidden="true"
          className="mb-3.5 h-[3px] w-12 rounded-full bg-gradient-to-r from-vyoma-blue via-teal to-amber-gold opacity-80 transition-all duration-300 group-hover:w-24 group-hover:opacity-100"
        />
        <div className="flex items-start gap-4">
          {cover?.url ? (
            <div className="h-20 w-14 flex-none overflow-hidden rounded-lg border border-vyoma-blue/20 bg-sky-mist shadow-sm">
              <SmartImage src={cover.url} alt={title} />
            </div>
          ) : (
            <div
              aria-hidden="true"
              className={`flex h-11 w-11 flex-none items-center justify-center rounded-xl border shadow-sm ${
                special
                  ? 'border-amber-gold/40 bg-amber-gold/15 text-vyoma-blue-deep'
                  : 'border-vyoma-blue/15 bg-sky-tint text-vyoma-blue'
              }`}
            >
              <EditionIcon />
            </div>
          )}
          <div className="min-w-0 flex-1">
            {label && (
              <div className="inline-flex items-center gap-1.5 rounded-full bg-sky-tint px-2.5 py-0.5 font-sans text-[11px] font-bold tracking-wide text-teal">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                <span>{label}</span>
              </div>
            )}
            <h4 className="mt-2 font-display text-[19px] font-semibold leading-snug text-vyoma-blue-deep transition-colors duration-200 group-hover:text-vyoma-blue">
              {title}
            </h4>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3">
        {url ? (
          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-pill bg-vyoma-blue px-3.5 py-1.5 font-sans text-xs font-bold text-white shadow-sm transition-colors hover:bg-vyoma-blue-deep"
            >
              <span>Read online</span>
              <span aria-hidden="true">↗</span>
            </a>
            {isPdfUrl(url) && (
              <a
                href={downloadUrlFor(url)}
                className="inline-flex items-center gap-1 rounded-pill border border-vyoma-blue/25 bg-sky-tint px-3.5 py-1.5 font-sans text-xs font-bold text-vyoma-blue-deep transition-colors hover:border-vyoma-blue hover:bg-sky-mist"
              >
                <span>Download ↓</span>
              </a>
            )}
          </div>
        ) : (
          <span className="font-sans text-xs font-medium text-charcoal/60">
            {special ? 'Commemorative Special Edition' : 'Vyoma Newsletter Archive'}
          </span>
        )}
        <span
          aria-hidden="true"
          className="h-1.5 w-1.5 rounded-full bg-amber-gold/75 transition-transform duration-300 group-hover:scale-125"
        />
      </div>
    </article>
  );
}
