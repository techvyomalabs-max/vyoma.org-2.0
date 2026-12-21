import { Router } from 'express';
import {
  listContentTypes,
  getAdminContent,
  upsertDraftContent,
  previewContent,
  publishContent,
  unpublishContent,
  listRevisions,
  restoreRevision,
} from './content.admin.controller.js';
import { requirePermission, requireAnyPermission } from '../../middleware/requireRole.js';
import {
  CMS_READ_PERMISSIONS,
  CMS_DRAFT_PERMISSIONS,
  CMS_PUBLISH_PERMISSIONS,
  dispatchCms,
  listContentTypesForDepartment,
  listContentCoverageForDepartment,
  contentCoverageNotApplicable,
  getContentForDepartment,
  saveDraftSectionsForDepartment,
  previewContentForDepartment,
  publishSectionsForDepartment,
  listRevisionsForDepartment,
} from './content.department.controller.js';

// Mounted under /api/v1/admin, which already applies requireAuth. `type`
// travels as a query param / body field (not a URL path segment) throughout
// this router, deliberately — content types contain slashes (e.g.
// "pages/home") and mixing a slash-containing value into an Express 4
// wildcard path alongside fixed suffixes like /publish is fragile; a query
// param sidesteps that entirely.
export const contentAdminRouter = Router();

//
// Department section-level access: each route below that department
// administrators may use accepts either the existing content permission
// (core administrators -> the existing handler, unchanged) or a department
// cms permission (-> the section-scoped handler in
// content.department.controller.js). dispatchCms() makes the final choice
// from the caller's role and permissions. Unpublish and whole-document
// revision restore are unchanged and remain content:write only.
contentAdminRouter.get('/types', requireAnyPermission(...CMS_READ_PERMISSIONS), dispatchCms('read', listContentTypes, listContentTypesForDepartment));
// Additive, read-only: configured department ownership vs existing pages.
contentAdminRouter.get('/types/coverage', requireAnyPermission(...CMS_READ_PERMISSIONS), dispatchCms('read', contentCoverageNotApplicable, listContentCoverageForDepartment));
contentAdminRouter.get('/', requireAnyPermission(...CMS_READ_PERMISSIONS), dispatchCms('read', getAdminContent, getContentForDepartment));
contentAdminRouter.put('/', requireAnyPermission(...CMS_DRAFT_PERMISSIONS), dispatchCms('write', upsertDraftContent, saveDraftSectionsForDepartment));
contentAdminRouter.get('/preview', requireAnyPermission(...CMS_READ_PERMISSIONS), dispatchCms('read', previewContent, previewContentForDepartment));
contentAdminRouter.post('/publish', requireAnyPermission(...CMS_PUBLISH_PERMISSIONS), dispatchCms('publish', publishContent, publishSectionsForDepartment));
contentAdminRouter.post('/unpublish', requirePermission('content:write'), unpublishContent);
contentAdminRouter.get('/revisions', requireAnyPermission(...CMS_READ_PERMISSIONS), dispatchCms('read', listRevisions, listRevisionsForDepartment));
contentAdminRouter.post('/revisions/restore', requirePermission('content:write'), restoreRevision);
