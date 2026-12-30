'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { hasPermission } from '@/lib/adminAccess';
import { useToast } from '@/components/admin/ui/Toast';
import { Button } from '@/components/common/Button';
import { ImageField } from '@/components/admin/ui/ImageField';
import {
  IKS_BLOCK_CATALOG,
  createDefaultBlock,
  duplicateBlock,
  moveArrayItem,
} from '@/lib/iksPageBlocks.mjs';
import { IksBlockEditorCard } from './IksBlockEditorCard';
import { WhatSanskritDirectoryEditor } from './WhatSanskritDirectoryEditor';
import { WhereIksDirectoryEditor } from './WhereIksDirectoryEditor';
import { PageHero } from '@/components/sections/PageHero';
import { IksPageBlocks } from '@/components/sections/media/IksPageBlocks';
import { WhatSanskritTabs } from '@/components/sections/media/WhatSanskritTabs';
import { WhereIksExplorer } from '@/components/sections/media/WhereIksExplorer';
import { WHERE_IKS_CATEGORY_META } from '@/lib/mockData/media';

const SECTION_CONFIG = {
  'what-sanskrit': {
    label: 'What Sanskrit?',
    publicPath: '/media/what-sanskrit',
    studioPath: '/admin/content/what-sanskrit',
    otherPath: '/admin/content/where-iks',
    otherLabel: 'Switch to Where IKS',
    description: 'Edit directly on the live page preview — add blocks, upload images, rearrange sections, or update courses.',
  },
  'where-iks': {
    label: 'Where IKS',
    publicPath: '/media/where-iks',
    studioPath: '/admin/content/where-iks',
    otherPath: '/admin/content/what-sanskrit',
    otherLabel: 'Switch to What Sanskrit?',
    description: 'Edit directly on the live page preview — add blocks, upload images, manage O-MANTRI series, or update links.',
  },
};

const smallCanvasBtn =
  'rounded border border-[var(--border-subtle)] bg-white px-2 py-0.5 font-sans text-[11px] font-semibold text-charcoal shadow-xs transition-colors hover:border-vyoma-blue hover:text-vyoma-blue disabled:opacity-40';

