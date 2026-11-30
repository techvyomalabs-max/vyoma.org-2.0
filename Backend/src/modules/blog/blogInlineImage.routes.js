import { Router } from 'express';
import { getBlogInlineImagePublic } from './blogInlineImage.controller.js';

// Mounted at /api/v1/public -- same ordering requirement already
// documented in content.routes.js/donations.routes.js/processedImage.routes.js:
// every specific /public/* route must be registered before the generic
// /public/:type content wildcard, so this specific path always wins.
export const blogInlineImagesPublicRouter = Router();
blogInlineImagesPublicRouter.get('/blog-inline-images/:id', getBlogInlineImagePublic);
