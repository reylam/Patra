import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { WALKTHROUGH_TOURS } from './tourSteps.ts';

function collectDataTourTargets(dir: string, out = new Set<string>()): Set<string> {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectDataTourTargets(full, out);
    } else if (entry.name.endsWith('.tsx')) {
      const content = fs.readFileSync(full, 'utf8');
      for (const m of content.matchAll(/data-tour="([^"]+)"/g)) {
        if (m[1]) out.add(m[1]);
      }
    }
  }
  return out;
}

test('semua langkah walkthrough memiliki target data-tour valid dan ID unik', () => {
  const srcRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const existingTargets = collectDataTourTargets(srcRoot);
  const seenIds = new Set<string>();

  for (const tour of Object.values(WALKTHROUGH_TOURS)) {
    assert.ok(tour.steps.length > 0, `Tour ${tour.id} tidak boleh kosong`);
    for (const step of tour.steps) {
      assert.ok(!seenIds.has(step.id), `Duplikat step id: ${step.id}`);
      seenIds.add(step.id);
      assert.ok(step.title.trim().length > 0, `Title kosong pada ${step.id}`);
      assert.ok(step.description.trim().length > 0, `Description kosong pada ${step.id}`);
      assert.ok(
        existingTargets.has(step.target),
        `Target data-tour="${step.target}" pada langkah ${step.id} tidak ditemukan di src/**/*.tsx`,
      );
    }
  }
});

test('urutan langkah dasbor Dinas mengikuti urutan atas-ke-bawah dan sp-bell memiliki rute', () => {
  const dinasTargets = WALKTHROUGH_TOURS.dinas.steps.map((s) => s.target);
  const kpiIdx = dinasTargets.indexOf('dinas-kpi');
  const mapIdx = dinasTargets.indexOf('dinas-planning-map');
  const chartsIdx = dinasTargets.indexOf('dinas-charts');
  assert.ok(kpiIdx >= 0 && mapIdx > kpiIdx && chartsIdx > mapIdx);

  const spBell = WALKTHROUGH_TOURS.satpol.steps.find((s) => s.id === 'sp-bell');
  assert.equal(spBell?.route, '/satpol/laporan');
});
