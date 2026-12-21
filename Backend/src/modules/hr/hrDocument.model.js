import mongoose from 'mongoose';

// Metadata for a private HR document. Its own collection ('hrdocuments'),
// never the public 'media' collection, and it has no URL field at all: the
// bytes live only in private storage (hrDocumentStorage.js) under an opaque
// key and are reachable only through the authorised, audited download
// endpoint. The storage key and checksum are never returned to clients.
//
// autoIndex/autoCreate are off for the same reason as EmployeeRecord.

export const HR_DOCUMENT_MIME_TYPES = Object.freeze(['application/pdf', 'image/jpeg', 'image/png']);

const hrDocumentSchema = new mongoose.Schema(
  {
    employeeRecordId: { type: mongoose.Schema.Types.ObjectId, ref: 'EmployeeRecord', required: true },
    storageKey: { type: String, required: true, unique: true },
    filename: { type: String, required: true, maxlength: 200 },
    mimeType: { type: String, required: true, enum: HR_DOCUMENT_MIME_TYPES },
    size: { type: Number, required: true, min: 1 },
    sha256: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    uploadedByEmail: { type: String, default: null },
  },
  { timestamps: true, strict: 'throw', autoIndex: false, autoCreate: false, collection: 'hrdocuments' }
);

hrDocumentSchema.index({ employeeRecordId: 1, createdAt: -1 });

export const HrDocumentModel = mongoose.model('HrDocument', hrDocumentSchema);
