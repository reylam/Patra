import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import type { AiVerificationSummaryDto, AuditAction, ReportStatus } from '../interface/index.js';
import { publicReportSubmitSchema } from '../interface/index.js';
import { AppError } from '../middlewares/errorHandler.js';
import type {
  ActiveRelocationSiteRecord,
  ActiveZoneRecord,
  CreateAuditLogInputData,
  CreateReportAllocationData,
  CreateReportInputData,
  ReportRecord,
} from '../repository/report.repository.js';
import type { AiVerificationServicePort } from './aiVerification.service.js';
import {
  CAPTURE_TOKEN_TTL_SEC,
  createPublicReportService,
  validateGpsAndFreshness,
} from './publicReport.service.js';
import type { StorageServicePort } from './storage.service.js';

const SECRET = 'patra-public-test-secret-key-32-chars';

function fakeJpegFile(tag = 'gerobak-1'): Express.Multer.File {
  const buf = Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    Buffer.from(`mock-jpeg-${tag}`, 'utf8'),
  ]);
  return {
    fieldname: 'photo',
    originalname: `${tag}.jpg`,
    encoding: '7bit',
    mimetype: 'image/jpeg',
    size: buf.length,
    buffer: buf,
    destination: '',
    filename: '',
    path: '',
    stream: undefined as never,
  };
}

