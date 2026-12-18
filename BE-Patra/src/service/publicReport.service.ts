import crypto from 'node:crypto';
import config from '../config/config.js';
import type {
  PublicCaptureSessionDto,
  PublicLocationTrustLevel,
  PublicReportSubmitInput,
  PublicReportSubmitResponseDto,
  PublicReportTrackDto,
} from '../interface/index.js';
import { AppError } from '../middlewares/errorHandler.js';
import ReportRepository, {
  PublicReportRepository,
  type PublicReportRepositoryPort,
  type ReportRepositoryPort,
} from '../repository/report.repository.js';
import AiVerificationService, {
  type AiVerificationServicePort,
} from './aiVerification.service.js';
import {
  findMatchingZoneId,
  haversineDistanceMeters,
  selectRecommendedRelocationPlan,
} from './geo.service.js';
import { generateReportCode } from './report.service.js';
import StorageService, { type StorageServicePort } from './storage.service.js';

export const CAPTURE_TOKEN_TTL_SEC = 90;
export const MAX_CAPTURE_AGE_SEC = 120;
export const MAX_FUTURE_SKEW_SEC = 15;
export const MAX_GPS_ACCURACY_METERS = 150;
export const GOOD_GPS_ACCURACY_METERS = 30;
export const MAX_REGION_DISTANCE_METERS = 50_000;
export const NEAREST_CAMERA_DISTRICT_RADIUS_METERS = 5_000;
export const DUPLICATE_PHOTO_WINDOW_MS = 24 * 3600_000;

const MAX_CONSUMED_NONCES = 5_000;

interface CaptureTokenPayload {
  nonce: string;
  iat: number;
  exp: number;
  ipHash: string;
}

function hashClientIp(clientIp: string): string {
  return crypto
    .createHash('sha256')
    .update(clientIp.trim() || 'unknown')
    .digest('hex')
    .slice(0, 16);
}

function resolveCaptureSecret(override?: string): string {
  const secret = (override ?? config.jwtSecret).trim();
  return secret.length >= 16 ? secret : 'patra-dev-public-capture-secret-2026';
}

function signPayload(payloadB64: string, secret: string): string {
  return crypto
    .createHmac('sha256', secret)
    .update(payloadB64)
    .digest('base64url');
}

function generatePublicReportCode(now = new Date()): string {
  return generateReportCode(now).replace(/^PTR-/, 'PUB-');
}

export function isWithinIndonesiaBounds(lat: number, lng: number): boolean {
  return lat >= -11.2 && lat <= 6.2 && lng >= 94.8 && lng <= 141.2;
}

export function classifyLocationTrust(
  accuracyMeters: number,
): PublicLocationTrustLevel {
  if (accuracyMeters <= GOOD_GPS_ACCURACY_METERS) return 'HIGH';
  if (accuracyMeters <= 100) return 'MEDIUM';
  return 'LOW';
}

export function validateGpsAndFreshness(
  input: {
    lat: number;
    lng: number;
    gpsAccuracyMeters: number;
    capturedAt: string;
  },
  now = new Date(),
): { capturedDate: Date; trustLevel: PublicLocationTrustLevel } {
  const { lat, lng, gpsAccuracyMeters, capturedAt } = input;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new AppError(400, 'INVALID_COORDINATES', 'Koordinat GPS tidak valid.');
  }
  if (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001) {
    throw new AppError(
      400,
      'INVALID_COORDINATES',
      'Koordinat GPS (0, 0) terindikasi tidak valid.',
    );
  }
  if (!Number.isFinite(gpsAccuracyMeters) || gpsAccuracyMeters <= 0) {
    throw new AppError(
      400,
      'MOCK_OR_INVALID_GPS',
      'Akurasi GPS tidak valid (terindikasi 0 m / lokasi tiruan). Aktifkan GPS perangkat asli.',
    );
  }
  if (gpsAccuracyMeters > MAX_GPS_ACCURACY_METERS) {
    throw new AppError(
      400,
      'GPS_ACCURACY_TOO_LOW',
      `Sinyal GPS terlalu lemah (±${Math.round(gpsAccuracyMeters)} m). Dibutuhkan akurasi ≤ ${MAX_GPS_ACCURACY_METERS} m di ruang terbuka.`,
    );
  }

  const capturedDate = new Date(capturedAt);
  if (Number.isNaN(capturedDate.getTime())) {
    throw new AppError(
      400,
      'INVALID_CAPTURE_TIME',
      'Waktu pengambilan foto tidak valid.',
    );
  }

  const diffMs = now.getTime() - capturedDate.getTime();
  if (diffMs < -MAX_FUTURE_SKEW_SEC * 1000) {
    throw new AppError(
      400,
      'INVALID_CAPTURE_TIME',
      'Jam perangkat tidak sinkron dengan waktu server.',
    );
  }
  if (diffMs > MAX_CAPTURE_AGE_SEC * 1000) {
    throw new AppError(
      400,
      'CAPTURE_EXPIRED',
      'Foto sudah kedaluwarsa (> 2 menit). Silakan ambil foto baru langsung di lokasi.',
    );
  }

  return {
    capturedDate,
    trustLevel: classifyLocationTrust(gpsAccuracyMeters),
  };
}

