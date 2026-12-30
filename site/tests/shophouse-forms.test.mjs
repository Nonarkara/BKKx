import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildShophouse, GROUND_M, ringOf, STYLES, UPPER_M } from '../app/atlas/[district]/shophouse-geometry.ts';
import { toLocal } from '../app/atlas/[district]/heritage-forms.ts';

const data = (n) => JSON.parse(readFileSync(new URL(`../public/data/${n}`, import.meta.url), 'utf8'));
const shops = data('bkk-shophouse-forms.json');
const forms = shops.forms;
const candidates = data('bangkok-rowhouse-footprint-candidates.geojson').features.map((f) => f.properties);
const detail = new Map(data('bkk-heritage-detail.geojson').features.map((f) => [f.properties.id, f]));
const cluster = new Map(candidates.map((p) => [p.detail_box_id ?? p.overture_id, p]));
const style = (f) => STYLES[f.s];

test('one building, one body: no shophouse replaces a landmark form or a hidden box', () => {
  assert.equal(new Set(forms.map((f) => f.id)).size, forms.length);
  const landmarks = new Set(data('bkk-heritage-forms.json').forms.flatMap((f) => f.replaces.detail));
  assert.ok(forms.every((f) => !landmarks.has(f.id)));
  assert.ok(forms.filter((f) => f.g === 0).every((f) => detail.has(f.id) && detail.get(f.id).properties.hide_3d !== true));
});

test('only screened candidates and tagged shop buildings are drawn as shophouses', () => {
  for (const f of forms) {
    if (cluster.has(f.id)) continue;
    assert.ok(['terrace', 'commercial', 'retail'].includes(detail.get(f.id)?.properties.building), f.id);
  }
});

test('a period is claimed only where the cluster record gives one', () => {
  for (const f of forms) {
    const c = cluster.get(f.id);
    if (style(f) === 'tile') assert.ok(c && f.n <= 2, `${f.id}: a pre-1936 roof needs a documented cluster and at most two storeys`);
    if (style(f) === 'timber') assert.ok(['hua-takhe', 'nong-chok-old-market', 'khlong-bang-luang'].includes(c?.cluster_slug), f.id);
    // Nobody counted the storeys and nothing dates it: no era.
    if (!c && !['osm', 'override-id'].includes(detail.get(f.id).properties.height_source)) assert.equal(style(f), 'plain', f.id);
  }
});

test('storeys and wall heights are the numbers the atlas already publishes', () => {
  for (const f of forms.filter((q) => q.g === 1)) {
    const floors = Number(cluster.get(f.id).num_floors) || 2;
    assert.equal(f.n, Math.min(12, floors));
    assert.ok(Math.abs(f.h - (GROUND_M + UPPER_M * (f.n - 1))) < 0.06, f.id);
  }
});

test('every wall has a code, almost every building a street front, and meshes are finite', () => {
  assert.ok(forms.every((f) => f.w.length === f.r.length / 2 && /^[swx]+$/.test(f.w)));
  assert.ok(forms.filter((f) => f.w.includes('s')).length > forms.length * 0.98);
  let triangles = 0;
  for (const f of forms) {
    const m = buildShophouse(f);
    assert.ok(m.positions.every(Number.isFinite), f.id);
    assert.equal(m.faces.length / 4, m.positions.length / 3);
    triangles += m.positions.length / 9;
  }
  assert.ok(triangles < 120_000, `${triangles} triangles: windows belong in the shader`);
});

test('a shophouse stands on its own footprint', () => {
  for (const f of forms.filter((q) => q.g === 0).slice(0, 200)) {
    const g = detail.get(f.id).geometry;
    const [x, y] = toLocal(g.type === 'Polygon' ? g.coordinates[0][0] : g.coordinates[0][0][0]);
    if (g.type !== 'Polygon') continue;
    const [px, py] = ringOf(f)[0];
    assert.ok(Math.hypot(px - x, py - y) < 0.15, f.id);
  }
});
