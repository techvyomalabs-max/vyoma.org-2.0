'use client';

import { useState } from 'react';
import Link from 'next/link';
import { subjectLabel } from './submissionDisplay.mjs';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { apiErrorMessage, saveBlob } from '@/lib/departmentFormat';
import { formatFileSize } from '@/lib/careerApplicationForm.mjs';
import { ApplicantReplyModal } from './ApplicantReplyModal';
import { ResumePreviewModal } from './ResumePreviewModal';

export function SubmissionList({ items }) {
  const { apiFetchBlob } = useAdminAuth();
  const [replyTarget, setReplyTarget] = useState(null);
  const [resumePreview, setResumePreview] = useState(null);
  const [busyResumeId, setBusyResumeId] = useState(null);
  const [actionError, setActionError] = useState(null);

  if (!items.length) {
    return <p className="font-sans text-sm text-charcoal/60">No submissions match these filters.</p>;
  }

  const handleResume = async (s, inline) => {
    setActionError(null);
    setBusyResumeId(s._id);
    try {
      const file = await apiFetchBlob(`/admin/forms/${s._id}/resume${inline ? '?inline=1' : ''}`);
      if (inline && file.blob.type === 'application/pdf') {
        setResumePreview({
          url: URL.createObjectURL(file.blob),
          blob: file.blob,
          filename: file.filename || s.values?.resume?.filename || 'resume.pdf',
          applicantName: s.values?.name || '',
        });
      } else {
        saveBlob(file);
      }
    } catch (err) {
      setActionError(apiErrorMessage(err));
    } finally {
      setBusyResumeId(null);
    }
  };

  return (
    <>
      {actionError && <p role="alert" className="mb-2 font-sans text-xs font-medium text-red-600">{actionError}</p>}
      <div className="flex flex-col gap-2">
        {items.map((s) => {
          const v = s.values || {};
          const hasResume = Boolean(v.resume?.resumeId);
          return (
            <div
              key={s._id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--border-subtle)] bg-white px-3.5 py-2.5 hover:bg-sky-mist/45"
            >
              <Link href={`/admin/forms/${s._id}`} className="min-w-0 flex-1 font-sans text-sm text-charcoal">
                <div className="font-bold text-vyoma-blue">{subjectLabel(s)}</div>
                <div className="text-xs text-charcoal/70">
                  {s.formKey} — {s.values?.name || '(no name)'} · {s.values?.email || s.values?.mobile || '(no email)'}
                </div>
                {(v.appliedRole || v.experienceLevel || v.organization || hasResume) && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                    {v.appliedRole && (
                      <span className="rounded bg-vyoma-blue/10 px-2 py-0.5 font-semibold text-vyoma-blue-deep">
                        Role: {v.appliedRole}
                      </span>
                    )}
                    {v.experienceLevel && (
                      <span className="rounded bg-sky-tint px-2 py-0.5 font-semibold text-teal">
                        {v.experienceLevel}
                        {v.organization && v.organization !== v.experienceLevel ? ` · ${v.organization}` : ''}
                      </span>
                    )}
                    {hasResume && (
                      <span className="rounded bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                        Resume: {v.resume.filename} ({formatFileSize(v.resume.sizeBytes)})
                      </span>
                    )}
                  </div>
                )}
              </Link>

              <div className="flex flex-wrap items-center gap-2 font-sans text-xs text-charcoal/60">
                {hasResume && (
                  <button
                    type="button"
                    disabled={busyResumeId === s._id}
                    onClick={() => handleResume(s, v.resume?.mimeType === 'application/pdf')}
                    className="cursor-pointer rounded border border-vyoma-blue/25 bg-sky-tint/60 px-2.5 py-1 font-semibold text-vyoma-blue hover:bg-vyoma-blue hover:text-white disabled:opacity-50"
                  >
                    {busyResumeId === s._id ? 'Loading…' : v.resume?.mimeType === 'application/pdf' ? 'View Resume' : 'Download Resume'}
                  </button>
                )}
                {v.email && (
                  <button
                    type="button"
                    onClick={() => setReplyTarget(s)}
                    className="cursor-pointer rounded border border-teal/30 bg-white px-2.5 py-1 font-semibold text-teal hover:bg-teal hover:text-white"
                  >
                    Send Mail
                  </button>
                )}
                <span
                  className={`rounded-pill px-2 py-0.5 font-semibold ${
                    s.status === 'handled' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'
                  }`}
                >
                  {s.status}
                </span>
                <span>{new Date(s.submittedAt).toLocaleDateString()}</span>
              </div>
            </div>
          );
        })}
      </div>
      <ApplicantReplyModal submission={replyTarget} onClose={() => setReplyTarget(null)} onSent={() => setReplyTarget(null)} />
      <ResumePreviewModal preview={resumePreview} onClose={() => setResumePreview(null)} />
    </>
  );
}
