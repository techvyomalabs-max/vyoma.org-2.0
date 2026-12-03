'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { resetPassword } from '@/lib/adminAuthApi';
import { PasswordInput } from '@/components/admin/PasswordInput';

const inputClass =
  'w-full box-border rounded-md border border-[var(--border-subtle)] px-3.5 py-2.5 font-sans text-base text-charcoal';

// Mirrors the Backend's own rule exactly (auth.controller.js:
// `newPassword.length < 10`) -- client-side validation is UX only, the
// Backend remains the sole authority and re-checks this itself.
const MIN_PASSWORD_LENGTH = 10;

// useSearchParams() requires a Suspense boundary in Next.js (a build-time
// failure mode otherwise) -- same pattern already used by
// ResourcesTable.jsx/ResourcesTable.wiring.test.mjs.
export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordInner />
    </Suspense>
  );
}

function ResetPasswordInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token');

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  // 'invalid-link' is set once, up front, when there is simply no token in
  // the URL at all (e.g. the page was opened directly) -- distinct from
  // 'token-invalid' below, which is the Backend's own real verdict after an
  // actual submission attempt (expired, already-used, or tampered token).
  const [tokenRejected, setTokenRejected] = useState(null); // null | 'token-invalid'
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  const validate = () => {
    const errors = {};
    if (!newPassword) errors.newPassword = 'New password is required.';
    else if (newPassword.length < MIN_PASSWORD_LENGTH) errors.newPassword = `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
    if (!confirmPassword) errors.confirmPassword = 'Please confirm your new password.';
    else if (confirmPassword !== newPassword) errors.confirmPassword = 'Passwords do not match.';
    return errors;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError(null);
    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setPending(true);
    try {
      await resetPassword(token, newPassword);
      setDone(true);
    } catch (err) {
      if (err.code === 'RESET_TOKEN_INVALID') {
        setTokenRejected('token-invalid');
      } else if (err.code === 'VALIDATION_ERROR' && err.fieldErrors) {
        setFieldErrors(err.fieldErrors);
      } else if (err.networkError) {
        setSubmitError('Unable to reach the server. Please try again.');
      } else {
        setSubmitError(err.message || 'Something went wrong. Please try again.');
      }
    } finally {
      setPending(false);
    }
  };

  if (done) {
    return (
      <div className="mx-auto mt-24 max-w-sm px-4 text-center">
        <div className="mx-auto mb-4 flex h-[52px] w-[52px] items-center justify-center rounded-full bg-vyoma-blue/10">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--color-vyoma-blue)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 6L9 17l-5-5" />
          </svg>
        </div>
        <h1 className="mb-1.5 font-sans text-h2 font-bold text-vyoma-blue">Password reset</h1>
        <p className="mb-5 font-sans text-sm text-charcoal">Your password has been changed. Please log in again.</p>
        <Link href="/admin/login" className="font-sans text-sm font-semibold text-vyoma-blue">
          Back to login
        </Link>
      </div>
    );
  }

  if (!token || tokenRejected === 'token-invalid') {
    return (
      <div className="mx-auto mt-24 max-w-sm px-4 text-center">
        <h1 className="mb-1.5 font-sans text-h2 font-bold text-vyoma-blue">Reset link invalid or expired</h1>
        <p className="mb-5 font-sans text-sm text-charcoal">
          {token
            ? 'This reset link is invalid, expired, or has already been used. Reset links are valid for 1 hour and can only be used once.'
            : 'This page needs a valid reset link. Please request a new one.'}
        </p>
        <Link href="/admin/forgot-password" className="font-sans text-sm font-semibold text-vyoma-blue">
          Request a new reset link
        </Link>
      </div>
    );
  }

  const errorText = 'mt-1 font-sans text-[13px] text-red-600';

  return (
    <div className="mx-auto mt-24 max-w-sm px-4">
      <h1 className="mb-5 font-sans text-h2 font-bold text-vyoma-blue">Reset your password</h1>
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <div>
          <PasswordInput
            autoComplete="new-password"
            placeholder="New password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className={inputClass}
            aria-invalid={!!fieldErrors.newPassword}
            minLength={MIN_PASSWORD_LENGTH}
            required
          />
          {fieldErrors.newPassword && <p className={errorText}>{fieldErrors.newPassword}</p>}
        </div>
        <div>
          <PasswordInput
            autoComplete="new-password"
            placeholder="Confirm new password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className={inputClass}
            aria-invalid={!!fieldErrors.confirmPassword}
            minLength={MIN_PASSWORD_LENGTH}
            required
          />
          {fieldErrors.confirmPassword && <p className={errorText}>{fieldErrors.confirmPassword}</p>}
        </div>
        {submitError && (
          <p role="alert" className="font-sans text-sm text-red-600">
            {submitError}
          </p>
        )}
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-vyoma-blue px-4 py-2.5 font-sans font-semibold text-white disabled:opacity-60"
        >
          {pending ? 'Resetting…' : 'Reset password'}
        </button>
        <Link href="/admin/login" className="text-center font-sans text-sm font-semibold text-vyoma-blue">
          Back to login
        </Link>
      </form>
    </div>
  );
}