function createInMemoryPublicEnv(options?: {
  aiStatus?: AiVerificationSummaryDto['status'];
  aiReason?: string;
  initialNow?: Date;
}) {
  let currentNow = options?.initialNow ?? new Date('2026-12-14T14:00:00.000Z');
  const storedReports: ReportRecord[] = [];
  const storedAudits: Array<{ reportCode: string; log: CreateAuditLogInputData }> = [];

  const regions = [
    {
      id: 'reg-smg',
      city: 'Kota Semarang',
      centerLat: -6.9896,
      centerLng: 110.4228,
    },
    {
      id: 'reg-jkp',
      city: 'Kota Jakarta Pusat',
      centerLat: -6.1864,
      centerLng: 106.834,
    },
  ];

  const zones: ActiveZoneRecord[] = [
    {
      id: 'zone-simpang-lima',
      points: [
        [110.418, -6.994],
        [110.428, -6.994],
        [110.428, -6.985],
        [110.418, -6.985],
      ],
    },
  ];

  const sites: ActiveRelocationSiteRecord[] = [
    {
      id: 'site-taman-kb',
      name: 'Selter Taman Menteri Supeno',
      address: 'Jl. Taman Menteri Supeno No. 1',
      lat: -6.9927,
      lng: 110.4201,
      tradeCategories: ['Kuliner'],
      facilities: ['Listrik'],
      maxCapacity: 25,
      occupiedCapacity: 5,
      pendingCapacity: 0,
    },
  ];

  const repo = {
    async findAllRegions() {
      return regions;
    },
    async findRecentReportByPhotoHash(photoSha256: string, since: Date) {
      const found = storedReports.find(
        (r) => r.photoSha256 === photoSha256 && r.createdAt >= since,
      );
      return found ? { id: found.id, reportCode: found.reportCode } : null;
    },
    async findCamerasByRegionForDistrictMatch() {
      return [
        { district: 'Semarang Tengah', lat: -6.989, lng: 110.422 },
      ];
    },
    async findActiveZonesByRegion() {
      return zones;
    },
    async findActiveRelocationSitesByRegion() {
      return sites;
    },
    async findPatrolTeamIdByDistrict(_regionId: string, district: string | null) {
      return district === 'Semarang Tengah' ? 'team-smg-tengah' : null;
    },
    async createReportWithAuditLog(
      reportData: CreateReportInputData,
      auditLogData: CreateAuditLogInputData,
      _allocations?: CreateReportAllocationData[],
    ): Promise<ReportRecord> {
      const rec: ReportRecord = {
        id: `rep-${storedReports.length + 1}`,
        reportCode: reportData.reportCode,
        regionId: reportData.regionId,
        cameraId: reportData.cameraId,
        zoneId: reportData.zoneId,
        assignedTeamId: reportData.assignedTeamId,
        source: reportData.source,
        status: reportData.status,
        address: reportData.address,
        lat: reportData.lat,
        lng: reportData.lng,
        detectedCount: reportData.detectedCount,
        maxConfidence: reportData.maxConfidence,
        beforeImageUrl: reportData.beforeImageUrl,
        isSimulationMode: reportData.isSimulationMode,
        reporterName: reportData.reporterName ?? null,
        reporterContact: reportData.reporterContact ?? null,
        reporterNotes: reportData.reporterNotes ?? null,
        gpsAccuracyMeters: reportData.gpsAccuracyMeters ?? null,
        capturedAt: reportData.capturedAt ?? null,
        photoSha256: reportData.photoSha256 ?? null,
        afterImageUrl: null,
        actionType: null,
        actualPklCount: null,
        educatedPklCount: 0,
        relocatedPklCount: 0,
        enforcedPklCount: 0,
        educationNotes: null,
        relocationRequested: reportData.relocationRequested,
        actionByUserId: null,
        actionSubmittedAt: null,
        validatedByUserId: null,
        validatedAt: null,
        revisionReason: null,
        recommendedRelocationSiteId: reportData.recommendedRelocationSiteId ?? null,
        relocationSiteId: null,
        relocationMatchStatus: reportData.relocationMatchStatus ?? null,
        unaccommodatedPklCount: reportData.unaccommodatedPklCount ?? 0,
        relocationCapacityCommitted: false,
        relocationAssignedAt: null,
        createdAt: new Date(currentNow),
        updatedAt: new Date(currentNow),
      };
      storedReports.push(rec);
      storedAudits.push({ reportCode: rec.reportCode, log: auditLogData });
      return rec;
    },
    async findPublicTrackByCode(reportCode: string) {
      const found = storedReports.find((r) => r.reportCode === reportCode);
      if (!found) return null;
      const logs = storedAudits.filter((a) => a.reportCode === reportCode);
      return {
        reportCode: found.reportCode,
        status: found.status,
        regionCity: regions.find((rg) => rg.id === found.regionId)?.city ?? 'Kota Semarang',
        address: found.address,
        detectedCount: found.detectedCount,
        createdAt: found.createdAt,
        actionSubmittedAt: found.actionSubmittedAt,
        validatedAt: found.validatedAt,
        relocationSiteName: null,
        timeline: logs.map((entry) => ({
          action: entry.log.action as AuditAction,
          toStatus: entry.log.toStatus as ReportStatus,
          note: entry.log.note,
          createdAt: found.createdAt,
        })),
      };
    },
  };

  const storage: StorageServicePort = {
    async uploadEvidence(folder) {
      return `https://storage.example.test/${folder}/${crypto.randomUUID()}.jpg`;
    },
  };

  const aiVerifier: AiVerificationServicePort = {
    async verifyPklSnapshot() {
      const status = options?.aiStatus ?? 'VERIFIED_VALID';
      if (status === 'REJECTED_FALSE_POSITIVE') {
        return {
          status: 'REJECTED_FALSE_POSITIVE',
          model: 'gemini-3.5-flash-lite',
          isValidPklViolation: false,
          confidence: 0.94,
          observedObjectType: 'TIDAK_JELAS',
          estimatedPklCount: 0,
          isOnRestrictedArea: false,
          reason: options?.aiReason ?? 'Hanya kendaraan melintas, tidak ada PKL.',
          latencyMs: 95,
        };
      }
      if (status === 'FALLBACK_UNVERIFIED') {
        return {
          status: 'FALLBACK_UNVERIFIED',
          model: 'gemini-3.5-flash-lite',
          isValidPklViolation: null,
          confidence: null,
          observedObjectType: null,
          estimatedPklCount: null,
          isOnRestrictedArea: null,
          reason: options?.aiReason ?? 'Timeout verifikasi Gemini.',
          fallbackReason: 'TIMEOUT',
          latencyMs: 120,
        };
      }
      return {
        status: 'VERIFIED_VALID',
        model: 'gemini-3.5-flash-lite',
        isValidPklViolation: true,
        confidence: 0.91,
        observedObjectType: 'PKL_GEROBAK',
        estimatedPklCount: 2,
        isOnRestrictedArea: true,
        reason: 'Terlihat 2 gerobak PKL di trotoar.',
        latencyMs: 110,
      };
    },
  };

  const service = createPublicReportService({
    repo,
    storage,
    aiVerifier,
    captureSecret: SECRET,
    now: () => currentNow,
  });

  return {
    service,
    storedReports,
    storedAudits,
    advanceSeconds(sec: number) {
      currentNow = new Date(currentNow.getTime() + sec * 1000);
    },
  };
}

