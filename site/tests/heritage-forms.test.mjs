import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildForm, classify, coverRects, fitRect, earClip, toLocal, openRing, toLngLat } from '../app/atlas/[district]/heritage-forms.ts';

const forms = JSON.parse(readFileSync(new URL('../public/data/bkk-heritage-forms.json', import.meta.url), 'utf8')).forms;
const byName = (n) => forms.find((f) => f.name === n);

test('the buildings that define Rattanakosin get their own form, not a box', () => {
  assert.equal(byName('พระศรีรัตนเจดีย์')?.kind, 'chedi');
  assert.equal(byName('พระศรีรัตนเจดีย์')?.finish, 'gold');
  assert.equal(byName('พระมณฑป')?.kind, 'mondop');
  assert.equal(byName('ปราสาทพระเทพบิดร')?.kind, 'prasat');
  // Wat Phra Kaew's eight Phra Atthamaha Chedi are prangs, though named chedi.
  assert.equal(byName('พระสัมมาสัมพุทธมหาเจดีย์')?.kind, 'prang');
  assert.equal(forms.filter((f) => /^form-wat-arun-(central|satellite)/.test(f.id)).length, 5);
  assert.equal(forms.filter((f) => f.id.startsWith('form-wat-arun-mondop')).length, 4);
  assert.equal(byName('พระอุโบสถ')?.kind, 'hall');
});

test('names decide before shapes; a named non-temple building is never given a temple roof', () => {
  const ring = [[100.5, 13.75], [100.5003, 13.75], [100.5003, 13.7501], [100.5, 13.7501], [100.5, 13.75]];
  const f = (props) => ({ geometry: { type: 'Polygon', coordinates: [ring] }, properties: { id: 'x', building: 'temple', render_height: 16, ...props } });
  assert.equal(classify(f({ name: 'โรงเรียนพุทธศาสนา' })), null);
  assert.equal(classify(f({ name: 'พระที่นั่งอิศเรศราชนุสรณ์' })), null, 'throne halls without ปราสาท may be European; style unknown');
  assert.equal(classify(f({ name: null }))?.kind, 'hall', 'an unnamed long temple building reads as a hall');
  assert.equal(classify(f({ name: null, render_height: 1 })), null, 'too low to carry a form');
});

test('a mondop name is never claimed by the hall rule', () => {
  // มณเฑียร (scripture repository) is a mondop. Its name begins "หอ", and the
  // hall rule for "หอพระ" sits *after* the mondop rule, so a missing spelling
  // does not fail loudly — it quietly becomes a hall, or matches nothing and
  // disappears from the published file. Both happened:
  //   หอพระธาตุมณเฑียร  was published as kind "hall"
  //   หอมณเฑียรธรรม   matched no rule at all and was dropped from the file
  const ring = [[100.5, 13.75], [100.5003, 13.75], [100.5003, 13.7501], [100.5, 13.7501], [100.5, 13.75]];
  const f = (name) => ({ geometry: { type: 'Polygon', coordinates: [ring] }, properties: { id: 'x', building: 'temple', render_height: 16, name } });
  for (const name of ['พระมณฑป', 'มณฑป', 'หอพระธาตุมณเฑียร', 'หอมณเฑียรธรรม', 'หอมณเฑียรวัดสุทัศน', 'หอระฆัง', 'หอไตร']) {
    assert.equal(classify(f(name))?.kind, 'mondop', `${name} must read as a mondop`);
  }
});

test('the published file agrees: no mondop name is shipped as another form', () => {
  // Assert on the artefact, not just the function — the defect that shipped was
  // baked into bkk-heritage-forms.json, and a classifier test alone would not
  // have caught a stale or hand-edited data file.
  for (const f of forms) {
    if (!f.name) continue;
    if (/มณฑป|มณเฑียร/.test(f.name)) {
      assert.equal(f.kind, 'mondop', `${f.name} is published as ${f.kind}`);
    }
  }
  // And the building that was dropped entirely must be back.
  assert.ok(byName('หอมณเฑียรธรรม'), 'หอมณเฑียรธรรม must be present in the published forms');
  assert.equal(byName('หอมณเฑียรธรรม')?.kind, 'mondop');
  assert.equal(byName('หอพระธาตุมณเฑียร')?.kind, 'mondop');
});

test('every form builds finite geometry that stays inside its envelope', () => {
  for (const spec of forms) {
    const { positions, colors, mats } = buildForm(spec);
    assert.equal(mats.length * 3, positions.length, spec.id);
    assert.ok(positions.length > 0 && positions.length % 9 === 0, spec.id);
    assert.equal(colors.length, positions.length, spec.id);
    let zMax = -Infinity, zMin = Infinity;
    for (let i = 2; i < positions.length; i += 3) { zMax = Math.max(zMax, positions[i]); zMin = Math.min(zMin, positions[i]); }
    assert.ok(positions.every(Number.isFinite), spec.id);
    assert.ok(zMin >= spec.base - 0.01, `${spec.id} below its base`);
    // Chofa, finials and tridents end at the recorded height, not above it.
    // Merlons alone stand on a fort's wall, and stay under its pavilion.
    assert.ok(zMax <= spec.base + spec.height + 0.05, `${spec.id} taller than its envelope (${zMax.toFixed(1)} > ${(spec.base + spec.height).toFixed(1)})`);
  }
});

