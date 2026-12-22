import crypto from 'node:crypto';
import multer from 'multer';
import mongoose from 'mongoose';
import { EmployeeRecordModel, EMPLOYMENT_STATUSES } from './employeeRecord.model.js';
import { HrDocumentModel, HR_DOCUMENT_MIME_TYPES } from './hrDocument.model.js';
import { validateEmployeeInput, assertConsistentDates } from './hrRecords.validation.js';
import { hrDocumentStorage, isHrDocumentStorageConfigured, newHrDocumentStorageKey, storageNotConfiguredError } from './hrDocumentStorage.js';
import { sanitizeUploadFilename } from '../media/mediaFilename.js';
import { matchesDeclaredFileType } from '../media/fileSignature.js';
import { recordAudit } from '../audit/audit.service.js';
import { sendSuccess, ApiError } from '../../utils/apiResponse.js';
import { parseSearchTerm, buildSearchClause } from '../../utils/searchQuery.js';

// Employee records and private HR documents (admin API).
//
// Access is decided by hrRecords.access.js before any handler here runs.
// Every response is built from an explicit field allow-list. Audit entries
// record who did what to which record id and which field NAMES changed --
// never field values, search terms, document filenames or contents.

export const MAX_HR_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10MB
export const RECORD_SEARCH_FIELDS = Object.freeze(['employeeCode', 'fullName', 'department', 'designation']);
const LIST_QUERY_PARAMS = Object.freeze(['page', 'limit', 'q', 'status']);
const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;

const recordNotFound = () => new ApiError(404, 'EMPLOYEE_RECORD_NOT_FOUND', 'No matching employee record found.');
const documentNotFound = () => new ApiError(404, 'HR_DOCUMENT_NOT_FOUND', 'No matching document found.');
const actorOf = (req) => ({ _id: req.user.id, email: req.user.email });
const toDate = (value) => (value ? new Date(value).toISOString().slice(0, 10) : null);
const validId = (value) => typeof value === 'string' && mongoose.isValidObjectId(value) && String(new mongoose.Types.ObjectId(value)) === value.toLowerCase();

function recordSummary(r) {
  return {
    id: String(r._id),
    employeeCode: r.employeeCode,
    fullName: r.fullName,
    department: r.department ?? null,
    designation: r.designation ?? null,
    employmentType: r.employmentType ?? null,
    status: r.status,
  };
}

