// Which Old Town footprints are drawn as shophouses, and how.
//
//   node --experimental-strip-types scripts/build-shophouse-forms.mjs
//
// Two groups, and nothing outside them:
//   screened  the 2,433 footprints the morphology screen already publishes as
//             UNVERIFIED shophouse candidates. Each belongs to a documented
//             cluster, whose recorded period picks the style.
//   tagged    OpenStreetMap footprints tagged terrace, commercial or retail,
//             up to 400 m2. No period is recorded, so none is claimed.
// `building=yes` and `house` stay boxes: nothing says what they are.
//
// For every wall it measures how far it is to the next building. Under 1.2 m
// is a party wall; the most open wall, preferring the one that faces the
// documented street, is the shopfront. Deterministic: CI checks the file.
import { readFileSync, writeFileSync } from "node:fs";
import { fitRect, openRing, outerRing, polygonArea, toLocal } from "../app/atlas/[district]/heritage-forms.ts";
import { GROUND_M, STYLES, UPPER_M } from "../app/atlas/[district]/shophouse-geometry.ts";

const read = (p) => JSON.parse(readFileSync(new URL(`../public/data/${p}`, import.meta.url), "utf8"));
const detail = read("bkk-heritage-detail.geojson").features;
const candidates = read("bangkok-rowhouse-footprint-candidates.geojson").features;
const corridors = read("bangkok-rowhouse-atlas.geojson").features.filter((f) => f.geometry.type === "LineString");
const taken = new Set(read("bkk-heritage-forms.json").forms.flatMap((f) => f.replaces.detail));

// Style by cluster, read off each cluster's recorded period and typology.
const TIMBER = new Set(["hua-takhe", "nong-chok-old-market", "khlong-bang-luang"]);
const POSTWAR = new Set(["patpong-modern-rows"]);
/** No dated period in the record: "historic community" is not a date. */
const UNDATED = new Set(["plaeng-nam", "talat-phlu", "charoen-krung-103", "dilok-chan"]);
const REACH_M = 6000;            // beyond this the atlas view never goes
const DEEP_M = 20;               // wider than this both ways is a block, not a row under one gable

/** `recorded`: somebody counted the storeys or tagged the height. A default
 *  height says nothing about when a building was built. */
function styleFor(cluster, storeys, recorded) {
  if (!cluster || UNDATED.has(cluster)) return recorded && storeys >= 3 ? "slab" : "plain";
  if (TIMBER.has(cluster)) return "timber";
  return POSTWAR.has(cluster) || storeys >= 3 ? "slab" : "tile";
}
for (const f of candidates) {
  if (!corridors.some((c) => c.properties.slug === f.properties.cluster_slug)) throw new Error(`no cluster record for ${f.properties.cluster_slug}`);
}

const local = (f) => { const r = outerRing(f); return r ? openRing(r).map(toLocal) : null; };
const byId = new Map(detail.map((f) => [String(f.properties.id), f]));
const statutory = (n) => GROUND_M + UPPER_M * (n - 1);
const RECORDED = new Set(["osm", "override-id"]);

const items = [];
const claimed = new Set();
for (const c of candidates) {
  const p = c.properties;
  const floors = Number(p.num_floors) >= 1 ? Math.min(12, Number(p.num_floors)) : null;
  if (p.has_detail_box === true) {
    const id = String(p.detail_box_id);
    const box = byId.get(id);
    if (!box || taken.has(id) || claimed.has(id) || box.properties.hide_3d === true) continue;
    claimed.add(id);
    const h = Number(box.properties.render_height ?? box.properties.height);
    const n = floors ?? (RECORDED.has(box.properties.height_source) ? Math.max(1, Math.round((h - GROUND_M) / UPPER_M) + 1) : 2);
    items.push({ g: 0, id, ring: local(box), n, recorded: floors !== null || RECORDED.has(box.properties.height_source), h: floors || !RECORDED.has(box.properties.height_source) ? statutory(n) : h, cluster: p.cluster_slug });
  } else {
    const n = floors ?? 2;
    items.push({ g: 1, id: String(p.overture_id), ring: local(c), n, recorded: floors !== null, h: statutory(n), cluster: p.cluster_slug });
  }
}
for (const f of detail) {
  const p = f.properties, id = String(p.id);
  if (claimed.has(id) || taken.has(id) || p.hide_3d === true || !["terrace", "commercial", "retail"].includes(p.building)) continue;
  const ring = local(f);
  if (!ring || polygonArea(ring) < 12 || polygonArea(ring) > 400) continue;
  const h = Number(p.render_height ?? p.height);
  items.push({ g: 0, id, ring, n: Math.max(1, Math.round((h - GROUND_M) / UPPER_M) + 1), h, recorded: RECORDED.has(p.height_source), cluster: null });
}
const kept = items.filter((q) => q.ring && q.ring.length >= 3 && q.ring.every(([x, y]) => Math.hypot(x, y) < REACH_M));