test('validateGpsAndFreshness menerima GPS akurat & segar, serta menolak mock GPS, sinyal lemah, atau foto lama', () => {
  const now = new Date('2026-12-14T14:00:00.000Z');
  const ok = validateGpsAndFreshness(
    {
      lat: -6.9896,
      lng: 110.4228,
      gpsAccuracyMeters: 18,
      capturedAt: '2026-12-14T13:59:50.000Z',
    },
    now,
  );
  assert.equal(ok.trustLevel, 'HIGH');

  // Edge/Failure 1: Akurasi 0 m (indikasi mock GPS)
  assert.throws(
    () =>
      validateGpsAndFreshness(
        {
          lat: -6.9896,
          lng: 110.4228,
          gpsAccuracyMeters: 0,
          capturedAt: '2026-12-14T13:59:55.000Z',
        },
        now,
      ),
    (err: unknown) => err instanceof AppError && err.code === 'MOCK_OR_INVALID_GPS',
  );

  // Edge/Failure 2: Akurasi terlalu rendah (> 150 m)
  assert.throws(
    () =>
      validateGpsAndFreshness(
        {
          lat: -6.9896,
          lng: 110.4228,
          gpsAccuracyMeters: 240,
          capturedAt: '2026-12-14T13:59:55.000Z',
        },
        now,
      ),
    (err: unknown) => err instanceof AppError && err.code === 'GPS_ACCURACY_TOO_LOW',
  );

  // Edge/Failure 3: Foto kedaluwarsa (> 120 detik)
  assert.throws(
    () =>
      validateGpsAndFreshness(
        {
          lat: -6.9896,
          lng: 110.4228,
          gpsAccuracyMeters: 20,
          capturedAt: '2026-12-14T13:57:00.000Z',
        },
        now,
      ),
    (err: unknown) => err instanceof AppError && err.code === 'CAPTURE_EXPIRED',
  );
});

test('captureToken hanya bisa dipakai 1 kali (anti-replay), menolak IP beda, token dimodifikasi, dan token kedaluwarsa', () => {
  const { service, advanceSeconds } = createInMemoryPublicEnv();
  const session = service.issueCaptureSession('203.0.113.10');
  assert.equal(session.ttlSeconds, CAPTURE_TOKEN_TTL_SEC);

  // Pemakaian pertama berhasil
  service.verifyAndConsumeCaptureToken(session.captureToken, '203.0.113.10');

  // Replay token yang sama ditolak
  assert.throws(
    () => service.verifyAndConsumeCaptureToken(session.captureToken, '203.0.113.10'),
    (err: unknown) => err instanceof AppError && err.code === 'CAPTURE_TOKEN_REPLAYED',
  );

  // Token dipalsukan / diubah signature-nya ditolak
  const tampered = `${session.captureToken.slice(0, -3)}xxx`;
  assert.throws(
    () => service.verifyAndConsumeCaptureToken(tampered, '203.0.113.10'),
    (err: unknown) => err instanceof AppError && err.code === 'INVALID_CAPTURE_TOKEN',
  );

  // IP berbeda ditolak
  const session2 = service.issueCaptureSession('203.0.113.10');
  assert.throws(
    () => service.verifyAndConsumeCaptureToken(session2.captureToken, '198.51.100.77'),
    (err: unknown) => err instanceof AppError && err.code === 'CAPTURE_TOKEN_IP_MISMATCH',
  );

  // Kedaluwarsa (> 90 detik) ditolak
  advanceSeconds(CAPTURE_TOKEN_TTL_SEC + 5);
  assert.throws(
    () => service.verifyAndConsumeCaptureToken(session2.captureToken, '203.0.113.10'),
    (err: unknown) => err instanceof AppError && err.code === 'CAPTURE_TOKEN_EXPIRED',
  );
});