test('geometry primitives: oriented rectangle and ear clipping', () => {
  const rot = (a) => [[0, 0], [20, 0], [20, 8], [0, 8]].map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
  const r = fitRect(rot(0.6));
  assert.ok(Math.abs(r.hl - 10) < 1e-6 && Math.abs(r.hw - 4) < 1e-6);
  assert.equal(earClip([[0, 0], [4, 0], [4, 4], [2, 1], [0, 4]]).length, 3, 'a concave pentagon is three triangles');
  assert.deepEqual(openRing([[1, 1], [2, 2], [1, 1]]), [[1, 1], [2, 2]]);
  assert.ok(Math.abs(toLocal([100.5028, 13.7511])[0]) < 1e-9);
});

test("all eight of Wat Phra Kaew's Atthamaha towers are prangs, each in its own glaze", () => {
  // Two are spelled differently in OpenStreetMap (กฤษฎา, อริยเมตตะ) and were
  // drawn as bell chedis among six grey prangs.
  const eight = forms.filter((f) => /^2348299[1-8]$/.test(f.osmId ?? ''));
  assert.equal(eight.length, 8);
  assert.ok(eight.every((f) => f.kind === 'prang' && f.formSource), eight.map((f) => `${f.name}: ${f.kind}`).join());
  assert.equal(new Set(eight.map((f) => f.glaze)).size, 8);
});

test("nothing small round Wat Phra Kaew's ubosot stands taller than its walls", () => {
  const rai = forms.filter((f) => f.kind === 'sala' && f.tile === 'blue');
  assert.ok(rai.length >= 12, `${rai.length} of the twelve ศาลาราย`);
  assert.ok(rai.every((f) => f.height < 9), 'a 5 m pavilion was drawn 14 m tall');
  assert.equal(forms.find((f) => f.osmId === '23482983').tile, 'blue');
});

test('the Chakri group is three connected halls, a spire on each', () => {
  const group = forms.filter((f) => f.id.startsWith('form-chakri'));
  assert.deepEqual(group.map((f) => f.kind), ['palace', 'palace', 'palace']);
  assert.ok(byName('พระที่นั่งจักรีมหาปราสาท'), 'OpenStreetMap leaves the central footprint unnamed');
  assert.equal(new Set(group.map((f) => f.spireAt.join())).size, 3);
});

test("Wat Pho's small chedis stand as chedis, and a shared base is a base", () => {
  const near = forms.filter((f) => f.confidence === 'identified' && /เจดีย์/.test(f.name ?? ''));
  const small = near.filter((f) => f.kind === 'chedi');
  // Published count: 71 พระเจดีย์ราย and 20 in groups of five. The map holds most.
  assert.ok(small.length >= 80 && small.length <= 91, `${small.length} small chedis`);
  assert.ok(small.every((f) => f.height < 18));
  assert.ok(near.filter((f) => f.kind === 'platform').every((f) => f.height < 2), 'a base was drawn as a 40 m chedi');
  assert.equal(forms.filter((f) => f.kind === 'prang' && /พระมหาสถูป/.test(f.name ?? '')).length, 4);
});

test('a building that turns a corner gets a roof per wing', () => {
  const L = [[0, 0], [30, 0], [30, 8], [8, 8], [8, 30], [0, 30]];
  const wings = coverRects(L);
  assert.equal(wings.length, 2);
  assert.ok(wings.every((w) => Math.abs(w.hw - 4) < 0.6), 'each wing is 8 m wide');
  // Turned 30 degrees, the wings follow the walls, not the bounding box.
  const a = Math.PI / 6, T = L.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
  assert.ok(coverRects(T).every((w) => Math.abs(w.hw - 4) < 0.6));
});

test('no building is replaced twice, and every replaced id exists', () => {
  const ids = forms.flatMap((f) => f.replaces.detail);
  assert.equal(new Set(ids).size, ids.length);
  const data = (n) => JSON.parse(readFileSync(new URL(`../public/data/${n}`, import.meta.url), 'utf8')).features.map((f) => String(f.properties.id));
  const known = new Set([...data('bkk-heritage-detail.geojson'), ...data('bkk-landmarks.geojson')]);
  assert.deepEqual(ids.filter((i) => !known.has(i)), []);
});

test('a form stands on its own footprint, as MapLibre projects it', () => {
  // The layer scales local metres by meterInMercatorCoordinateUnits() at
  // ORIGIN, so toLocal must be that same projection, not an approximation.
  const la0 = 13.7511, lo0 = 100.5028, R = 6378137;
  const y = (lat) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
  const unit = 1 / (2 * Math.PI * R * Math.cos((la0 * Math.PI) / 180));
  for (const [lng, lat] of [[100.4888, 13.7437], [100.4932, 13.7466], [100.5148, 13.7473], [100.47, 13.72]]) {
    const [lx, ly] = toLocal([lng, lat]);
    assert.ok(Math.abs((lng - lo0) / 360 / unit - lx) < 0.01, 'east-west');
    assert.ok(Math.abs((y(la0) - y(lat)) / unit - ly) < 0.01, 'north-south');
    const back = toLngLat([lx, ly]);
    assert.ok(Math.abs(back[0] - lng) < 1e-9 && Math.abs(back[1] - lat) < 1e-9);
  }
});
