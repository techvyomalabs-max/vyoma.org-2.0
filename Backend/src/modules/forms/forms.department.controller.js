import mongoose from 'mongoose';
import { FormSubmissionModel } from './formSubmission.model.js';
import { sendSuccess, ApiError } from '../../utils/apiResponse.js';
import { recordAudit } from '../audit/audit.service.js';
import {
  buildSubmissionListQuery,
  summarizeRolesForFilter,
  exportSubmissionsCsvWithFilter,
  serveResumeForSubmission,
  sendReplyToSubmissionDoc,
} from './forms.admin.controller.js';
import { departmentOf, buildFormScopeFilter, constrainFormFilter, classifySubmissionUpdate } from '../auth/departmentScopes.js';
import { parseSearchTerm, buildSearchClause } from '../../utils/searchQuery.js';

// Department-scoped form submission access.
//
// Core administrators never reach this file: the route-level dispatcher
// sends them to the existing handlers in forms.admin.controller.js
// (unchanged apart from extracting buildSubmissionListQuery). Department
// roles never reach the existing handlers.
//
// The department scope (departmentScopes.js FORM_SCOPES) is applied inside
// every database query -- list, count, detail and update -- as an
// independent $and term, so it is enforced before pagination and counting
// and no caller-supplied filter can widen it. Out-of-scope or malformed
// record ids return the same 404 as a missing record.
//
// Search: `q` matches (escaped, case-insensitive) only FORM_SEARCH_FIELDS,
// inside the department scope, before counting and pagination. There is no
// bulk operation or attachment; scoped CSV exports live in
// modules/exports/departmentExports.js and use the same scope builder.

// Fields a department search may match -- never the message body, notes,
// consent or source data.
export const FORM_SEARCH_FIELDS = Object.freeze(['values.name', 'values.email', 'values.mobile', 'values.subject', 'values.organization']);

const DEPARTMENT_PERMISSION = Object.freeze({ read: 'read', update: 'update' });
const CORE_PERMISSION = Object.freeze({ read: 'forms:read', update: 'forms:write' });

const DEPARTMENT_FORM_PERMISSIONS = Object.freeze(
  ['finance', 'marketing', 'hr'].flatMap((department) => [`forms:${department}:read`, `forms:${department}:update`])
);
export const FORMS_READ_PERMISSIONS = Object.freeze(['forms:read', ...DEPARTMENT_FORM_PERMISSIONS.filter((p) => p.endsWith(':read'))]);
export const FORMS_UPDATE_PERMISSIONS = Object.freeze(['forms:write', ...DEPARTMENT_FORM_PERMISSIONS.filter((p) => p.endsWith(':update'))]);

// Query parameters the existing list endpoint understands. A department
// request carrying anything else (for example a search term or an operator
// key) is refused rather than silently ignored.
const LIST_QUERY_PARAMS = Object.freeze(['page', 'limit', 'formKey', 'category', 'status', 'dateFrom', 'dateTo', 'dateToExclusive', 'q', 'role', 'experience', 'hasResume']);

const NOT_FOUND = () => new ApiError(404, 'SUBMISSION_NOT_FOUND', 'Submission not found.');
const VALID_STATUSES = ['new', 'handled'];

export function formsAccessFor(user, mode) {
  const permissions = Array.isArray(user?.permissions) ? user.permissions : [];
  const department = departmentOf(user?.roleKey);
  if (department) {
    return permissions.includes(`forms:${department}:${DEPARTMENT_PERMISSION[mode]}`)
      ? { kind: 'department', roleKey: user.roleKey, department }
      : { kind: 'denied' };
  }
  if (permissions.includes('*') || permissions.includes(CORE_PERMISSION[mode])) return { kind: 'core' };
  return { kind: 'denied' };
}

export function dispatchForms(mode, coreHandler, departmentHandler) {
  return (req, res, next) => {
    const access = formsAccessFor(req.user, mode);
    if (access.kind === 'core') return coreHandler(req, res, next);
    if (access.kind === 'department') {
      req.formsAccess = access;
      return departmentHandler(req, res, next);
    }
    return next(new ApiError(403, 'FORBIDDEN', 'Your role does not have this permission.'));
  };
}

function scopedIdFilter(roleKey, id) {
  if (typeof id !== 'string' || !mongoose.Types.ObjectId.isValid(id) || String(new mongoose.Types.ObjectId(id)) !== id.toLowerCase()) {
    return null;
  }
  return { $and: [{ _id: new mongoose.Types.ObjectId(id) }, buildFormScopeFilter(roleKey)] };
}

function actorOf(req) {
  return { _id: req.user.id, email: req.user.email };
}

