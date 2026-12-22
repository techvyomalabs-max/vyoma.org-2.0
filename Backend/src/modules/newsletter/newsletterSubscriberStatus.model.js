import mongoose from 'mongoose';

// Administrator-recorded subscription state for a newsletter subscriber,
// keyed by the normalised email address (trimmed, lower-cased).
//
// The subscriber list itself is derived on read from the original
// newsletter sign-up submissions (FormSubmission, formKey 'newsletter'),
// which are never modified or deleted. A document exists here only once an
// administrator has changed a subscriber's status; a subscriber without one
// is active. Opt-outs are therefore durable regardless of how many new
// sign-ups arrive for the same address.
//
// `events` is append-only: every opt-out and reactivation is pushed and
// nothing is ever removed, so the full opt-out record (who, when, reason,
// source) survives later reactivations.

export const SUBSCRIBER_STATUSES = Object.freeze(['active', 'unsubscribed']);
export const OPT_OUT_SOURCES = Object.freeze(['subscriber-request', 'complaint', 'administrative']);

const actorSchema = new mongoose.Schema(
  { id: { type: String, default: null }, email: { type: String, default: null } },
  { _id: false }
);

const eventSchema = new mongoose.Schema(
  {
    action: { type: String, enum: ['opted_out', 'reactivated'], required: true },
    at: { type: Date, required: true },
    by: { type: actorSchema, required: true },
    reason: { type: String, required: true },
    source: { type: String, enum: [...OPT_OUT_SOURCES, null], default: null },
  },
  { _id: false }
);

const newsletterSubscriberStatusSchema = new mongoose.Schema(
  {
    emailKey: { type: String, required: true, unique: true },
    status: { type: String, enum: SUBSCRIBER_STATUSES, required: true },
    // The most recent opt-out (kept after a reactivation; every earlier one
    // is in `events`).
    optOut: {
      at: { type: Date, default: null },
      by: { type: actorSchema, default: null },
      reason: { type: String, default: null },
      source: { type: String, enum: [...OPT_OUT_SOURCES, null], default: null },
    },
    reactivated: {
      at: { type: Date, default: null },
      by: { type: actorSchema, default: null },
      reason: { type: String, default: null },
    },
    events: { type: [eventSchema], default: [] },
  },
  { timestamps: true }
);

export const NewsletterSubscriberStatusModel = mongoose.model('NewsletterSubscriberStatus', newsletterSubscriberStatusSchema);
