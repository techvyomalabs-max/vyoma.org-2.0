'use client';

import { withChildTestimonial, withParentalConsentVerified } from '@/lib/childConsent.mjs';

// QA Bug 2: the two separate child / parental-consent flags, shared by the
// Home, Featured and All testimonial admin forms. Set only from
// management-confirmed records. The public notice appears only when both
// are ticked; unticking "Child testimonial" also clears consent.
export function ChildConsentFields({ item, onItemChange }) {
  const isChild = item.isChildTestimonial === true;
  return (
    <fieldset className="rounded-md border border-[var(--border-subtle)] px-3 py-2">
      <legend className="px-1 font-sans text-xs font-semibold text-charcoal">Child testimonial</legend>
      <div className="flex flex-col gap-1.5">
        <label className="inline-flex items-center gap-2 font-sans text-xs text-charcoal">
          <input type="checkbox" checked={isChild} onChange={(e) => onItemChange(withChildTestimonial(item, e.target.checked))} />
          Child testimonial (confirmed in management records)
        </label>
        <label className={`inline-flex items-center gap-2 font-sans text-xs ${isChild ? 'text-charcoal' : 'text-charcoal/45'}`}>
          <input
            type="checkbox"
            checked={isChild && item.parentalConsentVerified === true}
            disabled={!isChild}
            onChange={(e) => onItemChange(withParentalConsentVerified(item, e.target.checked))}
          />
          Parental / legal guardian consent verified
        </label>
        <p className="font-sans text-[11px] text-charcoal/60">
          The public consent notice is shown only when both boxes are ticked. Never infer age or consent from a name, photo or the testimonial text.
        </p>
      </div>
    </fieldset>
  );
}
