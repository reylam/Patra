import assert from 'node:assert/strict';
import test from 'node:test';
import { parsePublicYoloOutput } from './publicYoloParse.ts';

function buildRawSingleClass(
  anchors: Array<{ cx: number; cy: number; bw: number; bh: number; score: number }>,
): Float32Array {
  const n = anchors.length;
  const buf = new Float32Array(5 * n);
  anchors.forEach((a, i) => {
    buf[i] = a.cx;
    buf[n + i] = a.cy;
    buf[2 * n + i] = a.bw;
    buf[3 * n + i] = a.bh;
    buf[4 * n + i] = a.score;
  });
  return buf;
}

test('parsePublicYoloOutput mendeteksi gerobak eye-level ukuran besar (> 40% frame) dan menerapkan NMS', () => {
  // Simulasi foto kamera HP 640x640 tanpa padding (scale=1, padX=0, padY=0)
  // Objek mengisi ~49% frame (0.70 x 0.70): wajib lolos (tidak dibuang batas CCTV 15%)
  const data = buildRawSingleClass([
    { cx: 320, cy: 320, bw: 448, bh: 448, score: 0.89 },
    { cx: 324, cy: 318, bw: 440, bh: 442, score: 0.71 },
  ]);

  const dets = parsePublicYoloOutput(data, [1, 5, 2], 640, 640, 1, 0, 0);
  assert.equal(dets.length, 1);
  assert.equal(dets[0]?.className, 'PKL');
  assert.equal(dets[0]?.confidence, 0.89);
});

test('parsePublicYoloOutput mengabaikan skor rendah dan input tensor kosong/tidak valid', () => {
  const lowConf = buildRawSingleClass([
    { cx: 320, cy: 320, bw: 200, bh: 200, score: 0.25 },
  ]);
  assert.equal(
    parsePublicYoloOutput(lowConf, [1, 5, 1], 640, 640, 1, 0, 0).length,
    0,
  );

  // Edge case: dimensi gambar tidak valid (0) -> tidak throw & kembalikan array kosong
  assert.equal(
    parsePublicYoloOutput(new Float32Array(0), [1, 5, 0], 0, 0, 1, 0, 0).length,
    0,
  );
});

test('parsePublicYoloOutput menolak kotak raksasa detect-everything (area > 60% / sisi > 85%) seperti FP selfie close-up', () => {
  // Simulasi FP wajah close-up mengisi 64% area (0.80 x 0.80) atau lebar 88% frame
  const giantBoxes = buildRawSingleClass([
    { cx: 320, cy: 320, bw: 512, bh: 512, score: 0.82 }, // area 64% > 60%
    { cx: 320, cy: 320, bw: 563, bh: 320, score: 0.85 }, // width 88% > 85%
    { cx: 300, cy: 340, bw: 320, bh: 320, score: 0.78 }, // gerobak eye-level valid: 25% area
  ]);

  const dets = parsePublicYoloOutput(giantBoxes, [1, 5, 3], 640, 640, 1, 0, 0);
  assert.equal(dets.length, 1);
  assert.equal(dets[0]?.confidence, 0.78);
});
