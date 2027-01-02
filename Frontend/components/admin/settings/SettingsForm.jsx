'use client';

import { useState } from 'react';
import { Button } from '@/components/common/Button';
import {
  PUBLIC_FORM_NOTIFICATION_EMAIL,
  PUBLIC_FORM_NOTIFICATION_LABEL,
  PUBLIC_FORM_NOTIFICATION_HELP,
} from '@/lib/publicFormNotification.mjs';
import { BANK_ACCOUNT_FIELDS, bankDetailFormatError } from '@/lib/bankDetailsFormat.mjs';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SOCIAL_FIELDS = ['linkedin', 'x', 'youtube', 'instagram', 'facebook'];
const BANK_FIELDS = [
  ['indiaAccountName', 'India account name'],
  ['indiaBankName', 'India bank name'],
  ['fcraAccountName', 'FCRA account name'],
  ['fcraBankName', 'FCRA bank name'],
  ...BANK_ACCOUNT_FIELDS,
];
// Shown as two separate groups so the domestic (80G) and FCRA accounts are
// never mixed up while editing.
const BANK_FIELD_GROUPS = [
  ['Indian account (80G)', BANK_FIELDS.filter(([key]) => key.startsWith('india'))],
  ['FCRA account (foreign / NRI)', BANK_FIELDS.filter(([key]) => key.startsWith('fcra'))],
];
const inputClass = 'w-full box-border rounded-md border border-[var(--border-subtle)] px-2.5 py-2 font-sans text-sm text-charcoal';

