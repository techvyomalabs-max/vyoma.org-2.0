import mongoose from 'mongoose';

// One document per financial year (e.g. "2026-27"), incremented atomically so
// receipt numbers are sequential and never reused — the 80G receipt series.
const receiptCounterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 },
});

export const ReceiptCounterModel = mongoose.model('ReceiptCounter', receiptCounterSchema);

// Indian financial year (April–March) for a date, in IST.
export function financialYearOf(date = new Date()) {
  const ist = new Date(date.getTime() + 330 * 60 * 1000);
  const y = ist.getUTCFullYear();
  const start = ist.getUTCMonth() >= 3 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

export async function nextReceiptNo({ prefix = 'VLLF', date = new Date() } = {}) {
  const fy = financialYearOf(date);
  const counter = await ReceiptCounterModel.findOneAndUpdate(
    { _id: fy },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return `${prefix}/${fy}/${String(counter.seq).padStart(5, '0')}`;
}
