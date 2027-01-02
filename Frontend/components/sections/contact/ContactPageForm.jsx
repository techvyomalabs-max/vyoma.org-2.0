'use client';

import { useId, useState } from 'react';
import { useRef } from 'react';
import { Button } from '@/components/common/Button';
import { submitForm } from '@/services/formService';
import { describeSubmissionError } from '@/lib/formSubmissionErrors.mjs';
import { resolveContactSuccessContent } from '@/components/forms/contactSuccessContent.mjs';
import { trackContactPageSuccess } from '@/components/analytics/formTracking.mjs';
import { useModal } from '@/components/layout/ModalProvider';
import {
  buildAppliedRoleOptions,
  formatFileSize,
  isCareerApplicationTopic,
  readResumeAsPayload,
  validateResumeFileMeta,
} from '@/lib/careerApplicationForm.mjs';
import { resolveContactText } from '@/lib/contactPageText.mjs';
import { contactMethodErrors } from '@/lib/contactMethods.mjs';

const field =
  'w-full box-border font-sans text-[15px] text-charcoal border border-vyoma-blue/20 rounded-xl px-4 py-3 bg-sky-tint/35 placeholder:text-charcoal/45 transition-all focus:border-vyoma-blue focus:bg-white focus:outline-none focus:ring-2 focus:ring-vyoma-blue/20';
const label = 'block font-sans text-xs font-bold uppercase tracking-wide text-vyoma-blue-deep mb-1.5';

