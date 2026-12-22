import crypto from 'node:crypto';
import { ReceiptArtifactModel } from './receiptArtifact.model.js';
import { buildReceiptSnapshot, renderReceiptPdf } from './receiptPdf.js';

// Issues (once) and reads the immutable receipt artifact for a donation.
//
// issueReceiptArtifact(donation, { purpose }):
//   - the donation must already hold its receipt number (assigned once by
//     the existing receipt flow);
//   - if an artifact exists, it is returned unchanged (retries re-send the
//     SAME bytes and information, never a regenerated receipt);
//   - otherwise the snapshot is captured now (current organisation details,
//     the scheme/purpose label, donor details, amount, currency, payment
//     date, template version), rendered once, and inserted; a concurrent
//     issuer that loses the insert race uses the winner's artifact.
// No path updates an artifact or backfills one for an older receipt.

const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

export function artifactPdfBuffer(artifact) {
  const raw = artifact?.pdf;
  if (!raw) return null;
  if (Buffer.isBuffer(raw)) return raw;
  if (raw.buffer) return Buffer.from(raw.buffer); // BSON Binary from a lean read
  return Buffer.from(raw);
}

export class ReceiptIntegrityError extends Error {}

function verified(artifact, donation) {
  if (donation && artifact.receiptNo !== donation.receipt?.receiptNo) {
    throw new ReceiptIntegrityError('The stored receipt does not match the donation receipt number.');
  }
  const pdf = artifactPdfBuffer(artifact);
  if (!pdf || sha256(pdf) !== artifact.pdfSha256) throw new ReceiptIntegrityError('The stored receipt failed its integrity check.');
  return { ...artifact, pdf };
}

export async function findReceiptArtifact(donationId, { donation } = {}) {
  const artifact = await ReceiptArtifactModel.findOne({ donationId }).lean();
  return artifact ? verified(artifact, donation) : null;
}

export async function issueReceiptArtifact(donation, { purpose, now = new Date() } = {}) {
  if (!donation?.receipt?.receiptNo) throw new Error('A receipt number must be assigned before a receipt is issued.');
  const existing = await findReceiptArtifact(donation._id, { donation });
  if (existing) return existing;

  const snapshot = buildReceiptSnapshot(donation, { purpose, issuedAt: now });
  const pdf = await renderReceiptPdf(snapshot);
  try {
    const created = await ReceiptArtifactModel.create({
      donationId: donation._id,
      receiptNo: snapshot.receiptNo,
      templateVersion: snapshot.templateVersion,
      snapshot,
      pdf,
      pdfSha256: sha256(pdf),
      byteLength: pdf.length,
      issuedAt: new Date(snapshot.issuedAt),
    });
    return verified(created.toObject(), donation);
  } catch (err) {
    if (err?.code !== 11000) throw err;
    const winner = await findReceiptArtifact(donation._id, { donation });
    if (!winner) throw err;
    return winner;
  }
}

// Which of these donations have a stored original (for list/detail views).
export async function donationsWithStoredReceipts(donationIds) {
  if (!donationIds.length) return new Set();
  const rows = await ReceiptArtifactModel.find({ donationId: { $in: donationIds } }, { donationId: 1 }).lean();
  return new Set(rows.map((r) => String(r.donationId)));
}
