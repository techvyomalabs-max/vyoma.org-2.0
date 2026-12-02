'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { RequireAdminAuth } from '@/components/admin/RequireAdminAuth';
import { StateBlock } from '@/components/admin/ui/StateBlock';

function Field({ label, value }) {
  return (
    <div>
      <div className="font-sans text-xs font-bold uppercase tracking-wide text-charcoal/60">{label}</div>
      <div className="font-sans text-sm text-charcoal">{value ?? '—'}</div>
    </div>
  );
}

function channelText(ch) {
  if (!ch?.status) return null;
  const when = ch.sentAt ? ` · ${new Date(ch.sentAt).toLocaleString()}` : '';
  const why = ch.failureReason ? ` · ${ch.failureReason}` : '';
  return `${ch.status}${when}${why}`;
}

// Detail view. The only action is "Resend receipt", shown only when a
// verified donation's receipt failed; it re-sends just the channels that
// failed and never touches the payment itself.
function DonationDetailContent() {
  const { id } = useParams();
  const router = useRouter();
  const { apiFetch } = useAdminAuth();
  const [donation, setDonation] = useState(null);
  const [error, setError] = useState(null);
  const [resending, setResending] = useState(false);
  const [resendMsg, setResendMsg] = useState(null);

  useEffect(() => {
    apiFetch(`/admin/donations/${id}`)
      .then(setDonation)
      .catch((err) => setError(err.message));
  }, [apiFetch, id]);

  const canResend = donation?.status === 'paid_verified' && donation?.receipt?.status === 'failed';

  const resend = async () => {
    setResending(true);
    setResendMsg(null);
    try {
      const out = await apiFetch(`/admin/donations/${id}/resend-receipt`, { method: 'POST', body: {} });
      setDonation((d) => ({ ...d, receipt: out.receipt }));
      setResendMsg(out.receipt?.status === 'sent' ? 'Receipt delivered.' : 'Some channels still failed — see below.');
    } catch (err) {
      setResendMsg(err.message);
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="mx-auto mt-8 max-w-[700px] px-4 pb-16">
      <button type="button" onClick={() => router.push('/admin/donations/transactions')} className="mb-4 font-sans text-sm font-semibold text-vyoma-blue">
        ← Back to Donations
      </button>
      <h1 className="mb-4 font-sans text-h2 font-bold text-vyoma-blue">Donation detail</h1>

      <StateBlock loading={!donation && !error} error={error}>
        {donation && (
          <div className="flex flex-col gap-6">
            <div className="grid grid-cols-2 gap-4 rounded-md border border-[var(--border-subtle)] p-4">
              <Field label="Donor name" value={donation.donor?.name} />
              <Field label="Donor email" value={donation.donor?.email} />
              <Field label="Donor phone" value={donation.donor?.phone ? `+${donation.donor.phone}` : null} />
              <Field label="Donor PAN" value={donation.donor?.pan} />
              <Field
                label="Source"
                value={donation.source === 'payment_page' ? `Razorpay Payment Page (${donation.razorpayPaymentPageId})` : 'Website checkout'}
              />
              <Field label="Scheme" value={donation.schemeSlug} />
              <Field label="Amount" value={`${donation.currency} ${donation.amount}`} />
              <Field label="Status" value={donation.status} />
              <Field label="Created" value={new Date(donation.createdAt).toLocaleString()} />
              <Field label="Razorpay order ID" value={donation.razorpayOrderId} />
              <Field label="Razorpay payment ID" value={donation.razorpayPaymentId} />
            </div>

            <div className="grid grid-cols-2 gap-4 rounded-md border border-[var(--border-subtle)] p-4">
              <h2 className="col-span-2 font-sans text-sm font-bold text-charcoal">Receipt</h2>
              <Field label="Receipt status" value={donation.receipt?.status} />
              <Field label="Receipt no." value={donation.receipt?.receiptNo} />
              <Field label="Sent at" value={donation.receipt?.sentAt ? new Date(donation.receipt.sentAt).toLocaleString() : null} />
              <Field label="Last attempt" value={donation.receipt?.lastAttemptAt ? new Date(donation.receipt.lastAttemptAt).toLocaleString() : null} />
              <Field label="Failure reason" value={donation.receipt?.failureReason} />
              <Field label="Email" value={channelText(donation.receipt?.email)} />
              <Field label="WhatsApp" value={channelText(donation.receipt?.whatsapp)} />
              {canResend && (
                <div className="col-span-2 flex items-center gap-3">
                  <button
                    type="button"
                    disabled={resending}
                    onClick={resend}
                    className="rounded-md bg-vyoma-blue px-4 py-2 font-sans text-sm font-bold text-white disabled:opacity-60"
                  >
                    {resending ? 'Resending…' : 'Resend receipt'}
                  </button>
                  {resendMsg && <span className="font-sans text-sm text-charcoal">{resendMsg}</span>}
                </div>
              )}
            </div>
          </div>
        )}
      </StateBlock>
    </div>
  );
}

export default function DonationDetailPage() {
  return (
    <RequireAdminAuth>
      <DonationDetailContent />
    </RequireAdminAuth>
  );
}
