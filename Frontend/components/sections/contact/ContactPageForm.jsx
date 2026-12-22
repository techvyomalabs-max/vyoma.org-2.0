'use client';

import { useId, useState } from 'react';
import { Button } from '@/components/common/Button';
import { submitForm } from '@/services/formService';
import { resolveContactSuccessContent } from '@/components/forms/contactSuccessContent.mjs';
import { trackContactPageSuccess } from '@/components/analytics/formTracking.mjs';

const field =
  'w-full box-border font-sans text-[15px] text-charcoal border border-vyoma-blue/20 rounded-xl px-4 py-3 bg-sky-tint/35 placeholder:text-charcoal/45 transition-all focus:border-vyoma-blue focus:bg-white focus:outline-none focus:ring-2 focus:ring-vyoma-blue/20';
const label = 'block font-sans text-xs font-bold uppercase tracking-wide text-vyoma-blue-deep mb-1.5';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Unicode letters (any language/script) plus spaces, apostrophes (straight
// or curly), and hyphens — must start with a letter. Deliberately excludes
// digits and other punctuation.
const NAME_RE = /^\p{L}[\p{L}\s'’-]*$/u;
const MESSAGE_MAX_LENGTH = 2000;

export function ContactPageForm({ reasons }) {
  // FORM01: unique per-mount prefix for this form's error-element ids --
  // see ContactForm.jsx's identical comment for the rationale (useId() is
  // stable per mount and guaranteed unique per component instance).
  const uid = useId();
  const nameErrorId = `${uid}-name-error`;
  const emailErrorId = `${uid}-email-error`;
  const reasonErrorId = `${uid}-reason-error`;
  const messageErrorId = `${uid}-message-error`;
  const [sent, setSent] = useState(false);
  const [sentReason, setSentReason] = useState('');
  const [pending, setPending] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  // Bug 1 fix (Task 7P-SEC16 follow-up): submitForm() previously had no
  // catch at all here -- a failed request (network error, rate limit,
  // validation, etc.) left the button resetting to "Send Message" with no
  // indication anything went wrong, indistinguishable from the form simply
  // not submitting. A fixed, generic message is shown instead of the
  // thrown error's own `.message` -- that string can originate from a
  // network-level failure, a server response, or elsewhere, and is not
  // vetted for safe display here (see apiClient.js/formService.js), unlike
  // this component's own field-validation messages, which it writes itself.
  const [submitError, setSubmitError] = useState(null);
  // Tracks only the length, not the value — the message textarea stays an
  // uncontrolled field (read via FormData on submit, like every other field
  // here); this is purely to drive the live "x / 2000 characters" counter.
  const [messageLength, setMessageLength] = useState(0);

  // Validates every field at once (not one-at-a-time, which is all the
  // browser's native `required` popups show) and returns all the errors
  // found, so they can all be displayed together after a single submit.
  const validate = (values) => {
    const errors = {};
    const name = values.name?.trim();
    if (!name) errors.name = 'Name is required.';
    else if (!NAME_RE.test(name)) errors.name = 'Please enter a valid name without numbers or special characters.';
    if (!values.email?.trim()) errors.email = 'Email is required.';
    else if (!EMAIL_RE.test(values.email.trim())) errors.email = 'Enter a valid email address.';
    if (!values.reason) errors.reason = 'Please select a reason.';
    if (!values.message?.trim()) errors.message = 'Message is required.';
    else if (values.message.length > MESSAGE_MAX_LENGTH) errors.message = `Message must be ${MESSAGE_MAX_LENGTH} characters or fewer.`;
    return errors;
  };

  // FORM01: validates a single field on blur, reusing validate() itself
  // (no separate per-field rules/regexes/messages) -- see ContactForm.jsx's
  // identical comment for the full rationale. Delegated to the <form> via
  // React's bubbling onBlur; only the one field that just blurred is ever
  // touched in fieldErrors.
  const handleBlur = (e) => {
    const fieldName = e.target.name;
    if (!fieldName) return;
    const values = Object.fromEntries(new FormData(e.currentTarget).entries());
    values.name = values.name?.trim() ?? '';
    const errors = validate(values);
    setFieldErrors((prev) => {
      const next = { ...prev };
      if (errors[fieldName]) next[fieldName] = errors[fieldName];
      else delete next[fieldName];
      return next;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    // Clear any error from a previous attempt as soon as the user retries --
    // otherwise a stale failure message could still be showing next to a
    // brand-new, still-pending submission.
    setSubmitError(null);
    const values = Object.fromEntries(new FormData(e.target).entries());
    values.name = values.name?.trim() ?? '';
    const errors = validate(values);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setPending(true);
    try {
      const result = await submitForm('contact', { values, sourceUrl: '/contact' });
      // Only after the server accepted the submission; sends the form type
      // and enquiry category only, never the form contents.
      trackContactPageSuccess(values.reason, result);
      setSentReason(values.reason);
      setSent(true);
    } catch {
      setSubmitError('Something went wrong. Please try again.');
    } finally {
      setPending(false);
    }
  };

  if (sent) {
    const { heading, description } = resolveContactSuccessContent(sentReason);
    return (
      <div className="rounded-xl border border-vyoma-blue/15 bg-sky-tint/60 px-6 py-10 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-vyoma-blue/10 ring-4 ring-white shadow-sm">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--color-vyoma-blue)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 6L9 17l-5-5" />
          </svg>
        </div>
        <div className="mb-1.5 font-display text-[22px] font-semibold text-vyoma-blue-deep">{heading}</div>
        <p className="mx-auto max-w-[44ch] font-sans text-[15px] leading-relaxed text-charcoal/85">{description}</p>
      </div>
    );
  }

  const errorText = 'mt-1.5 font-sans text-[13px] font-medium text-red-600';

  return (
    <form onSubmit={handleSubmit} onBlur={handleBlur} noValidate>
      <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="contact-name" className={label}>Name</label>
          <input
            id="contact-name"
            name="name"
            type="text"
            className={field}
            placeholder="Your name"
            aria-invalid={!!fieldErrors.name}
            aria-describedby={fieldErrors.name ? nameErrorId : undefined}
          />
          {fieldErrors.name && (
            <p id={nameErrorId} role="alert" className={errorText}>
              {fieldErrors.name}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="contact-email" className={label}>Email</label>
          <input
            id="contact-email"
            name="email"
            type="email"
            className={field}
            placeholder="you@example.com"
            aria-invalid={!!fieldErrors.email}
            aria-describedby={fieldErrors.email ? emailErrorId : undefined}
          />
          {fieldErrors.email && (
            <p id={emailErrorId} role="alert" className={errorText}>
              {fieldErrors.email}
            </p>
          )}
        </div>
      </div>
      <div className="mb-4">
        <label htmlFor="contact-reason" className={label}>Reason for contact</label>
        <select
          id="contact-reason"
          name="reason"
          className={field}
          defaultValue=""
          aria-invalid={!!fieldErrors.reason}
          aria-describedby={fieldErrors.reason ? reasonErrorId : undefined}
        >
          <option value="" disabled>
            Select a reason…
          </option>
          {reasons.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        {fieldErrors.reason && (
          <p id={reasonErrorId} role="alert" className={errorText}>
            {fieldErrors.reason}
          </p>
        )}
      </div>
      <div className="mb-5">
        <label htmlFor="contact-message" className={label}>Message</label>
        <textarea
          id="contact-message"
          name="message"
          rows={5}
          maxLength={MESSAGE_MAX_LENGTH}
          onChange={(e) => setMessageLength(e.target.value.length)}
          className={`${field} resize-y`}
          placeholder="How can we help?"
          aria-invalid={!!fieldErrors.message}
          aria-describedby={fieldErrors.message ? messageErrorId : undefined}
        />
        <p className="mt-1 font-sans text-xs text-charcoal/60">
          {messageLength} / {MESSAGE_MAX_LENGTH} characters
        </p>
        {fieldErrors.message && (
          <p id={messageErrorId} role="alert" className={errorText}>
            {fieldErrors.message}
          </p>
        )}
      </div>
      {submitError && (
        <p role="alert" className={errorText}>
          {submitError}
        </p>
      )}
      <Button type="submit" variant="solid" size="lg" className="w-full" disabled={pending}>
        {pending ? 'Sending…' : 'Send Message'}
      </Button>
      <p className="mt-3.5 text-center font-sans text-[13px] text-charcoal/75">
        We typically respond within 2 business days.
      </p>
    </form>
  );
}
