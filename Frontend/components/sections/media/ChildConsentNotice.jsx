import { CHILD_CONSENT_NOTICE, showsChildConsentNotice } from '@/lib/childConsent.mjs';

// QA Bug 2: the approved parental-consent notice, rendered only for a
// testimonial an administrator has marked as a child testimonial WITH
// verified parental consent (see lib/childConsent.mjs). Renders nothing
// otherwise, so legacy and adult testimonials are unaffected. Never
// truncated; plain text so it is read in order by assistive technology.
export function ChildConsentNotice({ item, className = '' }) {
  if (!showsChildConsentNotice(item)) return null;
  return (
    <p className={`font-sans text-xs leading-relaxed text-charcoal/70 ${className}`} data-testid="child-consent-notice">
      {CHILD_CONSENT_NOTICE}
    </p>
  );
}