test('submitPublicReport alur normal membuat PUBLIC_REPORT + tracking aman tanpa membocorkan foto/kontak', async () => {
  const { service, storedReports } = createInMemoryPublicEnv();
  const session = service.issueCaptureSession('127.0.0.1');

  const res = await service.submitPublicReport({
    clientIp: '127.0.0.1',
    file: fakeJpegFile('pkl-simpang-lima'),
    payload: {
      captureToken: session.captureToken,
      lat: -6.9896,
      lng: 110.4228,
      gpsAccuracyMeters: 14,
      capturedAt: '2026-12-14T13:59:55.000Z',
      detectedCount: 1,
      maxConfidence: 0.78,
      reporterNotes: 'Trotoar timur Simpang Lima',
      reporterName: 'Budi Warga',
      reporterContact: '08123456789',
    },
  });

  assert.ok(res.reportCode.startsWith('PUB-'));
  assert.equal(res.status, 'NEED_ACTION');
  assert.equal(res.regionCity, 'Kota Semarang');
  assert.equal(res.locationTrustLevel, 'HIGH');
  assert.equal(storedReports.length, 1);
  assert.equal(storedReports[0]?.source, 'PUBLIC_REPORT');
  assert.equal(storedReports[0]?.cameraId, null);
  assert.equal(storedReports[0]?.assignedTeamId, 'team-smg-tengah');
  assert.equal(storedReports[0]?.detectedCount, 2); // Diangkat oleh estimasi Gemini

  // Cek tracking endpoint TIDAK membocorkan beforeImageUrl, reporterName, atau reporterContact
  const tracked = await service.trackPublicReport(res.reportCode.toLowerCase());
  assert.equal(tracked.reportCode, res.reportCode);
  assert.equal(tracked.regionCity, 'Kota Semarang');
  assert.equal('beforeImageUrl' in tracked, false);
  assert.equal('reporterContact' in tracked, false);
  assert.equal('reporterName' in tracked, false);
  assert.equal(tracked.timeline.length, 1);

  // Duplicate foto sama dalam 24 jam ditolak walau pakai sesi baru
  const session2 = service.issueCaptureSession('127.0.0.1');
  await assert.rejects(
    () =>
      service.submitPublicReport({
        clientIp: '127.0.0.1',
        file: fakeJpegFile('pkl-simpang-lima'),
        payload: {
          captureToken: session2.captureToken,
          lat: -6.9896,
          lng: 110.4228,
          gpsAccuracyMeters: 14,
          capturedAt: '2026-12-14T13:59:58.000Z',
          detectedCount: 1,
          maxConfidence: 0.78,
        },
      }),
    (err: unknown) => err instanceof AppError && err.code === 'DUPLICATE_PHOTO',
  );
});

test('submitPublicReport menolak koordinat di luar wilayah layanan dan foto yang ditolak Gemini Vision', async () => {
  // Failure 1: Di luar wilayah Indonesia -> ditolak OUT_OF_SERVICE_AREA
  const envOut = createInMemoryPublicEnv();
  const s1 = envOut.service.issueCaptureSession('127.0.0.1');
  await assert.rejects(
    () =>
      envOut.service.submitPublicReport({
        clientIp: '127.0.0.1',
        file: fakeJpegFile('outside-indonesia'),
        payload: {
          captureToken: s1.captureToken,
          lat: 35.68,
          lng: 139.76,
          gpsAccuracyMeters: 22,
          capturedAt: '2026-12-14T13:59:55.000Z',
          detectedCount: 1,
          maxConfidence: 0.8,
        },
      }),
    (err: unknown) => err instanceof AppError && err.code === 'OUT_OF_SERVICE_AREA',
  );

  // Fallback Indonesia luar radius 50 km (mis. Bandung) -> tetap diterima & dirutekan ke region terdekat
  const envFallback = createInMemoryPublicEnv();
  const sFallback = envFallback.service.issueCaptureSession('127.0.0.1');
  const fbRes = await envFallback.service.submitPublicReport({
    clientIp: '127.0.0.1',
    file: fakeJpegFile('bandung-fallback'),
    payload: {
      captureToken: sFallback.captureToken,
      lat: -6.9175,
      lng: 107.6191,
      gpsAccuracyMeters: 18,
      capturedAt: '2026-12-14T13:59:55.000Z',
      detectedCount: 1,
      maxConfidence: 0.82,
    },
  });
  assert.equal(fbRes.status, 'NEED_ACTION');
  assert.equal(fbRes.regionCity, 'Kota Jakarta Pusat');
  assert.match(fbRes.address, /Luar Radius/);
  const fbTrack = await envFallback.service.trackPublicReport(fbRes.reportCode);
  assert.match(fbTrack.timeline[0]?.note ?? '', /Luar radius 50 km/);

  // Failure 2: Gemini Vision menolak karena bukan pelanggaran PKL
  const envFp = createInMemoryPublicEnv({ aiStatus: 'REJECTED_FALSE_POSITIVE' });
  const s2 = envFp.service.issueCaptureSession('127.0.0.1');
  await assert.rejects(
    () =>
      envFp.service.submitPublicReport({
        clientIp: '127.0.0.1',
        file: fakeJpegFile('not-pkl'),
        payload: {
          captureToken: s2.captureToken,
          lat: -6.9896,
          lng: 110.4228,
          gpsAccuracyMeters: 22,
          capturedAt: '2026-12-14T13:59:55.000Z',
          detectedCount: 1,
          maxConfidence: 0.55,
        },
      }),
    (err: unknown) => err instanceof AppError && err.code === 'NOT_A_PKL_VIOLATION',
  );
  assert.equal(envFp.storedReports.length, 0);
});

