'use client';

import { BLOG_BLOCK_CATALOG } from '@/lib/blogBuilder.mjs';
import { looksLikeTrustedImageHost } from '@/lib/blogImageHost.mjs';
import { ImageField } from '@/components/admin/ui/ImageField';
import { RichTextEditor } from './RichTextEditor';

const inputCls =
  'w-full rounded-lg border border-[var(--border-subtle)] bg-white px-3 py-2 font-sans text-sm text-charcoal focus:border-vyoma-blue focus:outline-none';
const labelCls = 'mb-1 block font-sans text-xs font-bold text-charcoal/75';
const miniBtn =
  'rounded border border-[var(--border-subtle)] bg-white px-2 py-0.5 font-sans text-[11px] font-semibold text-charcoal hover:border-vyoma-blue hover:text-vyoma-blue disabled:opacity-40';

export function BlogBlockEditorCard({
  block,
  index,
  total,
  isSelected,
  onSelect,
  onChange,
  onMove,
  onDuplicate,
  onDelete,
}) {
  const meta = BLOG_BLOCK_CATALOG.find((c) => c.type === block.type) || { label: block.type, icon: '□' };

  const patch = (fields) => onChange({ ...block, ...fields });

  const updateListItem = (itemIdx, val) => {
    const items = [...(block.items || [])];
    items[itemIdx] = val;
    patch({ items });
  };

  const updateTableCell = (rIdx, cIdx, val) => {
    const rows = (block.rows || []).map((r) => [...r]);
    if (!rows[rIdx]) return;
    rows[rIdx][cIdx] = val;
    patch({ rows });
  };

  return (
    <div
      className={`rounded-xl border transition-all ${
        isSelected
          ? 'border-vyoma-blue bg-sky-tint/25 ring-2 ring-vyoma-blue/15'
          : 'border-[var(--border-subtle)] bg-white hover:border-vyoma-blue/45'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-2">
        <button
          type="button"
          onClick={onSelect}
          className="flex min-w-0 items-center gap-2 text-left"
        >
          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-vyoma-blue font-sans text-xs font-bold text-white">
            {meta.icon}
          </span>
          <span className="font-sans text-xs font-bold text-vyoma-blue-deep">
            {index + 1}. {meta.label}
          </span>
        </button>

        <div className="flex flex-wrap items-center gap-1">
          <button type="button" disabled={index === 0} onClick={() => onMove(index, index - 1)} className={miniBtn} title="Move up">
            ↑
          </button>
          <button type="button" disabled={index >= total - 1} onClick={() => onMove(index, index + 1)} className={miniBtn} title="Move down">
            ↓
          </button>
          <button type="button" onClick={() => onDuplicate(index)} className={miniBtn} title="Duplicate block">
            Copy
          </button>
          <button
            type="button"
            onClick={() => onDelete(index)}
            className="rounded border border-red-200 bg-white px-2 py-0.5 font-sans text-[11px] font-semibold text-red-600 hover:bg-red-50"
            title="Remove block"
          >
            Remove
          </button>
        </div>
      </div>

      {isSelected && (
        <div className="space-y-3 p-3.5">
          {block.type === 'rich_text' && (
            <RichTextEditor
              label="Formatted Text"
              value={block.html || ''}
              onChange={(html) => patch({ html })}
            />
          )}

          {block.type === 'heading' && (
            <div className="space-y-3">
              <div>
                <label className={labelCls}>Heading Text</label>
                <input
                  type="text"
                  value={block.text || ''}
                  onChange={(e) => patch({ text: e.target.value })}
                  placeholder="Section heading"
                  className={inputCls}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Level</label>
                  <select
                    value={block.level || 'h2'}
                    onChange={(e) => patch({ level: e.target.value })}
                    className={inputCls}
                  >
                    <option value="h2">H2 — Section</option>
                    <option value="h3">H3 — Subsection</option>
                    <option value="h4">H4 — Minor Heading</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Alignment</label>
                  <select
                    value={block.align || 'left'}
                    onChange={(e) => patch({ align: e.target.value })}
                    className={inputCls}
                  >
                    <option value="left">Left</option>
                    <option value="center">Center</option>
                    <option value="right">Right</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {block.type === 'image' && (
            <div className="space-y-3">
              <ImageField
                label="Section Image"
                withCaption
                value={block.src ? { url: block.src, alt: block.alt || '', caption: block.caption || '' } : null}
                onChange={(img) =>
                  patch({
                    src: img?.url || '',
                    alt: img?.alt || '',
                    caption: img?.caption || '',
                  })
                }
              />
              <div>
                <label className={labelCls}>Or Paste Trusted Image URL (vyoma.org / S3 / CDN)</label>
                <input
                  type="url"
                  value={block.src || ''}
                  onChange={(e) => patch({ src: e.target.value })}
                  placeholder="https://..."
                  className={inputCls}
                />
                {block.src?.trim() && !looksLikeTrustedImageHost(block.src.trim()) && (
                  <p className="mt-1 font-sans text-xs text-red-600">
                    This image host isn&apos;t on the trusted list — upload it via Media Library above so it isn&apos;t stripped when saved.
                  </p>
                )}
              </div>
            </div>
          )}

          {block.type === 'quote' && (
            <div className="space-y-3">
              <div>
                <label className={labelCls}>Quote / Shloka Text</label>
                <textarea
                  rows={3}
                  value={block.text || ''}
                  onChange={(e) => patch({ text: e.target.value })}
                  placeholder="Enter quote or verse…"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Attribution / Source (optional)</label>
                <input
                  type="text"
                  value={block.citation || ''}
                  onChange={(e) => patch({ citation: e.target.value })}
                  placeholder="e.g. Bhagavad Gītā, Acharya, or Vyoma Team"
                  className={inputCls}
                />
              </div>
            </div>
          )}

          {block.type === 'list' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label className={labelCls}>List Style</label>
                <div className="inline-flex rounded-md border border-[var(--border-subtle)] bg-sky-tint p-0.5">
                  {[
                    { ordered: false, label: '• Bullets' },
                    { ordered: true, label: '1. Numbered' },
                  ].map((opt) => (
                    <button
                      key={String(opt.ordered)}
                      type="button"
                      onClick={() => patch({ ordered: opt.ordered })}
                      className={`rounded px-2.5 py-1 font-sans text-xs font-semibold ${
                        Boolean(block.ordered) === opt.ordered ? 'bg-vyoma-blue text-white' : 'text-charcoal'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                {(block.items || []).map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="w-5 shrink-0 text-right font-sans text-xs font-semibold text-charcoal/50">
                      {block.ordered ? `${idx + 1}.` : '•'}
                    </span>
                    <input
                      type="text"
                      value={item}
                      onChange={(e) => updateListItem(idx, e.target.value)}
                      placeholder={`Item ${idx + 1}`}
                      className={inputCls}
                    />
                    <button
                      type="button"
                      onClick={() => patch({ items: (block.items || []).filter((_, i) => i !== idx) })}
                      className="rounded border border-red-200 px-2 py-1 font-sans text-xs font-semibold text-red-600 hover:bg-red-50"
                    >
                      ✕
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => patch({ items: [...(block.items || []), 'New point'] })}
                  className="rounded-lg border border-vyoma-blue/30 bg-sky-tint px-3 py-1.5 font-sans text-xs font-semibold text-vyoma-blue hover:bg-sky-mist"
                >
                  + Add List Item
                </button>
              </div>
            </div>
          )}

          {block.type === 'table' && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className={labelCls}>Table Cells</label>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const colCount = block.rows?.[0]?.length || 2;
                      patch({ rows: [...(block.rows || []), Array.from({ length: colCount }, () => '')] });
                    }}
                    className={miniBtn}
                  >
                    + Row
                  </button>
                  <button
                    type="button"
                    onClick={() => patch({ rows: (block.rows || [['', '']]).map((r) => [...r, '']) })}
                    className={miniBtn}
                  >
                    + Column
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto space-y-1.5">
                {(block.rows || []).map((row, rIdx) => (
                  <div key={rIdx} className="flex items-center gap-1.5">
                    {row.map((cell, cIdx) => (
                      <input
                        key={cIdx}
                        type="text"
                        value={cell}
                        onChange={(e) => updateTableCell(rIdx, cIdx, e.target.value)}
                        placeholder={rIdx === 0 ? `Header ${cIdx + 1}` : `Cell`}
                        className="min-w-[100px] flex-1 rounded border border-[var(--border-subtle)] bg-white px-2 py-1 font-sans text-xs text-charcoal"
                      />
                    ))}
                    {(block.rows || []).length > 1 && (
                      <button
                        type="button"
                        onClick={() => patch({ rows: (block.rows || []).filter((_, i) => i !== rIdx) })}
                        className="rounded border border-red-200 px-2 py-1 font-sans text-[11px] font-semibold text-red-600"
                        title="Remove row"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {block.type === 'cta' && (
            <div className="space-y-3">
              <div>
                <label className={labelCls}>Callout Heading</label>
                <input
                  type="text"
                  value={block.heading || ''}
                  onChange={(e) => patch({ heading: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Short Description</label>
                <textarea
                  rows={2}
                  value={block.text || ''}
                  onChange={(e) => patch({ text: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>Button / Link Label</label>
                  <input
                    type="text"
                    value={block.linkLabel || ''}
                    onChange={(e) => patch({ linkLabel: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Destination URL</label>
                  <input
                    type="url"
                    value={block.linkUrl || ''}
                    onChange={(e) => patch({ linkUrl: e.target.value })}
                    placeholder="https://..."
                    className={inputCls}
                  />
                </div>
              </div>
            </div>
          )}

          {block.type === 'divider' && (
            <p className="font-sans text-xs text-charcoal/70">
              Renders a clean horizontal rule between sections in the live article.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
