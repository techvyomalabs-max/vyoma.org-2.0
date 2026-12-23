'use client';

import { useId, useRef, useState } from 'react';
import { Button } from '@/components/common/Button';
import { submitForm } from '@/services/formService';
import { resolveContactSuccessContent } from './contactSuccessContent.mjs';
import { trackContactModalSuccess } from '@/components/analytics/formTracking.mjs';

const field =
  'w-full font-sans text-base px-3.5 py-2.5 rounded-sm border border-[var(--border-subtle)] text-charcoal box-border';
const label = 'font-sans text-base font-semibold text-charcoal mb-1.5 block';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Unicode letters (any language/script) plus spaces, apostrophes (straight
// or curly), and hyphens — must start with a letter. Deliberately excludes
// digits and other punctuation.
const NAME_RE = /^\p{L}[\p{L}\s'’-]*$/u;
const MESSAGE_MAX_LENGTH = 2000;

// `showRoleBanner`/`roleLabel`: optional, default-off context for a
// specific CMS-driven role (e.g. an Internship vacancy) -- passed
// explicitly by the caller (see InternshipApplyButton.jsx/ModalProvider.jsx),
// never derived by parsing `subject` itself, so there's no fragile
// string-prefix logic to keep in sync with however `subject` happens to be
// built. Every other caller omits both, so this renders nothing extra and
// changes nothing about their existing appearance or behavior.
export function ContactForm({ subject = 'General inquiry', showRoleBanner = false, roleLabel = '' }) {
  // FORM01: unique per-mount prefix for this form's error-element ids, so
  // aria-describedby never collides if this shared component is ever
  // mounted more than once at the same time (useId() is stable across a
  // given mount and guaranteed unique per component instance).
  const uid = useId();
  const nameErrorId = `${uid}-name-error`;
  const emailErrorId = `${uid}-email-error`;
  const messageErrorId = `${uid}-message-error`;
  const [submitted, setSubmitted] = useState(false);
  const [pending, setPending] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  // Bug 1 fix (Task 7P-SEC16 follow-up): submitForm() previously had no
  // catch at all here -- a failed request (network error, rate limit,
  // validation, etc.) left the button resetting to "Send message" with no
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
  const mountedAtRef = useRef(Date.now());

  // Validates every field at once (not one-at-a-time, which is all the
  // browser's native `required` popups show) and returns all the errors
  // found, so they can all be displayed together after a single submit.
  const validate = (values) => {
    const errors = {};
    const name = values.name?.trim();
    if (!name) errors.name = 'Full name is required.';
    else if (!NAME_RE.test(name)) errors.name = 'Please enter a valid name without numbers or special characters.';
    if (!values.email?.trim()) errors.email = 'Email is required.';
    else if (!EMAIL_RE.test(values.email.trim())) errors.email = 'Enter a valid email address.';
    if (!values.message?.trim()) errors.message = 'Message is required.';
    else if (values.message.length > MESSAGE_MAX_LENGTH) errors.message = `Message must be ${MESSAGE_MAX_LENGTH} characters or fewer.`;
    return errors;
  };

  // FORM01: validates a single field on blur, reusing validate() itself
  // (no separate per-field rules/regexes/messages -- the exact same
  // function handleSubmit already calls) so there is no second copy of
  // any validation logic to drift out of sync. Delegated to the <form>
  // (React's onBlur uses the native, bubbling `focusout` event) rather
  // than wiring a handler onto every field individually. Only the one
  // field that just blurred is ever touched in fieldErrors -- every other
  // field's existing error (or lack of one) is left completely alone, and
  // a field is never given an error before its own first blur or a submit
  // attempt.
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
      const result = await submitForm('contact', { values: { ...values, subject } });
      // Only after the server accepted the submission; sends the form type
      // and enquiry category only, never the form contents.
      trackContactModalSuccess(subject, result);
      setSubmitted(true);
    } catch {
      setSubmitError('Something went wrong. Please try again.');
    } finally {
      setPending(false);
    }
  };

  if (submitted) {
    const { heading, description } = resolveContactSuccessContent(subject);
    return (
      <div className="px-3 py-5 text-center">
        <div className="mx-auto mb-4 flex h-[52px] w-[52px] items-center justify-center rounded-full bg-vyoma-blue/10">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--color-vyoma-blue)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 6L9 17l-5-5" />
          </svg>
        </div>
        <div className="mb-1.5 font-sans text-[19px] font-bold text-vyoma-blue">{heading}</div>
        <p className="font-sans text-[15px] text-charcoal">{description}</p>
      </div>
    );
  }

  const errorText = 'mt-1 font-sans text-[13px] text-red-600';

  return (
    <form onSubmit={handleSubmit} onBlur={handleBlur} noValidate className="flex flex-col gap-4">
      {showRoleBanner && (
        <div className="rounded-md bg-sky-mist px-3.5 py-2.5 font-sans text-sm text-charcoal">
          <span className="font-bold text-vyoma-blue">Applying for:</span> {roleLabel}
        </div>
      )}
      <div>
        <label htmlFor="modal-contact-org" className={label}>Organization</label>
        <input id="modal-contact-org" name="organization" className={field} placeholder="Company / Foundation name" />
      </div>
      <div>
        <label htmlFor="modal-contact-name" className={label}>Full name</label>
        <input
          id="modal-contact-name"
          name="name"
          className={field}
          placeholder="Jane Doe"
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
        <label htmlFor="modal-contact-email" className={label}>Email</label>
        <input
          id="modal-contact-email"
          name="email"
          type="email"
          className={field}
          placeholder="jane@example.com"
          aria-invalid={!!fieldErrors.email}
          aria-describedby={fieldErrors.email ? emailErrorId : undefined}
        />
        {fieldErrors.email && (
          <p id={emailErrorId} role="alert" className={errorText}>
            {fieldErrors.email}
          </p>
        )}
      </div>
      <div>
        <label htmlFor="modal-contact-message" className={label}>Message</label>
        <textarea
          id="modal-contact-message"
          name="message"
          maxLength={MESSAGE_MAX_LENGTH}
          onChange={(e) => setMessageLength(e.target.value.length)}
          className={`${field} min-h-[90px] resize-y`}
          placeholder={`Tell us about your ${subject.toLowerCase()}...`}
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
      <div aria-hidden="true" className="sr-only">
        <label htmlFor={`${uid}-hp`}>Website</label>
        <input id={`${uid}-hp`} name="_hp" type="text" tabIndex={-1} autoComplete="off" defaultValue="" />
        <input name="_ts" type="hidden" defaultValue={mountedAtRef.current} />
      </div>
      <Button type="submit" variant="solid" className="w-full" disabled={pending}>
        {pending ? 'Sending…' : 'Send message'}
      </Button>
    </form>
  );
}
