'use client';

import { Button } from '@/components/common/Button';
import { useModal } from '@/components/layout/ModalProvider';

// Every CTA strip across the source pages calls onDonateClick / onContact(subject)
// against the app-shell-level modals. These wrap that same call against the
// ModalProvider context, so pages don't each re-derive the useModal() call.
// UI-10: default variant changed from 'outline-inverse' to the new
// 'donation' Button variant (the design spec's approved gold treatment for
// "Donate Now"/"Support Us"-style CTAs) -- every CtaStrip (bg-vyoma-blue,
// a dark background gold reads well against) picks this up automatically.
// A caller that already passes an explicit variant (e.g. impact/page.js's
// `variant="outline"`, deliberately chosen there for its own light-bg
// context -- see that file's own comment) is unaffected either way, since
// an explicit prop always overrides a default. Only the visual variant
// changes here -- openDonate(), the modal it opens, and every donation
// behaviour/validation/currency-safeguard behind it are untouched.
export function DonateCta({ children = 'Donate', variant = 'donation', size = 'lg', className }) {
  const { openDonate } = useModal();
  return (
    <Button variant={variant} size={size} onClick={openDonate} className={className}>
      {children}
    </Button>
  );
}

export function ContactCta({ subject, children = 'Contact our team', variant = 'outline-inverse', size = 'lg', className }) {
  const { openContact } = useModal();
  return (
    <Button variant={variant} size={size} onClick={() => openContact(subject)} className={className}>
      {children}
    </Button>
  );
}
