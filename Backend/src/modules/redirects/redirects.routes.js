import { Router } from 'express';
import { listRedirects, createRedirect, updateRedirect, deleteRedirect, resolvePublicRedirect } from './redirects.controller.js';
import { requirePermission } from '../../middleware/requireRole.js';

// Mounted under /api/v1/admin, which already applies requireAuth.
export const redirectsRouter = Router();

redirectsRouter.get('/', requirePermission('redirects:read'), listRedirects);
redirectsRouter.post('/', requirePermission('redirects:write'), createRedirect);
redirectsRouter.patch('/:id', requirePermission('redirects:write'), updateRedirect);
redirectsRouter.delete('/:id', requirePermission('redirects:write'), deleteRedirect);

// RED-01 — mounted at /api/v1/public, same convention as
// settingsPublicRouter/donationSchemesPublicRouter. Must be registered
// BEFORE the generic content wildcard route for the same reason those are.
export const redirectsPublicRouter = Router();
redirectsPublicRouter.get('/redirects/resolve', resolvePublicRedirect);
