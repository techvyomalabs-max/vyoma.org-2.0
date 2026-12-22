'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { hasPermission } from '@/lib/adminAccess';
import { apiErrorMessage, formatDateTime, formatMoney, saveBlob } from '@/lib/departmentFormat';
import { RECEIPT_RESEND_PERMISSION, canRetryReceiptDelivery, resendOutcomeMessage } from '@/lib/receiptResend';
import { StateBlock } from '@/components/admin/ui/StateBlock';
import { Card } from '@/components/admin/ui/Card';
import { DepartmentFrame } from '@/components/admin/departments/DepartmentFrame';

function Row({ label, children }) {
  return (
    <div className="grid grid-cols-1 gap-1 border-b border-[var(--border-subtle)] py-2 last:border-0 sm:grid-cols-[180px_1fr]">
      <dt className="font-sans text-sm text-charcoal/75">{label}</dt>
      <dd className="font-sans text-sm font-medium text-charcoal">{children ?? '—'}</dd>
    </div>
  );
}

// FIN-001: receipts issued since receipt storage was introduced keep their
// exact original PDF; older receipts have no stored original and are never
// regenerated. A download control appears only when the server reports a
// stored original AND the session holds receipts:download; the server
// checks both again (and verifies the stored file's integrity).
// Retrying delivery of an undelivered receipt (receipts:resend) is offered
// only for a verified payment whose receipt is pending or failed; the server
// re-checks eligibility, the cooldown and the rate limit, and returns
// delivery statuses only.
function ReceiptPanel({ donation }) {
  const { apiFetch, apiFetchBlob, profile } = useAdminAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [resending, setResending] = useState(false);
  const [resendNotice, setResendNotice] = useState(null);
  const [delivery, setDelivery] = useState(null);
  const receipt = { ...(donation.receipt || {}), ...(delivery || {}) };
  const canDownload = receipt.copyDownloadable === true && hasPermission(profile, 'receipts:download');
  const canResend = hasPermission(profile, RECEIPT_RESEND_PERMISSION) && canRetryReceiptDelivery({ ...donation, receipt });

  const resend = async () => {
    setResending(true);
    setError(null);
    setResendNotice(null);
    try {
      const outcome = await apiFetch(`/admin/donations/${donation._id}/resend-receipt`, { method: 'POST', body: {} });
      setDelivery(outcome.receipt);
      setResendNotice(resendOutcomeMessage(outcome.result));
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setResending(false);
    }
  };

  const download = async () => {
    setBusy(true);
    setError(null);
    try {
      saveBlob(await apiFetchBlob(`/admin/donations/${donation._id}/receipt`));
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Receipt">
      <dl>
        <Row label="Issued">{receipt.issued ? `Yes — ${receipt.receiptNo}` : donation.verified ? 'Not issued yet' : 'No (payment not verified)'}</Row>
        <Row label="Delivery status">{receipt.status}</Row>
        <Row label="Sent">{receipt.sentAt ? formatDateTime(receipt.sentAt) : '—'}</Row>
        <Row label="Email / WhatsApp">{`${receipt.email ?? '—'} / ${receipt.whatsapp ?? '—'}`}</Row>
      </dl>
      {receipt.issued && !receipt.copyDownloadable && (
        <p className="mt-3 rounded-md bg-sky-mist/40 px-3 py-2 font-sans text-sm text-charcoal/85">
          This receipt was issued before receipts were stored, so the original document is not available. It is never re-created, because a new
          copy would print today&rsquo;s organisation and scheme details instead of the ones on the receipt the donor received.
        </p>
      )}
      {receipt.copyDownloadable && <p className="mt-3 font-sans text-sm text-charcoal/80">The exact receipt sent to the donor is stored and can be downloaded.</p>}
      {canDownload && (
        <button type="button" onClick={download} disabled={busy} className="mt-3 rounded-lg bg-vyoma-blue px-4 py-2 font-sans text-sm font-semibold text-white disabled:opacity-60">
          {busy ? 'Preparing…' : 'Download original receipt'}
        </button>
      )}
      {canResend && (
        <button
          type="button"
          onClick={resend}
          disabled={resending}
          className="ml-0 mt-3 rounded-lg border border-vyoma-blue/40 bg-white px-4 py-2 font-sans text-sm font-semibold text-vyoma-blue disabled:opacity-60 sm:ml-2"
        >
          {resending ? 'Sending…' : 'Retry receipt delivery'}
        </button>
      )}
      {resendNotice && (
        <p role="status" className="mt-2 font-sans text-sm text-charcoal/85">
          {resendNotice}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 font-sans text-sm text-admin-destructive">
          {error}
        </p>
      )}
    </Card>
  );
}

function Detail() {
  const { apiFetch } = useAdminAuth();
  const params = useParams();
  const [donation, setDonation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    apiFetch(`/admin/donations/${encodeURIComponent(params.id)}`)
      .then((d) => !cancelled && setDonation(d))
      .catch((err) => !cancelled && setError(apiErrorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [apiFetch, params.id]);

  return (
    <StateBlock loading={loading} error={error}>
      {donation && (
        <div className="flex flex-col gap-4">
          <Link href="/admin/departments/finance/transactions" className="font-sans text-sm font-semibold text-vyoma-blue hover:underline">
            ← Back to transactions
          </Link>
          <Card title="Transaction">
            <dl>
              <Row label="Amount">{formatMoney(donation.amount, donation.currency)}</Row>
              <Row label="Status">
                {donation.status} {donation.verified ? '(verified payment)' : '(not a verified payment)'}
              </Row>
              <Row label="Scheme">{donation.schemeSlug}</Row>
              <Row label="Created">{formatDateTime(donation.createdAt)}</Row>
              <Row label="Paid">{donation.paidAt ? formatDateTime(donation.paidAt) : '—'}</Row>
              <Row label="Source">{donation.source}</Row>
              <Row label="Foreign contribution (FCRA)">{donation.fcra ? 'Yes' : 'No'}</Row>
              <Row label="Gateway order / payment">{`${donation.payment?.orderId ?? '—'} / ${donation.payment?.paymentId ?? '—'}`}</Row>
            </dl>
          </Card>
          <Card title="Donor">
            <dl>
              <Row label="Name">{donation.donor?.name}</Row>
              <Row label="Email">{donation.donor?.email}</Row>
              <Row label="Phone (masked)">{donation.donor?.phone}</Row>
              <Row label="PAN (masked)">{donation.donor?.pan}</Row>
            </dl>
          </Card>
          <ReceiptPanel donation={donation} />
        </div>
      )}
    </StateBlock>
  );
}

export default function FinanceTransactionDetailPage() {
  return (
    <DepartmentFrame title="Transaction detail" description="Read-only. Phone and PAN are masked by the server.">
      <Detail />
    </DepartmentFrame>
  );
}