function AddBlockPicker({ placement, onSelect, onClose }) {
  return (
    <div className="rounded-xl border-2 border-dashed border-vyoma-blue/35 bg-sky-tint/70 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-sans text-xs font-bold uppercase tracking-wide text-vyoma-blue">
            + Choose a Block to Insert ({placement === 'below' ? 'Below Directory' : 'Above Directory'})
          </p>
          <p className="font-sans text-xs text-charcoal/70">Pick any block type — it appears live on the page immediately.</p>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} className={smallCanvasBtn}>
            Cancel
          </button>
        )}
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {IKS_BLOCK_CATALOG.map((item) => (
          <button
            key={item.type}
            type="button"
            onClick={() => onSelect(item.type, placement)}
            className="flex items-start gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-white p-2.5 text-left transition-all hover:border-vyoma-blue hover:bg-sky-mist/50"
          >
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-vyoma-blue font-sans text-xs font-bold text-white">
              {item.icon}
            </span>
            <span className="min-w-0">
              <span className="block font-sans text-xs font-bold text-vyoma-blue-deep">+ {item.label}</span>
              <span className="mt-0.5 block font-sans text-[11px] leading-snug text-charcoal/65">{item.hint}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function IksPageBuilderStudio({ section }) {
  const cfg = SECTION_CONFIG[section];
  const { apiFetch, profile, syncFrontendCache } = useAdminAuth();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [busy, setBusy] = useState(null); // 'draft' | 'publish' | null

  // WordPress-style visual builder state
  const [workspaceMode, setWorkspaceMode] = useState('split'); // 'split' | 'preview' | 'directory'
  const [previewViewport, setPreviewViewport] = useState('desktop'); // 'desktop' | 'mobile'
  const [inspectorTarget, setInspectorTarget] = useState({ kind: 'palette', blockId: null }); // kind: 'palette' | 'block' | 'header' | 'directory'
  const [inlinePickerPlacement, setInlinePickerPlacement] = useState(null); // null | 'above' | 'below'
  const [newPlacement, setNewPlacement] = useState('above');

  const [serverMeta, setServerMeta] = useState({ hasUnpublishedDraft: false, status: 'published', revisions: [] });
  const [draft, setDraft] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [loadTick, setLoadTick] = useState(0);

  const canWrite = hasPermission(profile, 'iks:write') || hasPermission(profile, 'content:write');
  const canPublish = hasPermission(profile, 'iks:publish') || hasPermission(profile, 'content:write');

  const loadSection = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await apiFetch(`/admin/iks-studio/${section}`);
      setDraft(data.draft);
      setServerMeta({
        status: data.status || 'published',
        hasUnpublishedDraft: Boolean(data.hasUnpublishedDraft),
        revisions: Array.isArray(data.revisions) ? data.revisions : [],
      });
      setDirty(false);
      setLoadTick((n) => n + 1);
    } catch (err) {
      setLoadError(err.message || 'Could not load section data.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, section]);

  useEffect(() => {
    loadSection();
  }, [loadSection]);

  const updateDraft = (updater) => {
    setDraft((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
      return next;
    });
    setDirty(true);
  };

  const handleSaveDraft = async () => {
    if (!draft || !canWrite) return;
    setBusy('draft');
    try {
      const data = await apiFetch(`/admin/iks-studio/${section}/draft`, {
        method: 'PUT',
        body: draft,
      });
      setDraft(data.draft);
      setServerMeta((prev) => ({
        ...prev,
        status: data.status || prev.status,
        hasUnpublishedDraft: Boolean(data.hasUnpublishedDraft),
      }));
      setDirty(false);
      toast.success('Draft saved safely.');
    } catch (err) {
      toast.error(err.message || 'Could not save draft.');
    } finally {
      setBusy(null);
    }
  };

  const handlePublish = async () => {
    if (!draft || !canPublish) return;
    setBusy('publish');
    try {
      const data = await apiFetch(`/admin/iks-studio/${section}/publish`, {
        method: 'POST',
        body: draft,
      });
      await syncFrontendCache?.('clear').catch(() => {});
      setDraft(data.draft);
      setServerMeta({
        status: data.status || 'published',
        hasUnpublishedDraft: false,
        revisions: Array.isArray(data.revisions) ? data.revisions : [],
      });
      setDirty(false);
      toast.success(`${cfg.label} published live!`);
    } catch (err) {
      toast.error(err.message || 'Could not publish changes.');
    } finally {
      setBusy(null);
    }
  };

  const blocks = draft?.blocks || [];
  const selectedBlockIndex =
    inspectorTarget.kind === 'block' && inspectorTarget.blockId
      ? blocks.findIndex((b) => b.id === inspectorTarget.blockId)
      : -1;
  const selectedBlock = selectedBlockIndex >= 0 ? blocks[selectedBlockIndex] : null;

  const focusInspector = (target) => {
    setInspectorTarget(target);
    if (workspaceMode === 'preview') setWorkspaceMode('split');
  };

  const addBlock = (type, placementOverride) => {
    const placement = placementOverride || newPlacement;
    const newBlock = createDefaultBlock(type, placement);
    updateDraft((prev) => ({ ...prev, blocks: [...(prev?.blocks || []), newBlock] }));
    setInlinePickerPlacement(null);
    focusInspector({ kind: 'block', blockId: newBlock.id });
    toast.success(`Added ${IKS_BLOCK_CATALOG.find((c) => c.type === type)?.label || 'block'}.`);
  };

  const updateBlockByIndex = (index, nextBlock) => {
    updateDraft((prev) => {
      const next = [...(prev?.blocks || [])];
      next[index] = nextBlock;
      return { ...prev, blocks: next };
    });
  };

  const moveBlock = (index, delta) => {
    updateDraft((prev) => ({ ...prev, blocks: moveArrayItem(prev?.blocks || [], index, delta) }));
  };

  const copyBlock = (index) => {
    const list = blocks;
    const copy = duplicateBlock(list[index]);
    updateDraft((prev) => {
      const next = [...(prev?.blocks || [])];
      next.splice(index + 1, 0, copy);
      return { ...prev, blocks: next };
    });
    focusInspector({ kind: 'block', blockId: copy.id });
  };

  const deleteBlock = (index) => {
    const victim = blocks[index];
    if (!victim || !window.confirm('Remove this content block?')) return;
    updateDraft((prev) => ({ ...prev, blocks: (prev?.blocks || []).filter((_, i) => i !== index) }));
    if (inspectorTarget.kind === 'block' && inspectorTarget.blockId === victim.id) {
      setInspectorTarget({ kind: 'palette', blockId: null });
    }
  };

  const aboveBlocksAll = blocks.filter((b) => (b.placement || 'above') === 'above');
  const belowBlocksAll = blocks.filter((b) => b.placement === 'below');
  const meta = draft?.meta || { eyebrow: 'Media', title: cfg.label, body: [''], heroImage: null };

  const renderInteractiveBlockFrame = (block, rendered) => {
    const idx = blocks.findIndex((b) => b.id === block.id);
    const isSelected = inspectorTarget.kind === 'block' && inspectorTarget.blockId === block.id;
    const isHidden = block.visible === false;
    const catalogItem = IKS_BLOCK_CATALOG.find((c) => c.type === block.type);

    return (
      <div
        key={block.id}
        onClick={() => focusInspector({ kind: 'block', blockId: block.id })}
        className={`group relative cursor-pointer rounded-xl transition-all ${
          isSelected
            ? 'ring-2 ring-vyoma-blue ring-offset-2'
            : 'hover:ring-2 hover:ring-vyoma-blue/45 hover:ring-offset-1'
        } ${isHidden ? 'opacity-55' : ''}`}
      >
        {/* Floating WordPress-style quick toolbar */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={`mb-1.5 flex flex-wrap items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1.5 transition-opacity ${
            isSelected
              ? 'border-vyoma-blue bg-sky-mist/85'
              : 'border-[var(--border-subtle)] bg-sky-tint/90'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <span className="rounded bg-vyoma-blue px-1.5 py-0.5 font-sans text-[10px] font-bold uppercase text-white">
              {catalogItem?.label || block.type}
            </span>
            {isHidden && (
              <span className="rounded-pill bg-amber-gold/30 px-2 py-0.5 font-sans text-[10px] font-bold text-charcoal">
                Hidden on live site
              </span>
            )}
            <span className="font-sans text-[11px] font-semibold text-vyoma-blue-deep">
              {isSelected ? 'Editing on left' : 'Click to edit'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => focusInspector({ kind: 'block', blockId: block.id })}
              className="rounded bg-vyoma-blue px-2 py-0.5 font-sans text-[11px] font-semibold text-white hover:bg-vyoma-blue-deep"
            >
              ✎ Edit
            </button>
            <button
              type="button"
              onClick={() =>
                updateBlockByIndex(idx, {
                  ...block,
                  placement: (block.placement || 'above') === 'above' ? 'below' : 'above',
                })
              }
              className={smallCanvasBtn}
              title="Move block above or below directory"
            >
              {(block.placement || 'above') === 'above' ? '↓ Below Dir' : '↑ Above Dir'}
            </button>
            <button
              type="button"
              disabled={idx <= 0}
              onClick={() => moveBlock(idx, -1)}
              className={smallCanvasBtn}
              title="Move up"
            >
              ↑
            </button>
            <button
              type="button"
              disabled={idx < 0 || idx >= blocks.length - 1}
              onClick={() => moveBlock(idx, 1)}
              className={smallCanvasBtn}
              title="Move down"
            >
              ↓
            </button>
            <button
              type="button"
              onClick={() => updateBlockByIndex(idx, { ...block, visible: isHidden })}
              className={smallCanvasBtn}
            >
              {isHidden ? 'Show' : 'Hide'}
            </button>
            <button type="button" onClick={() => copyBlock(idx)} className={smallCanvasBtn}>
              Copy
            </button>
            <button
              type="button"
              onClick={() => deleteBlock(idx)}
              className="rounded border border-red-200 bg-white px-2 py-0.5 font-sans text-[11px] font-semibold text-red-600 hover:bg-red-50"
            >
              Delete
            </button>
          </div>
        </div>

        {rendered}
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-[1520px] px-3 py-4 pb-12 sm:px-5">
      {/* Top WordPress-Style Visual Studio Bar */}
      <div className="mb-4 rounded-2xl border border-[var(--border-subtle)] bg-white p-3.5 shadow-card sm:px-5">
        <div className="flex flex-col justify-between gap-3 xl:flex-row xl:items-center">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-pill bg-sky-mist px-2.5 py-0.5 font-sans text-[11px] font-bold uppercase tracking-wider text-vyoma-blue">
                  Live Visual Page Builder
                </span>
                {dirty ? (
                  <span className="rounded-pill bg-amber-gold/25 px-2.5 py-0.5 font-sans text-xs font-bold text-charcoal">
                    Unsaved edits
                  </span>
                ) : serverMeta.hasUnpublishedDraft ? (
                  <span className="rounded-pill bg-amber-gold/20 px-2.5 py-0.5 font-sans text-xs font-semibold text-charcoal">
                    Saved draft pending publish
                  </span>
                ) : (
                  <span className="rounded-pill bg-green-100 px-2.5 py-0.5 font-sans text-xs font-bold text-green-700">
                    Live &amp; up to date
                  </span>
                )}
              </div>
              <h1 className="mt-1 font-display text-xl font-bold text-vyoma-blue-deep sm:text-2xl">{cfg.label}</h1>
              <p className="font-sans text-xs text-charcoal/70">{cfg.description}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Workspace Mode Switcher */}
            <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-sky-tint/60 p-0.5">
              {[
                { key: 'split', label: 'Split Builder + Preview' },
                { key: 'preview', label: 'Full Visual Preview' },
                { key: 'directory', label: 'Full Directory Editor' },
              ].map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setWorkspaceMode(m.key)}
                  className={`rounded-md px-2.5 py-1.5 font-sans text-xs font-semibold transition-colors ${
                    workspaceMode === m.key ? 'bg-vyoma-blue text-white shadow-xs' : 'text-charcoal hover:text-vyoma-blue'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <Link
              href={cfg.otherPath}
              className="rounded-lg border border-[var(--border-subtle)] bg-white px-3 py-1.5 font-sans text-xs font-semibold text-vyoma-blue hover:bg-sky-mist/40"
            >
              {cfg.otherLabel}
            </Link>

            <a
              href={cfg.publicPath}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-[var(--border-subtle)] bg-white px-3 py-1.5 font-sans text-xs font-semibold text-charcoal hover:border-vyoma-blue"
            >
              Live Site ↗
            </a>

            {canWrite && (
              <Button type="button" variant="solid" loading={busy === 'draft'} disabled={busy != null || !draft} onClick={handleSaveDraft}>
                {busy === 'draft' ? 'Saving…' : 'Save Draft'}
              </Button>
            )}
            {canPublish && (
              <Button
                type="button"
                variant="admin-success"
                loading={busy === 'publish'}
                disabled={busy != null || !draft}
                onClick={handlePublish}
              >
                {busy === 'publish' ? 'Publishing…' : 'Publish Live'}
              </Button>
            )}
          </div>
        </div>
      </div>

      {loading && (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-white p-8 text-center font-sans text-sm text-charcoal/70 shadow-card">
          Loading {cfg.label} visual builder…
        </div>
      )}

      {loadError && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5 font-sans text-sm text-red-700">
          {loadError}
          <button
            type="button"
            onClick={loadSection}
            className="ml-3 rounded-md border border-red-300 bg-white px-3 py-1 font-semibold hover:bg-red-50"
          >
            Retry
          </button>
        </div>
      )}

      {!loading && !loadError && draft && (
        <>
          {workspaceMode === 'directory' ? (
            <div className="space-y-4">
              {section === 'what-sanskrit' ? (
                <WhatSanskritDirectoryEditor
                  categories={draft.categories}
                  rows={draft.rows}
                  onChange={({ categories, rows }) => updateDraft((prev) => ({ ...prev, categories, rows }))}
                />
              ) : (
                <WhereIksDirectoryEditor
                  series={draft.series}
                  rows={draft.rows}
                  onChange={({ series, categories, rows }) => updateDraft((prev) => ({ ...prev, series, categories, rows }))}
                />
              )}
            </div>
          ) : (
            <div className={workspaceMode === 'split' ? 'grid grid-cols-1 items-start gap-4 lg:grid-cols-12' : 'space-y-4'}>
              {/* LEFT: Editor Inspector Panel (visible in Split mode) */}
              {workspaceMode === 'split' && (
                <aside className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-white p-4 shadow-card lg:sticky lg:top-4 lg:col-span-5 lg:max-h-[calc(100vh-8rem)] lg:overflow-y-auto">
                  {/* Inspector Quick Switcher */}
                  <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border-subtle)] pb-3">
                    {[
                      { kind: 'palette', label: '+ Add / Blocks' },
                      ...(selectedBlock ? [{ kind: 'block', label: '✎ Editing Block' }] : []),
                      { kind: 'header', label: 'Page Header' },
                      { kind: 'directory', label: 'Directory & Links' },
                    ].map((tab) => {
                      const active = inspectorTarget.kind === tab.kind;
                      return (
                        <button
                          key={tab.kind}
                          type="button"
                          onClick={() =>
                            setInspectorTarget((prev) =>
                              tab.kind === 'block'
                                ? { kind: 'block', blockId: prev.blockId || blocks[0]?.id || null }
                                : { kind: tab.kind, blockId: tab.kind === 'block' ? prev.blockId : null }
                            )
                          }
                          className={`rounded-lg px-3 py-1.5 font-sans text-xs font-bold transition-colors ${
                            active ? 'bg-vyoma-blue text-white' : 'bg-sky-tint text-charcoal hover:bg-sky-mist'
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* INSPECTOR: ADD BLOCK PALETTE & OUTLINE */}
                  {inspectorTarget.kind === 'palette' && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="font-display text-base font-bold text-vyoma-blue-deep">Add Content Block</h2>
                        <select
                          aria-label="Default placement for new blocks"
                          value={newPlacement}
                          onChange={(e) => setNewPlacement(e.target.value)}
                          className="rounded-md border border-[var(--border-subtle)] bg-white px-2.5 py-1 font-sans text-xs font-semibold text-charcoal"
                        >
                          <option value="above">Place Above Directory</option>
                          <option value="below">Place Below Directory</option>
                        </select>
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {IKS_BLOCK_CATALOG.map((item) => (
                          <button
                            key={item.type}
                            type="button"
                            onClick={() => addBlock(item.type)}
                            className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-sky-tint/35 p-2.5 text-left transition-all hover:border-vyoma-blue hover:bg-sky-mist/60"
                          >
                            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-vyoma-blue font-sans text-xs font-bold text-white">
                              {item.icon}
                            </span>
                            <span className="min-w-0">
                              <span className="block font-sans text-xs font-bold text-vyoma-blue-deep">+ {item.label}</span>
                              <span className="mt-0.5 block font-sans text-[11px] leading-snug text-charcoal/70">{item.hint}</span>
                            </span>
                          </button>
                        ))}
                      </div>

                      {/* Page Structure Quick Jump Outline */}
                      <div className="border-t border-[var(--border-subtle)] pt-3">
                        <p className="mb-2 font-sans text-xs font-bold uppercase tracking-wide text-charcoal/65">
                          Current Page Sections ({blocks.length} custom blocks)
                        </p>
                        <div className="space-y-1.5">
                          <button
                            type="button"
                            onClick={() => setInspectorTarget({ kind: 'header', blockId: null })}
                            className="flex w-full items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-white px-3 py-2 text-left font-sans text-xs font-semibold text-vyoma-blue-deep hover:border-vyoma-blue"
                          >
                            <span>Page Header &amp; Intro Banner</span>
                            <span className="text-vyoma-blue">Edit →</span>
                          </button>

                          {blocks.map((b, i) => {
                            const cat = IKS_BLOCK_CATALOG.find((c) => c.type === b.type);
                            return (
                              <button
                                key={b.id}
                                type="button"
                                onClick={() => setInspectorTarget({ kind: 'block', blockId: b.id })}
                                className="flex w-full items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-sky-tint/30 px-3 py-2 text-left font-sans text-xs hover:border-vyoma-blue"
                              >
                                <span className="min-w-0 truncate font-semibold text-charcoal">
                                  {i + 1}. {b.heading || cat?.label || b.type}
                                </span>
                                <span className="ml-2 shrink-0 text-[11px] text-charcoal/65">
                                  {(b.placement || 'above') === 'above' ? 'Above' : 'Below'}
                                  {b.visible === false ? ' · Hidden' : ''}
                                </span>
                              </button>
                            );
                          })}

                          <button
                            type="button"
                            onClick={() => setInspectorTarget({ kind: 'directory', blockId: null })}
                            className="flex w-full items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-white px-3 py-2 text-left font-sans text-xs font-semibold text-vyoma-blue-deep hover:border-vyoma-blue"
                          >
                            <span>{section === 'what-sanskrit' ? 'Shastra Course Directory' : 'Where IKS O-MANTRI Directory'}</span>
                            <span className="text-vyoma-blue">Manage →</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* INSPECTOR: SELECTED BLOCK VISUAL EDITOR */}
                  {inspectorTarget.kind === 'block' && selectedBlock && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => setInspectorTarget({ kind: 'palette', blockId: null })}
                          className="font-sans text-xs font-semibold text-vyoma-blue hover:underline"
                        >
                          ← Back to All Blocks / Add New
                        </button>
                        <span className="font-sans text-xs text-charcoal/60">
                          Block {selectedBlockIndex + 1} of {blocks.length}
                        </span>
                      </div>
                      <IksBlockEditorCard
                        key={`${selectedBlock.id}-${loadTick}`}
                        block={selectedBlock}
                        index={selectedBlockIndex}
                        total={blocks.length}
                        onChange={(nextBlock) => updateBlockByIndex(selectedBlockIndex, nextBlock)}
                        onMoveUp={() => moveBlock(selectedBlockIndex, -1)}
                        onMoveDown={() => moveBlock(selectedBlockIndex, 1)}
                        onDuplicate={() => copyBlock(selectedBlockIndex)}
                        onDelete={() => deleteBlock(selectedBlockIndex)}
                      />
                    </div>
                  )}

                  {/* INSPECTOR: PAGE HEADER & INTRO */}
                  {inspectorTarget.kind === 'header' && (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <h2 className="font-display text-base font-bold text-vyoma-blue-deep">Page Header &amp; Intro</h2>
                        <button
                          type="button"
                          onClick={() => setInspectorTarget({ kind: 'palette', blockId: null })}
                          className="font-sans text-xs font-semibold text-vyoma-blue hover:underline"
                        >
                          Done
                        </button>
                      </div>
                      <div>
                        <label className="mb-1 block font-sans text-xs font-bold uppercase text-charcoal/65">Eyebrow Pill</label>
                        <input
                          type="text"
                          value={meta.eyebrow || ''}
                          onChange={(e) => updateDraft((prev) => ({ ...prev, meta: { ...meta, eyebrow: e.target.value } }))}
                          className="w-full rounded-lg border border-[var(--border-subtle)] px-3 py-2 font-sans text-sm"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-sans text-xs font-bold uppercase text-charcoal/65">Page Heading (H1)</label>
                        <input
                          type="text"
                          value={meta.title || ''}
                          onChange={(e) => updateDraft((prev) => ({ ...prev, meta: { ...meta, title: e.target.value } }))}
                          className="w-full rounded-lg border border-[var(--border-subtle)] px-3 py-2 font-sans text-sm"
                        />
                      </div>
                      <div>
                        <div className="mb-1 flex items-center justify-between">
                          <label className="font-sans text-xs font-bold uppercase text-charcoal/65">Intro Paragraphs</label>
                          <button
                            type="button"
                            onClick={() => updateDraft((prev) => ({ ...prev, meta: { ...meta, body: [...(meta.body || []), ''] } }))}
                            className="rounded border border-vyoma-blue px-2 py-0.5 font-sans text-xs font-semibold text-vyoma-blue"
                          >
                            + Add Paragraph
                          </button>
                        </div>
                        <div className="space-y-2">
                          {(meta.body || ['']).map((line, pIdx) => (
                            <div key={pIdx} className="flex gap-2">
                              <textarea
                                rows={2}
                                value={line}
                                onChange={(e) => {
                                  const nextBody = [...(meta.body || [])];
                                  nextBody[pIdx] = e.target.value;
                                  updateDraft((prev) => ({ ...prev, meta: { ...meta, body: nextBody } }));
                                }}
                                className="flex-1 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 font-sans text-sm"
                              />
                              {(meta.body || []).length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextBody = (meta.body || []).filter((_, i) => i !== pIdx);
                                    updateDraft((prev) => ({ ...prev, meta: { ...meta, body: nextBody } }));
                                  }}
                                  className="self-start rounded border border-red-200 px-2 py-1 font-sans text-xs font-semibold text-red-600"
                                >
                                  ✕
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="rounded-xl border border-[var(--border-subtle)] bg-sky-tint/30 p-3">
                        <ImageField
                          label="Hero Banner Image (Optional)"
                          value={meta.heroImage || null}
                          onChange={(img) => updateDraft((prev) => ({ ...prev, meta: { ...meta, heroImage: img } }))}
                        />
                      </div>
                    </div>
                  )}

                  {/* INSPECTOR: DIRECTORY QUICK EDITOR */}
                  {inspectorTarget.kind === 'directory' && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="font-display text-base font-bold text-vyoma-blue-deep">Directory &amp; Links</h2>
                        <button
                          type="button"
                          onClick={() => setWorkspaceMode('directory')}
                          className="rounded-md border border-vyoma-blue px-2.5 py-1 font-sans text-xs font-semibold text-vyoma-blue hover:bg-sky-mist/40"
                        >
                          Expand Full Screen ⤢
                        </button>
                      </div>
                      {section === 'what-sanskrit' ? (
                        <WhatSanskritDirectoryEditor
                          compact
                          categories={draft.categories}
                          rows={draft.rows}
                          onChange={({ categories, rows }) => updateDraft((prev) => ({ ...prev, categories, rows }))}
                        />
                      ) : (
                        <WhereIksDirectoryEditor
                          compact
                          series={draft.series}
                          rows={draft.rows}
                          onChange={({ series, categories, rows }) => updateDraft((prev) => ({ ...prev, series, categories, rows }))}
                        />
                      )}
                    </div>
                  )}
                </aside>
              )}

              {/* RIGHT: Live Interactive Preview Canvas (always showing current page!) */}
              <div className={workspaceMode === 'split' ? 'lg:col-span-7' : 'w-full'}>
                <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-white shadow-card">
                  {/* Browser Preview Chrome Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-vyoma-blue-darker px-4 py-2.5 text-white">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-green-400" />
                      <span className="font-sans text-xs font-bold text-sky-accent">
                        Live Interactive Preview · {cfg.publicPath}
                      </span>
                      <span className="hidden font-sans text-[11px] text-white/75 sm:inline">
                        — click any section to edit or add blocks directly
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPreviewViewport('desktop')}
                        className={`rounded px-2.5 py-1 font-sans text-[11px] font-semibold ${
                          previewViewport === 'desktop' ? 'bg-vyoma-blue text-white' : 'bg-white/10 text-white/80 hover:bg-white/20'
                        }`}
                      >
                        Desktop
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewViewport('mobile')}
                        className={`rounded px-2.5 py-1 font-sans text-[11px] font-semibold ${
                          previewViewport === 'mobile' ? 'bg-vyoma-blue text-white' : 'bg-white/10 text-white/80 hover:bg-white/20'
                        }`}
                      >
                        Mobile
                      </button>
                    </div>
                  </div>

                  {/* Preview Canvas Body */}
                  <div className="bg-slate-100/70 p-2 sm:p-4">
                    <div
                      className={`mx-auto overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-white shadow-sm transition-all ${
                        previewViewport === 'mobile' ? 'max-w-[390px]' : 'w-full'
                      }`}
                    >
                      {/* Interactive Hero Section */}
                      <div
                        onClick={() => focusInspector({ kind: 'header', blockId: null })}
                        className={`group relative cursor-pointer transition-all ${
                          inspectorTarget.kind === 'header'
                            ? 'ring-2 ring-inset ring-vyoma-blue'
                            : 'hover:ring-2 hover:ring-inset hover:ring-vyoma-blue/45'
                        }`}
                      >
                        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-sky-tint/80 px-3 py-1.5">
                          <span className="font-sans text-[11px] font-bold text-vyoma-blue">Top Page Header &amp; Intro</span>
                          <span className="rounded bg-vyoma-blue px-2 py-0.5 font-sans text-[11px] font-semibold text-white">
                            ✎ Edit Header
                          </span>
                        </div>
                        <PageHero
                          eyebrow={meta.eyebrow || 'Media'}
                          eyebrowSize="text-[16px]"
                          title={meta.title || cfg.label}
                          body={meta.body}
                        >
                          {meta.heroImage?.url && (
                            <div className="mx-auto mt-4 max-w-[680px] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-white shadow-card">
                              <img
                                src={meta.heroImage.url}
                                alt={meta.heroImage.alt || meta.title || cfg.label}
                                className="max-h-[260px] w-full object-cover"
                              />
                            </div>
                          )}
                        </PageHero>
                      </div>

                      {/* Main Page Body: Above Blocks -> + Add Above -> Interactive Directory -> Below Blocks -> + Add Below */}
                      <div className="mx-auto flex max-w-[1100px] flex-col gap-6 px-4 py-6 sm:px-6">
                        {aboveBlocksAll.length > 0 && (
                          <IksPageBlocks blocks={aboveBlocksAll} renderBlockWrapper={renderInteractiveBlockFrame} />
                        )}

                        {inlinePickerPlacement === 'above' ? (
                          <AddBlockPicker
                            placement="above"
                            onSelect={addBlock}
                            onClose={() => setInlinePickerPlacement(null)}
                          />
                        ) : (
                          <div className="flex justify-center">
                            <button
                              type="button"
                              onClick={() => setInlinePickerPlacement('above')}
                              className="rounded-pill border border-dashed border-vyoma-blue/50 bg-sky-tint/60 px-4 py-1.5 font-sans text-xs font-bold text-vyoma-blue transition-colors hover:bg-sky-mist"
                            >
                              + Add Content Block Here (Above Directory)
                            </button>
                          </div>
                        )}

                        {/* Interactive Directory Container */}
                        <div
                          className={`rounded-xl border p-3 transition-all sm:p-4 ${
                            inspectorTarget.kind === 'directory'
                              ? 'border-vyoma-blue ring-2 ring-vyoma-blue/40'
                              : 'border-[var(--border-subtle)]'
                          }`}
                        >
                          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
                            <div>
                              <span className="font-sans text-xs font-bold text-vyoma-blue-deep">
                                {section === 'what-sanskrit' ? 'What Sanskrit? Directory' : 'Where IKS Directory'}
                              </span>
                              <span className="ml-2 font-sans text-[11px] text-charcoal/65">
                                ({(draft.categories || []).length} categories)
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => focusInspector({ kind: 'directory', blockId: null })}
                              className="rounded-md bg-vyoma-blue px-2.5 py-1 font-sans text-xs font-semibold text-white hover:bg-vyoma-blue-deep"
                            >
                              ✎ Edit Categories &amp; Links
                            </button>
                          </div>

                          {section === 'what-sanskrit' ? (
                            <WhatSanskritTabs
                              key={`ws-${(draft.categories || []).join('|')}`}
                              categories={draft.categories || []}
                              rows={draft.rows || {}}
                            />
                          ) : (
                            <WhereIksExplorer
                              key={`wi-${(draft.series || []).map((s) => s.key).join('|')}-${(draft.categories || []).length}`}
                              series={draft.series || []}
                              categories={draft.categories || []}
                              categoryMeta={draft.categoryMeta || WHERE_IKS_CATEGORY_META}
                              rows={draft.rows || {}}
                            />
                          )}
                        </div>

                        {belowBlocksAll.length > 0 && (
                          <IksPageBlocks blocks={belowBlocksAll} renderBlockWrapper={renderInteractiveBlockFrame} />
                        )}

                        {inlinePickerPlacement === 'below' ? (
                          <AddBlockPicker
                            placement="below"
                            onSelect={addBlock}
                            onClose={() => setInlinePickerPlacement(null)}
                          />
                        ) : (
                          <div className="flex justify-center">
                            <button
                              type="button"
                              onClick={() => setInlinePickerPlacement('below')}
                              className="rounded-pill border border-dashed border-vyoma-blue/50 bg-sky-tint/60 px-4 py-1.5 font-sans text-xs font-bold text-vyoma-blue transition-colors hover:bg-sky-mist"
                            >
                              + Add Content Block Below Directory
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Recent Revisions (Helpful audit visibility) */}
          {serverMeta.revisions.length > 0 && (
            <div className="mt-6 rounded-xl border border-[var(--border-subtle)] bg-white p-4 shadow-card">
              <h2 className="mb-2.5 font-sans text-sm font-bold text-vyoma-blue-deep">Recent Publish History</h2>
              <ul className="space-y-1.5 font-sans text-xs text-charcoal/80">
                {serverMeta.revisions.slice(0, 6).map((rev) => (
                  <li key={rev._id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] px-3 py-1.5">
                    <span className="flex items-center gap-2">
                      <span className="rounded-pill bg-sky-mist px-2 py-0.5 font-bold text-vyoma-blue">v{rev.version}</span>
                      <span className="font-semibold capitalize">{rev.action}</span>
                      <span>by {rev.publishedByEmail}</span>
                    </span>
                    <span className="text-charcoal/60">{new Date(rev.createdAt).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
