'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { hasPermission } from '@/lib/adminAccess';
import { departmentMediaUploadRules } from '@/lib/departmentMediaRules';
import { apiErrorMessage, buildQuery } from '@/lib/departmentFormat';
import { StateBlock } from '@/components/admin/ui/StateBlock';
import { Pagination } from '@/components/admin/ui/Pagination';
import { MediaLibrary } from '@/components/admin/media/MediaLibrary';
import { MediaUploadForm } from '@/components/admin/media/MediaUploadForm';
import { DepartmentFrame, useDepartmentParam } from '@/components/admin/departments/DepartmentFrame';

// Department media library: GET /admin/media returns the role's own
// department items (and, for the Blog Editor, images explicitly shared with
// Blog); older items without a department are never included. Uploads go
// through the server's department rules (allowed types, filename checks).
// There is no delete control: departments can never permanently delete
// media. Confidential documents must not be uploaded here: this library is
// public.
const LIMIT = 24;

function Media() {
  const department = useDepartmentParam();
  const { apiFetch, apiFetchWithMeta, profile } = useAdminAuth();
  // Accept list and guidance follow this department's server upload rules
  // (mirrored in lib/departmentMediaRules.js); the server still decides.
  const uploadRules = departmentMediaUploadRules(department);
  const canUpload = Boolean(uploadRules) && hasPermission(profile, 'media:department:upload');
  const [query, setQuery] = useState('');
  const [applied, setApplied] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const [uploadErrorCode, setUploadErrorCode] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, meta } = await apiFetchWithMeta(`/admin/media${buildQuery({ page, limit: LIMIT, q: applied.trim() })}`);
      setResult({ items: data, total: meta?.total ?? data.length });
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [apiFetchWithMeta, applied, page]);

  useEffect(() => {
    load();
  }, [load]);

  const handleUpload = async ({ file, altText }) => {
    setUploading(true);
    setUploadError(null);
    setUploadErrorCode(null);
    try {
      const body = new FormData();
      body.append('file', file);
      if (altText) body.append('altText', altText);
      await apiFetch('/admin/media', { method: 'POST', body });
      setPage(1);
      await load();
    } catch (err) {
      setUploadError(apiErrorMessage(err));
      setUploadErrorCode(err.code);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {canUpload ? (
        <div>
          <p className="mb-2 font-sans text-xs text-charcoal/75">
            Everything in this library is public. {department === 'hr' ? 'Do not upload confidential HR documents or applicant files here; private HR storage is not yet available.' : 'Do not upload confidential documents.'}
          </p>
          <MediaUploadForm
            onUpload={handleUpload}
            uploading={uploading}
            error={uploadError}
            errorCode={uploadErrorCode}
            accept={uploadRules.accept}
            fileLabel={uploadRules.label}
            hint={uploadRules.hint}
          />
        </div>
      ) : (
        <p className="font-sans text-sm text-charcoal/75">Your role can view this library but cannot upload.</p>
      )}
      <form
        role="search"
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setApplied(query);
        }}
      >
        <label className="flex flex-col font-sans text-xs font-semibold text-charcoal/80">
          Search file name or alt text
          <input type="search" value={query} maxLength={100} onChange={(e) => setQuery(e.target.value)} className="mt-1 w-64 rounded-md border border-[var(--border-subtle)] bg-white px-2 py-1.5 text-sm" />
        </label>
        <button type="submit" className="rounded-lg bg-vyoma-blue px-4 py-2 font-sans text-sm font-semibold text-white">
          Search
        </button>
      </form>
      <StateBlock loading={loading} error={error} empty={!result.items.length} emptyMessage={applied ? 'No media matches your search.' : 'No media in your library yet.'}>
        <MediaLibrary items={result.items} />
        <Pagination page={page} limit={LIMIT} total={result.total} onPageChange={setPage} />
      </StateBlock>
    </div>
  );
}

export default function DepartmentMediaPage() {
  return (
    <DepartmentFrame title="Media library" description="Your department's media. Deleting media is reserved for core administrators." wide>
      <Media />
    </DepartmentFrame>
  );
}