function recordDetail(r) {
  return {
    ...recordSummary(r),
    workEmail: r.workEmail ?? null,
    dateOfJoining: toDate(r.dateOfJoining),
    dateOfExit: toDate(r.dateOfExit),
    revision: r.revision,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

function documentView(d) {
  return {
    id: String(d._id),
    filename: d.filename,
    mimeType: d.mimeType,
    size: d.size,
    uploadedByEmail: d.uploadedByEmail ?? null,
    createdAt: d.createdAt,
  };
}

function positiveInt(value, field, fallback, max) {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^\d{1,6}$/.test(value) || Number(value) < 1) {
    throw new ApiError(422, 'VALIDATION_ERROR', `${field} must be a positive whole number.`);
  }
  return max ? Math.min(Number(value), max) : Number(value);
}

async function loadRecord(id, projection) {
  if (!validId(id)) throw recordNotFound();
  const record = await EmployeeRecordModel.findById(id, projection).lean();
  if (!record) throw recordNotFound();
  return record;
}

// GET /api/v1/admin/hr-records
export async function listEmployeeRecords(req, res, next) {
  try {
    const unknown = Object.keys(req.query).filter((key) => !LIST_QUERY_PARAMS.includes(key));
    if (unknown.length) throw new ApiError(422, 'VALIDATION_ERROR', `Unsupported query parameter(s): ${unknown.join(', ')}.`);
    const page = positiveInt(req.query.page, 'page', 1);
    const limit = positiveInt(req.query.limit, 'limit', DEFAULT_LIMIT, MAX_LIMIT);
    const term = parseSearchTerm(req.query.q);
    const filter = {};
    if (req.query.status !== undefined) {
      if (typeof req.query.status !== 'string' || !EMPLOYMENT_STATUSES.includes(req.query.status)) {
        throw new ApiError(422, 'VALIDATION_ERROR', `status must be one of: ${EMPLOYMENT_STATUSES.join(', ')}.`);
      }
      filter.status = req.query.status;
    }
    const search = buildSearchClause(term, RECORD_SEARCH_FIELDS);
    const query = search ? { $and: [filter, search] } : filter;
    const [rows, total] = await Promise.all([
      EmployeeRecordModel.find(query).sort({ fullName: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      EmployeeRecordModel.countDocuments(query),
    ]);
    await recordAudit({
      actor: actorOf(req),
      action: 'hr_records.listed',
      targetType: 'EmployeeRecord',
      details: { page, limit, resultCount: rows.length, searched: Boolean(term), statusFilter: filter.status ?? null },
      req,
    });
    return sendSuccess(res, rows.map(recordSummary), { meta: { page, limit, total, totalPages: Math.ceil(total / limit) } });
  } catch (err) {
    return next(err);
  }
}

// GET /api/v1/admin/hr-records/:id
export async function getEmployeeRecord(req, res, next) {
  try {
    const record = await loadRecord(req.params.id);
    await recordAudit({ actor: actorOf(req), action: 'hr_records.viewed', targetType: 'EmployeeRecord', targetId: record._id, req });
    return sendSuccess(res, recordDetail(record));
  } catch (err) {
    return next(err);
  }
}

// POST /api/v1/admin/hr-records
export async function createEmployeeRecord(req, res, next) {
  try {
    const { values } = validateEmployeeInput(req.body, 'create');
    assertConsistentDates(values);
    if (await EmployeeRecordModel.exists({ employeeCode: values.employeeCode })) {
      throw new ApiError(409, 'EMPLOYEE_CODE_EXISTS', 'An employee record with this employee code already exists.');
    }
    let created;
    try {
      created = await EmployeeRecordModel.create({ ...values, revision: 1, createdBy: req.user.id, updatedBy: req.user.id });
    } catch (err) {
      if (err?.code === 11000) throw new ApiError(409, 'EMPLOYEE_CODE_EXISTS', 'An employee record with this employee code already exists.');
      throw err;
    }
    await recordAudit({
      actor: actorOf(req),
      action: 'hr_records.created',
      targetType: 'EmployeeRecord',
      targetId: created._id,
      details: { fields: Object.keys(values).sort() },
      req,
    });
    return sendSuccess(res, recordDetail(created.toObject()), { status: 201 });
  } catch (err) {
    return next(err);
  }
}

// PATCH /api/v1/admin/hr-records/:id
export async function updateEmployeeRecord(req, res, next) {
  try {
    if (!validId(req.params.id)) throw recordNotFound();
    const { values, revision } = validateEmployeeInput(req.body, 'update');
    const existing = await loadRecord(req.params.id);
    if (existing.revision !== revision) {
      throw new ApiError(409, 'EMPLOYEE_RECORD_CONFLICT', 'This record was changed by someone else after you opened it. Reload it and apply your changes again.');
    }
    assertConsistentDates({ ...existing, ...values });
    const changedFields = Object.keys(values).filter((field) => {
      const before = existing[field] instanceof Date ? existing[field].getTime() : existing[field] ?? null;
      const after = values[field] instanceof Date ? values[field].getTime() : values[field];
      return before !== after;
    }).sort();
    if (!changedFields.length) return sendSuccess(res, recordDetail(existing));

    const set = Object.fromEntries(changedFields.map((field) => [field, values[field]]));
    // Revision-guarded: the update only applies if nobody saved in between.
    const updated = await EmployeeRecordModel.findOneAndUpdate(
      { _id: existing._id, revision },
      { $set: { ...set, updatedBy: req.user.id }, $inc: { revision: 1 } },
      { new: true, runValidators: true }
    ).lean();
    if (!updated) {
      throw new ApiError(409, 'EMPLOYEE_RECORD_CONFLICT', 'This record was changed by someone else after you opened it. Reload it and apply your changes again.');
    }
    await recordAudit({
      actor: actorOf(req),
      action: 'hr_records.updated',
      targetType: 'EmployeeRecord',
      targetId: updated._id,
      details: { changedFields, revision: updated.revision },
      req,
    });
    return sendSuccess(res, recordDetail(updated));
  } catch (err) {
    return next(err);
  }
}

// --- Private documents -------------------------------------------------------

// Fails closed before the multipart body is parsed: with no private storage
// configured, no file is ever buffered.
export function requireHrDocumentStorage(req, res, next) {
  if (!isHrDocumentStorageConfigured()) return next(storageNotConfiguredError());
  return next();
}

const rawUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_HR_DOCUMENT_BYTES, files: 1, fields: 0, parts: 1 },
}).single('file');

export function hrDocumentUploadMiddleware(req, res, next) {
  rawUpload(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      return next(new ApiError(413, 'FILE_TOO_LARGE', `File exceeds the ${MAX_HR_DOCUMENT_BYTES / (1024 * 1024)}MB limit.`));
    }
    if (err.code === 'LIMIT_FIELD_COUNT' || err.code === 'LIMIT_PART_COUNT' || err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
      return next(new ApiError(422, 'UPLOAD_ERROR', 'Send exactly one file in the "file" field and nothing else.'));
    }
    return next(new ApiError(422, 'UPLOAD_ERROR', 'The upload could not be read.'));
  });
}

