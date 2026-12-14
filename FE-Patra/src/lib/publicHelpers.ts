import type { GeoLngLat, PublicAuditFeedItemDto, PublicCityItem } from '@/types';

/**
 * Menormalkan parameter kota untuk query /api/public/*.
 * Nilai kosong, "all", atau "Semua Kota" dikembalikan sebagai undefined (lintas semua kota).
 */
export function normalizeCityParam(
  city: string | null | undefined,
): string | undefined {
  const trimmed = city?.trim();
  if (!trimmed) return undefined;
  const lower = trimmed.toLowerCase();
  if (lower === 'all' || lower === 'semua kota') {
    return undefined;
  }
  return trimmed;
}

/**
 * Mengonversi array titik GeoJSON [lng, lat] menjadi tuple Leaflet [lat, lng].
 * Titik tidak valid diabaikan; poligon dengan < 3 titik valid mengembalikan [].
 */
export function toLeafletPolygonLatLngs(
  points: GeoLngLat[] | null | undefined,
): [number, number][] {
  if (!Array.isArray(points) || points.length < 3) return [];

  const valid: [number, number][] = [];
  for (const pt of points) {
    if (!Array.isArray(pt) || pt.length < 2) continue;
    const lng = Number(pt[0]);
    const lat = Number(pt[1]);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      continue;
    }
    valid.push([lat, lng]);
  }

  return valid.length >= 3 ? valid : [];
}

export type AuditStageState = 'done' | 'active' | 'revision' | 'pending';

export interface PublicAuditStageView {
  key: 'detect' | 'action' | 'validate';
  label: string;
  state: AuditStageState;
  timestamp: string | null;
}

/**
 * Menghasilkan 3 tahap akuntabilitas SDG 16 untuk kartu Public Audit Feed.
 */
export function buildPublicAuditStages(
  item: PublicAuditFeedItemDto,
): PublicAuditStageView[] {
  const hasAction = Boolean(item.actionSubmittedAt);
  const isValidated = item.status === 'VALIDATED';
  const isRevision = item.status === 'NEEDS_REVISION';

  let actionState: AuditStageState = 'active';
  if (isValidated || item.status === 'PENDING_VALIDATION') {
    actionState = 'done';
  } else if (isRevision) {
    actionState = 'active';
  }

  let validateState: AuditStageState = 'pending';
  if (isValidated) {
    validateState = 'done';
  } else if (isRevision) {
    validateState = 'revision';
  } else if (item.status === 'PENDING_VALIDATION') {
    validateState = 'active';
  }

  return [
    {
      key: 'detect',
      label: 'Deteksi AI',
      state: 'done',
      timestamp: item.detectedAt,
    },
    {
      key: 'action',
      label: hasAction ? 'Penindakan Satpol PP' : 'Menunggu Satpol PP',
      state: actionState,
      timestamp: item.actionSubmittedAt,
    },
    {
      key: 'validate',
      label: isRevision
        ? 'Perlu Revisi Bukti'
        : isValidated
          ? 'Tervalidasi Dinas'
          : 'Validasi Dinas UMKM',
      state: validateState,
      timestamp: item.validatedAt,
    },
  ];
}

const FORBIDDEN_PHOTO_KEYS = new Set(['beforeImageUrl', 'afterImageUrl']);

/**
 * Memeriksa secara rekursif apakah payload publik membocorkan URL foto mentah.
 */
export function containsPublicPhotoLeak(payload: unknown): boolean {
  if (payload === null || payload === undefined || typeof payload !== 'object') {
    return false;
  }

  if (Array.isArray(payload)) {
    return payload.some((entry) => containsPublicPhotoLeak(entry));
  }

  for (const [key, value] of Object.entries(payload as Record<string, unknown>)) {
    if (FORBIDDEN_PHOTO_KEYS.has(key)) {
      return true;
    }
    if (containsPublicPhotoLeak(value)) {
      return true;
    }
  }
  return false;
}

export interface PartitionedCityList {
  hasQuery: boolean;
  suggestions: PublicCityItem[];
  others: PublicCityItem[];
}

/**
 * Memisahkan daftar wilayah menjadi saran pencarian yang relevan di bagian atas
 * sambil tetap mempertahankan sisa daftar wilayah agar pengguna tetap bisa menjelajah semua kota.
 */
export function partitionCitySuggestions(
  cities: PublicCityItem[],
  rawQuery: string,
): PartitionedCityList {
  const q = rawQuery.trim().toLowerCase();
  if (!q) {
    return {
      hasQuery: false,
      suggestions: [],
      others: cities,
    };
  }

  const scored: Array<{ item: PublicCityItem; rank: number }> = [];
  const others: PublicCityItem[] = [];

  for (const item of cities) {
    const cityLower = item.city.toLowerCase();
    const provLower = item.province.toLowerCase();
    const codeLower = item.code.toLowerCase();
    const combinedLower = `${cityLower}, ${provLower}`;

    let rank = -1;
    if (cityLower.startsWith(q)) {
      rank = 0;
    } else if (cityLower.includes(q)) {
      rank = 1;
    } else if (provLower.startsWith(q)) {
      rank = 2;
    } else if (provLower.includes(q) || codeLower.includes(q) || combinedLower.includes(q)) {
      rank = 3;
    }

    if (rank >= 0) {
      scored.push({ item, rank });
    } else {
      others.push(item);
    }
  }

  scored.sort(
    (a, b) => a.rank - b.rank || a.item.city.localeCompare(b.item.city),
  );

  return {
    hasQuery: true,
    suggestions: scored.map((entry) => entry.item),
    others,
  };
}

const wibClockFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jakarta',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/**
 * Memformat ISO timestamp menjadi jam WIB ringkas (mis. "08:19 WIB") untuk tabel Timeline publik.
 */
export function formatWibClockTime(iso: string | null | undefined): string {
  if (!iso) return '-';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '-';
  const hhmm = wibClockFormatter.format(date).replace('.', ':');
  return `${hhmm} WIB`;
}

export type TimelineCellTone = 'primary' | 'amber' | 'danger';

export interface PublicTimelineRowView {
  location: string;
  detectedTime: string;
  satpol: { text: string; tone: TimelineCellTone };
  dinas: { text: string; tone: TimelineCellTone };
}

/**
 * Memetakan PublicAuditFeedItemDto ke 4 kolom tabel Public Timeline secara valid dan konsisten dengan ReportStatus.
 */
export function resolvePublicTimelineRow(
  item: PublicAuditFeedItemDto,
): PublicTimelineRowView {
  const location = item.address?.trim() || item.city?.trim() || '-';
  const detectedTime = formatWibClockTime(item.detectedAt);

  let satpol: PublicTimelineRowView['satpol'];
  let dinas: PublicTimelineRowView['dinas'];

  switch (item.status) {
    case 'NEED_ACTION':
      satpol = { text: 'Belum Ditindak', tone: 'danger' };
      dinas = { text: 'Belum Tervalidasi', tone: 'danger' };
      break;
    case 'NEEDS_REVISION':
      satpol = { text: 'Sedang Dalam Penindakan', tone: 'amber' };
      dinas = { text: 'Belum Tervalidasi', tone: 'danger' };
      break;
    case 'PENDING_VALIDATION': {
      const actionTime = formatWibClockTime(item.actionSubmittedAt);
      satpol = {
        text: actionTime === '-' ? 'Sudah Ditindak' : actionTime,
        tone: 'primary',
      };
      dinas = { text: 'Sedang Dalam Pengecekan', tone: 'amber' };
      break;
    }
    case 'VALIDATED': {
      const actionTime = formatWibClockTime(item.actionSubmittedAt);
      const validTime = formatWibClockTime(item.validatedAt);
      satpol = {
        text: actionTime === '-' ? 'Sudah Ditindak' : actionTime,
        tone: 'primary',
      };
      dinas = {
        text: validTime === '-' ? 'Tervalidasi' : validTime,
        tone: 'primary',
      };
      break;
    }
  }

  return { location, detectedTime, satpol, dinas };
}

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export interface RenderedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Menghitung sub-area sumber video yang benar-benar tampak di viewfinder `object-cover`
 * agar foto yang dijepret dan dikirim ke YOLO 100% sesuai layar yang dibidik pengguna.
 */
export function computeObjectCoverCrop(
  srcW: number,
  srcH: number,
  viewW: number,
  viewH: number,
): CropRect {
  if (srcW <= 0 || srcH <= 0 || viewW <= 0 || viewH <= 0) {
    return { sx: 0, sy: 0, sw: Math.max(0, srcW), sh: Math.max(0, srcH) };
  }
  const srcAspect = srcW / srcH;
  const viewAspect = viewW / viewH;
  if (Math.abs(srcAspect - viewAspect) < 1e-4) {
    return { sx: 0, sy: 0, sw: srcW, sh: srcH };
  }
  if (srcAspect > viewAspect) {
    const sw = srcH * viewAspect;
    return { sx: (srcW - sw) / 2, sy: 0, sw, sh: srcH };
  }
  const sh = srcW / viewAspect;
  return { sx: 0, sy: (srcH - sh) / 2, sw: srcW, sh };
}

/**
 * Menghitung posisi dan ukuran konten gambar sebenarnya di dalam elemen `<img>` `object-contain`
 * agar overlay bounding box tidak meleset ke area letterbox/pillarbox di luar foto.
 */
export function computeObjectContainRect(
  natW: number,
  natH: number,
  boxW: number,
  boxH: number,
): RenderedRect {
  if (natW <= 0 || natH <= 0 || boxW <= 0 || boxH <= 0) {
    return { x: 0, y: 0, width: Math.max(0, boxW), height: Math.max(0, boxH) };
  }
  const fitScale = Math.min(boxW / natW, boxH / natH);
  const width = natW * fitScale;
  const height = natH * fitScale;
  return {
    x: (boxW - width) / 2,
    y: (boxH - height) / 2,
    width,
    height,
  };
}
