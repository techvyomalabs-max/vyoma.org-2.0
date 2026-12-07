'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/common/Button';
import { createDonationOrder, verifyDonation } from '@/services/donationService';
import { loadRazorpayScript } from '@/lib/loadRazorpayScript';

const PRESETS = [1000, 2500, 5000, 10000];
const RAZORPAY_KEY_ID = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || null;

// QA Bug 1 fix: mirrors ContactForm.jsx/ContactPageForm.jsx's own NAME_RE/
// EMAIL_RE exactly. Previously this form only checked `!name.trim()` /
// `!email.trim()` -- a non-blank, non-whitespace value like "0" passed that
// check with no error, since "0" is a truthy string.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NAME_RE = /^\p{L}[\p{L}\s'’-]*$/u;

function validateDonor({ name, email }) {
  const errors = {};
  const trimmedName = name.trim();
  if (!trimmedName) errors.name = 'Name is required.';
  else if (!NAME_RE.test(trimmedName)) errors.name = 'Please enter a valid name without numbers or special characters.';
  const trimmedEmail = email.trim();
  if (!trimmedEmail) errors.email = 'Email is required.';
  else if (!EMAIL_RE.test(trimmedEmail)) errors.email = 'Enter a valid email address.';
  return errors;
}

// DON-06: the amount field used to be a `type="number"` input directly
// controlled by the numeric `amount` state -- clearing the field set
// `amount` to 0 (`parseInt('' || '0', 10)`), and typing a fresh digit right
// after that produced a literal "0" + digit sequence in the DOM (the
// classic controlled-number-input leading-zero bug, e.g. "0500"). The
// input is now backed by its own raw STRING state the user can freely
// clear/retype; only digits are kept, and a leading zero is stripped
// unless the whole value is "0". The derived numeric amount (used for
// everything else: preset highlighting, validation, submission) is always
// computed from this sanitized string, never the other way around.
function sanitizeAmountInput(raw) {
  const digitsOnly = raw.replace(/\D/g, '');
  if (digitsOnly === '') return '';
  const stripped = digitsOnly.replace(/^0+(?=\d)/, '');
  return stripped;
}