// GET /api/v1/admin/hr-records/:id/documents
export async function listHrDocuments(req, res, next) {
  try {
    const record = await loadRecord(req.params.id, { _id: 1 });
    const docs = await HrDocumentModel.find({ employeeRecordId: record._id }, { storageKey: 0, sha256: 0 }).sort({ createdAt: -1, _id: -1 }).lean();
    await recordAudit({
      actor: actorOf(req),
      action: 'hr_documents.listed',
      targetType: 'EmployeeRecord',
      targetId: record._id,
      details: { resultCount: docs.length },
      req,
    });
    return sendSuccess(res, docs.map(documentView));
  } catch (err) {
    return next(err);
  }
}

// POST /api/v1/admin/hr-records/:id/documents (multipart, field "file")
export async function uploadHrDocument(req, res, next) {
  try {
    const record = await loadRecord(req.params.id, { _id: 1 });
    const file = req.file;
    if (!file) throw new ApiError(422, 'VALIDATION_ERROR', 'A file is required (multipart field "file").');
    if (!HR_DOCUMENT_MIME_TYPES.includes(file.mimetype)) {
      throw new ApiError(415, 'UNSUPPORTED_FILE_TYPE', `Only these file types are accepted: ${HR_DOCUMENT_MIME_TYPES.join(', ')}.`);
    }
    if (!file.buffer?.length) throw new ApiError(422, 'VALIDATION_ERROR', 'The file is empty.');
    if (!matchesDeclaredFileType(file.mimetype, file.buffer)) {
      throw new ApiError(415, 'FILE_CONTENT_MISMATCH', 'The file content does not match its declared type.');
    }
    const name = sanitizeUploadFilename(file.originalname, file.mimetype);
    if (!name.ok) throw new ApiError(422, 'INVALID_FILENAME', `The file name is not acceptable: ${name.reason}.`);

    const storageKey = newHrDocumentStorageKey();
    const sha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');
    await hrDocumentStorage.put({ key: storageKey, buffer: file.buffer, contentType: file.mimetype });
    let created;
    try {
      created = await HrDocumentModel.create({
        employeeRecordId: record._id,
        storageKey,
        filename: name.filename,
        mimeType: file.mimetype,
        size: file.buffer.length,
        sha256,
        uploadedBy: req.user.id,
        uploadedByEmail: req.user.email || null,
      });
    } catch (err) {
      // Never leave stored bytes without a metadata record.
      await hrDocumentStorage.delete(storageKey).catch(() => {});
      throw err;
    }
    await recordAudit({
      actor: actorOf(req),
      action: 'hr_documents.uploaded',
      targetType: 'HrDocument',
      targetId: created._id,
      details: { employeeRecordId: String(record._id), mimeType: file.mimetype, size: file.buffer.length },
      req,
    });
    return sendSuccess(res, documentView(created.toObject()), { status: 201 });
  } catch (err) {
    return next(err);
  }
}

// ASCII fallback plus RFC 5987 UTF-8 form; quotes, backslashes and control
// characters can never reach the header.
export function contentDispositionFor(filename) {
  const ascii = filename.normalize('NFKD').replace(/[^\x20-\x7e]/g, '').replace(/["\\%;]/g, '').trim() || 'document';
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

// GET /api/v1/admin/hr-records/:id/documents/:documentId/download
export async function downloadHrDocument(req, res, next) {
  try {
    const record = await loadRecord(req.params.id, { _id: 1 });
    if (!validId(req.params.documentId)) throw documentNotFound();
    const doc = await HrDocumentModel.findOne({ _id: req.params.documentId, employeeRecordId: record._id }).lean();
    if (!doc) throw documentNotFound();
    const bytes = await hrDocumentStorage.get(doc.storageKey);
    if (!bytes || crypto.createHash('sha256').update(bytes).digest('hex') !== doc.sha256) {
      throw new ApiError(500, 'HR_DOCUMENT_INTEGRITY', 'The stored document could not be verified.');
    }
    await recordAudit({
      actor: actorOf(req),
      action: 'hr_documents.downloaded',
      targetType: 'HrDocument',
      targetId: doc._id,
      details: { employeeRecordId: String(record._id) },
      req,
    });
    res.set({
      'Content-Type': doc.mimeType,
      'Content-Length': String(bytes.length),
      'Content-Disposition': contentDispositionFor(doc.filename),
      'Cache-Control': 'no-store, private',
      Pragma: 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Referrer-Policy': 'no-referrer',
    });
    return res.status(200).end(bytes);
  } catch (err) {
    return next(err);
  }
}
