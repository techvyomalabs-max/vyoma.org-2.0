import mongoose from 'mongoose';

// Metadata only — the actual bytes live in S3 (see s3.adapter.js). `storageKey`
// is the S3 object key; `url` is filled in once a real upload succeeds (null
// until AWS credentials exist, since there is nothing to point to yet).
const mediaSchema = new mongoose.Schema(
  {
    filename: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    kind: { type: String, enum: ['image', 'pdf', 'document', 'audio', 'other'], required: true },
    storageKey: { type: String, required: true, unique: true },
    url: { type: String, default: null },
    altText: { type: String, default: '' },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    uploadedByEmail: { type: String, required: true },

    // Department access (additive, optional, no defaults: existing records
    // are untouched and never reclassified). Set ONLY by the backend:
    // - department: stamped from the uploader's verified role on a
    //   department upload; absent for core-administrator and historical media.
    // - visibility: always 'public' -- every media file is publicly
    //   reachable by URL. This field is NOT private storage; confidential
    //   documents are blocked from department uploads instead.
    // - sharedWithDepartments / sharedBy / sharedAt: explicit sharing,
    //   settable only by core administrators (PATCH /admin/media/:id/sharing).
    department: { type: String, enum: ['finance', 'marketing', 'hr', 'blog'] },
    visibility: { type: String, enum: ['public'] },
    sharedWithDepartments: { type: [{ type: String, enum: ['blog'] }], default: undefined },
    sharedBy: { type: String },
    sharedAt: { type: Date },
  },
  { timestamps: true }
);

export const MediaModel = mongoose.model('Media', mediaSchema);
