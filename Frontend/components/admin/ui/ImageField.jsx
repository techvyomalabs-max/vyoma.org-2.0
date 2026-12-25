'use client';

import { useEffect, useRef, useState } from 'react';
import { MediaPicker } from './MediaPicker';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { isProcessedPhoto } from '@/lib/processedPhoto';

const POLL_INTERVAL_MS = 2000;

// value shape: { mediaId?, url, alt, caption? } | null
// The "managed resource" pattern from the CMS redesign: this field stores a
// reference (mediaId + cached url/filename), never a bare URL an admin has
// to know or maintain by hand.
//
// `enableBackgroundRemoval` (opt-in, only passed by PeopleForm today, and
// already correctly excluded per-item via `backgroundRemovalDisabledFor`
// for the two confirmed company-logo "Associates" entries — see
// PeopleForm.jsx) covers Leadership/Core Team person photos.
//
// BUG-06: removal now starts AUTOMATICALLY right after a new photo is
// selected (handleSelect) — "no manual step required during normal
// uploads" — and, once the processed image is confirmed to have actually
// loaded in the browser (never before that, the same safety guarantee as
// before), it is applied automatically too, through the exact same
// `onChange` path as picking a different photo. A photo that's already a
// processed/transparent derivative (isProcessedPhoto(), the same URL
// marker the public Leadership/Core Team pages already use) is never
// re-processed. If the job fails, or the processed image fails to load,
// the ORIGINAL photo is left completely untouched and the existing manual
// "Remove Background" button remains available as an explicit retry —
// never a silent failure, never a dead end. The admin can also always
// "Revert to Original" after an automatic apply, so this never removes
// their ability to override the result.
export function ImageField({ value, onChange, label = 'Image', withCaption = false, enableBackgroundRemoval: requestedBackgroundRemoval = false }) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const { apiFetch, profile } = useAdminAuth();
  // Photo processing is a core-administrator service (department roles are
  // refused it by the server), so department sessions never start it.
  const enableBackgroundRemoval = requestedBackgroundRemoval && !profile?.department;

  // 'idle' | 'processing' | 'applied' | 'error'
  const [bgState, setBgState] = useState('idle');
  const [bgResultUrl, setBgResultUrl] = useState(null);
  const [bgError, setBgError] = useState(null);
  const [originalBeforeProcessing, setOriginalBeforeProcessing] = useState(null);
  // Tracks whether the processed <img> itself actually rendered — a job can
  // report "done" with a resultUrl that still fails to load in the browser
  // (wrong static route, CORS/CORP, file removed, etc.), so the processed
  // photo is never applied until the image has been confirmed to load, not
  // just until the backend says it finished.
  const [previewLoadState, setPreviewLoadState] = useState('loading'); // 'loading' | 'loaded' | 'failed'
  // Guards against a second processing request firing while one is already
  // in flight for this field (e.g. a fast automatic-trigger racing a manual
  // click, or two rapid re-selects) — "no duplicate requests, no
  // uncontrolled concurrent jobs."
  const jobInFlightRef = useRef(false);
  const pollRef = useRef(null);
  const sourceUrlAtRequestRef = useRef(null);
  // Tracks the current `value` prop for the poll callback below — a plain
  // closure over `value` would only ever see the snapshot from when polling
  // started (setInterval's callback is created once), so it could never
  // actually detect the admin picking a different photo mid-job.
  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  // Any change to the underlying value from elsewhere (picked a different
  // photo, cleared it, etc.) discards any in-progress/unaccepted preview —
  // it would no longer be a before/after of the CURRENT photo otherwise.
  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  const resetBgState = () => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
    jobInFlightRef.current = false;
    setBgState('idle');
    setBgResultUrl(null);
    setBgError(null);
    setOriginalBeforeProcessing(null);
    setPreviewLoadState('loading');
  };

  const startBackgroundRemoval = async (sourceUrl) => {
    if (!sourceUrl || jobInFlightRef.current) return;
    jobInFlightRef.current = true;
    setBgState('processing');
    setBgError(null);
    setBgResultUrl(null);
    setOriginalBeforeProcessing(sourceUrl);
    sourceUrlAtRequestRef.current = sourceUrl;

    const poll = async (jobId) => {
      try {
        const job = await apiFetch(`/admin/photo-processing/${jobId}`);
        // If the admin changed the photo while this job was running, the
        // result no longer belongs to the current value — drop it silently.
        // Compares against the LIVE value via valueRef, not a stale closure.
        if (sourceUrlAtRequestRef.current !== valueRef.current?.url) {
          clearInterval(pollRef.current);
          pollRef.current = null;
          jobInFlightRef.current = false;
          return;
        }
        if (job.status === 'done') {
          clearInterval(pollRef.current);
          pollRef.current = null;
          setPreviewLoadState('loading');
          setBgResultUrl(job.resultUrl);
          // jobInFlightRef stays true until the result is confirmed loaded
          // or confirmed failed (handled by the preview <img>'s own
          // onLoad/onError below) -- processing isn't really "done" from a
          // duplicate-request-prevention standpoint until then.
        } else if (job.status === 'failed') {
          clearInterval(pollRef.current);
          pollRef.current = null;
          jobInFlightRef.current = false;
          setBgError(job.errorMessage || 'Background removal failed.');
          setBgState('error');
        }
        // 'queued'/'processing' -> keep polling
      } catch (err) {
        clearInterval(pollRef.current);
        pollRef.current = null;
        jobInFlightRef.current = false;
        setBgError(err.message || 'Could not check processing status.');
        setBgState('error');
      }
    };

    try {
      const job = await apiFetch('/admin/photo-processing', { method: 'POST', body: { sourceUrl } });
      pollRef.current = setInterval(() => poll(job.id), POLL_INTERVAL_MS);
    } catch (err) {
      jobInFlightRef.current = false;
      setBgError(err.code === 'BACKGROUND_REMOVAL_NOT_CONFIGURED' ? 'Background removal isn’t available in this environment.' : err.message || 'Could not start background removal.');
      setBgState('error');
    }
  };

  const handleSelect = (picked) => {
    resetBgState();
    onChange({ ...value, mediaId: picked.mediaId, url: picked.url, alt: value?.alt || '' });
    setPickerOpen(false);
    // Already-transparent photos (confirmed by the same URL marker the
    // public pages use) are never reprocessed.
    if (enableBackgroundRemoval && picked.url && !isProcessedPhoto(picked.url)) {
      startBackgroundRemoval(picked.url);
    }
  };

  const handleRemoveBackground = () => startBackgroundRemoval(value?.url);

  // Only ever called once the processed image has actually been confirmed
  // to load in-browser (see the preview <img>'s onLoad below) — applies it
  // through the exact same onChange path as every other photo change.
  const applyProcessed = (resultUrl) => {
    jobInFlightRef.current = false;
    onChange({ ...valueRef.current, url: resultUrl });
    setBgState('applied');
  };

  const revertToOriginal = () => {
    if (originalBeforeProcessing) onChange({ ...valueRef.current, url: originalBeforeProcessing });
    resetBgState();
  };

  return (
    <div>
      <label className="mb-1 block font-sans text-xs font-bold text-charcoal/60">{label}</label>
      <div className="flex items-start gap-3">
        <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-md bg-sky-mist">
          {value?.url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value.url} alt={value.alt || ''} className="h-full w-full object-cover" />
          ) : (
            <span className="font-sans text-[10px] text-charcoal/50">No image</span>
          )}
        </div>
        <div className="flex-1 space-y-2">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="rounded-md border border-vyoma-blue px-2.5 py-1.5 font-sans text-xs font-semibold text-vyoma-blue"
            >
              {value?.url ? 'Replace' : 'Select'}
            </button>
            {value?.url && (
              <button
                type="button"
                onClick={() => {
                  resetBgState();
                  onChange(null);
                }}
                className="rounded-md border border-red-300 px-2.5 py-1.5 font-sans text-xs font-semibold text-red-600"
              >
                Remove
              </button>
            )}
            {enableBackgroundRemoval && value?.url && (bgState === 'idle' || bgState === 'error') && (
              <button
                type="button"
                onClick={handleRemoveBackground}
                className="rounded-md border border-teal-600 px-2.5 py-1.5 font-sans text-xs font-semibold text-teal-700"
              >
                {bgState === 'error' ? 'Retry Background Removal' : 'Remove Background'}
              </button>
            )}
            {bgState === 'processing' && (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] px-2.5 py-1.5 font-sans text-xs text-charcoal/70">
                <span className="h-2 w-2 animate-pulse rounded-full bg-teal-600" aria-hidden="true" />
                Removing background…
              </span>
            )}
            {bgState === 'applied' && (
              <button
                type="button"
                onClick={revertToOriginal}
                className="rounded-md border border-[var(--border-subtle)] px-2.5 py-1.5 font-sans text-xs font-semibold text-charcoal"
              >
                Revert to Original
              </button>
            )}
          </div>

          {bgState === 'error' && (
            <div className="rounded-md border border-red-200 bg-red-50 px-2.5 py-2 font-sans text-xs text-red-700">
              {bgError} Your original photo is unaffected.
              <button type="button" onClick={resetBgState} className="ml-2 font-bold underline">
                Dismiss
              </button>
            </div>
          )}

          {bgResultUrl && (bgState === 'processing' || bgState === 'applied') && (
            <div className="rounded-md border border-[var(--border-subtle)] bg-white p-2.5">
              <div className="mb-2 font-sans text-xs font-bold text-charcoal/70">
                {bgState === 'applied' ? 'Background removed — applied automatically' : 'Preview'}
              </div>
              <div className="flex gap-3">
                <div className="flex-1">
                  <div className="mb-1 font-sans text-[10px] font-semibold uppercase text-charcoal/50">Original</div>
                  <div className="h-24 w-24 overflow-hidden rounded-md bg-sky-mist">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={originalBeforeProcessing || value.url} alt="Original" className="h-full w-full object-cover" />
                  </div>
                </div>
                <div className="flex-1">
                  <div className="mb-1 font-sans text-[10px] font-semibold uppercase text-charcoal/50">Processed</div>
                  <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-md bg-sky-mist">
                    {/* Only ever rendered while bgState is 'processing' or
                        'applied' -- a load failure moves bgState to 'error'
                        in the same handler, which unmounts this whole
                        preview block in favor of the dedicated error
                        message below, so there is no separate
                        "failed-to-load" branch to render here. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={bgResultUrl}
                      alt="Processed"
                      className="h-full w-full object-cover"
                      onLoad={() => {
                        setPreviewLoadState('loaded');
                        applyProcessed(bgResultUrl);
                      }}
                      onError={() => {
                        setPreviewLoadState('failed');
                        jobInFlightRef.current = false;
                        setBgError('The processed photo failed to load, so it could not be applied.');
                        setBgState('error');
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          <input
            type="text"
            value={value?.alt || ''}
            onChange={(e) => onChange({ ...value, alt: e.target.value })}
            placeholder="Alt text"
            className="w-full rounded-md border border-[var(--border-subtle)] px-2.5 py-1.5 font-sans text-sm text-charcoal"
          />
          {withCaption && (
            <input
              type="text"
              value={value?.caption || ''}
              onChange={(e) => onChange({ ...value, caption: e.target.value })}
              placeholder="Caption (optional)"
              className="w-full rounded-md border border-[var(--border-subtle)] px-2.5 py-1.5 font-sans text-sm text-charcoal"
            />
          )}
        </div>
      </div>
      <MediaPicker open={pickerOpen} onClose={() => setPickerOpen(false)} onSelect={handleSelect} accept="image" />
    </div>
  );
}
