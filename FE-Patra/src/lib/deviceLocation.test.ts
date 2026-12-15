import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_ALLOWED_ACCURACY_METERS,
  MAX_FIX_AGE_MS,
  resolveNearestPublicRegion,
  validateLiveDeviceLocation,
} from './deviceLocation.ts';

test('validateLiveDeviceLocation menerima GPS segar dan mengklasifikasikan HIGH / MEDIUM / LOW', () => {
  const now = 1_700_000_000_000;
  const high = validateLiveDeviceLocation(
    { lat: -6.9896, lon: 110.4228, accuracy: 12, timestamp: now - 2_000 },
    now,
  );
  assert.deepEqual(high, { ok: true, trustLevel: 'HIGH' });

  const med = validateLiveDeviceLocation(
    { lat: -6.9896, lon: 110.4228, accuracy: 80, timestamp: now - 5_000 },
    now,
  );
  assert.deepEqual(med, { ok: true, trustLevel: 'MEDIUM' });
});

test('validateLiveDeviceLocation menolak akurasi 0 (mock GPS), sinyal terlalu lemah, dan lokasi kedaluwarsa', () => {
  const now = 1_700_000_000_000;

  // Failure 1: accuracy = 0 (indikasi mock GPS / tidak valid)
  const mockZero = validateLiveDeviceLocation(
    { lat: -6.9896, lon: 110.4228, accuracy: 0, timestamp: now },
    now,
  );
  assert.equal(mockZero.ok, false);

  // Failure 2: accuracy > 150 m
  const weak = validateLiveDeviceLocation(
    {
      lat: -6.9896,
      lon: 110.4228,
      accuracy: MAX_ALLOWED_ACCURACY_METERS + 25,
      timestamp: now,
    },
    now,
  );
  assert.equal(weak.ok, false);

  // Failure 3: GPS timestamp usang (> 15 detik)
  const stale = validateLiveDeviceLocation(
    {
      lat: -6.9896,
      lon: 110.4228,
      accuracy: 15,
      timestamp: now - MAX_FIX_AGE_MS - 1_000,
    },
    now,
  );
  assert.equal(stale.ok, false);

  // Failure 4: koordinat (0, 0) atau null
  assert.equal(
    validateLiveDeviceLocation({ lat: 0, lon: 0, accuracy: 10, timestamp: now }, now).ok,
    false,
  );
  assert.equal(validateLiveDeviceLocation(null, now).ok, false);
});

test('resolveNearestPublicRegion mencocokkan kota & Satpol PP dalam 50 km dan menolak lokasi di luar wilayah', () => {
  const cities = [
    {
      id: 'reg-jkp',
      code: 'jkt-pusat',
      city: 'Kota Jakarta Pusat',
      province: 'DKI Jakarta',
      satpolAgencyName: 'Satpol PP Kota Administrasi Jakarta Pusat',
      centerLat: -6.1864,
      centerLng: 106.834,
      defaultZoom: 13,
    },
    {
      id: 'reg-smg',
      code: 'semarang',
      city: 'Kota Semarang',
      province: 'Jawa Tengah',
      centerLat: -6.9896,
      centerLng: 110.4228,
      defaultZoom: 13,
    },
  ];

  // Normal 1: Dekat Jakarta Pusat -> memakai satpolAgencyName eksplisit
  const jktMatch = resolveNearestPublicRegion(-6.19, 106.83, cities);
  assert.equal(jktMatch.matched, true);
  if (jktMatch.matched) {
    assert.equal(jktMatch.city.id, 'reg-jkp');
    assert.equal(
      jktMatch.satpolAgencyName,
      'Satpol PP Kota Administrasi Jakarta Pusat',
    );
  }

  // Normal 2: Dekat Semarang tanpa satpolAgencyName -> fallback ke "Satpol PP <city>"
  const smgMatch = resolveNearestPublicRegion(-6.992, 110.42, cities);
  assert.equal(smgMatch.matched, true);
  if (smgMatch.matched) {
    assert.equal(smgMatch.satpolAgencyName, 'Satpol PP Kota Semarang');
  }

  // Failure 1: Lokasi di luar 50 km (mis. Surabaya)
  const outside = resolveNearestPublicRegion(-7.2575, 112.7521, cities);
  assert.equal(outside.matched, false);
  if (!outside.matched) {
    assert.equal(outside.nearestCity?.id, 'reg-smg');
    assert.ok((outside.distanceMeters ?? 0) > 50_000);
  }

  // Failure 2: Daftar kota kosong
  const empty = resolveNearestPublicRegion(-6.9896, 110.4228, []);
  assert.deepEqual(empty, {
    matched: false,
    nearestCity: null,
    distanceMeters: null,
  });
});
