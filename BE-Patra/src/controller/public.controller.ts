import type { Request, Response } from 'express';
import {
  publicReportSubmitSchema,
  publicReportTrackParamsSchema,
  type PublicAuditFeedQuery,
  type PublicCityQuery,
} from '../interface/index.js';
import { AppError } from '../middlewares/errorHandler.js';
import { extractClientIp } from '../middlewares/security.js';
import PublicService from '../service/public.service.js';
import PublicReportService from '../service/publicReport.service.js';

export function createPublicController(
  service = PublicService,
  reportService = PublicReportService,
) {
  return {
    async listCities(_req: Request, res: Response) {
      const cities = await service.listCities();
      res.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate=60');
      return res.status(200).json({ ok: true, data: { cities } });
    },

    async getOverview(_req: Request, res: Response) {
      const query = (res.locals.validatedQuery ?? {}) as PublicCityQuery;
      const data = await service.getOverview(query.city);
      res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=30');
      return res.status(200).json({ ok: true, data });
    },

    async getMap(_req: Request, res: Response) {
      const query = (res.locals.validatedQuery ?? {}) as PublicCityQuery;
      const data = await service.getMap(query.city);
      res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=30');
      return res.status(200).json({ ok: true, data });
    },

    async getAuditFeed(_req: Request, res: Response) {
      const query = res.locals.validatedQuery as PublicAuditFeedQuery;
      const result = await service.getAuditFeed(query);
      res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=30');
      return res.status(200).json({
        ok: true,
        data: { items: result.items },
        meta: result.meta,
      });
    },

    async createReportSession(req: Request, res: Response) {
      const clientIp = extractClientIp(req);
      const data = reportService.issueCaptureSession(clientIp);
      res.setHeader('Cache-Control', 'no-store');
      return res.status(201).json({ ok: true, data });
    },

    async submitPublicReport(req: Request, res: Response) {
      const rawBody = req.body?.payload;
      let candidatePayload: unknown = req.body ?? {};
      if (typeof rawBody === 'string') {
        try {
          candidatePayload = JSON.parse(rawBody);
        } catch {
          throw new AppError(
            400,
            'INVALID_JSON',
            'Format JSON pada field payload tidak valid.',
          );
        }
      } else if (rawBody && typeof rawBody === 'object') {
        candidatePayload = rawBody;
      }

      const parsed = publicReportSubmitSchema.parse(candidatePayload);
      const clientIp = extractClientIp(req);
      const data = await reportService.submitPublicReport({
        payload: parsed,
        file: req.file,
        clientIp,
      });
      res.setHeader('Cache-Control', 'no-store');
      return res.status(201).json({ ok: true, data });
    },

    async trackPublicReport(req: Request, res: Response) {
      const parsedParams = publicReportTrackParamsSchema.parse({
        reportCode: req.params.reportCode,
      });
      const data = await reportService.trackPublicReport(parsedParams.reportCode);
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({ ok: true, data });
    },
  };
}

export const PublicController = createPublicController();
export default PublicController;
