'use client';

import { useState } from 'react';
import Link from 'next/link';
import { forgotPassword } from '@/lib/adminAuthApi';
import { Button } from '@/components/common/Button';
import { AuthLayout, EmailField, AuthHeading, AuthDescription } from '@/components/admin/AuthLayout';
import { BackArrowIcon } from '@/components/admin/authIcons';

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
      <AuthLayout>
        <div className="text-center">
          <div className="mx-auto mb-4 flex h-[52px] w-[52px] items-center justify-center rounded-full bg-vyoma-blue/10">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--color-vyoma-blue)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 6L9 17l-5-5" />
            </svg>
          </div>
          <AuthHeading>Check your email</AuthHeading>
          <AuthDescription>
            If that email exists, a reset link has been sent. It will be valid for 1 hour.
          </AuthDescription>
          <Link
            href="/admin/login"
            className="inline-flex items-center gap-1.5 font-sans text-sm font-semibold text-vyoma-blue hover:text-vyoma-blue-deep"
          >
            <BackArrowIcon /> Back to login
          </Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <AuthHeading>Forgot password?</AuthHeading>
      <AuthDescription>
        Enter your admin account email and we&apos;ll send you a link to reset your password.
      </AuthDescription>
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <div>
          <EmailField
            autoComplete="username"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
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
        <Button type="submit" variant="solid" size="lg" className="w-full" disabled={pending}>
          {pending ? 'Sending…' : 'Send reset link'}
        </Button>
        <Link
          href="/admin/login"
          className="inline-flex items-center justify-center gap-1.5 font-sans text-sm font-semibold text-vyoma-blue hover:text-vyoma-blue-deep"
        >
          <BackArrowIcon /> Back to login
        </Link>
      </form>
    </AuthLayout>
  );
}
