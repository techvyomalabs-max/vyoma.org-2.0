import { Router } from 'express';
import { makeRateLimiter } from '../../middleware/rateLimit.js';
import { makeConcurrencyLimiter } from '../../middleware/concurrencyLimit.js';
import { requireHrRecordAccess, HR_RECORD_PERMISSIONS as P } from './hrRecords.access.js';
import { requireHrRecordsActivated } from './hrRecordsActivation.js';
import {
  listEmployeeRecords,
  getEmployeeRecord,
  createEmployeeRecord,
  updateEmployeeRecord,
  listHrDocuments,
  uploadHrDocument,
  downloadHrDocument,
  requireHrDocumentStorage,
  hrDocumentUploadMiddleware,
} from './hrRecords.controller.js';

// Mounted under /api/v1/admin (requireAuth already applied there).
//
// Every response from this router is marked no-store, private: employee
// data, document metadata and error responses must never be kept by a
// browser or shared cache.
//
// The activation gate (hrRecordsActivation.js) runs next, before anything
// else: while the module is disabled -- for every role, the Super Admin
// included -- every route returns 403 HR_RECORDS_NOT_ACTIVATED with no
// validation, body parsing, rate limiting, database access or audit write.
//
// Once activated, the order on every route is: access check first (a
// refused caller never consumes a quota slot or has a body parsed), then
// -- for documents -- the private-storage check (fails closed with 503
// before any file is buffered), then rate/concurrency limits, then the
// multipart parser.
//
// There is deliberately no delete endpoint for records or documents: the
// retention and deletion policy is awaiting management approval.
export const hrRecordsAdminRouter = Router();

function noStore(req, res, next) {
  res.set({ 'Cache-Control': 'no-store, private', Pragma: 'no-cache' });
  next();
}

hrRecordsAdminRouter.use(noStore);
hrRecordsAdminRouter.use(requireHrRecordsActivated);

function userKey(req) {
  const userId = req.user?.id;
  if (!userId) throw new Error('hrRecords limiter: req.user.id is required but missing -- check middleware order.');
  return String(userId);
}

const uploadLimiter = makeRateLimiter({ windowMs: 15 * 60 * 1000, max: 30, keyGenerator: userKey });
const downloadLimiter = makeRateLimiter({ windowMs: 15 * 60 * 1000, max: 120, keyGenerator: userKey });
const uploadConcurrency = makeConcurrencyLimiter({ perUserMax: 2, globalMax: 10, keyGenerator: userKey });

hrRecordsAdminRouter.get('/', requireHrRecordAccess(P.read), listEmployeeRecords);
hrRecordsAdminRouter.post('/', requireHrRecordAccess(P.write), createEmployeeRecord);
hrRecordsAdminRouter.get('/:id', requireHrRecordAccess(P.read), getEmployeeRecord);
hrRecordsAdminRouter.patch('/:id', requireHrRecordAccess(P.write), updateEmployeeRecord);

hrRecordsAdminRouter.get('/:id/documents', requireHrRecordAccess(P.documentsRead), listHrDocuments);
hrRecordsAdminRouter.post(
  '/:id/documents',
  requireHrRecordAccess(P.documentsUpload),
  requireHrDocumentStorage,
  uploadLimiter,
  uploadConcurrency,
  hrDocumentUploadMiddleware,
  uploadHrDocument
);
hrRecordsAdminRouter.get(
  '/:id/documents/:documentId/download',
  requireHrRecordAccess(P.documentsRead),
  requireHrDocumentStorage,
  downloadLimiter,
  downloadHrDocument
);
