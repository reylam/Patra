import type { PublicLocationTrustLevel } from '@/types';

export interface DeviceLocation {
  lat: number;
  lon: number;
  accuracy: number;
  timestamp: number;
}

export const GOOD_ACCURACY_METERS = 30;
export const LOW_ACCURACY_METERS = 100;
export const MAX_ALLOWED_ACCURACY_METERS = 150;
export const MAX_FIX_AGE_MS = 15_000;

export type DeviceLocationValidationResult =
  | { ok: true; trustLevel: PublicLocationTrustLevel }
  | { ok: false; reason: string };

export function formatCoordinate(lat: number, lon: number): string {
  return `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
}

export function formatAccuracy(meters: number): string {
  return meters < 1000
    ? `±${Math.round(meters)} m`
    : `±${(meters / 1000).toFixed(1)} km`;
}

export function toDeviceLocation(position: GeolocationPosition): DeviceLocation {
  return {
    lat: position.coords.latitude,
    lon: position.coords.longitude,
    accuracy: position.coords.accuracy,
    timestamp: position.timestamp,
  };
}

export function classifyGpsAccuracy(
  accuracyMeters: number,
): PublicLocationTrustLevel {
  if (accuracyMeters <= GOOD_ACCURACY_METERS) return 'HIGH';
  if (accuracyMeters <= LOW_ACCURACY_METERS) return 'MEDIUM';
  return 'LOW';
}

export function validateLiveDeviceLocation(
  loc: DeviceLocation | null | undefined,
  nowMs = Date.now(),
): DeviceLocationValidationResult {
  if (!loc) {
    return {
      ok: false,
      reason: 'Lokasi GPS belum terkunci. Pastikan izin lokasi aktif.',
    };
  }
  if (
    !Number.isFinite(loc.lat) ||
    !Number.isFinite(loc.lon) ||
    loc.lat < -90 ||
    loc.lat > 90 ||
    loc.lon < -180 ||
    loc.lon > 180
  ) {
    return { ok: false, reason: 'Koordinat GPS perangkat tidak valid.' };
  }
  if (Math.abs(loc.lat) < 0.0001 && Math.abs(loc.lon) < 0.0001) {
    return { ok: false, reason: 'Koordinat GPS (0, 0) tidak valid.' };
  }
  if (!Number.isFinite(loc.accuracy) || loc.accuracy <= 0) {
    return {
      ok: false,
      reason:
        'Akurasi GPS terdeteksi 0 m (lokasi tidak valid/tiruan). Gunakan GPS asli.',
    };
  }
  if (loc.accuracy > MAX_ALLOWED_ACCURACY_METERS) {
    return {
      ok: false,
      reason: `Akurasi GPS terlalu lemah (${formatAccuracy(loc.accuracy)}). Dibutuhkan ≤ ${MAX_ALLOWED_ACCURACY_METERS} m.`,
    };
  }
  if (!Number.isFinite(loc.timestamp) || nowMs - loc.timestamp > MAX_FIX_AGE_MS) {
    return {
      ok: false,
      reason: 'Sinyal GPS usang (> 15 detik). Menunggu pembaruan lokasi terbaru...',
    };
  }

  return {
    ok: true,
    trustLevel: classifyGpsAccuracy(loc.accuracy),
  };
}