// Week 4 Decision W4-3: this component only ever attempts a real checkout
// when it's given a real `schemeSlug` (i.e. rendered on
// /donate/[schemeSlug], which always has one — see that page). Rendered on
// the generic /donate page with no scheme context, "Donate Now" links to the
// real scheme picker below (#schemes) instead of guessing a default.
//
// DON-06: `initialAmount` (optional) lets the donate listing page and the
// scheme page agree on one selected amount across navigation -- see
// app/(public)/donate/page.js (writes `?amount=` into the URL when
// scrolling to the scheme picker) and
// app/(public)/donate/[schemeSlug]/page.js (reads it back out and passes
// it in here) -- instead of every fresh mount silently resetting to the
// 2500 default and discarding whatever the donor had already chosen.
export function QuickDonate({ schemeSlug = null, initialAmount = null }) {
  const router = useRouter();
  const [path, setPath] = useState('india');
  const [amountInput, setAmountInput] = useState(
    Number.isFinite(initialAmount) && initialAmount > 0 ? String(initialAmount) : '2500'
  );
  const amount = Number(amountInput) || 0;
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [stage, setStage] = useState('idle'); // idle | creating_order | awaiting_checkout | verifying | verified | error | cancelled
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const sym = path === 'india' ? '₹' : '$';

  const busy = stage === 'creating_order' || stage === 'awaiting_checkout' || stage === 'verifying';

  const handleDonate = async () => {
    setError(null);
    setFieldErrors({});

    if (!schemeSlug) {
      // DON-06: carry the already-selected amount forward into the URL so
      // SchemesGrid's "Donate now" links (and therefore the scheme page's
      // own QuickDonate instance, via its initialAmount prop) start from
      // the same amount instead of silently resetting to the 2500 default.
      // { scroll: false } preserves the existing scrollIntoView below as
      // the actual scroll behavior -- this replace is only here to update
      // the URL/searchParams, not to navigate the viewport itself.
      if (amount > 0) {
        router.replace(`/donate?amount=${amount}`, { scroll: false });
      }
      document.getElementById('schemes')?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    if (path !== 'india') {
      // FCRA / foreign donations are bank-transfer only (LLD 9.4) — never a
      // Razorpay order, by design, regardless of payment configuration.
      // The button is relabeled "View Bank Transfer Details" below (not
      // "Donate Now") specifically so this navigation is never mistaken
      // for a payment attempt or its success/failure. The bank-transfer
      // details live only on the generic /donate page (the per-scheme page
      // this component also renders on has no such section) — navigate
      // there rather than scroll in-page, which would silently no-op
      // wherever that id doesn't exist.
      router.push('/donate#bank-transfer');
      return;
    }
    const donorErrors = validateDonor({ name, email });
    if (Object.keys(donorErrors).length > 0) {
      setFieldErrors(donorErrors);
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Please enter a valid donation amount.');
      return;
    }

    setStage('creating_order');
    let order;
    try {
      order = await createDonationOrder({ schemeSlug, amount, currency: 'INR', donor: { name: name.trim(), email: email.trim() } });
    } catch (err) {
      setStage('error');
      setError(
        err.code === 'RAZORPAY_NOT_CONFIGURED'
          ? 'Online payment is not yet enabled for this site. Please try again later or use a bank transfer.'
          : err.message || 'Could not start the donation. Please try again.'
      );
      return;
    }

    if (!RAZORPAY_KEY_ID) {
      setStage('error');
      setError('Online payment is not yet fully configured. Please try again later.');
      return;
    }

    setStage('awaiting_checkout');
    let Razorpay;
    try {
      Razorpay = await loadRazorpayScript();
    } catch (err) {
      setStage('error');
      setError(err.message);
      return;
    }

    const checkout = new Razorpay({
      key: RAZORPAY_KEY_ID,
      order_id: order.orderId,
      amount: Math.round(order.amount * 100),
      currency: order.currency,
      name: 'Vyoma Linguistic Labs Foundation',
      description: schemeSlug,
      prefill: { name: name.trim(), email: email.trim() },
      handler: async (response) => {
        setStage('verifying');
        try {
          await verifyDonation({
            donationId: order.donationId,
            razorpayPaymentId: response.razorpay_payment_id,
            razorpaySignature: response.razorpay_signature,
          });
          // Verified server-side — this is the only path that ever shows
          // success. The Checkout `handler` firing is not itself proof of
          // payment; /donations/verify is authoritative (LLD 9.3).
          setStage('verified');
        } catch (err) {
          setStage('error');
          setError(err.message || 'We could not verify this payment. If you were charged, please contact us.');
        }
      },
      modal: {
        ondismiss: () => {
          if (stage === 'awaiting_checkout') {
            setStage('cancelled');
          }
        },
      },
    });

    checkout.open();
  };

  if (stage === 'verified') {
    return (
      <section className="bg-white px-8 py-12 text-center">
        <div className="mx-auto max-w-[460px] rounded-md border border-green-600 bg-green-50 px-6 py-8">
          <div className="mb-2 font-sans text-lg font-bold text-green-700">Namaste — thank you.</div>
          <p className="font-sans text-sm text-charcoal">
            Your {sym}
            {amount.toLocaleString('en-IN')} donation has been verified. A receipt will be emailed to {email}.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="bg-white px-8 py-12">
      <div className="mx-auto max-w-[1000px]">
        <h2 className="mb-2 text-center font-sans text-h2 font-bold text-vyoma-blue">Quick & Easy Donate</h2>
        <p className="mx-auto mb-7 max-w-[560px] text-center font-sans text-[15px] text-charcoal/75">
          Two paths — the FCRA account for foreign gifts is kept separate from our Indian 80G account.
        </p>
        <div className="mx-auto mb-6 flex max-w-[460px] justify-center gap-1 rounded-pill bg-sky-mist p-1">
          {[
            ['india', 'Indian citizen (80G)'],
            ['foreign', 'Foreign / NRI (FCRA)'],
          ].map(([key, l]) => (
            <button
              key={key}
              onClick={() => setPath(key)}
              className={`flex-1 rounded-pill px-3.5 py-2.5 font-sans text-sm font-bold ${
                path === key ? 'bg-vyoma-blue text-white' : 'bg-transparent text-vyoma-blue'
              }`}
            >
              {l}
            </button>
          ))}
        </div>
        <div className="mx-auto max-w-[460px] rounded-md border border-[var(--border-subtle)] border-t-[3px] border-t-amber-gold bg-sky-mist px-6 py-[26px]">
          {/* DON-05: these INR preset amounts (1,000/2,500/5,000/10,000) have
              no approved USD (or any other foreign-currency) equivalent --
              there is no conversion policy and none may be invented here.
              Foreign/NRI donations are bank-transfer-only (handleDonate
              above never submits this amount for that path at all), so
              showing it relabeled with a "$" symbol was never a real
              amount selector -- just the same INR numbers under a
              misleading symbol. Only rendered for the Indian/80G path,
              where it's a genuine, submitted amount. */}
          {path === 'india' && (
            <>
              <div className="mb-4 grid grid-cols-4 gap-2">
                {PRESETS.map((p) => (
                  <button
                    key={p}
                    onClick={() => setAmountInput(String(p))}
                    className={`rounded-md py-2.5 font-sans text-sm font-bold text-vyoma-blue ${
                      amount === p ? 'border-2 border-vyoma-blue bg-vyoma-blue/[0.08]' : 'border border-[var(--border-subtle)] bg-white'
                    }`}
                  >
                    {sym}
                    {p.toLocaleString('en-IN')}
                  </button>
                ))}
              </div>
              <div className="mb-[18px] flex items-center rounded-md border border-[var(--border-subtle)] bg-white px-3.5">
                <span className="font-sans text-xl font-bold text-vyoma-blue">{sym}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label="Donation amount"
                  value={amountInput}
                  onChange={(e) => setAmountInput(sanitizeAmountInput(e.target.value))}
                  className="flex-1 border-none bg-transparent px-2 py-3 text-center font-sans text-xl font-bold text-vyoma-blue outline-none"
                />
              </div>
            </>
          )}

          {schemeSlug && path === 'india' && (
            <div className="mb-[18px] flex flex-col gap-2.5">
              <div>
                <input
                  type="text"
                  aria-label="Full name"
                  placeholder="Full name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  aria-invalid={!!fieldErrors.name}
                  className="w-full rounded-md border border-[var(--border-subtle)] bg-white px-3.5 py-2.5 font-sans text-sm text-charcoal"
                />
                {fieldErrors.name && <p className="mt-1 font-sans text-[13px] text-red-600">{fieldErrors.name}</p>}
              </div>
              <div>
                <input
                  type="email"
                  aria-label="Email"
                  placeholder="Email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-invalid={!!fieldErrors.email}
                  className="w-full rounded-md border border-[var(--border-subtle)] bg-white px-3.5 py-2.5 font-sans text-sm text-charcoal"
                />
                {fieldErrors.email && <p className="mt-1 font-sans text-[13px] text-red-600">{fieldErrors.email}</p>}
              </div>
            </div>
          )}
          {/* Foreign/NRI donations are bank-transfer only (see handleDonate) —
              name/email aren't collected here since there's no Razorpay
              order to prefill. Without this note the name/email fields
              simply vanishing when switching tabs read as broken; this
              makes the (intentional) behavior legible instead. */}
          {schemeSlug && path === 'foreign' && (
            <div className="mb-[18px] rounded-md bg-white px-3.5 py-3 font-sans text-[13px] text-charcoal">
              Online payment isn&apos;t available for Foreign/NRI donations — they&apos;re processed via bank transfer instead.
              &quot;View Bank Transfer Details&quot; below takes you to our account details; no payment is started here.
            </div>
          )}

          {error && <p className="mb-3 font-sans text-[13px] text-red-600">{error}</p>}
          {stage === 'cancelled' && <p className="mb-3 font-sans text-[13px] text-charcoal/70">Payment was not completed. You can try again.</p>}

          {/* UI-10A: variant only (solid -> donation, the approved gold
              treatment) -- handleDonate, the busy/stage state machine, and
              every validation/currency/payment safeguard behind it are
              completely untouched. */}
          <Button variant="donation" size="lg" className="w-full" disabled={busy} onClick={handleDonate}>
            {stage === 'creating_order' && 'Starting…'}
            {stage === 'awaiting_checkout' && 'Waiting for payment…'}
            {stage === 'verifying' && 'Verifying…'}
            {(stage === 'idle' || stage === 'error' || stage === 'cancelled') &&
              (!schemeSlug ? 'Choose a scheme to donate' : path === 'foreign' ? 'View Bank Transfer Details' : 'Donate Now')}
          </Button>

          {path === 'india' && (
            <div className="mt-3 text-center font-sans text-[13px] text-charcoal">
              <strong>80G tax benefit</strong> on eligible donations
            </div>
          )}
          {path === 'foreign' && (
            <div className="mt-3 text-center font-sans text-[13px] text-charcoal">
              Processed via our <strong>FCRA-registered</strong> account
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
