import mongoose from 'mongoose';

// One document per normalised (trimmed, lower-cased) newsletter email,
// created the first time that address subscribes. Its only purpose is to
// make the subscriber welcome email a one-time event per address, even when
// two sign-ups for the same address arrive at the same moment: the email is
// the document's _id, and MongoDB's built-in unique _id index guarantees
// only one insert can succeed. No extra index is built.
//
// The sign-ups themselves are still recorded as FormSubmission documents
// every time (the Marketing subscriber list groups them by address on read,
// and a sign-up after an opt-out must stay visible for review).
const newsletterWelcomeKeySchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

export const NewsletterWelcomeKeyModel = mongoose.model('NewsletterWelcomeKey', newsletterWelcomeKeySchema);
