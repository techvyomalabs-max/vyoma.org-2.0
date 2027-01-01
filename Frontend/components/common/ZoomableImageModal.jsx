'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  DEFAULT_ZOOM,
  canZoomIn,
  canZoomOut,
  formatZoomPercent,
  zoomIn,
  zoomOut,
} from '@/lib/imageZoom.mjs';

export function ZoomableImageModal({
  open,
  src,
  alt = 'Expanded image',
  caption = '',
  onClose,
  onPrev = null,
  onNext = null,
  counterLabel = '',
}) {
  const [zoom, setZoom] = useState(DEFAULT_ZOOM);
  const [baseSize, setBaseSize] = useState(null);
  const [dragging, setDragging] = useState(false);

  const viewportRef = useRef(null);
  const imgRef = useRef(null);
  const dragStateRef = useRef(null);

  const measureFitSize = useCallback(() => {
    const img = imgRef.current;
    const vp = viewportRef.current;
    if (!img || !vp) return;
    const natW = img.naturalWidth || img.clientWidth;
    const natH = img.naturalHeight || img.clientHeight;
    if (!natW || !natH) return;
    const maxW = Math.max(240, vp.clientWidth - 24);
    const maxH = Math.max(200, vp.clientHeight - 24);
    const ratio = Math.min(maxW / natW, maxH / natH, 1);
    setBaseSize({
      width: Math.max(120, Math.round(natW * ratio)),
      height: Math.max(90, Math.round(natH * ratio)),
    });
  }, []);

  // Reset zoom whenever the modal opens or displays a different image
  useEffect(() => {
    if (!open) return;
    setZoom(DEFAULT_ZOOM);
    setBaseSize(null);
    if (viewportRef.current) {
      viewportRef.current.scrollLeft = 0;
      viewportRef.current.scrollTop = 0;
    }
  }, [open, src]);

  useEffect(() => {
    if (!open) return undefined;
    window.addEventListener('resize', measureFitSize);
    return () => window.removeEventListener('resize', measureFitSize);
  }, [open, measureFitSize]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose?.();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setZoom((z) => zoomIn(z));
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        setZoom((z) => zoomOut(z));
      } else if (e.key === '0') {
        e.preventDefault();
        setZoom(DEFAULT_ZOOM);
      } else if (e.key === 'ArrowLeft' && onPrev) {
        e.preventDefault();
        onPrev();
      } else if (e.key === 'ArrowRight' && onNext) {
        e.preventDefault();
        onNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, onPrev, onNext]);

  // Non-passive wheel listener lets users zoom smoothly with the mouse wheel
  useEffect(() => {
    const vp = viewportRef.current;
    if (!open || !vp) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      if (e.deltaY < 0) setZoom((z) => zoomIn(z));
      else if (e.deltaY > 0) setZoom((z) => zoomOut(z));
    };
    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
  }, [open]);

  const handleMouseDown = (e) => {
    if (zoom <= 1 || e.button !== 0 || !viewportRef.current) return;
    e.preventDefault();
    setDragging(true);
    dragStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: viewportRef.current.scrollLeft,
      scrollTop: viewportRef.current.scrollTop,
    };

    const onMove = (ev) => {
      if (!dragStateRef.current || !viewportRef.current) return;
      viewportRef.current.scrollLeft = dragStateRef.current.scrollLeft - (ev.clientX - dragStateRef.current.startX);
      viewportRef.current.scrollTop = dragStateRef.current.scrollTop - (ev.clientY - dragStateRef.current.startY);
    };
    const onUp = () => {
      dragStateRef.current = null;
      setDragging(false);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  if (!open || !src) return null;

  const isCustomScale = zoom !== DEFAULT_ZOOM && baseSize;
  const imgStyle = isCustomScale
    ? {
        width: `${Math.round(baseSize.width * zoom)}px`,
        height: `${Math.round(baseSize.height * zoom)}px`,
        maxWidth: 'none',
        maxHeight: 'none',
      }
    : undefined;

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt || 'Expanded image viewer'}
      onClick={() => onClose?.()}
      className="fixed inset-0 z-[70] flex flex-col bg-[rgba(11,20,32,0.92)] p-3 backdrop-blur-sm sm:p-5"
    >
      {/* Top Control Toolbar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="mx-auto flex w-full max-w-[1280px] flex-col gap-2.5 rounded-2xl border border-white/15 bg-vyoma-blue-darker/90 px-3 py-2.5 text-white shadow-lg sm:flex-row sm:items-center sm:justify-between sm:px-4"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {counterLabel && (
            <span className="shrink-0 rounded-full bg-amber-gold px-2.5 py-0.5 font-sans text-xs font-bold text-donation-ink">
              {counterLabel}
            </span>
          )}
          <span className="truncate font-sans text-xs font-medium text-white/90 sm:text-sm">
            {caption || alt}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-1.5 sm:shrink-0 sm:gap-2">
          {onPrev && (
            <button
              type="button"
              onClick={onPrev}
              aria-label="Previous image"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-white/10 font-sans text-base font-bold text-white transition-colors hover:bg-white/20"
            >
              ‹
            </button>
          )}
          {onNext && (
            <button
              type="button"
              onClick={onNext}
              aria-label="Next image"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-white/10 font-sans text-base font-bold text-white transition-colors hover:bg-white/20"
            >
              ›
            </button>
          )}

          <div
            role="group"
            aria-label="Image zoom controls"
            className="inline-flex items-center rounded-full border border-white/20 bg-white/10 p-0.5"
          >
            <button
              type="button"
              onClick={() => setZoom((z) => zoomOut(z))}
              disabled={!canZoomOut(zoom)}
              aria-label="Zoom out"
              title="Zoom out (-)"
              className="flex h-7 w-8 cursor-pointer items-center justify-center rounded-full font-sans text-base font-bold text-white transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => setZoom(DEFAULT_ZOOM)}
              title="Reset zoom (0)"
              className="min-w-[54px] cursor-pointer px-2 font-sans text-xs font-bold tabular-nums text-white hover:text-amber-gold"
            >
              {formatZoomPercent(zoom)}
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => zoomIn(z))}
              disabled={!canZoomIn(zoom)}
              aria-label="Zoom in"
              title="Zoom in (+)"
              className="flex h-7 w-8 cursor-pointer items-center justify-center rounded-full font-sans text-base font-bold text-white transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40"
            >
              +
            </button>
          </div>

          {zoom !== DEFAULT_ZOOM && (
            <button
              type="button"
              onClick={() => setZoom(DEFAULT_ZOOM)}
              className="cursor-pointer rounded-full border border-white/20 bg-white/10 px-3 py-1 font-sans text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              Reset
            </button>
          )}

          <button
            type="button"
            onClick={() => onClose?.()}
            aria-label="Close image preview"
            className="cursor-pointer rounded-full bg-white px-3.5 py-1.5 font-sans text-xs font-bold text-vyoma-blue-deep shadow-xs transition-colors hover:bg-sky-mist"
          >
            Close ×
          </button>
        </div>
      </div>

      {/* Scrollable + Drag-to-Pan Viewport */}
      <div
        ref={viewportRef}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose?.();
        }}
        onMouseDown={handleMouseDown}
        className={`mx-auto mt-2.5 flex w-full max-w-[1280px] flex-1 overflow-auto rounded-2xl border border-white/10 bg-black/35 p-3 ${
          zoom > 1 ? (dragging ? 'cursor-grabbing select-none' : 'cursor-grab') : ''
        }`}
      >
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose?.();
          }}
          className="m-auto flex min-h-full min-w-full items-center justify-center"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={imgRef}
            src={src}
            alt={alt}
            onLoad={measureFitSize}
            onDoubleClick={() => setZoom((z) => (z === DEFAULT_ZOOM ? 2 : DEFAULT_ZOOM))}
            draggable={false}
            style={imgStyle}
            className={
              isCustomScale
                ? 'block shrink-0 rounded-xl bg-white shadow-2xl'
                : 'block max-h-[75vh] max-w-full rounded-xl bg-white object-contain shadow-2xl'
            }
          />
        </div>
      </div>

      <p
        onClick={(e) => e.stopPropagation()}
        className="mx-auto mt-2 text-center font-sans text-mini text-white/70"
      >
        Click + / −, scroll wheel, or double-click image to zoom · Drag to pan when zoomed in · Esc to close
      </p>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
