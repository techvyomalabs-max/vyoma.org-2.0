import { ApiError } from '../../utils/apiResponse.js';
import { EMPLOYMENT_TYPES, EMPLOYMENT_STATUSES, EMPLOYEE_CODE_PATTERN, FIELD_LIMITS } from './employeeRecord.model.js';

// Field-level validation for employee record create/update requests.
//
// - The body must be a plain JSON object; every key must be on the
//   allow-list for the operation. Unknown keys (including server-managed
//   fields such as revision history, createdBy or _id, and any sensitive
//   field that is not part of the approved record) are refused, never
//   silently dropped.
// - Strings must be strings (no numbers, arrays or objects, so no MongoDB
//   operator can reach a query), are NFC-normalised and trimmed, and may not
//   contain control or bidirectional/zero-width formatting characters.
// - Error messages name the field and the rule, never echo the value.

const CREATE_FIELDS = Object.freeze([
  'employeeCode', 'fullName', 'workEmail', 'department', 'designation', 'employmentType', 'status', 'dateOfJoining', 'dateOfExit',
]);
// employeeCode is the record's stable identifier and cannot be changed by
// an update; `revision` is required on every update.
const UPDATE_FIELDS = Object.freeze(['revision', ...CREATE_FIELDS.filter((f) => f !== 'employeeCode')]);

export const EMPLOYEE_RECORD_FIELDS = CREATE_FIELDS;

// eslint-disable-next-line no-control-regex
const UNSAFE_TEXT = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MIN_YEAR = 1950;
const MAX_YEAR = 2100;

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;

function text(value, field, { required, max }, errors) {
  if (value === null || value === '') {
    if (required) errors[field] = `${field} is required.`;
    return null;
  }
  if (typeof value !== 'string') {
    errors[field] = `${field} must be a string.`;
    return undefined;
  }
  const cleaned = value.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    if (required) errors[field] = `${field} is required.`;
    return null;
  }
  if (UNSAFE_TEXT.test(value)) {
    errors[field] = `${field} contains unsupported characters.`;
    return undefined;
  }
  if (cleaned.length > max) {
    errors[field] = `${field} must be at most ${max} characters.`;
    return undefined;
  }
  return cleaned;
}

function dateValue(value, field, errors) {
  if (value === null || value === '') return null;
  if (typeof value !== 'string') {
    errors[field] = `${field} must be a date in YYYY-MM-DD format.`;
    return undefined;
  }
  const match = DATE_RE.exec(value);
  if (!match) {
    errors[field] = `${field} must be a date in YYYY-MM-DD format.`;
    return undefined;
  }
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    errors[field] = `${field} is not a valid calendar date.`;
    return undefined;
  }
  if (year < MIN_YEAR || year > MAX_YEAR) {
    errors[field] = `${field} must be between ${MIN_YEAR} and ${MAX_YEAR}.`;
    return undefined;
  }
  return date;
}

function enumValue(value, field, allowed, { nullable }, errors) {
  if (value === null && nullable) return null;
  if (typeof value !== 'string' || !allowed.includes(value)) {
    errors[field] = `${field} must be one of: ${allowed.join(', ')}.`;
    return undefined;
  }
  return value;
}

// Returns { values } (only the fields supplied, normalised) or throws a 422
// ApiError carrying per-field errors.
export function validateEmployeeInput(body, mode) {
  if (mode !== 'create' && mode !== 'update') throw new Error(`Unknown validation mode "${mode}".`);
  if (!isPlainObject(body)) throw new ApiError(422, 'VALIDATION_ERROR', 'The request body must be a JSON object.');

  const allowed = mode === 'create' ? CREATE_FIELDS : UPDATE_FIELDS;
  const errors = {};
  for (const key of Object.keys(body)) {
    if (!allowed.includes(key)) errors[key] = 'Unknown or read-only field.';
  }

  const values = {};
  const has = (field) => Object.prototype.hasOwnProperty.call(body, field);
  const assign = (field, value) => { if (value !== undefined) values[field] = value; };

  if (mode === 'create') {
    const code = body.employeeCode;
    if (typeof code !== 'string' || !EMPLOYEE_CODE_PATTERN.test(code.trim().toUpperCase())) {
      errors.employeeCode = 'employeeCode is required: 2-32 characters, letters, digits and hyphens, starting with a letter or digit.';
    } else {
      values.employeeCode = code.trim().toUpperCase();
    }
    if (!has('fullName')) errors.fullName = 'fullName is required.';
  } else {
    if (!Number.isInteger(body.revision) || body.revision < 1) errors.revision = 'revision is required: the revision of the record you edited.';
    if (!Object.keys(body).some((key) => key !== 'revision')) errors._ = 'At least one field to change is required.';
  }

  if (has('fullName')) assign('fullName', text(body.fullName, 'fullName', { required: true, max: FIELD_LIMITS.fullName }, errors));
  if (has('workEmail')) {
    const email = text(body.workEmail, 'workEmail', { required: false, max: FIELD_LIMITS.workEmail }, errors);
    if (email && !EMAIL_RE.test(email)) errors.workEmail = 'workEmail must be a valid email address.';
    else assign('workEmail', email == null ? email : email.toLowerCase());
  }
  if (has('department')) assign('department', text(body.department, 'department', { required: false, max: FIELD_LIMITS.department }, errors));
  if (has('designation')) assign('designation', text(body.designation, 'designation', { required: false, max: FIELD_LIMITS.designation }, errors));
  if (has('employmentType')) assign('employmentType', enumValue(body.employmentType, 'employmentType', EMPLOYMENT_TYPES, { nullable: true }, errors));
  if (has('status')) assign('status', enumValue(body.status, 'status', EMPLOYMENT_STATUSES, { nullable: false }, errors));
  if (has('dateOfJoining')) assign('dateOfJoining', dateValue(body.dateOfJoining, 'dateOfJoining', errors));
  if (has('dateOfExit')) assign('dateOfExit', dateValue(body.dateOfExit, 'dateOfExit', errors));

  if (Object.keys(errors).length) throw new ApiError(422, 'VALIDATION_ERROR', 'Some fields are invalid.', errors);
  return { values, revision: mode === 'update' ? body.revision : undefined };
}

// Cross-field rule checked on the record as it would be saved (for updates,
// the stored record merged with the change).
export function assertConsistentDates({ dateOfJoining, dateOfExit }) {
  if (dateOfJoining && dateOfExit && dateOfExit < dateOfJoining) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Some fields are invalid.', { dateOfExit: 'dateOfExit cannot be before dateOfJoining.' });
  }
}
