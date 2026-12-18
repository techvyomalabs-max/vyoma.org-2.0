import mongoose from 'mongoose';

// Scheduled analytics reports. Delivery is OFF by default twice over: new
// schedules are created disabled, and nothing runs unless the server sets
// ANALYTICS_SCHEDULED_REPORTS=enabled. Recipients are administrator accounts
// (never free-text addresses), re-checked for analytics access at every run.
// No report content is stored here or in the run records.

const scheduleSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    module: { type: String, required: true },
    range: { type: String, required: true },
    compare: { type: String, required: true },
    filters: { type: mongoose.Schema.Types.Mixed, default: {} },
    format: { type: String, enum: ['pdf', 'csv', 'xlsx'], required: true },
    frequency: { type: String, enum: ['daily', 'weekly', 'monthly'], required: true },
    dayOfWeek: { type: Number, min: 0, max: 6, default: null },
    dayOfMonth: { type: Number, min: 1, max: 28, default: null },
    timeOfDay: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    timeZone: { type: String, required: true },
    recipients: { type: [mongoose.Schema.Types.ObjectId], ref: 'User', default: [] },
    enabled: { type: Boolean, default: false },
    // 'marketing' schedules are managed by Marketing and Super Admin; 'core'
    // schedules (created by Super Admin) by Super Admin only.
    department: { type: String, enum: ['marketing', 'core'], required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    createdByEmail: { type: String, default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedByEmail: { type: String, default: null },
    version: { type: Number, default: 1 },
    nextRunAt: { type: Date, default: null },
    lastRun: {
      status: { type: String, enum: ['succeeded', 'failed', 'skipped', null], default: null },
      occurrence: { type: Date, default: null },
      finishedAt: { type: Date, default: null },
      errorCode: { type: String, default: null },
    },
    consecutiveFailures: { type: Number, default: 0 },
    lease: {
      owner: { type: String, default: null },
      expiresAt: { type: Date, default: null },
    },
  },
  { timestamps: true }
);
scheduleSchema.index({ enabled: 1, nextRunAt: 1 });
scheduleSchema.index({ department: 1, createdAt: -1 });

export const AnalyticsReportScheduleModel = mongoose.model('AnalyticsReportSchedule', scheduleSchema);

// One record per scheduled occurrence; the unique index is the duplicate
// delivery guard across retries, restarts and multiple server instances.
const runSchema = new mongoose.Schema(
  {
    scheduleId: { type: mongoose.Schema.Types.ObjectId, required: true },
    occurrence: { type: Date, required: true },
    status: { type: String, enum: ['running', 'succeeded', 'failed'], required: true },
    leaseOwner: { type: String, required: true },
    startedAt: { type: Date, required: true },
    finishedAt: { type: Date, default: null },
    errorCode: { type: String, default: null },
    format: { type: String, default: null },
    recipientCount: { type: Number, default: 0 },
    bytes: { type: Number, default: 0 },
  },
  { timestamps: false }
);
runSchema.index({ scheduleId: 1, occurrence: 1 }, { unique: true });
runSchema.index({ scheduleId: 1, startedAt: -1 });

export const AnalyticsReportRunModel = mongoose.model('AnalyticsReportRun', runSchema);
