'use client';

import { useRef, useState } from 'react';
import { Button } from '@/components/common/Button';
import { submitForm } from '@/services/formService';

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
  const [error, setError] = useState(null);
  const isSidebar = variant === 'sidebar';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (!EMAIL_RE.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }

    setStatus('submitting');
    try {
      await submitForm('newsletter', {
        values: { email: email.trim(), _hp: hp, _ts: mountedAtRef.current },
        sourceUrl: typeof window !== 'undefined' ? window.location.href : undefined,
      });
      setStatus('done');
    } catch (err) {
      setStatus('error');
      setError(err.message || 'Could not submit right now. Please try again.');
    }
  };

  if (status === 'done') {
    return (
      <p className={`font-sans text-[14px] font-bold ${isSidebar ? 'rounded-xl bg-white/15 px-3.5 py-2.5 text-white' : 'text-[15px] text-vyoma-blue'}`}>
        Thank you — you&apos;re on the list.
      </p>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <div className={isSidebar ? 'flex items-stretch overflow-hidden rounded-xl bg-white p-1 shadow-sm' : 'flex flex-wrap justify-center gap-3'}>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={isSidebar ? 'Enter your email address' : 'Your email'}
          aria-label="Email"
          aria-invalid={!!error}
          className={
            isSidebar
              ? 'min-w-0 flex-1 bg-transparent px-3 py-2 font-sans text-xs text-charcoal placeholder:text-charcoal/55 focus:outline-none sm:text-[13px]'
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
        {isSidebar ? (
          <button
            type="submit"
            disabled={status === 'submitting'}
            className="shrink-0 cursor-pointer rounded-lg bg-donation-gold px-3.5 py-2 font-sans text-xs font-bold text-donation-ink transition-colors hover:bg-donation-gold-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-60"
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
        <p className={`mt-2 font-sans text-[12px] ${isSidebar ? 'text-amber-gold' : 'text-[13px] text-red-600'}`}>
          {error}
        </p>
      )}
    </form>
  );
}
