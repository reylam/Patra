import express from 'express';
import {
  publicAuditFeedQuerySchema,
  publicCityQuerySchema,
} from '../interface/index.js';
import { createPublicReportRateLimiter } from '../middlewares/security.js';
import photoUpload, { validateImageMagicBytes } from '../middlewares/upload.js';
import { validateQuery } from '../middlewares/validate.js';
import PublicController, {
  createPublicController,
} from '../controller/public.controller.js';

export function createPublicRouter(options?: {
  controller?: ReturnType<typeof createPublicController>;
}) {
  const router = express.Router();
  const controller = options?.controller ?? PublicController;
  const publicReportLimiter = createPublicReportRateLimiter();

  // Portal Publik: Tanpa login, dilarang mengembalikan URL foto mentah.
  router.get('/cities', controller.listCities);
  router.get('/overview', validateQuery(publicCityQuerySchema), controller.getOverview);
  router.get('/map', validateQuery(publicCityQuerySchema), controller.getMap);
  router.get(
    '/audit-feed',
    validateQuery(publicAuditFeedQuerySchema),
    controller.getAuditFeed,
  );

  // Pelaporan Warga Real-Time (Anti-Fake GPS + Live Camera Only)
  router.post('/reports/session', controller.createReportSession);
  router.post(
    '/reports',
    publicReportLimiter,
    photoUpload.single('photo'),
    validateImageMagicBytes,
    controller.submitPublicReport,
  );
  router.get('/reports/track/:reportCode', controller.trackPublicReport);

  return router;
}

export default createPublicRouter();
