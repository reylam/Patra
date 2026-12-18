import { z } from 'zod';
import type {
  GeoLngLat,
  ReportStatus,
  SiteCapacityMetrics,
} from './common.interface.js';

export const publicCityQuerySchema = z.object({
  city: z.string().trim().max(120).optional(),
});

export type PublicCityQuery = z.infer<typeof publicCityQuerySchema>;

export const publicAuditFeedQuerySchema = z.object({
  city: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type PublicAuditFeedQuery = z.infer<typeof publicAuditFeedQuerySchema>;

export interface PublicCityItem {
  id: string;
  code: string;
  city: string;
  province: string;
  satpolAgencyName?: string;
  centerLat: number;
  centerLng: number;
  defaultZoom: number;
}

export interface PublicOverviewData {
  city: string;
  kpi: {
    totalViolationsThisMonth: number;
    resolutionRatePercent: number;
    avgResponseSlaMinutes: number | null;
    totalPklDirectedToRelocation: number;
  };
}

export interface PublicMapZoneDto {
  id: string;
  name: string;
  points: GeoLngLat[];
}

// PRIVASI PUBLIK (LOCKED DECISION): DILARANG menyertakan beforeImageUrl / afterImageUrl.
export interface PublicMapHotspotDto {
  id: string;
  reportCode: string;
  address: string;
  lat: number;
  lng: number;
  detectedCount: number;
  status: ReportStatus;
  createdAt: string;
}

export interface PublicMapRelocationSiteDto extends SiteCapacityMetrics {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  tradeCategories: string[];
  facilities: string[];
}

export interface PublicMapData {
  region: {
    city: string;
    centerLat: number;
    centerLng: number;
    defaultZoom: number;
  };
  zones: PublicMapZoneDto[];
  hotspots: PublicMapHotspotDto[];
  relocationSites: PublicMapRelocationSiteDto[];
}

export interface PublicAuditFeedItemDto {
  id: string;
  reportCode: string;
  city: string;
  address: string;
  status: ReportStatus;
  detectedAt: string;
  actionSubmittedAt: string | null;
  validatedAt: string | null;
  responseSlaMinutes: number | null;
  relocationSiteName: string | null;
}

export type PublicLocationTrustLevel = 'HIGH' | 'MEDIUM' | 'LOW';

export const publicYoloBoxSchema = z.object({
  x1: z.number().finite().min(0).max(1),
  y1: z.number().finite().min(0).max(1),
  x2: z.number().finite().min(0).max(1),
  y2: z.number().finite().min(0).max(1),
  confidence: z.number().finite().min(0).max(1).optional(),
  label: z.string().trim().max(48).optional(),
});

export type PublicYoloBoxInput = z.infer<typeof publicYoloBoxSchema>;

export const publicReportSubmitSchema = z.object({
  captureToken: z
    .string()
    .trim()
    .min(16, 'Token sesi kamera wajib disertakan.'),
  lat: z.coerce
    .number()
    .finite('Latitude tidak valid.')
    .min(-90, 'Latitude harus antara -90 hingga 90.')
    .max(90, 'Latitude harus antara -90 hingga 90.'),
  lng: z.coerce
    .number()
    .finite('Longitude tidak valid.')
    .min(-180, 'Longitude harus antara -180 hingga 180.')
    .max(180, 'Longitude harus antara -180 hingga 180.'),
  gpsAccuracyMeters: z.coerce
    .number()
    .finite('Akurasi GPS tidak valid.')
    .gt(0, 'Akurasi GPS tidak valid (terdeteksi 0 m).')
    .max(150, 'Akurasi GPS terlalu rendah (maksimal 150 meter).'),
  capturedAt: z
    .string()
    .trim()
    .datetime({ offset: true, message: 'Waktu pengambilan foto harus format ISO-8601.' }),
  detectedCount: z.coerce.number().int().min(1).max(50).default(1),
  maxConfidence: z.coerce.number().min(0).max(1).default(0),
  yoloBoxes: z.array(publicYoloBoxSchema).max(20).optional(),
  reporterNotes: z.string().trim().max(400).optional(),
  reporterName: z.string().trim().max(80).optional(),
  reporterContact: z.string().trim().max(30).optional(),
});

export type PublicReportSubmitInput = z.infer<typeof publicReportSubmitSchema>;

export const publicReportTrackParamsSchema = z.object({
  reportCode: z
    .string()
    .trim()
    .min(6, 'Kode tiket laporan minimal 6 karakter.')
    .max(32, 'Kode tiket laporan maksimal 32 karakter.'),
});

export type PublicReportTrackParams = z.infer<typeof publicReportTrackParamsSchema>;

export interface PublicCaptureSessionDto {
  captureToken: string;
  expiresAt: string;
  ttlSeconds: number;
  maxAccuracyMeters: number;
}

export interface PublicReportSubmitResponseDto {
  reportCode: string;
  status: ReportStatus;
  regionCity: string;
  satpolAgencyName?: string;
  address: string;
  gpsAccuracyMeters: number;
  locationTrustLevel: PublicLocationTrustLevel;
  aiVerification: import('./report.interface.js').AiVerificationSummaryDto;
  createdAt: string;
}

export interface PublicReportTrackTimelineItemDto {
  action: string;
  toStatus: ReportStatus;
  note: string | null;
  createdAt: string;
}

export interface PublicReportTrackDto {
  reportCode: string;
  status: ReportStatus;
  regionCity: string;
  address: string;
  detectedCount: number;
  createdAt: string;
  actionSubmittedAt: string | null;
  validatedAt: string | null;
  relocationSiteName: string | null;
  timeline: PublicReportTrackTimelineItemDto[];
}
