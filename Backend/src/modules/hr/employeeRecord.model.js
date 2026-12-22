import mongoose from 'mongoose';

// Employee record: a deliberately minimal, explicitly allow-listed field
// set. Sensitive identifiers (government ID numbers, PAN/Aadhaar, bank
// details, salary, date of birth, home address, personal phone, health or
// family information) and free-text notes are NOT stored; adding any of
// them is a management decision, not a schema change to make ad hoc.
//
// `strict: 'throw'` makes Mongoose itself refuse any unknown field, as a
// second line of defence behind the controller's own allow-list.
//
// autoIndex/autoCreate are off: starting a server never creates this
// collection or its indexes on its own. Creating them is an explicit,
// reviewed deployment step once this feature is approved (the controller
// also checks for a duplicate employee code before inserting).

export const EMPLOYMENT_TYPES = Object.freeze(['full_time', 'part_time', 'contract', 'intern']);
export const EMPLOYMENT_STATUSES = Object.freeze(['active', 'on_leave', 'exited']);

export const EMPLOYEE_CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{1,31}$/;
export const FIELD_LIMITS = Object.freeze({
  fullName: 120,
  workEmail: 254,
  department: 80,
  designation: 120,
});

const employeeRecordSchema = new mongoose.Schema(
  {
    employeeCode: { type: String, required: true, unique: true, match: EMPLOYEE_CODE_PATTERN },
    fullName: { type: String, required: true, trim: true, minlength: 1, maxlength: FIELD_LIMITS.fullName },
    workEmail: { type: String, default: null, lowercase: true, trim: true, maxlength: FIELD_LIMITS.workEmail },
    department: { type: String, default: null, trim: true, maxlength: FIELD_LIMITS.department },
    designation: { type: String, default: null, trim: true, maxlength: FIELD_LIMITS.designation },
    employmentType: { type: String, enum: [...EMPLOYMENT_TYPES, null], default: null },
    status: { type: String, enum: EMPLOYMENT_STATUSES, default: 'active' },
    dateOfJoining: { type: Date, default: null },
    dateOfExit: { type: Date, default: null },
    // Optimistic concurrency: every update must name the revision it was
    // based on, so two HR administrators can never silently overwrite each
    // other's changes.
    revision: { type: Number, default: 1, min: 1 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, strict: 'throw', autoIndex: false, autoCreate: false }
);

employeeRecordSchema.index({ fullName: 1, _id: 1 });

export const EmployeeRecordModel = mongoose.model('EmployeeRecord', employeeRecordSchema);