// GET /api/v1/admin/forms
export async function listSubmissionsForDepartment(req, res, next) {
  try {
    const unexpected = Object.keys(req.query || {}).filter((key) => !LIST_QUERY_PARAMS.includes(key));
    if (unexpected.length) {
      throw new ApiError(422, 'VALIDATION_ERROR', `Unsupported query parameters: ${unexpected.sort().join(', ')}.`, { unexpectedParameters: unexpected.sort() });
    }
    const search = buildSearchClause(parseSearchTerm(req.query.q), FORM_SEARCH_FIELDS);
    const { q: _q, ...listQuery } = req.query;
    const { page, limit, filter } = buildSubmissionListQuery(listQuery);
    const scoped = constrainFormFilter(req.formsAccess.roleKey, search ? { $and: [filter, search] } : filter);
    const [items, total] = await Promise.all([
      FormSubmissionModel.find(scoped).sort({ submittedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      FormSubmissionModel.countDocuments(scoped),
    ]);
    return sendSuccess(res, items, { meta: { page, limit, total } });
  } catch (err) {
    next(err);
  }
}

// GET /api/v1/admin/forms/:id
export async function getSubmissionForDepartment(req, res, next) {
  try {
    const filter = scopedIdFilter(req.formsAccess.roleKey, req.params.id);
    if (!filter) throw NOT_FOUND();
    const doc = await FormSubmissionModel.findOne(filter).lean();
    if (!doc) throw NOT_FOUND();
    return sendSuccess(res, doc);
  } catch (err) {
    next(err);
  }
}

export async function getRolesSummaryForDepartment(req, res, next) {
  try {
    const unexpected = Object.keys(req.query || {}).filter((key) => !LIST_QUERY_PARAMS.includes(key));
    if (unexpected.length) {
      throw new ApiError(422, 'VALIDATION_ERROR', `Unsupported query parameters: ${unexpected.sort().join(', ')}.`, { unexpectedParameters: unexpected.sort() });
    }
    const search = buildSearchClause(parseSearchTerm(req.query.q), FORM_SEARCH_FIELDS);
    const { q: _q, ...listQuery } = req.query;
    const { filter } = buildSubmissionListQuery(listQuery);
    const scoped = constrainFormFilter(req.formsAccess.roleKey, search ? { $and: [filter, search] } : filter);
    const summary = await summarizeRolesForFilter(scoped);
    return sendSuccess(res, summary);
  } catch (err) {
    next(err);
  }
}

export async function exportSubmissionsCsvForDepartment(req, res, next) {
  try {
    const unexpected = Object.keys(req.query || {}).filter((key) => !LIST_QUERY_PARAMS.includes(key));
    if (unexpected.length) {
      throw new ApiError(422, 'VALIDATION_ERROR', `Unsupported query parameters: ${unexpected.sort().join(', ')}.`, { unexpectedParameters: unexpected.sort() });
    }
    const search = buildSearchClause(parseSearchTerm(req.query.q), FORM_SEARCH_FIELDS);
    const { q: _q, ...listQuery } = req.query;
    const { filter } = buildSubmissionListQuery(listQuery);
    const scoped = constrainFormFilter(req.formsAccess.roleKey, search ? { $and: [filter, search] } : filter);
    return await exportSubmissionsCsvWithFilter(req, res, scoped);
  } catch (err) {
    next(err);
  }
}

export async function getSubmissionResumeForDepartment(req, res, next) {
  try {
    const filter = scopedIdFilter(req.formsAccess.roleKey, req.params.id);
    if (!filter) throw NOT_FOUND();
    const doc = await FormSubmissionModel.findOne(filter).lean();
    if (!doc) throw NOT_FOUND();
    return await serveResumeForSubmission(req, res, doc);
  } catch (err) {
    next(err);
  }
}

export async function replyToSubmissionForDepartment(req, res, next) {
  try {
    const { roleKey, department } = req.formsAccess;
    const filter = scopedIdFilter(roleKey, req.params.id);
    if (!filter) throw NOT_FOUND();
    const doc = await FormSubmissionModel.findOne(filter);
    if (!doc) throw NOT_FOUND();
    const outcome = await sendReplyToSubmissionDoc(req, doc, department);
    return sendSuccess(res, outcome);
  } catch (err) {
    next(err);
  }
}

// PATCH /api/v1/admin/forms/:id -- body { status?, note? } only.
export async function updateSubmissionForDepartment(req, res, next) {
  try {
    const { roleKey, department } = req.formsAccess;
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const { allowed, forbidden } = classifySubmissionUpdate(body);
    if (forbidden.length) {
      throw new ApiError(403, 'FIELD_FORBIDDEN', 'Only status and note can be changed.', { forbiddenFields: forbidden });
    }
    const { status, note } = body;
    if (status !== undefined && !VALID_STATUSES.includes(status)) {
      throw new ApiError(422, 'VALIDATION_ERROR', `status must be one of: ${VALID_STATUSES.join(', ')}.`, { status: 'Invalid status.' });
    }
    if (note !== undefined && (typeof note !== 'string' || !note.trim())) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'note must be a non-empty string.', { note: 'Invalid note.' });
    }
    if (!allowed.length) throw new ApiError(422, 'VALIDATION_ERROR', 'Provide status and/or note.');

    const filter = scopedIdFilter(roleKey, req.params.id);
    if (!filter) throw NOT_FOUND();
    const doc = await FormSubmissionModel.findOne(filter);
    if (!doc) throw NOT_FOUND();

    // Same semantics as the existing update: status sets handledBy; a note
    // is appended with actor and timestamp. The fields that determine scope
    // (formKey, values) are never writable here.
    if (status !== undefined) {
      doc.status = status;
      doc.handledBy = req.user.email;
    }
    if (note !== undefined) {
      const line = `[${new Date().toISOString()} — ${req.user.email}] ${note.trim()}`;
      doc.notes = doc.notes ? `${doc.notes}\n${line}` : line;
    }
    await doc.save();

    if (status !== undefined) {
      await recordAudit({ actor: actorOf(req), action: 'forms.status_changed', targetType: 'FormSubmission', targetId: doc._id, details: { status, department }, req });
    }
    if (note !== undefined) {
      await recordAudit({ actor: actorOf(req), action: 'forms.note_added', targetType: 'FormSubmission', targetId: doc._id, details: { department }, req });
    }
    return sendSuccess(res, doc);
  } catch (err) {
    next(err);
  }
}