// Everything a wall could face, bucketed on a 20 m grid.
const CELL = 20;
const grid = new Map();
const solids = [...detail.filter((f) => f.properties.hide_3d !== true).map((f) => ({ id: String(f.properties.id), ring: local(f) })), ...kept.filter((q) => q.g === 1)].filter((q) => q.ring);
for (const q of solids) {
  const xs = q.ring.map((v) => v[0]), ys = q.ring.map((v) => v[1]);
  q.box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  for (let i = Math.floor(q.box[0] / CELL); i <= Math.floor(q.box[2] / CELL); i++) for (let j = Math.floor(q.box[1] / CELL); j <= Math.floor(q.box[3] / CELL); j++) {
    const k = `${i},${j}`;
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(q);
  }
}
const inRing = (ring, x, y) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};
const built = (id, x, y) => (grid.get(`${Math.floor(x / CELL)},${Math.floor(y / CELL)}`) ?? []).some((q) => q.id !== id && x >= q.box[0] && x <= q.box[2] && y >= q.box[1] && y <= q.box[3] && inRing(q.ring, x, y));
const axes = new Map(corridors.map((c) => [c.properties.slug, c.geometry.coordinates.map(toLocal)]));
function towardStreet(slug, x, y) {
  let best = null, d = Infinity;
  const line = axes.get(slug) ?? [];
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, ay] = line[i], [bx, by] = line[i + 1], l2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l2));
    const px = ax + t * (bx - ax), py = ay + t * (by - ay), q = Math.hypot(px - x, py - y);
    if (q < d) { d = q; best = [(px - x) / (q || 1), (py - y) / (q || 1)]; }
  }
  return d < 40 ? best : null;
}

const forms = [];
for (const q of kept) {
  const ring = q.ring, n = ring.length;
  let a = 0;
  for (let i = 0; i < n; i++) { const [x0, y0] = ring[i], [x1, y1] = ring[(i + 1) % n]; a += x0 * y1 - x1 * y0; }
  const out = a > 0 ? 1 : -1, c = fitRect(ring), to = towardStreet(q.cluster, c.cx, c.cy);
  const walls = ring.map(([x0, y0], i) => {
    const [x1, y1] = ring[(i + 1) % n], len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 1.2) return { len, open: 0, score: -1 };
    const nx = ((y1 - y0) / len) * out, ny = (-(x1 - x0) / len) * out;
    const reach = [0.25, 0.5, 0.75].map((t) => {
      for (let d = 0.4; d <= 14; d += d < 2 ? 0.4 : 1) if (built(q.id, x0 + (x1 - x0) * t + nx * d, y0 + (y1 - y0) * t + ny * d)) return d;
      return 14;
    }).sort((x, y) => x - y)[1];
    return { len, open: reach, score: reach + (to ? 12 * Math.max(0, nx * to[0] + ny * to[1]) : 0) + Math.min(3, len / 4) };
  });
  const front = walls.reduce((b, w, i) => (w.open >= 1.2 && w.len >= 2 && w.score > (b < 0 ? -1 : walls[b].score) ? i : b), -1);
  const w = walls.map((x, i) => {
    if (x.open < 1.2) return "x";
    if (i === front) return "s";
    // Walls in the front's own plane are the same shopfront.
    if (front >= 0 && x.open >= 4) {
      const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % n], [cx, cy] = ring[front], [dx, dy] = ring[(front + 1) % n];
      if (((bx - ax) * (dx - cx) + (by - ay) * (dy - cy)) / (x.len * walls[front].len) > 0.95) return "s";
    }
    return "w";
  }).join("");
  let px = 0, py = 0;
  const r = ring.flatMap(([x, y]) => { const X = Math.round(x * 10), Y = Math.round(y * 10), d = [X - px, Y - py]; px = X; py = Y; return d; });
  const style = styleFor(q.cluster, q.n, q.recorded);
  forms.push({ g: q.g, s: STYLES.indexOf(style !== "slab" && 2 * c.hw > DEEP_M ? "plain" : style), h: Math.round(q.h * 10) / 10, n: q.n, r, w, id: q.id });
}
forms.sort((x, y) => (x.id < y.id ? -1 : 1));

const count = (k) => forms.reduce((o, f) => ({ ...o, [k(f)]: (o[k(f)] ?? 0) + 1 }), {});
const counts = { total: forms.length, screenedOrTagged: { onOldTownFootprint: forms.filter((f) => f.g === 0).length, freeStanding: forms.filter((f) => f.g === 1).length }, style: count((f) => STYLES[f.s]) };
writeFileSync(new URL("../public/data/bkk-shophouse-forms.json", import.meta.url), JSON.stringify({
  version: 1,
  note: "Shophouse forms on present-day footprints. The plan is the footprint; storeys are Overture's count where one is recorded, otherwise two. The style follows the documented period of the cluster (tiled gable before 1936, flat slab after), or claims none. Facades are the type, not a survey, and a screened footprint is an unverified candidate.",
  attribution: "© OpenStreetMap contributors (ODbL-1.0) · Overture Maps · BKKx typology",
  origin: "local decimetres in MapLibre's Web Mercator, scaled at 100.5028, 13.7511",
  counts, forms,
}) + "\n");
console.log("shophouse forms:", JSON.stringify(counts), "with a street front:", forms.filter((f) => f.w.includes("s")).length);