test('submitPublicReport menyimpan yoloBoxes ke AuditLog.metadata dan skema menolak koordinat invalid', async () => {
  const { service, storedAudits } = createInMemoryPublicEnv({ aiStatus: 'FALLBACK_UNVERIFIED' });
  const session = service.issueCaptureSession('127.0.0.1');

  const parsedValid = publicReportSubmitSchema.safeParse({
    captureToken: session.captureToken,
    lat: -6.9896,
    lng: 110.4228,
    gpsAccuracyMeters: 15,
    capturedAt: '2026-12-14T13:59:55.000Z',
    detectedCount: 1,
    maxConfidence: 0.86,
    yoloBoxes: [
      { x1: 0.12, y1: 0.25, x2: 0.45, y2: 0.78, confidence: 0.86, label: 'Gerobak PKL' },
    ],
  });
  assert.equal(parsedValid.success, true);

  await service.submitPublicReport({
    clientIp: '127.0.0.1',
    file: fakeJpegFile('pkl-yolo-box'),
    payload: parsedValid.data!,
  });

  const savedBoxes = (storedAudits[0]?.log.metadata as { yoloBoxes?: unknown[] } | null)?.yoloBoxes;
  assert.equal(Array.isArray(savedBoxes), true);
  assert.equal(savedBoxes?.length, 1);

  // Edge case 1: koordinat di luar 0..1 ditolak skema
  const outOfRange = publicReportSubmitSchema.safeParse({
    captureToken: session.captureToken,
    lat: -6.9896,
    lng: 110.4228,
    gpsAccuracyMeters: 15,
    capturedAt: '2026-12-14T13:59:55.000Z',
    yoloBoxes: [{ x1: -0.1, y1: 0.2, x2: 1.2, y2: 0.8 }],
  });
  assert.equal(outOfRange.success, false);

  // Edge case 2: lebih dari 20 box ditolak skema
  const tooMany = publicReportSubmitSchema.safeParse({
    captureToken: session.captureToken,
    lat: -6.9896,
    lng: 110.4228,
    gpsAccuracyMeters: 15,
    capturedAt: '2026-12-14T13:59:55.000Z',
    yoloBoxes: Array.from({ length: 21 }, () => ({ x1: 0.1, y1: 0.1, x2: 0.2, y2: 0.2 })),
  });
  assert.equal(tooMany.success, false);
});

test('submitPublicReport menolak foto yang tidak mendeteksi gerobak (0 deteksi atau fallback tanpa yoloBoxes)', async () => {
  // 1. detectedCount = 0 atau yoloBoxes = [] langsung ditolak 422
  const envZero = createInMemoryPublicEnv({ aiStatus: 'VERIFIED_VALID' });
  const sZero = envZero.service.issueCaptureSession('127.0.0.1');
  await assert.rejects(
    () =>
      envZero.service.submitPublicReport({
        clientIp: '127.0.0.1',
        file: fakeJpegFile('selfie-no-gerobak'),
        payload: {
          captureToken: sZero.captureToken,
          lat: -6.9896,
          lng: 110.4229,
          gpsAccuracyMeters: 20,
          capturedAt: '2026-12-14T13:59:55.000Z',
          detectedCount: 0,
          maxConfidence: 0,
          yoloBoxes: [],
        },
      }),
    (err: unknown) => err instanceof AppError && err.status === 422 && err.code === 'NOT_A_PKL_VIOLATION',
  );
  assert.equal(envZero.storedReports.length, 0);

  // 2. Gemini FALLBACK_UNVERIFIED tanpa yoloBoxes juga ditolak 422
  const envFallbackNoBox = createInMemoryPublicEnv({ aiStatus: 'FALLBACK_UNVERIFIED' });
  const sFb = envFallbackNoBox.service.issueCaptureSession('127.0.0.1');
  await assert.rejects(
    () =>
      envFallbackNoBox.service.submitPublicReport({
        clientIp: '127.0.0.1',
        file: fakeJpegFile('selfie-fallback-nobox'),
        payload: {
          captureToken: sFb.captureToken,
          lat: -6.9896,
          lng: 110.4229,
          gpsAccuracyMeters: 20,
          capturedAt: '2026-12-14T13:59:55.000Z',
          detectedCount: 1,
          maxConfidence: 0,
        },
      }),
    (err: unknown) => err instanceof AppError && err.status === 422 && err.code === 'NOT_A_PKL_VIOLATION',
  );
  assert.equal(envFallbackNoBox.storedReports.length, 0);
});
