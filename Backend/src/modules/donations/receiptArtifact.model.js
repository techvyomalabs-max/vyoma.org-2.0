import mongoose from 'mongoose';

// Issued donation receipts (FIN-001): the exact PDF bytes sent to the donor
// and a structured snapshot of every printed value, written ONCE when the
// receipt is issued. Private: this collection is never exposed through
// public media storage or any public route; the PDF is returned only by
// the authorised receipt download endpoint. Records are immutable -- every
// update operation is refused at the model level -- and one record exists
// per donation and per receipt number (unique indexes).
const receiptArtifactSchema = new mongoose.Schema(
  {
    donationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Donation', required: true },
    receiptNo: { type: String, required: true },
    templateVersion: { type: String, required: true },
    snapshot: { type: mongoose.Schema.Types.Mixed, required: true },
    pdf: { type: Buffer, required: true },
    pdfSha256: { type: String, required: true },
    byteLength: { type: Number, required: true },
    issuedAt: { type: Date, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, minimize: false, collection: 'receiptartifacts' }
);

receiptArtifactSchema.index({ donationId: 1 }, { unique: true });
receiptArtifactSchema.index({ receiptNo: 1 }, { unique: true });

function refuseUpdate() {
  throw new Error('Issued receipts are immutable.');
}
for (const op of ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace']) {
  receiptArtifactSchema.pre(op, refuseUpdate);
}
receiptArtifactSchema.pre('save', function refuseResave() {
  if (!this.isNew) throw new Error('Issued receipts are immutable.');
});

export const ReceiptArtifactModel = mongoose.model('ReceiptArtifact', receiptArtifactSchema);
