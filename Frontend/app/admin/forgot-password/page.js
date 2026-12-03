'use client';

import { useState } from 'react';
import Link from 'next/link';
import { forgotPassword } from '@/lib/adminAuthApi';

const inputClass =
  'w-full box-border rounded-md border border-[var(--border-subtle)] px-3.5 py-2.5 font-sans text-base text-charcoal';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// FP-01 — the Backend's /auth/password/forgot ALWAYS returns the same
// generic success response whether or not the email matches a real
// account (see auth.controller.js's own comment: "this endpoint can't be
// used to enumerate admin emails"). This page must never show a
// different message, error, or timing-visible behavior for "no such
// account" vs "real account" -- the only error states below are genuine
// client-side problems (invalid email format, network failure), never
// "that email doesn't exist."
export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState(null);
  const [submitError, setSubmitError] = useState(null);
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError(null);
    const trimmed = email.trim();
    if (!trimmed || !EMAIL_RE.test(trimmed)) {
      setFieldError('Enter a valid email address.');
      return;
    }
    setFieldError(null);
    setPending(true);
    try {
      await forgotPassword(trimmed);
      // Always show success, even if this call somehow rejected with a
      // non-network error -- the backend itself never reports "no such
      // account" as a distinct error, so any unexpected rejection here is
      // treated as a transient problem, not evidence either way.
      setSubmitted(true);
    } catch (err) {
      if (err.networkError) {
        setSubmitError('Unable to reach the server. Please try again.');
      } else {
        // Defense in depth: still never reveal account existence, even for
        // an unexpected error shape.
        setSubmitted(true);
      }
    } finally {
      setPending(false);
    }
  };

  if (submitted) {
    return (
      <div className="mx-auto mt-24 max-w-sm px-4 text-center">
        <div className="mx-auto mb-4 flex h-[52px] w-[52px] items-center justify-center rounded-full bg-vyoma-blue/10">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--color-vyoma-blue)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 6L9 17l-5-5" />
          </svg>
        </div>
        <h1 className="mb-1.5 font-sans text-h2 font-bold text-vyoma-blue">Check your email</h1>
        <p className="mb-5 font-sans text-sm text-charcoal">
          If that email exists, a reset link has been sent. It will be valid for 1 hour.
        </p>
        <Link href="/admin/login" className="font-sans text-sm font-semibold text-vyoma-blue">
          Back to login
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto mt-24 max-w-sm px-4">
      <h1 className="mb-1.5 font-sans text-h2 font-bold text-vyoma-blue">Forgot password?</h1>
      <p className="mb-5 font-sans text-sm text-charcoal">
        Enter your admin account email and we&apos;ll send you a link to reset your password.
      </p>
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <div>
          <input
            type="email"
            autoComplete="username"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
            aria-invalid={!!fieldError}
            required
          />
          {fieldError && <p className="mt-1 font-sans text-[13px] text-red-600">{fieldError}</p>}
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
          {pending ? 'Sending…' : 'Send reset link'}
        </button>
        <Link href="/admin/login" className="text-center font-sans text-sm font-semibold text-vyoma-blue">
          Back to login
        </Link>
      </form>
    </div>
  );
}
