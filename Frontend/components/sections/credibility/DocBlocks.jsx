// Shared list layout for the Credibility sub-pages that present a flat list
// of documents (Collaterals, Annual Reports, Social Impact Report,
// Compliances & Registrations, Audit Reports). Mirrors the DocBlocks
// pattern in ui_kits/vyoma-org/Credibility.jsx.
import { isPdfUrl, downloadUrlFor, isApprovedLocalDownloadUrl } from '@/lib/documentLinks';
import { toActiveContentArray } from '@/lib/contentArrays';

export function DocBlocks({ items }) {
  const active = toActiveContentArray(items);
  return (
    <section className="bg-white px-8 py-12">
      <div className="mx-auto flex max-w-[800px] flex-col gap-4">
        {active.map((item) => (
          <div
            key={item.title}
            className="flex flex-wrap items-center justify-between gap-5 rounded-md border border-[var(--border-subtle)] border-l-[3px] border-l-amber-gold bg-white p-[20px_22px]"
          >
            <div>
              <div className="font-sans text-lg font-bold text-vyoma-blue">{item.title}</div>
              <div className="mt-1 font-sans text-[15px] text-charcoal">{item.body}</div>
            </div>
            {item.document?.url ? (
              <div className="flex gap-4">
                <a href={item.document.url} target="_blank" rel="noreferrer" className="font-sans text-[15px] font-bold text-vyoma-blue">
                  View
                </a>
                {isPdfUrl(item.document.url) &&
                  (isApprovedLocalDownloadUrl(item.document.url) ? (
                    // LINK-01: one of the eight approved local assets -- the
                    // native `download` attribute works directly for a
                    // same-origin file, no cross-origin proxy needed (and
                    // the Backend's own proxy correctly rejects a bare
                    // relative path anyway).
                    <a href={item.document.url} download className="font-sans text-[15px] font-bold text-vyoma-blue">
                      Download
                    </a>
                  ) : (
                    <a href={downloadUrlFor(item.document.url)} className="font-sans text-[15px] font-bold text-vyoma-blue">
                      Download
                    </a>
                  ))}
              </div>
            ) : (
              <span className="font-sans text-[13px] italic text-charcoal/50">Not uploaded yet</span>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