export interface PublicReportServiceDeps {
  repo?: Pick<
    ReportRepositoryPort,
    | 'findActiveZonesByRegion'
    | 'findActiveRelocationSitesByRegion'
    | 'findPatrolTeamIdByDistrict'
    | 'createReportWithAuditLog'
  > &
    PublicReportRepositoryPort;
  storage?: StorageServicePort;
  aiVerifier?: AiVerificationServicePort;
  captureSecret?: string;
  now?: () => Date;
}

export function createPublicReportService(deps: PublicReportServiceDeps = {}) {
  const repo = deps.repo ?? {
    ...PublicReportRepository,
    findActiveZonesByRegion: ReportRepository.findActiveZonesByRegion.bind(ReportRepository),
    findActiveRelocationSitesByRegion:
      ReportRepository.findActiveRelocationSitesByRegion.bind(ReportRepository),
    findPatrolTeamIdByDistrict: ReportRepository.findPatrolTeamIdByDistrict.bind(ReportRepository),
    createReportWithAuditLog: ReportRepository.createReportWithAuditLog.bind(ReportRepository),
  };
  const storage = deps.storage ?? StorageService;
  const aiVerifier = deps.aiVerifier ?? AiVerificationService;
  const secret = resolveCaptureSecret(deps.captureSecret);
  const getNow = deps.now ?? (() => new Date());
  const consumedNonces = new Map<string, number>();

  function pruneConsumedNonces(nowMs: number) {
    for (const [nonce, expMs] of consumedNonces) {
      if (expMs <= nowMs) {
        consumedNonces.delete(nonce);
      }
    }
    while (consumedNonces.size >= MAX_CONSUMED_NONCES) {
      const oldest = consumedNonces.keys().next().value;
      if (oldest === undefined) break;
      consumedNonces.delete(oldest);
    }
  }

  function issueCaptureSession(clientIp: string): PublicCaptureSessionDto {
    const nowMs = getNow().getTime();
    const expMs = nowMs + CAPTURE_TOKEN_TTL_SEC * 1000;
    const payload: CaptureTokenPayload = {
      nonce: crypto.randomBytes(16).toString('hex'),
      iat: nowMs,
      exp: expMs,
      ipHash: hashClientIp(clientIp),
    };
    const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sigB64 = signPayload(payloadB64, secret);
    return {
      captureToken: `${payloadB64}.${sigB64}`,
      expiresAt: new Date(expMs).toISOString(),
      ttlSeconds: CAPTURE_TOKEN_TTL_SEC,
      maxAccuracyMeters: MAX_GPS_ACCURACY_METERS,
    };
  }

  function verifyAndConsumeCaptureToken(token: string, clientIp: string): void {
    const parts = token.trim().split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw new AppError(
        401,
        'INVALID_CAPTURE_TOKEN',
        'Token sesi kamera tidak valid. Buka kamera ulang untuk melapor.',
      );
    }
    const [payloadB64, sigB64] = parts;
    const expectedSig = signPayload(payloadB64, secret);
    const sigBuf = Buffer.from(sigB64, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (
      sigBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(sigBuf, expectedBuf)
    ) {
      throw new AppError(
        401,
        'INVALID_CAPTURE_TOKEN',
        'Tanda tangan sesi kamera tidak valid.',
      );
    }

    let decoded: CaptureTokenPayload;
    try {
      decoded = JSON.parse(
        Buffer.from(payloadB64, 'base64url').toString('utf8'),
      ) as CaptureTokenPayload;
    } catch {
      throw new AppError(
        401,
        'INVALID_CAPTURE_TOKEN',
        'Payload sesi kamera rusak.',
      );
    }

    const nowMs = getNow().getTime();
    if (
      typeof decoded.nonce !== 'string' ||
      typeof decoded.exp !== 'number' ||
      typeof decoded.ipHash !== 'string'
    ) {
      throw new AppError(401, 'INVALID_CAPTURE_TOKEN', 'Sesi kamera tidak valid.');
    }

    if (decoded.ipHash !== hashClientIp(clientIp)) {
      throw new AppError(
        401,
        'CAPTURE_TOKEN_IP_MISMATCH',
        'Sesi kamera harus berasal dari jaringan perangkat yang sama.',
      );
    }

    if (nowMs > decoded.exp) {
      throw new AppError(
        401,
        'CAPTURE_TOKEN_EXPIRED',
        'Sesi kamera sudah habis (> 90 detik). Silakan jepret ulang foto di lokasi.',
      );
    }

    pruneConsumedNonces(nowMs);
    if (consumedNonces.has(decoded.nonce)) {
      throw new AppError(
        409,
        'CAPTURE_TOKEN_REPLAYED',
        'Sesi foto ini sudah pernah dikirim. Ambil foto baru jika ingin melapor lagi.',
      );
    }

    consumedNonces.set(decoded.nonce, decoded.exp);
  }

  return {
    issueCaptureSession,
    verifyAndConsumeCaptureToken,

    async submitPublicReport(params: {
      payload: PublicReportSubmitInput;
      file?: Express.Multer.File;
      clientIp: string;
    }): Promise<PublicReportSubmitResponseDto> {
      const { payload, file, clientIp } = params;
      if (!file || !file.buffer?.length) {
        throw new AppError(
          400,
          'SNAPSHOT_REQUIRED',
          'Foto langsung dari kamera wajib disertakan.',
        );
      }

      const now = getNow();
      verifyAndConsumeCaptureToken(payload.captureToken, clientIp);

      const { capturedDate, trustLevel } = validateGpsAndFreshness(
        {
          lat: payload.lat,
          lng: payload.lng,
          gpsAccuracyMeters: payload.gpsAccuracyMeters,
          capturedAt: payload.capturedAt,
        },
        now,
      );

      const photoSha256 = crypto
        .createHash('sha256')
        .update(file.buffer)
        .digest('hex');
      const dedupSince = new Date(now.getTime() - DUPLICATE_PHOTO_WINDOW_MS);
      const duplicate = await repo.findRecentReportByPhotoHash(photoSha256, dedupSince);
      if (duplicate) {
        throw new AppError(
          409,
          'DUPLICATE_PHOTO',
          `Foto yang sama sudah pernah dilaporkan sebelumnya (${duplicate.reportCode}).`,
        );
      }

      const regions = await repo.findAllRegions();
      if (regions.length === 0) {
        throw new AppError(
          503,
          'SERVICE_AREA_UNAVAILABLE',
          'Wilayah layanan PATRA belum tersedia.',
        );
      }

      let nearestRegion = regions[0]!;
      let minDistanceMeters = haversineDistanceMeters(
        payload.lat,
        payload.lng,
        nearestRegion.centerLat,
        nearestRegion.centerLng,
      );
      for (let i = 1; i < regions.length; i++) {
        const reg = regions[i]!;
        const dist = haversineDistanceMeters(
          payload.lat,
          payload.lng,
          reg.centerLat,
          reg.centerLng,
        );
        if (dist < minDistanceMeters) {
          minDistanceMeters = dist;
          nearestRegion = reg;
        }
      }

      if (!isWithinIndonesiaBounds(payload.lat, payload.lng)) {
        throw new AppError(
          400,
          'OUT_OF_SERVICE_AREA',
          'Koordinat GPS berada di luar wilayah Indonesia (cakupan layanan PATRA).',
        );
      }

      const isOutsidePrimaryRadius = minDistanceMeters > MAX_REGION_DISTANCE_METERS;
      const distanceToRegionKm = Math.round(minDistanceMeters / 1000);
      const regionTag = isOutsidePrimaryRadius
        ? `Luar Radius • ${nearestRegion.city}`
        : nearestRegion.city;

      const notesTrimmed = payload.reporterNotes?.trim() || '';
      const formattedAddress = notesTrimmed
        ? `Laporan Warga (${regionTag}) - ${notesTrimmed} (${payload.lat.toFixed(5)}, ${payload.lng.toFixed(5)})`
        : `Laporan Warga (${regionTag}) · ${payload.lat.toFixed(5)}, ${payload.lng.toFixed(5)}`;

      const hasEmptyYoloBoxes =
        Array.isArray(payload.yoloBoxes) && payload.yoloBoxes.length === 0;
      if (payload.detectedCount <= 0 || hasEmptyYoloBoxes) {
        throw new AppError(
          422,
          'NOT_A_PKL_VIOLATION',
          'Tidak ada gerobak PKL yang terdeteksi pada foto. Arahkan kamera langsung ke gerobak PKL lalu jepret ulang.',
        );
      }

      const aiVerification = await aiVerifier.verifyPklSnapshot({
        imageBuffer: file.buffer,
        mimeType: file.mimetype,
        cameraName: 'Laporan Warga (Kamera Live)',
        address: formattedAddress,
        yoloDetectedCount: payload.detectedCount,
        yoloMaxConfidence: payload.maxConfidence,
        isSimulationMode: false,
      });

      if (aiVerification.status === 'REJECTED_FALSE_POSITIVE') {
        throw new AppError(
          422,
          'NOT_A_PKL_VIOLATION',
          `Foto tidak terdeteksi sebagai pelanggaran PKL di ruang publik: ${aiVerification.reason}`,
          undefined,
          { aiVerification },
        );
      }

      const hasVerifiedYoloBox = (payload.yoloBoxes?.length ?? 0) > 0;
      if (aiVerification.status !== 'VERIFIED_VALID' && !hasVerifiedYoloBox) {
        throw new AppError(
          422,
          'NOT_A_PKL_VIOLATION',
          'Foto belum terdeteksi mengandung gerobak PKL. Arahkan kamera lebih jelas ke gerobak PKL lalu jepret ulang.',
          undefined,
          { aiVerification },
        );
      }

      const [zones, activeSites, regionCameras, beforeImageUrl] = await Promise.all([
        repo.findActiveZonesByRegion(nearestRegion.id),
        repo.findActiveRelocationSitesByRegion(nearestRegion.id),
        repo.findCamerasByRegionForDistrictMatch(nearestRegion.id),
        storage.uploadEvidence('before', file),
      ]);

      const zoneId = findMatchingZoneId(payload.lat, payload.lng, zones);

      // Inferensi kecamatan dari kamera terdekat (< 5 km) agar tim patroli cocok bila ada
      let nearestDistrict: string | null = null;
      let nearestCamDist = NEAREST_CAMERA_DISTRICT_RADIUS_METERS;
      for (const cam of regionCameras) {
        if (!cam.district) continue;
        const dist = haversineDistanceMeters(payload.lat, payload.lng, cam.lat, cam.lng);
        if (dist <= nearestCamDist) {
          nearestCamDist = dist;
          nearestDistrict = cam.district;
        }
      }
      const assignedTeamId = nearestDistrict
        ? await repo.findPatrolTeamIdByDistrict(nearestRegion.id, nearestDistrict)
        : null;

      const effectiveCount =
        aiVerification.status === 'VERIFIED_VALID'
          ? Math.max(
              payload.detectedCount,
              aiVerification.estimatedPklCount ?? 0,
              aiVerification.detectedBoxes?.length ?? 0,
            )
          : payload.detectedCount;

      const plan = selectRecommendedRelocationPlan(
        payload.lat,
        payload.lng,
        effectiveCount,
        activeSites,
      );
      const allocations = plan.allocations.map((a) => ({
        relocationSiteId: a.relocationSiteId,
        allocatedCount: a.allocatedCount,
        rankOrder: a.rankOrder,
        isRecommended: true,
      }));

      const cleanReporterName = payload.reporterName?.trim() || null;
      const cleanReporterContact = payload.reporterContact?.trim() || null;
      const reportCode = generatePublicReportCode(now);

      const created = await repo.createReportWithAuditLog(
        {
          reportCode,
          regionId: nearestRegion.id,
          cameraId: null,
          zoneId,
          assignedTeamId,
          source: 'PUBLIC_REPORT',
          status: 'NEED_ACTION',
          address: formattedAddress,
          lat: payload.lat,
          lng: payload.lng,
          detectedCount: effectiveCount,
          maxConfidence: Math.max(payload.maxConfidence, aiVerification.confidence ?? 0),
          beforeImageUrl,
          isSimulationMode: false,
          reporterName: cleanReporterName,
          reporterContact: cleanReporterContact,
          reporterNotes: notesTrimmed || null,
          gpsAccuracyMeters: payload.gpsAccuracyMeters,
          capturedAt: capturedDate,
          photoSha256,
          relocationRequested: false,
          recommendedRelocationSiteId: plan.recommendedRelocationSiteId,
          relocationMatchStatus: plan.relocationMatchStatus,
          unaccommodatedPklCount: plan.unaccommodatedPklCount,
        },
        {
          actorId: null,
          actorRole: 'PUBLIC_CITIZEN',
          actorName: cleanReporterName || 'Warga (Anonim)',
          action: 'REPORT_CREATED',
          fromStatus: null,
          toStatus: 'NEED_ACTION',
          note: `Laporan warga diterima (GPS ±${Math.round(payload.gpsAccuracyMeters)} m · ${trustLevel}).${
            isOutsidePrimaryRadius
              ? ` Luar radius 50 km (${distanceToRegionKm} km), dirutekan ke ${nearestRegion.city}.`
              : ''
          }${notesTrimmed ? ` Catatan: ${notesTrimmed}` : ''}`,
          metadata: {
            source: 'PUBLIC_REPORT',
            gpsAccuracyMeters: payload.gpsAccuracyMeters,
            locationTrustLevel: trustLevel,
            capturedAt: capturedDate.toISOString(),
            outsidePrimaryRadius: isOutsidePrimaryRadius,
            distanceToRegionKm,
            ...(payload.yoloBoxes && payload.yoloBoxes.length > 0
              ? { yoloBoxes: payload.yoloBoxes }
              : {}),
            ...(aiVerification.status !== 'SKIPPED' ? { aiVerification } : {}),
          },
        },
        allocations,
      );

      return {
        reportCode: created.reportCode,
        status: created.status,
        regionCity: nearestRegion.city,
        satpolAgencyName:
          nearestRegion.satpolAgencyName ?? `Satpol PP ${nearestRegion.city}`,
        address: created.address,
        gpsAccuracyMeters: payload.gpsAccuracyMeters,
        locationTrustLevel: trustLevel,
        aiVerification,
        createdAt: created.createdAt.toISOString(),
      };
    },

    async trackPublicReport(reportCode: string): Promise<PublicReportTrackDto> {
      const normalizedCode = reportCode.trim().toUpperCase();
      const tracked = await repo.findPublicTrackByCode(normalizedCode);
      if (!tracked) {
        throw new AppError(
          404,
          'REPORT_NOT_FOUND',
          `Tiket laporan "${normalizedCode}" tidak ditemukan.`,
        );
      }

      return {
        reportCode: tracked.reportCode,
        status: tracked.status,
        regionCity: tracked.regionCity,
        address: tracked.address,
        detectedCount: tracked.detectedCount,
        createdAt: tracked.createdAt.toISOString(),
        actionSubmittedAt: tracked.actionSubmittedAt
          ? tracked.actionSubmittedAt.toISOString()
          : null,
        validatedAt: tracked.validatedAt ? tracked.validatedAt.toISOString() : null,
        relocationSiteName: tracked.relocationSiteName,
        timeline: tracked.timeline.map((t) => ({
          action: t.action,
          toStatus: t.toStatus,
          note: t.note,
          createdAt: t.createdAt.toISOString(),
        })),
      };
    },
  };
}

export const PublicReportService = createPublicReportService();
export default PublicReportService;
