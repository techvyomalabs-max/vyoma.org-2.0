'use client';

import { useId, useState } from 'react';
import { ExpandableText } from '@/components/common/ExpandableText';
import { SmartImage } from '@/components/common/SmartImage';
import { Button } from '@/components/common/Button';
import { submitForm } from '@/services/formService';
import { describeSubmissionError } from '@/lib/formSubmissionErrors.mjs';
import { trackCsrEnquirySuccess } from '@/components/analytics/formTracking.mjs';
import { CSR_TEXT_DEFAULTS, resolveCsrFlagship } from '@/lib/joinUsPageText.mjs';

// Flagship project and button/heading labels are CMS-managed (CSR_FLAGSHIP,
// CSR_TEXT in lib/joinUsPageText.mjs); the defaults are today's content.
const DEFAULT_FLAGSHIP = resolveCsrFlagship(undefined);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Unicode letters (any language/script) plus spaces, apostrophes (straight
// or curly), and hyphens — must start with a letter. Deliberately excludes
// digits and other punctuation.
const NAME_RE = /^\p{L}[\p{L}\s'’-]*$/u;
const COMMENT_MAX_LENGTH = 2000;

// QA Bug 18 — Mobile Number. Mirrors the backend's identical check
// (forms.controller.js's isValidMobileNumber) so the two never drift.
const MOBILE_INPUT_ALLOWED_RE = /^\+?[0-9()\- ]*$/;

function isValidMobileNumber(raw) {
  if (typeof raw !== 'string') return false;
  const value = raw.replace(/^ +| +$/g, '');
  if (!value) return false;
  if (value.startsWith('-') || value.endsWith('-')) return false;
  if (!MOBILE_INPUT_ALLOWED_RE.test(value)) return false;
  if (value[0] === '+' && !/[0-9]/.test(value[1] || '')) return false;

  let depth = 0;
  let parenHasDigit = false;
  for (const ch of value) {
    if (ch === '(') {
      depth += 1;
      if (depth > 1) return false;
      parenHasDigit = false;
    } else if (ch === ')') {
      if (depth === 0) return false;
      if (!parenHasDigit) return false;
      depth -= 1;
    } else if (depth === 1 && /[0-9]/.test(ch)) {
      parenHasDigit = true;
    }
  }
  if (depth !== 0) return false;

  const digitCount = (value.match(/[0-9]/g) || []).length;
  return digitCount >= 7 && digitCount <= 15;
}

export function CSRProjectsBoard({ projects: projectsInput, flagship = DEFAULT_FLAGSHIP, text = CSR_TEXT_DEFAULTS }) {
  // FORM01: unique per-mount prefix for this form's error-element ids.
  const uid = useId();
  const nameErrorId = `${uid}-name-error`;
  const emailErrorId = `${uid}-email-error`;
  const organisationErrorId = `${uid}-organisation-error`;
  const mobileErrorId = `${uid}-mobile-error`;
  const selectedErrorId = `${uid}-selected-error`;
  const commentErrorId = `${uid}-comment-error`;

  const projects = projectsInput.filter((p) => p.active !== false);
  const indexedProjects = projects.map((p, idx) => ({
    ...p,
    code: p.code || `CSR - ${String(idx + 1).padStart(2, '0')}`,
  }));

  const categories = ['All', ...Array.from(new Set(indexedProjects.map((p) => p.category).filter(Boolean)))];

  const [categoryFilter, setCategoryFilter] = useState('All');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  const [fields, setFields] = useState({ name: '', email: '', organisation: '', mobile: '', comment: '' });
  const [status, setStatus] = useState('idle'); // 'idle' | 'submitting' | 'sent' | 'error'
  const [submitError, setSubmitError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [mobileRejected, setMobileRejected] = useState(false);

  const normalizedQuery = query.trim().toLowerCase();
  const filteredProjects = indexedProjects.filter((p) => {
    if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
    if (!normalizedQuery) return true;
    return [p.code, p.name, p.category, p.cost, p.body].some(
      (field) => typeof field === 'string' && field.toLowerCase().includes(normalizedQuery),
    );
  });

  // QA Bug 4 fix: validation errors were only ever set in handleSubmit and
  // never cleared when the CSR option changed -- only clear on an actual
  // change, and never touch `fields`, so user-entered values survive.
  const pick = (name) => {
    if (name !== selected) setFieldErrors({});
    setSelected(name);
    document.getElementById('csr-enquiry-form')?.scrollIntoView({ behavior: 'smooth' });
  };

  const setField = (key) => (e) => setFields((f) => ({ ...f, [key]: e.target.value }));

  const setMobile = (e) => {
    const next = e.target.value;
    if (!MOBILE_INPUT_ALLOWED_RE.test(next)) {
      setFieldErrors((prev) => ({ ...prev, mobile: 'Enter a valid mobile number.' }));
      setMobileRejected(true);
      setFields((f) => ({ ...f }));
      return;
    }
    setFields((f) => ({ ...f, mobile: next }));
    if (next === '' || isValidMobileNumber(next)) {
      setMobileRejected(false);
      setFieldErrors((prev) => {
        const { mobile, ...rest } = prev;
        return rest;
      });
    }
  };

  const validate = () => {
    const errors = {};
    const name = fields.name.trim();
    if (!name) errors.name = 'Name is required.';
    else if (!NAME_RE.test(name)) errors.name = 'Please enter a valid name without numbers or special characters.';
    if (!fields.email.trim()) errors.email = 'Email is required.';
    else if (!EMAIL_RE.test(fields.email.trim())) errors.email = 'Enter a valid email address.';
    if (!fields.organisation.trim()) errors.organisation = 'Organisation name is required.';
    if (mobileRejected) errors.mobile = 'Enter a valid mobile number.';
    else if (!fields.mobile.trim()) errors.mobile = 'Mobile number is required.';
    else if (!isValidMobileNumber(fields.mobile)) errors.mobile = 'Enter a valid mobile number.';
    if (!selected) errors.selected = 'Please choose a project of interest.';
    if (!fields.comment.trim()) errors.comment = 'Please add a comment or message.';
    else if (fields.comment.length > COMMENT_MAX_LENGTH) errors.comment = `Comment must be ${COMMENT_MAX_LENGTH} characters or fewer.`;
    return errors;
  };

  const handleFieldBlur = (fieldName) => () => {
    const errors = validate();
    setFieldErrors((prev) => {
      const next = { ...prev };
      if (errors[fieldName]) next[fieldName] = errors[fieldName];
      else delete next[fieldName];
      return next;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setStatus('submitting');
    try {
      const result = await submitForm('csr-enquiry', {
        values: { ...fields, name: fields.name.trim(), message: fields.comment, projectOfInterest: selected },
        sourceUrl: typeof window !== 'undefined' ? window.location.href : undefined,
      });
      trackCsrEnquirySuccess(result);
      setStatus('sent');
      setFields({ name: '', email: '', organisation: '', mobile: '', comment: '' });
      setSelected('');
      setMobileRejected(false);
    } catch (err) {
      const failure = describeSubmissionError(err, {
        name: ['name', 'Please enter a valid name without numbers or special characters.'],
        email: ['email', 'Enter a valid email address.'],
        organisation: ['organisation', 'Please shorten the organisation name.'],
        mobile: ['mobile', 'Enter a valid mobile number.'],
        message: ['comment', `Comment must be ${COMMENT_MAX_LENGTH} characters or fewer.`],
      }, { fallback: 'Something went wrong — please try again.' });
      if (Object.keys(failure.fieldErrors).length) setFieldErrors((prev) => ({ ...prev, ...failure.fieldErrors }));
      setSubmitError(failure.message);
      setStatus('error');
    }
  };

  return (
    <>
      {flagship && (
        <section className="bg-white px-4 pt-8 sm:px-8">
          <div className="mx-auto max-w-[1100px] overflow-hidden rounded-2xl border border-vyoma-blue/15 bg-gradient-to-br from-sky-mist/65 via-sky-tint/45 to-white shadow-card">
            <div className="h-1 w-full bg-gradient-to-r from-vyoma-blue via-teal to-amber-gold" />
            <div className={`grid gap-6 p-6 sm:p-7 ${flagship.image?.url ? 'md:grid-cols-[1.35fr_1fr] md:items-center' : ''}`}>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-vyoma-blue-deep px-3 py-1 font-sans text-mini font-bold uppercase tracking-wide text-white">
                    MP - 01 · Mission Project
                  </span>
                  {flagship.category && (
                    <span className="inline-flex items-center rounded-full border border-vyoma-blue/15 bg-white px-3 py-1 font-sans text-mini font-bold text-teal">
                      {flagship.category}
                    </span>
                  )}
                </div>

                <div className="mt-3.5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
                  <div className="min-w-0">
                    <h3 className="font-display text-xl font-semibold leading-snug text-vyoma-blue-deep sm:text-2xl">
                      {flagship.name}
                    </h3>
                    {flagship.body && (
                      <p className="mt-2 max-w-[740px] font-sans text-[14.5px] leading-relaxed text-charcoal/85 sm:text-[15px]">
                        {flagship.body}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-col items-start gap-3 sm:items-end">
                    {flagship.cost && (
                      <div className="rounded-xl border border-vyoma-blue/12 bg-white px-4 py-2 font-sans text-sm font-bold text-vyoma-blue-deep shadow-xs">
                        {flagship.cost}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => pick(flagship.name)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-vyoma-blue px-4 py-2 font-sans text-xs font-semibold text-white shadow-xs transition-colors hover:bg-vyoma-blue-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vyoma-blue"
                    >
                      <span>{text.partnerButton}</span>
                      <span aria-hidden="true">→</span>
                    </button>
                  </div>
                </div>
              </div>

              {flagship.image?.url && (
                <div className="relative h-[220px] w-full overflow-hidden rounded-xl border border-vyoma-blue/12 bg-white">
                  <SmartImage src={flagship.image.url} alt={flagship.image?.alt || flagship.name} />
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      <section className="bg-white px-4 py-8 sm:px-8 sm:py-10">
        <div className="mx-auto max-w-[1100px] space-y-5">
          {/* Search + Category Filter Toolbar */}
          <div className="rounded-2xl border border-vyoma-blue/12 bg-sky-tint/35 p-4 shadow-xs sm:p-5">
            <div className="flex flex-col gap-3.5 md:flex-row md:items-center md:justify-between">
              <div className="relative flex-1 md:max-w-[380px]">
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-vyoma-blue/70"
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search CSR ID, title, category, or cost…"
                  aria-label="Search CSR projects"
                  className="w-full rounded-full border border-vyoma-blue/15 bg-white py-2 pl-10 pr-4 font-sans text-sm text-charcoal placeholder:text-charcoal/50 focus:border-vyoma-blue focus:outline-none"
                />
              </div>

              <div className="inline-flex shrink-0 items-center self-start rounded-full border border-vyoma-blue/12 bg-white px-3.5 py-1.5 font-sans text-xs font-semibold text-vyoma-blue-deep md:self-center">
                Showing {filteredProjects.length} of {indexedProjects.length} CSR initiatives
              </div>
            </div>

            {categories.length > 2 && (
              <div className="mt-3.5 flex flex-wrap gap-2 border-t border-vyoma-blue/10 pt-3.5">
                {categories.map((cat) => {
                  const isSelected = categoryFilter === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setCategoryFilter(cat)}
                      className={`inline-flex cursor-pointer items-center rounded-full px-3.5 py-1.5 font-sans text-xs font-semibold transition-all duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vyoma-blue ${
                        isSelected
                          ? 'border border-vyoma-blue bg-vyoma-blue !text-white shadow-xs'
                          : 'border border-vyoma-blue/15 bg-white text-charcoal hover:border-vyoma-blue/40 hover:bg-sky-mist hover:text-vyoma-blue-deep'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {filteredProjects.length === 0 ? (
            <div className="rounded-2xl border border-vyoma-blue/12 bg-white px-6 py-10 text-center shadow-xs">
              <p className="m-0 font-sans text-sm font-medium text-charcoal/80">
                No CSR initiatives matched your search.
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setCategoryFilter('All');
                }}
                className="mt-3 inline-flex cursor-pointer items-center rounded-full border border-vyoma-blue/25 bg-sky-tint px-4 py-1.5 font-sans text-xs font-semibold text-vyoma-blue hover:bg-vyoma-blue hover:!text-white"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <>
              {/* Desktop Structured CSR Listing */}
              <div className="hidden overflow-hidden rounded-2xl border border-vyoma-blue/12 bg-white shadow-card md:block">
                <div className="h-1 w-full bg-gradient-to-r from-vyoma-blue via-teal to-amber-gold" />
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-vyoma-blue/12 bg-sky-mist/60 font-sans text-mini font-bold uppercase tracking-wider text-vyoma-blue-deep">
                      <th className="w-[116px] px-4 py-3.5">Project ID</th>
                      <th className="px-4 py-3.5">CSR Initiative &amp; Scope</th>
                      <th className="w-[156px] px-4 py-3.5">Category</th>
                      <th className="w-[240px] px-4 py-3.5">Estimated Cost (INR)</th>
                      <th className="w-[126px] px-4 py-3.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {filteredProjects.map((p) => (
                      <tr
                        key={p.name}
                        className={`align-top transition-colors hover:bg-sky-tint/35 ${
                          selected === p.name ? 'bg-sky-tint/55' : ''
                        }`}
                      >
                        <td className="px-4 py-4">
                          <span className="inline-flex whitespace-nowrap rounded-full border border-vyoma-blue/15 bg-sky-tint px-2.5 py-1 font-sans text-mini font-bold text-vyoma-blue-deep">
                            {p.code}
                          </span>
                        </td>
                        <td className="px-4 py-4">
                          <div className="font-display text-[16.5px] font-semibold leading-snug text-vyoma-blue-deep">
                            {p.name}
                          </div>
                          {p.body && (
                            <div className="mt-1.5">
                              <ExpandableText
                                paragraphs={[p.body]}
                                maxChars={160}
                                className="font-sans text-[13.5px] leading-relaxed text-charcoal/80"
                              />
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-4">
                          <span className="inline-flex items-center rounded-full border border-teal/20 bg-sky-mist/60 px-2.5 py-1 font-sans text-mini font-semibold text-teal">
                            {p.category}
                          </span>
                        </td>
                        <td className="px-4 py-4 font-sans text-caption font-medium leading-relaxed text-charcoal">
                          {p.cost}
                        </td>
                        <td className="px-4 py-4 text-right">
                          <button
                            type="button"
                            onClick={() => pick(p.name)}
                            className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border border-vyoma-blue/25 bg-white px-3.5 py-1.5 font-sans text-xs font-semibold text-vyoma-blue shadow-xs transition-colors hover:border-vyoma-blue hover:bg-vyoma-blue hover:!text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vyoma-blue"
                          >
                            <span>{text.partnerButton}</span>
                            <span aria-hidden="true">→</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked CSR List */}
              <div className="grid gap-3.5 md:hidden">
                {filteredProjects.map((p) => (
                  <div
                    key={p.name}
                    className={`rounded-2xl border bg-white p-4 shadow-xs ${
                      selected === p.name ? 'border-vyoma-blue ring-1 ring-vyoma-blue/25' : 'border-vyoma-blue/12'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex rounded-full border border-vyoma-blue/15 bg-sky-tint px-2.5 py-0.5 font-sans text-mini font-bold text-vyoma-blue-deep">
                        {p.code}
                      </span>
                      <span className="inline-flex rounded-full border border-teal/20 bg-sky-mist/60 px-2.5 py-0.5 font-sans text-mini font-semibold text-teal">
                        {p.category}
                      </span>
                    </div>
                    <h4 className="mt-2.5 font-display text-[17px] font-semibold leading-snug text-vyoma-blue-deep">
                      {p.name}
                    </h4>
                    {p.cost && (
                      <div className="mt-2 rounded-lg border border-vyoma-blue/10 bg-sky-tint/45 px-3 py-2 font-sans text-xs font-semibold leading-relaxed text-vyoma-blue-deep">
                        {p.cost}
                      </div>
                    )}
                    {p.body && (
                      <div className="mt-2.5">
                        <ExpandableText
                          paragraphs={[p.body]}
                          maxChars={145}
                          className="font-sans text-[13.5px] leading-relaxed text-charcoal/85"
                        />
                      </div>
                    )}
                    <div className="mt-3.5 border-t border-[var(--border-subtle)] pt-3">
                      <button
                        type="button"
                        onClick={() => pick(p.name)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-vyoma-blue/25 bg-white px-4 py-1.5 font-sans text-xs font-semibold text-vyoma-blue transition-colors hover:border-vyoma-blue hover:bg-vyoma-blue hover:!text-white"
                      >
                        <span>{text.partnerButton}</span>
                        <span aria-hidden="true">→</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      <section id="csr-enquiry-form" className="bg-sky-mist/70 px-4 py-10 sm:px-8 sm:py-12">
        <div className="mx-auto max-w-[640px]">
          {text.enquiryHeading && (
            <h3 className="mb-5 text-center font-display text-2xl font-semibold text-vyoma-blue-deep sm:text-[26px]">
              {text.enquiryHeading}
            </h3>
          )}
          {status === 'sent' ? (
            <div className="rounded-2xl border border-vyoma-blue/12 bg-white px-6 py-7 text-center shadow-card">
              <div className="mx-auto mb-4 flex h-[52px] w-[52px] items-center justify-center rounded-full bg-vyoma-blue/10">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--color-vyoma-blue)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 6L9 17l-5-5" />
                </svg>
              </div>
              <div className="mb-1.5 font-sans text-[19px] font-bold text-vyoma-blue">Thank you for your CSR enquiry!</div>
              <p className="font-sans text-[15px] text-charcoal">
                Your enquiry has been received successfully. Our team will connect with you to discuss potential CSR
                initiatives.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3.5 rounded-2xl border border-vyoma-blue/12 bg-white px-6 py-7 shadow-card">
              <div>
                <input
                  placeholder="Name"
                  aria-label="Name"
                  value={fields.name}
                  onChange={setField('name')}
                  onBlur={handleFieldBlur('name')}
                  aria-invalid={!!fieldErrors.name}
                  aria-describedby={fieldErrors.name ? nameErrorId : undefined}
                  className="w-full rounded-sm border border-[var(--border-subtle)] px-3.5 py-3 font-sans text-[15px]"
                />
                {fieldErrors.name && (
                  <p id={nameErrorId} role="alert" className="mt-1 font-sans text-caption text-red-600">
                    {fieldErrors.name}
                  </p>
                )}
              </div>
              <div>
                <input
                  placeholder="Email"
                  aria-label="Email"
                  type="email"
                  value={fields.email}
                  onChange={setField('email')}
                  onBlur={handleFieldBlur('email')}
                  aria-invalid={!!fieldErrors.email}
                  aria-describedby={fieldErrors.email ? emailErrorId : undefined}
                  className="w-full rounded-sm border border-[var(--border-subtle)] px-3.5 py-3 font-sans text-[15px]"
                />
                {fieldErrors.email && (
                  <p id={emailErrorId} role="alert" className="mt-1 font-sans text-caption text-red-600">
                    {fieldErrors.email}
                  </p>
                )}
              </div>
              <div>
                <input
                  placeholder="Organisation Name"
                  aria-label="Organisation Name"
                  value={fields.organisation}
                  onChange={setField('organisation')}
                  onBlur={handleFieldBlur('organisation')}
                  aria-invalid={!!fieldErrors.organisation}
                  aria-describedby={fieldErrors.organisation ? organisationErrorId : undefined}
                  className="w-full rounded-sm border border-[var(--border-subtle)] px-3.5 py-3 font-sans text-[15px]"
                />
                {fieldErrors.organisation && (
                  <p id={organisationErrorId} role="alert" className="mt-1 font-sans text-caption text-red-600">
                    {fieldErrors.organisation}
                  </p>
                )}
              </div>
              <div>
                <input
                  placeholder="Mobile Number"
                  aria-label="Mobile Number"
                  type="tel"
                  inputMode="tel"
                  value={fields.mobile}
                  onChange={setMobile}
                  onBlur={handleFieldBlur('mobile')}
                  aria-invalid={!!fieldErrors.mobile}
                  aria-describedby={fieldErrors.mobile ? mobileErrorId : undefined}
                  className="w-full rounded-sm border border-[var(--border-subtle)] px-3.5 py-3 font-sans text-[15px]"
                />
                {fieldErrors.mobile && (
                  <p id={mobileErrorId} role="alert" className="mt-1 font-sans text-caption text-red-600">
                    {fieldErrors.mobile}
                  </p>
                )}
              </div>
              <div>
                <select
                  value={selected}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (value !== selected) setFieldErrors({});
                    setSelected(value);
                  }}
                  onBlur={handleFieldBlur('selected')}
                  aria-label="Project of interest"
                  aria-invalid={!!fieldErrors.selected}
                  aria-describedby={fieldErrors.selected ? selectedErrorId : undefined}
                  className="w-full rounded-sm border border-[var(--border-subtle)] px-3.5 py-3 font-sans text-[15px] text-charcoal"
                >
                  <option value="">Project of interest</option>
                  {flagship && <option>{flagship.name}</option>}
                  {projects.map((p) => (
                    <option key={p.name}>{p.name}</option>
                  ))}
                </select>
                {fieldErrors.selected && (
                  <p id={selectedErrorId} role="alert" className="mt-1 font-sans text-caption text-red-600">
                    {fieldErrors.selected}
                  </p>
                )}
              </div>
              <div>
                <textarea
                  placeholder="Comment / Message"
                  aria-label="Comment / Message"
                  rows={4}
                  maxLength={COMMENT_MAX_LENGTH}
                  value={fields.comment}
                  onChange={setField('comment')}
                  onBlur={handleFieldBlur('comment')}
                  aria-invalid={!!fieldErrors.comment}
                  aria-describedby={fieldErrors.comment ? commentErrorId : undefined}
                  className="w-full resize-y rounded-sm border border-[var(--border-subtle)] px-3.5 py-3 font-sans text-[15px]"
                />
                <p className="mt-1 font-sans text-xs text-charcoal/60">
                  {fields.comment.length} / {COMMENT_MAX_LENGTH} characters
                </p>
                {fieldErrors.comment && (
                  <p id={commentErrorId} role="alert" className="mt-1 font-sans text-caption text-red-600">
                    {fieldErrors.comment}
                  </p>
                )}
              </div>
              {status === 'error' && (
                <p role="alert" className="font-sans text-sm text-red-600">{submitError}</p>
              )}
              <Button variant="solid" type="submit" disabled={status === 'submitting'}>
                {status === 'submitting' ? 'Sending…' : text.submitLabel}
              </Button>
            </form>
          )}
        </div>
      </section>
    </>
  );
}