// Unicode letters (any language/script) plus spaces, apostrophes (straight
// or curly), and hyphens — must start with a letter. Deliberately excludes
// digits and other punctuation.
const NAME_RE = /^\p{L}[\p{L}\s'’-]*$/u;
const MESSAGE_MAX_LENGTH = 2000;
const OTHER_ROLE_OPTION = 'Other / Open Application';

// Visual mandatory-field marker. Screen readers get the requirement from
// aria-required (single fields) or the email-or-phone note (that pair).
function RequiredMark() {
  return (
    <span aria-hidden="true" className="ml-0.5 text-red-600">
      *
    </span>
  );
}

// `text`: the page's resolved CONTACT_TEXT (lib/contactPageText.mjs) -- visible
// labels, placeholders, button text and the response note only. Validation,
// error and success messages and the submission itself stay in code.
export function ContactPageForm({ reasons, text }) {
  const t = text || resolveContactText(undefined);
  const uid = useId();
  const nameErrorId = `${uid}-name-error`;
  const emailErrorId = `${uid}-email-error`;
  const mobileErrorId = `${uid}-mobile-error`;
  const contactNoteId = `${uid}-contact-note`;
  const reasonErrorId = `${uid}-reason-error`;
  const messageErrorId = `${uid}-message-error`;
  const resumeErrorId = `${uid}-resume-error`;
  const modalCtx = useModal();
  const careerRoles = modalCtx?.careerRoles || [];
  const roleOptions = buildAppliedRoleOptions(careerRoles);
  const allReasons = Array.isArray(reasons) ? (reasons.includes('Careers') ? reasons : [...reasons, 'Careers']) : ['Careers'];

  const [sent, setSent] = useState(false);
  const [sentReason, setSentReason] = useState('');
  const [pending, setPending] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [messageLength, setMessageLength] = useState(0);
  const [selectedReason, setSelectedReason] = useState('');
  const [selectedRole, setSelectedRole] = useState(() => roleOptions[0] || OTHER_ROLE_OPTION);
  const [customRole, setCustomRole] = useState('');
  const [experienceLevel, setExperienceLevel] = useState('Experienced');
  const [resumeFile, setResumeFile] = useState(null);
  const fileInputRef = useRef(null);

  const isCareerApplication = isCareerApplicationTopic(selectedReason);

  const validate = (values) => {
    const errors = {};
    const name = values.name?.trim();
    if (!name) errors.name = 'Name is required.';
    else if (!NAME_RE.test(name)) errors.name = 'Please enter a valid name without numbers or special characters.';
    // At least one contact method: a valid email or phone number (see
    // lib/contactMethods.mjs); a job application still needs an email.
    Object.assign(errors, contactMethodErrors({ email: values.email, mobile: values.mobile, isApplication: isCareerApplicationTopic(values.reason) }));
    if (!values.reason) errors.reason = 'Please select a reason.';
    if (!values.message?.trim()) errors.message = 'Description / message is required.';
    else if (values.message.length > MESSAGE_MAX_LENGTH) errors.message = `Message must be ${MESSAGE_MAX_LENGTH} characters or fewer.`;
    return errors;
  };

  const validateApplication = (values) => {
    const errors = {};
    const resolvedRole = selectedRole === OTHER_ROLE_OPTION ? customRole.trim() : selectedRole;
    if (!resolvedRole) errors.appliedRole = 'Please choose or enter the job role you are applying for.';
    if (experienceLevel === 'Experienced' && !values.organization?.trim()) {
      errors.organization = 'Please enter your current organization.';
    }
    const resumeErr = validateResumeFileMeta(resumeFile);
    if (resumeErr) errors.resume = resumeErr;
    return errors;
  };

  const handleBlur = (e) => {
    const fieldName = e.target.name;
    if (!fieldName) return;
    const values = Object.fromEntries(new FormData(e.currentTarget).entries());
    values.name = values.name?.trim() ?? '';
    const errors = validate(values);
    setFieldErrors((prev) => {
      const next = { ...prev };
      // Email and phone depend on each other (at least one is required), so
      // blurring either re-checks both -- but never flags the other field
      // before the visitor has had a chance to fill it in.
      const linked = fieldName === 'email' || fieldName === 'mobile' ? ['email', 'mobile'] : [fieldName];
      for (const key of linked) {
        if (key !== fieldName && !prev[key]) continue;
        if (errors[key]) next[key] = errors[key];
        else delete next[key];
      }
      return next;
    });
  };

  const handleResumeChange = (e) => {
    const file = e.target.files?.[0] || null;
    if (!file) {
      setResumeFile(null);
      return;
    }
    const err = validateResumeFileMeta(file);
    if (err) {
      setResumeFile(null);
      setFieldErrors((prev) => ({ ...prev, resume: err }));
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setResumeFile(file);
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.resume;
      return next;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError(null);
    const values = Object.fromEntries(new FormData(e.target).entries());
    delete values.resume;
    values.name = values.name?.trim() ?? '';
    for (const key of ['email', 'mobile']) {
      if (typeof values[key] === 'string') values[key] = values[key].trim();
      if (!values[key]) delete values[key];
    }
    const errors = validate(values);
    if (isCareerApplicationTopic(values.reason)) Object.assign(errors, validateApplication(values));
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    if (isCareerApplicationTopic(values.reason)) {
      const resolvedRole = selectedRole === OTHER_ROLE_OPTION ? (customRole.trim() || 'Open Application') : selectedRole;
      values.appliedRole = resolvedRole;
      values.subject = resolvedRole === 'Open Application' ? 'Careers' : `Careers: ${resolvedRole}`;
      values.experienceLevel = experienceLevel;
      if (experienceLevel === 'Fresher' && !values.organization?.trim()) {
        values.organization = 'Fresher';
      }
      if (resumeFile) {
        try {
          values.resume = await readResumeAsPayload(resumeFile);
        } catch (fileErr) {
          setFieldErrors((prev) => ({ ...prev, resume: fileErr.message }));
          return;
        }
      }
    }

    setPending(true);
    try {
      const result = await submitForm('contact', { values, sourceUrl: '/contact' });
      trackContactPageSuccess(values.reason, result);
      setSentReason(values.reason);
      setSent(true);
    } catch (err) {
      const failure = describeSubmissionError(err, {
        name: ['name', 'Please enter a valid name without numbers or special characters.'],
        email: ['email', 'Enter a valid email address.'],
        mobile: ['mobile', 'Enter a valid phone number, including the country code if outside India.'],
        resume: ['resume', 'Please upload a valid PDF, DOC, or DOCX resume (max 2.5 MB).'],
        message: ['message', `Please enter a description of up to ${MESSAGE_MAX_LENGTH} characters.`],
      }, { fallback: 'Something went wrong. Please try again.' });
      if (Object.keys(failure.fieldErrors).length) setFieldErrors((prev) => ({ ...prev, ...failure.fieldErrors }));
      setSubmitError(failure.message);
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

  const errorText = 'mt-1.5 font-sans text-caption font-medium text-red-600';

  return (
    <form onSubmit={handleSubmit} onBlur={handleBlur} noValidate>
      <p className="mb-3 font-sans text-caption text-charcoal/70">
        Fields marked <span aria-hidden="true" className="font-semibold text-red-600">*</span>
        <span className="sr-only">with an asterisk</span> are required.
      </p>
      <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="contact-name" className={label}>
            {t.nameLabel}
            <RequiredMark />
          </label>
          <input
            id="contact-name"
            name="name"
            type="text"
            className={field}
            placeholder={t.namePlaceholder || undefined}
            aria-required="true"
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
          <label htmlFor="contact-email" className={label}>
            {t.emailLabel}
            <RequiredMark />
          </label>
          <input
            id="contact-email"
            name="email"
            type="email"
            className={field}
            placeholder={t.emailPlaceholder || undefined}
            autoComplete="email"
            aria-required={isCareerApplication ? 'true' : undefined}
            aria-invalid={!!fieldErrors.email}
            aria-describedby={[fieldErrors.email ? emailErrorId : null, t.contactMethodNote ? contactNoteId : null].filter(Boolean).join(' ') || undefined}
          />
          {fieldErrors.email && (
            <p id={emailErrorId} role="alert" className={errorText}>
              {fieldErrors.email}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="contact-mobile" className={label}>
            {t.phoneLabel}
            {!isCareerApplication && <RequiredMark />}
          </label>
          <input
            id="contact-mobile"
            name="mobile"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            className={field}
            placeholder={t.phonePlaceholder || undefined}
            aria-invalid={!!fieldErrors.mobile}
            aria-describedby={[fieldErrors.mobile ? mobileErrorId : null, t.contactMethodNote ? contactNoteId : null].filter(Boolean).join(' ') || undefined}
          />
          {fieldErrors.mobile && (
            <p id={mobileErrorId} role="alert" className={errorText}>
              {fieldErrors.mobile}
            </p>
          )}
        </div>
        {t.contactMethodNote && (
          <p id={contactNoteId} className="font-sans text-caption leading-snug text-charcoal/70 sm:self-center">
            {isCareerApplication ? 'An email address is required for job applications.' : t.contactMethodNote}
          </p>
        )}
      </div>
      <div className="mb-4">
        <label htmlFor="contact-reason" className={label}>
          {t.reasonLabel}
          <RequiredMark />
        </label>
        <select
          id="contact-reason"
          name="reason"
          aria-required="true"
          className={field}
          value={selectedReason}
          onChange={(e) => setSelectedReason(e.target.value)}
          aria-invalid={!!fieldErrors.reason}
          aria-describedby={fieldErrors.reason ? reasonErrorId : undefined}
        >
          <option value="" disabled>
            {t.reasonPlaceholder}
          </option>
          {allReasons.map((r) => (
            <option key={r} value={r}>
              {r === 'Careers' ? 'Careers / Job Application' : r}
            </option>
          ))}
        </select>
        {fieldErrors.reason && (
          <p id={reasonErrorId} role="alert" className={errorText}>
            {fieldErrors.reason}
          </p>
        )}
      </div>

      {isCareerApplication && (
        <div className="mb-4 space-y-4 rounded-xl border border-vyoma-blue/15 bg-sky-tint/40 p-4">
          <div>
            <label htmlFor="contact-applied-role" className={label}>
              Job / Position Applying For
              <RequiredMark />
            </label>
            <select
              id="contact-applied-role"
              value={selectedRole}
              onChange={(e) => setSelectedRole(e.target.value)}
              aria-required="true"
              className={field}
            >
              {roleOptions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
              <option value={OTHER_ROLE_OPTION}>{OTHER_ROLE_OPTION}</option>
            </select>
            {selectedRole === OTHER_ROLE_OPTION && (
              <input
                type="text"
                value={customRole}
                onChange={(e) => setCustomRole(e.target.value)}
                placeholder="Specify job / role title"
                className={`${field} mt-2`}
              />
            )}
            {fieldErrors.appliedRole && (
              <p role="alert" className={errorText}>
                {fieldErrors.appliedRole}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <span className={label}>Experience Status</span>
              <div className="grid grid-cols-2 gap-2">
                {['Fresher', 'Experienced'].map((opt) => {
                  const active = experienceLevel === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setExperienceLevel(opt)}
                      aria-pressed={active}
                      className={`cursor-pointer rounded-xl border px-3 py-2.5 font-sans text-sm font-semibold transition-colors ${
                        active
                          ? 'border-vyoma-blue bg-vyoma-blue text-white'
                          : 'border-vyoma-blue/20 bg-white text-charcoal hover:border-vyoma-blue/50'
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="contact-org" className={label}>
                {experienceLevel === 'Fresher' ? 'Current Institution (Optional)' : 'Current Organization'}
                {experienceLevel !== 'Fresher' && <RequiredMark />}
              </label>
              <input
                id="contact-org"
                name="organization"
                type="text"
                className={field}
                placeholder={experienceLevel === 'Fresher' ? 'College / University or Fresher' : 'Company / Organization name'}
                aria-invalid={!!fieldErrors.organization}
                aria-required={experienceLevel !== 'Fresher' ? 'true' : undefined}
              />
              {fieldErrors.organization && (
                <p role="alert" className={errorText}>
                  {fieldErrors.organization}
                </p>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="contact-resume-upload" className={label}>Upload Resume (PDF, DOC, DOCX · Max 2.5 MB)</label>
            <input
              ref={fileInputRef}
              id="contact-resume-upload"
              name="resume"
              type="file"
              accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={handleResumeChange}
              aria-invalid={!!fieldErrors.resume}
              aria-describedby={fieldErrors.resume ? resumeErrorId : undefined}
              className="w-full cursor-pointer font-sans text-sm text-charcoal file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-vyoma-blue file:px-3.5 file:py-2 file:font-sans file:text-xs file:font-semibold file:text-white hover:file:bg-vyoma-blue-deep"
            />
            {resumeFile && (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-1.5 font-sans text-xs text-vyoma-blue-deep">
                <span className="truncate font-semibold">
                  {resumeFile.name} ({formatFileSize(resumeFile.size)})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setResumeFile(null);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  className="shrink-0 cursor-pointer font-semibold text-red-600 hover:underline"
                >
                  Remove
                </button>
              </div>
            )}
            {fieldErrors.resume && (
              <p id={resumeErrorId} role="alert" className={errorText}>
                {fieldErrors.resume}
              </p>
            )}
          </div>
        </div>
      )}

      <div className="mb-5">
        <label htmlFor="contact-message" className={label}>
          {isCareerApplication ? 'Description / Message' : t.messageLabel}
          <RequiredMark />
        </label>
        <textarea
          id="contact-message"
          name="message"
          rows={5}
          maxLength={MESSAGE_MAX_LENGTH}
          onChange={(e) => setMessageLength(e.target.value.length)}
          aria-required="true"
          className={`${field} resize-y`}
          placeholder={isCareerApplication ? 'Share your skills, background, and why you want to join Vyoma...' : t.messagePlaceholder || undefined}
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
        {pending ? 'Submitting…' : isCareerApplication ? 'Submit Application' : t.submitLabel}
      </Button>
      {t.responseNote && <p className="mt-3.5 text-center font-sans text-caption text-charcoal/75">{t.responseNote}</p>}
    </form>
  );
}
