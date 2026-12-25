'use client';

import { useRef, useState } from 'react';
import { Button } from '@/components/common/Button';
import { submitForm } from '@/services/formService';
import { trackNewsletterSuccess } from '@/components/analytics/formTracking.mjs';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// The original WordPress site's "Subscribe" widget (Ultimate Social Media
// Icons plugin) was a WordPress-admin-internal AJAX form — no portable
// external service or API key to migrate. This instead submits to our own
// already-built generic forms endpoint (the same one Contact/CSR forms
// use), which stores the email for follow-up — a real submission, not a
// fake success message.
export function NewsletterSubscribeForm({ variant = 'inline' }) {
  const [email, setEmail] = useState('');
  const [hp, setHp] = useState('');
  const mountedAtRef = useRef(Date.now());
  const [status, setStatus] = useState('idle'); // idle | submitting | done | error
  const [confirmationNote, setConfirmationNote] = useState('');
  const [error, setError] = useState(null);
  const isSidebar = variant === 'sidebar';
  const isBanner = variant === 'banner';
  const isDarkSurface = isSidebar || isBanner;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    const normalizedEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(normalizedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    setStatus('submitting');
    try {
      const result = await submitForm('newsletter', {
        values: { email: normalizedEmail, _hp: hp, _ts: mountedAtRef.current },
        sourceUrl: typeof window !== 'undefined' ? window.location.href : undefined,
      });
      // Only after the server accepted the subscription; the email address
      // is never sent.
      trackNewsletterSuccess(result);
      // One message whether or not the address was already subscribed, so the
      // form never reveals who is on the list.
      setConfirmationNote('Thank you for subscribing to Vyoma updates.');
      setStatus('done');
    } catch (err) {
      setStatus('error');
      setError(err.message || 'Could not submit right now. Please try again.');
    }
  };

  if (status === 'done') {
    return (
      <p className={`font-sans text-[14px] font-bold ${isDarkSurface ? 'rounded-xl bg-white/15 px-3.5 py-2.5 text-white' : 'text-[15px] text-vyoma-blue'}`}>
        {confirmationNote || "Thank you — you're on the list."}
      </p>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <div
        className={
          isSidebar
            ? 'flex flex-col gap-2.5'
            : isBanner
              ? 'flex flex-col gap-2.5 sm:flex-row sm:items-center'
              : 'flex flex-wrap justify-center gap-3'
        }
      >
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={isDarkSurface ? 'Enter your email address' : 'Your email'}
          aria-label="Email"
          aria-invalid={!!error}
          className={
            isDarkSurface
              ? 'w-full flex-1 rounded-xl border border-white/25 bg-white px-4 py-2.5 font-sans text-sm text-charcoal placeholder:text-charcoal/55 shadow-sm focus:outline-none focus:ring-2 focus:ring-donation-gold'
              : 'w-full max-w-[320px] rounded-md border border-[var(--border-subtle)] bg-white px-3.5 py-2.5 font-sans text-sm text-charcoal'
          }
        />
        <div aria-hidden="true" className="sr-only">
          <input
            type="text"
            name="_hp"
            value={hp}
            onChange={(e) => setHp(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
          />
        </div>
        {isDarkSurface ? (
          <button
            type="submit"
            disabled={status === 'submitting'}
            className={`cursor-pointer rounded-xl bg-donation-gold px-5 py-2.5 font-sans text-sm font-bold text-donation-ink shadow-sm transition-colors hover:bg-donation-gold-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-60 ${
              isSidebar ? 'w-full' : 'w-full shrink-0 sm:w-auto'
            }`}
          >
            {status === 'submitting' ? 'Saving…' : 'Subscribe'}
          </button>
        ) : (
          <Button variant="solid" type="submit" disabled={status === 'submitting'}>
            {status === 'submitting' ? 'Submitting…' : 'Subscribe'}
          </Button>
        )}
      </div>
      {error && (
        <p className={`mt-2 font-sans text-[12px] ${isDarkSurface ? 'text-amber-gold' : 'text-[13px] text-red-600'}`}>
          {error}
        </p>
      )}
    </form>
  );
}
