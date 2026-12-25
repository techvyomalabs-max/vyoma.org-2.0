import mongoose from 'mongoose';

// LLD Section 6: donationSchemes collection.
const donationSchemeSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    description: { type: String, required: true },
    note: { type: String, default: null },
    // Real WordPress-sourced scheme photo (Batch 7) — null until migrated.
    // `_id: false`: this is a plain value object, not a sub-document that
    // needs its own identity.
    image: { type: new mongoose.Schema({ url: String }, { _id: false }), default: null },
    amountOptions: { type: [Number], default: [1000, 2500, 5000, 10000] },
    paymentMode: { type: String, default: 'razorpay' },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    // Phase D: admin-controlled public ordering. Seeded to match the exact
    // pre-existing array order in seedData/donate.js (see runSeed.js) so the
    // migration changes nothing visible until an admin actually reorders.
    displayOrder: { type: Number, default: 0 },
    // DanaMojo product IDs shown on /donate/online?scheme=<slug>, set by an
    // admin on the Donation Schemes page. Not set (or empty) means the site
    // uses its built-in list for the scheme (Frontend danamojoProducts.mjs,
    // copied from the original vyoma.org pages).
    danamojoProductIds: { type: [Number], default: undefined },
    // Approval evidence (APR-001) and fence epoch (RCV-005) for Finance
    // scheme changes applied through the approval workflow
    // (approvals/approvalTargets.js). Written only by that workflow's raw
    // conditional updates; never selected by model queries, so no admin,
    // Finance or public response ever includes them.
    recentOperationIds: { type: [String], default: undefined, select: false },
    fenceEpoch: { type: Number, select: false },
  },
  { timestamps: true }
);

export const DonationSchemeModel = mongoose.model('DonationScheme', donationSchemeSchema);
