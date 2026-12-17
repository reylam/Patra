import type { PublicCityItem, PublicLocationTrustLevel } from '@/types';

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
export const MAX_SERVICE_AREA_METERS = 50_000;

export type PublicRegionMatch =
  | {
      matched: true;
      city: PublicCityItem;
      satpolAgencyName: string;
      distanceMeters: number;
    }
  | {
      matched: false;
      nearestCity: PublicCityItem | null;
      distanceMeters: number | null;
    };

export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6_371_000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function resolveNearestPublicRegion(
  lat: number,
  lon: number,
  cities: ReadonlyArray<PublicCityItem>,
  maxDistanceMeters = MAX_SERVICE_AREA_METERS,
): PublicRegionMatch {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || cities.length === 0) {
    return { matched: false, nearestCity: null, distanceMeters: null };
  }

  let nearest = cities[0]!;
  let minDistance = haversineMeters(lat, lon, nearest.centerLat, nearest.centerLng);
  for (let i = 1; i < cities.length; i++) {
    const candidate = cities[i]!;
    const dist = haversineMeters(lat, lon, candidate.centerLat, candidate.centerLng);
    if (dist < minDistance) {
      minDistance = dist;
      nearest = candidate;
    }
  }

  if (minDistance > maxDistanceMeters) {
    return {
      matched: false,
      nearestCity: nearest,
      distanceMeters: minDistance,
    };
  }

  return {
    matched: true,
    city: nearest,
    satpolAgencyName: nearest.satpolAgencyName?.trim() || `Satpol PP ${nearest.city}`,
    distanceMeters: minDistance,
  };
}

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