// One explicit field per allowlisted key (Backend/src/modules/settings/
// setting.model.js ALLOWED_TOP_LEVEL_KEYS) — structurally, there is no input
// anywhere in this form that could submit an unlisted key, a password, a
// JWT/SMTP/Razorpay/AWS/OAuth secret, or any other credential. This is a
// second layer of the same allowlist the backend already enforces, not a
// substitute for it.
export function SettingsForm({ initial, onSave, saving }) {
  const [values, setValues] = useState(initial);
  const [fieldErrors, setFieldErrors] = useState({});

  const setField = (path, value) => {
    setValues((prev) => {
      if (path.startsWith('socialLinks.')) {
        return { ...prev, socialLinks: { ...prev.socialLinks, [path.split('.')[1]]: value } };
      }
      if (path.startsWith('donationBankDetails.')) {
        return { ...prev, donationBankDetails: { ...prev.donationBankDetails, [path.split('.')[1]]: value } };
      }
      return { ...prev, [path]: value };
    });
  };

  const validate = () => {
    const errors = {};
    if (values.financeContactEmail && !EMAIL_RE.test(values.financeContactEmail.trim())) {
      errors.financeContactEmail = 'Must be a valid email.';
    }
    for (const [key] of BANK_ACCOUNT_FIELDS) {
      const err = bankDetailFormatError(key, values.donationBankDetails?.[key]);
      if (err) errors[`donationBankDetails.${key}`] = err;
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validate()) return;

    // Only send fields that actually changed — a true partial update,
    // matching the backend's own dot-path merge (Week 2/3-proven: an
    // untouched sibling field is never wiped by a partial PUT).
    const body = {};
    // contactInboxEmail is never submitted: public form notifications are
    // routed centrally (see lib/publicFormNotification.mjs), so the stored
    // value is kept as-is and shown read-only below.
    if (values.financeContactEmail !== initial.financeContactEmail) body.financeContactEmail = values.financeContactEmail || null;
    if (values.maintenanceMode !== initial.maintenanceMode) body.maintenanceMode = values.maintenanceMode;
    const changedSocial = Object.fromEntries(
      SOCIAL_FIELDS.filter((k) => values.socialLinks?.[k] !== initial.socialLinks?.[k]).map((k) => [k, values.socialLinks?.[k] || null])
    );
    if (Object.keys(changedSocial).length) body.socialLinks = changedSocial;
    const changedBank = Object.fromEntries(
      BANK_FIELDS.map(([k]) => k).filter((k) => values.donationBankDetails?.[k] !== initial.donationBankDetails?.[k]).map((k) => [k, values.donationBankDetails?.[k] || null])
    );
    if (Object.keys(changedBank).length) body.donationBankDetails = changedBank;

    if (Object.keys(body).length === 0) return;
    onSave(body);
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-6">
      <div className="rounded-md border border-[var(--border-subtle)] p-4">
        <h2 className="mb-3 font-sans text-sm font-bold text-charcoal">Contact</h2>
        <label htmlFor="public-form-notification-email" className="mb-1 block font-sans text-xs font-bold text-charcoal/60">
          {PUBLIC_FORM_NOTIFICATION_LABEL}
        </label>
        <input
          id="public-form-notification-email"
          type="email"
          value={PUBLIC_FORM_NOTIFICATION_EMAIL}
          readOnly
          aria-readonly="true"
          aria-describedby="public-form-notification-email-help"
          className={`${inputClass} cursor-default bg-sky-mist/40`}
        />
        <p id="public-form-notification-email-help" className="mt-1.5 font-sans text-xs leading-normal text-charcoal/70">
          {PUBLIC_FORM_NOTIFICATION_HELP}
        </p>
      </div>

      <div className="rounded-md border border-[var(--border-subtle)] p-4">
        <h2 className="mb-3 font-sans text-sm font-bold text-charcoal">Finance</h2>
        <label className="mb-1 block font-sans text-xs font-bold text-charcoal/60">
          Bank-transfer / donation-confirmation email
        </label>
        <input
          type="email"
          value={values.financeContactEmail || ''}
          onChange={(e) => setField('financeContactEmail', e.target.value)}
          className={inputClass}
        />
        {fieldErrors.financeContactEmail && <p className="mt-1 font-sans text-xs text-red-600">{fieldErrors.financeContactEmail}</p>}
      </div>

      <div className="rounded-md border border-[var(--border-subtle)] p-4">
        <h2 className="mb-3 font-sans text-sm font-bold text-charcoal">Social links</h2>
        <p className="mb-3 rounded-sm border border-dashed border-amber-gold bg-amber-gold/10 px-2.5 py-2 font-sans text-xs leading-normal text-[#9a6a00]">
          <strong>Handoff note:</strong> confirm each handle against the SEO audit&apos;s live accounts before
          publishing. There was no dedicated Instagram account for vyoma.org as of the last audit — leave it blank
          unless one now exists. Any field left blank is hidden on the Contact page, not shown broken.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {SOCIAL_FIELDS.map((key) => (
            <div key={key}>
              <label className="mb-1 block font-sans text-xs font-bold capitalize text-charcoal/60">{key}</label>
              <input
                type="text"
                value={values.socialLinks?.[key] || ''}
                onChange={(e) => setField(`socialLinks.${key}`, e.target.value)}
                className={inputClass}
              />
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-md border border-[var(--border-subtle)] p-4">
        <h2 className="mb-1 font-sans text-sm font-bold text-charcoal">Donation bank details</h2>
        <p className="mb-3 font-sans text-xs leading-normal text-charcoal/70">
          Shown publicly on the Donate page. Enter only verified, approved details; any field left empty shows as &quot;Provided on request&quot;.
        </p>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {BANK_FIELD_GROUPS.map(([groupLabel, fields]) => (
            <fieldset key={groupLabel} className="min-w-0 rounded-md border border-[var(--border-subtle)] p-3">
              <legend className="px-1 font-sans text-xs font-bold text-charcoal">{groupLabel}</legend>
              <div className="flex flex-col gap-3">
                {fields.map(([key, label]) => {
                  const inputId = `bank-${key}`;
                  const error = fieldErrors[`donationBankDetails.${key}`];
                  return (
                    <div key={key}>
                      <label htmlFor={inputId} className="mb-1 block font-sans text-xs font-bold text-charcoal/60">
                        {label}
                      </label>
                      <input
                        id={inputId}
                        type="text"
                        value={values.donationBankDetails?.[key] || ''}
                        onChange={(e) => setField(`donationBankDetails.${key}`, e.target.value)}
                        aria-invalid={error ? 'true' : undefined}
                        aria-describedby={error ? `${inputId}-error` : undefined}
                        className={inputClass}
                      />
                      {error && (
                        <p id={`${inputId}-error`} className="mt-1 font-sans text-xs text-red-600">
                          {error}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </fieldset>
          ))}
        </div>
      </div>

      <div className="rounded-md border border-[var(--border-subtle)] p-4">
        <label className="inline-flex items-center gap-2 font-sans text-sm text-charcoal">
          <input
            type="checkbox"
            checked={!!values.maintenanceMode}
            onChange={(e) => setField('maintenanceMode', e.target.checked)}
          />
          Maintenance mode
        </label>
      </div>

      {/* UI-10: converted to the shared Button component; `loading` reuses
          the existing `saving` prop this component already received --
          no new async state. The exact existing dynamic label is
          preserved. */}
      <Button type="submit" variant="solid" disabled={saving} loading={saving} className="self-start">
        {saving ? 'Saving…' : 'Save settings'}
      </Button>
    </form>
  );
}
