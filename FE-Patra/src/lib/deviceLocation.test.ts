import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_ALLOWED_ACCURACY_METERS,
  MAX_FIX_AGE_MS,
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
