// Geometry for the Old Town's Thai forms: a footprint, a height and a kind in,
// triangles out. heritage-forms.ts decides WHICH form a building gets; this
// file only knows how each form is built.
//
// What makes these read as Rattanakosin rather than as roofs in general:
//
//   lot   (ลด)   the ridge steps down toward each gable end, as whole roof
//                sections that sit lower — not nested triangles
//   son   (ซ้อน)  each slope is two or three overlapping laps with a shadow gap
//   sag          the slope is concave: steep at the ridge, easing to the eaves
//   tile         a coloured field inside a contrasting border, per building
//   ornament     bargeboards, chofa at the ridge, hang hong at the eaves
//   redented     prangs and chedis stand on a square with stepped corners
//
// Honesty: plan and placement are the OpenStreetMap footprint and the overall
// height is the atlas's own. Everything between is the documented TYPE, not a
// measurement. No part rises above spec.base + spec.height.
//
// Pure: no three.js, no DOM. Local metres (x east, y north, z up) about ORIGIN.

export const ORIGIN = { lng: 100.5028, lat: 13.7511 };
/* Local metres are MapLibre's own: Web Mercator on its 6,378,137 m sphere,
   scaled at ORIGIN. An ellipsoidal metre here (110,540 per degree) put every
   form 0.7% short of its footprint: Wat Arun stood 5.8 m south of itself. */
const RAD = Math.PI / 180;
const SCALE = 6378137 * Math.cos(ORIGIN.lat * RAD);
const mercY = (lat: number) => Math.asinh(Math.tan(lat * RAD));
const Y0 = mercY(ORIGIN.lat);

export type FormKind =
  | "hall" | "sala" | "chedi" | "prang" | "mondop" | "prasat" | "throne" | "fort"
  | "residence" | "gallery" | "platform" | "palace" | "mansard" | "loha" | "mount";
export type Finish = "white" | "gold" | "ceramic";
/** Glazed-tile scheme: field colour with its border. */
export type Tile = "orange" | "blue" | "green" | "plain";

export type FormSpec = {
  id: string;
  kind: FormKind;
  name: string | null;
  nameEn: string | null;
  ring: [number, number][];      // lng/lat outer ring of the footprint
  base: number;                   // metres
  height: number;                 // metres above base
  tiers: number;                  // ridge steps (halls) — 1..4
  spires: number;                 // throne halls — 0, 1 or 3
  finish: Finish;
  confidence: "named" | "envelope" | "inferred" | "identified";
  /** The height evidence of what this form replaces, for the inspect card. */
  heightSource: string | null;
  heightConfidence: string | null;
  osmId: string | null;
  replaces: { detail: string[]; hero: string[] };
  /** Tile scheme; orange with a green border unless a source says otherwise. */
  tile?: Tile;
  /** Glaze of a prang's body, where each one is documented. */
  glaze?: string;
  /** Wat Arun's central prang: stairs, porticos and the trident. */
  major?: boolean;
  /** Palace wings: where the spire stands, lng/lat. */
  spireAt?: [number, number];
  /** A published description this form follows, for the inspect card. */
  formSource?: string;
};

/** `mats` holds one value per vertex: 0 plain, 1 roof tile, 2 glazed relief. */
export type Mesh = { positions: number[]; colors: number[]; mats: number[] };

type RGB = readonly [number, number, number];
const hex = (h: string): RGB => [0, 2, 4].map((i) => parseInt(h.replace("#", "").slice(i, i + 2), 16) / 255) as unknown as RGB;
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const C = {
  plinth: hex("#cfc6b2"),
  step: hex("#ddd6c5"),
  wall: hex("#f1ece0"),
  wallShade: hex("#cbc3b1"),
  column: hex("#f7f3e8"),
  opening: hex("#3a2b1e"),
  frame: hex("#c99a35"),
  gold: hex("#d9a93a"),
  goldDeep: hex("#a87a22"),
  pediment: hex("#7d2f22"),
  ceramic: hex("#e2ddd0"),
  ceramicBand: hex("#a9b8a4"),
  ceramicWarm: hex("#cbb394"),
  slate: hex("#5c636a"),
  slateLight: hex("#747b82"),
  hill: hex("#a59b83"),
  hillGreen: hex("#6f7a52"),
  iron: hex("#54504a"),
} as const;

const TILES: Record<Tile, { field: RGB; border: RGB; edge: RGB }> = {
  orange: { field: hex("#bd6a3c"), border: hex("#2f6b4c"), edge: hex("#d8a33c") },
  blue: { field: hex("#3b5680"), border: hex("#c9733c"), edge: hex("#e0ab40") },
  green: { field: hex("#46755a"), border: hex("#bd6a3c"), edge: hex("#d8a33c") },
  plain: { field: hex("#b0653f"), border: hex("#9a5534"), edge: hex("#8a4d31") },
};

type P2 = [number, number];
type V3 = [number, number, number];

class Builder {
  positions: number[] = [];
  colors: number[] = [];
  mats: number[] = [];
  mat = 0;
  tri(a: V3, b: V3, c: V3, col: RGB) {
    this.positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let i = 0; i < 3; i++) this.colors.push(col[0], col[1], col[2]);
    this.mats.push(this.mat, this.mat, this.mat);
  }
  quad(a: V3, b: V3, c: V3, d: V3, col: RGB) {
    this.tri(a, b, c, col);
    this.tri(a, c, d, col);
  }
  as(mat: number, draw: () => void) {
    const was = this.mat;
    this.mat = mat;
    draw();
    this.mat = was;
  }
  /** Walls between two rings with the same vertex count; optional top cap. */
  band(lo: P2[], hi: P2[], z0: number, z1: number, col: RGB, cap?: RGB) {
    const n = lo.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.quad([lo[i][0], lo[i][1], z0], [lo[j][0], lo[j][1], z0], [hi[j][0], hi[j][1], z1], [hi[i][0], hi[i][1], z1], col);
    }
    if (cap) this.cap(hi, z1, cap);
  }
  prism(ring: P2[], z0: number, z1: number, col: RGB, cap: RGB = col) {
    this.band(ring, ring, z0, z1, col, cap);
  }
  /** Flat cap over a simple polygon (ear clipping). */
  cap(ring: P2[], z: number, col: RGB) {
    for (const [a, b, c] of earClip(ring)) this.tri([ring[a][0], ring[a][1], z], [ring[b][0], ring[b][1], z], [ring[c][0], ring[c][1], z], col);
  }
  /** Sweep a unit plan up a profile of [z, scale] pairs. */
  sweep(plan: (s: number) => P2[], profile: P2[], colorAt: (z: number, k: number) => RGB) {
    for (let k = 0; k < profile.length - 1; k++) {
      const [z0, s0] = profile[k];
      const [z1, s1] = profile[k + 1];
      if (z1 === z0 && s1 === s0) continue;
      this.band(plan(s0), plan(s1), z0, z1, colorAt((z0 + z1) / 2, k));
    }
    const [zt, st] = profile[profile.length - 1];
    if (st > 0.02) this.cap(plan(st), zt, colorAt(zt, profile.length - 1));
  }
}

/** O(n²) ear clipping — footprints here have tens of vertices. */
export function earClip(ring: P2[]): [number, number, number][] {
  const pts = ring.slice();
  let idx = pts.map((_, i) => i);
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    area += x0 * y1 - x1 * y0;
  }
  if (area < 0) idx = idx.reverse();
  const out: [number, number, number][] = [];
  const cross = (a: number, b: number, c: number) =>
    (pts[b][0] - pts[a][0]) * (pts[c][1] - pts[a][1]) - (pts[b][1] - pts[a][1]) * (pts[c][0] - pts[a][0]);
  const inside = (p: number, a: number, b: number, c: number) =>
    cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
  let guard = 0;
  while (idx.length > 3 && guard++ < 10000) {
    let clipped = false;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length];
      if (cross(a, b, c) <= 0) continue;
      if (idx.some((p) => p !== a && p !== b && p !== c && inside(p, a, b, c))) continue;
      out.push([a, b, c]);
      idx.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) break; // degenerate ring: stop rather than loop
  }
  if (idx.length === 3) out.push([idx[0], idx[1], idx[2]]);
  return out;
}

// ── Footprint analysis ───────────────────────────────────────────────
export const toLocal = ([lng, lat]: P2): P2 => [(lng - ORIGIN.lng) * RAD * SCALE, (mercY(lat) - Y0) * SCALE];
export const toLngLat = ([x, y]: P2): P2 => [ORIGIN.lng + x / SCALE / RAD, Math.atan(Math.sinh(Y0 + y / SCALE)) / RAD];

export function openRing(ring: P2[]): P2[] {
  const r = ring.slice();
  if (r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1]) r.pop();
  return r;
}

export function polygonArea(r: P2[]): number {
  let a = 0;
  for (let i = 0; i < r.length; i++) {
    const [x0, y0] = r[i];
    const [x1, y1] = r[(i + 1) % r.length];
    a += x0 * y1 - x1 * y0;
  }
  return Math.abs(a) / 2;
}

function hull(points: P2[]): P2[] {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: P2[] = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push(q); }
  const upper: P2[] = [];
  for (const q of p.reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push(q); }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

export type Rect = { cx: number; cy: number; ux: number; uy: number; hl: number; hw: number };

/** The footprint's own axes: the direction its walls run in, by length. */
export function wallRect(local: P2[]): Rect {
  let c = 0, s = 0;
  for (let i = 0; i < local.length; i++) {
    const [x0, y0] = local[i], [x1, y1] = local[(i + 1) % local.length];
    const len = Math.hypot(x1 - x0, y1 - y0), a = 4 * Math.atan2(y1 - y0, x1 - x0);
    c += len * Math.cos(a);
    s += len * Math.sin(a);
  }
  const a = Math.atan2(s, c) / 4, ux = Math.cos(a), uy = Math.sin(a);
  const us = local.map(([x, y]) => x * ux + y * uy), vs = local.map(([x, y]) => -x * uy + y * ux);
  const u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs);
  const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
  return { cx: cu * ux - cv * uy, cy: cu * uy + cv * ux, ux, uy, hl: (u1 - u0) / 2, hw: (v1 - v0) / 2 };
}

/** Minimum-area oriented rectangle; u is the long axis, hl ≥ hw. */
export function fitRect(local: P2[]): Rect {
  const h = hull(local);
  let best: Rect | null = null;
  let bestArea = Infinity;
  for (let i = 0; i < h.length; i++) {
    const [x0, y0] = h[i];
    const [x1, y1] = h[(i + 1) % h.length];
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 1e-6) continue;
    const ux = (x1 - x0) / len, uy = (y1 - y0) / len;
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const [x, y] of h) {
      const u = x * ux + y * uy, v = -x * uy + y * ux;
      minU = Math.min(minU, u); maxU = Math.max(maxU, u); minV = Math.min(minV, v); maxV = Math.max(maxV, v);
    }
    const area = (maxU - minU) * (maxV - minV);
    if (area < bestArea) {
      bestArea = area;
      const cu = (minU + maxU) / 2, cv = (minV + maxV) / 2;
      let hl = (maxU - minU) / 2, hw = (maxV - minV) / 2, ax = ux, ay = uy;
      if (hw > hl) { [hl, hw] = [hw, hl]; [ax, ay] = [-uy, ux]; }
      best = { cx: cu * ux - cv * uy, cy: cu * uy + cv * ux, ux: ax, uy: ay, hl, hw };
    }
  }
  return best ?? { cx: 0, cy: 0, ux: 1, uy: 0, hl: 1, hw: 1 };
}

/**
 * Cover a right-angled footprint with a few overlapping rectangles, largest
 * first, so an L- or U-shaped building can carry a roof per wing. Where two
 * roofs meet they simply interpenetrate, which is what a valley is.
 */
export function coverRects(local: P2[], maxRects = 6): Rect[] {
  const fitted = fitRect(local);
  if (polygonArea(local) / (4 * fitted.hl * fitted.hw) > 0.93) return [fitted];
  // An L-shape's minimum rectangle can sit askew to its walls; wings follow walls.
  const r = wallRect(local);
  const uv = local.map(([x, y]): P2 => {
    const dx = x - r.cx, dy = y - r.cy;
    return [dx * r.ux + dy * r.uy, -dx * r.uy + dy * r.ux];
  });
  const cell = Math.max(0.5, Math.max(r.hl, r.hw) / 60);
  const nu = Math.max(1, Math.round((2 * r.hl) / cell)), nv = Math.max(1, Math.round((2 * r.hw) / cell));
  const du = (2 * r.hl) / nu, dv = (2 * r.hw) / nv;
  const inside = (u: number, v: number) => {
    let hit = false;
    for (let i = 0, j = uv.length - 1; i < uv.length; j = i++) {
      const [ui, vi] = uv[i], [uj, vj] = uv[j];
      if (vi > v !== vj > v && u < ((uj - ui) * (v - vi)) / (vj - vi) + ui) hit = !hit;
    }
    return hit;
  };
  const fill = new Uint8Array(nu * nv), left = new Uint8Array(nu * nv);
  let total = 0;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    if (inside(-r.hl + (i + 0.5) * du, -r.hw + (j + 0.5) * dv)) { fill[j * nu + i] = left[j * nu + i] = 1; total++; }
  }
  const out: Rect[] = [];
  let open = total;
  while (out.length < maxRects && open > total * 0.05) {
    // Largest filled rectangle, weighted by the ground it newly covers.
    let best = { score: 0, i0: 0, i1: 0, j0: 0, j1: 0 };
    for (let j0 = 0; j0 < nv; j0++) {
      const ok = new Uint8Array(nu).fill(1), gain = new Int32Array(nu);
      for (let j1 = j0; j1 < nv; j1++) {
        for (let i = 0; i < nu; i++) { ok[i] &= fill[j1 * nu + i]; gain[i] += left[j1 * nu + i]; }
        for (let i = 0; i < nu;) {
          if (!ok[i]) { i++; continue; }
          let k = i, g = 0;
          while (k < nu && ok[k]) g += gain[k++];
          const score = g + 0.15 * (k - i) * (j1 - j0 + 1);
          if (g > 0 && score > best.score) best = { score, i0: i, i1: k, j0, j1: j1 + 1 };
          i = k;
        }
      }
    }
    if (!best.score) break;
    for (let j = best.j0; j < best.j1; j++) for (let i = best.i0; i < best.i1; i++) { open -= left[j * nu + i]; left[j * nu + i] = 0; }
    const u0 = -r.hl + best.i0 * du, u1 = -r.hl + best.i1 * du, v0 = -r.hw + best.j0 * dv, v1 = -r.hw + best.j1 * dv;
    const [cx, cy] = at(r, (u0 + u1) / 2, (v0 + v1) / 2);
    const a = (u1 - u0) / 2, b = (v1 - v0) / 2;
    if (Math.min(a, b) < 1) continue; // a sliver: a buttress or a step, not a wing
    out.push(a >= b ? { cx, cy, ux: r.ux, uy: r.uy, hl: a, hw: b } : { cx, cy, ux: -r.uy, uy: r.ux, hl: b, hw: a });
  }
  return out.length ? out : [r];
}

/** Point at (u, v) in a rectangle's own frame. */
const at = (r: Rect, u: number, v: number): P2 => [r.cx + u * r.ux - v * r.uy, r.cy + u * r.uy + v * r.ux];
const rectRing = (r: Rect, hl: number, hw: number): P2[] => [at(r, -hl, -hw), at(r, hl, -hw), at(r, hl, hw), at(r, -hl, hw)];
const square = (r: Rect, half: number) => rectRing(r, half, half);
const turned = (r: Rect): Rect => ({ ...r, ux: -r.uy, uy: r.ux, hl: r.hw, hw: r.hl });

/** A square plan with each corner stepped in twice (ย่อมุม): 20 vertices. */
function redented(r: Rect, half: number, notch = 0.16, steps = 2): P2[] {
  const a = half, b = half * (1 - notch), c = half * (1 - 2 * notch);
  const q: P2[] = steps > 1 ? [[a, -c], [a, c], [b, c], [b, b], [c, b]] : [[a, -b], [a, b], [b, b]];
  const out: P2[] = [];
  for (let k = 0; k < 4; k++) {
    for (const [u, v] of q) {
      const [x, y] = k === 0 ? [u, v] : k === 1 ? [-v, u] : k === 2 ? [-u, -v] : [v, -u];
      out.push(at(r, x, y));
    }
  }
  return out;
}
const circle = (r: Rect, radius: number, segs: number): P2[] =>
  Array.from({ length: segs }, (_, i) => at(r, radius * Math.cos((i / segs) * 2 * Math.PI), radius * Math.sin((i / segs) * 2 * Math.PI)));

// ── Thai roof ────────────────────────────────────────────────────────

/** The concave slope: height at t (0 ridge → 1 eave), steep first. */
const sag = (t: number) => 1 - Math.pow(1 - Math.min(1, t), 1.32);

type RoofOpts = { laps: number; tile: Tile; ornament: boolean; zCap: number };

/**
 * One roof section from u0 to u1 with its ridge along u. `gables` says which
 * ends are exposed. Each slope is `laps` overlapping sheets; each sheet has a
 * tile field inside a border, and a lip at its lower edge.
 */
function roofSection(b: Builder, r: Rect, u0: number, u1: number, hw: number, zEave: number, zRidge: number, gables: [boolean, boolean], o: RoofOpts) {
  const T = TILES[o.tile];
  const rise = zRidge - zEave;
  const gap = Math.min(0.28, rise * 0.045);
  const z = (t: number) => zRidge - rise * sag(t);
  const e = (u: number, v: number, zz: number): V3 => { const p = at(r, u, v); return [p[0], p[1], zz]; };
  const cuts = o.laps >= 3 ? [0, 0.4, 0.72, 1] : o.laps === 2 ? [0, 0.55, 1] : [0, 1];
  const edgeU = Math.min(0.7, Math.max(0.25, (u1 - u0) * 0.08));
  const us: [number, number, boolean][] = [];
  const a0 = gables[0] ? u0 + edgeU : u0, a1 = gables[1] ? u1 - edgeU : u1;
  if (gables[0]) us.push([u0, a0, true]);
  us.push([a0, a1, false]);
  if (gables[1]) us.push([a1, u1, true]);
  for (const side of [-1, 1]) {
    for (let k = 0; k < cuts.length - 1; k++) {
      const drop = k * gap;
      const t0 = k ? cuts[k] - 0.05 : 0, t1 = cuts[k + 1];
      const span = t1 - t0;
      const rows: [number, number, boolean][] = [[t0, t0 + span * 0.4, false], [t0 + span * 0.4, t0 + span * 0.8, false], [t0 + span * 0.8, t1, true]];
      b.as(1, () => {
        for (const [s0, s1, border] of rows) for (const [p, q, rim] of us) {
          b.quad(e(p, side * hw * s0, z(s0) - drop), e(q, side * hw * s0, z(s0) - drop), e(q, side * hw * s1, z(s1) - drop), e(p, side * hw * s1, z(s1) - drop), border || rim ? T.border : T.field);
        }
      });
      // The lip that throws each lap's shadow on the one below.
      const zl = z(t1) - drop;
      b.quad(e(u0, side * hw * t1, zl), e(u1, side * hw * t1, zl), e(u1, side * hw * t1, zl - gap * 0.9), e(u0, side * hw * t1, zl - gap * 0.9), T.edge);
    }
  }
  const low = (cuts.length - 2) * gap;
  for (const end of [0, 1]) {
    if (!gables[end]) continue;
    const s = end ? 1 : -1, u = end ? u1 : u0;
    const N = 5;
    const curve = Array.from({ length: N + 1 }, (_, i) => i / N);
    // Pediment (หน้าบัน): a gold frame round a deep field, set under the rake.
    const face = (inset: number, k: number, lift: number, col: RGB) => {
      const uu = u - s * inset, zb = zEave - low + lift;
      for (const side of [-1, 1]) for (let i = 0; i < N; i++) {
        const v0 = hw * curve[i] * k, v1 = hw * curve[i + 1] * k;
        const top = (t: number) => Math.max(zb, zb + (z(t) - low - zb) * k);
        b.quad(e(uu, side * v0, zb), e(uu, side * v1, zb), e(uu, side * v1, top(curve[i + 1])), e(uu, side * v0, top(curve[i])), col);
      }
    };
    face(0.35, 0.97, 0, o.ornament ? C.gold : C.wall);
    if (o.ornament) face(0.27, 0.66, rise * 0.07, C.pediment);
    // Bargeboards (ป้านลม): a blade along each raking edge.
    const t = Math.min(Math.max(0.16, hw * 0.045), Math.max(0, o.zCap - zRidge));
    const blade = o.ornament ? C.gold : T.edge;
    for (const side of [-1, 1]) for (let i = 0; i < N; i++) {
      const v0 = side * hw * curve[i], v1 = side * hw * curve[i + 1];
      const d0 = (i / N) * low, d1 = ((i + 1) / N) * low;
      for (const w of [0, 0.14]) b.quad(e(u - s * w, v0, z(curve[i]) - d0 - 0.12), e(u - s * w, v1, z(curve[i + 1]) - d1 - 0.12), e(u - s * w, v1, z(curve[i + 1]) - d1 + t), e(u - s * w, v0, z(curve[i]) - d0 + t), blade);
      b.quad(e(u, v0, z(curve[i]) - d0 + t), e(u, v1, z(curve[i + 1]) - d1 + t), e(u - s * 0.14, v1, z(curve[i + 1]) - d1 + t), e(u - s * 0.14, v0, z(curve[i]) - d0 + t), blade);
    }
    if (!o.ornament) continue;
    // Chofa (ช่อฟ้า): a slim horn off the ridge, sweeping out and back.
    const room = Math.max(0, o.zCap - zRidge);
    const size = Math.min(Math.max(0.7, hw * 0.24), room / 1.9);
    if (size > 0.2) {
      const path: P2[] = [[0, 0], [0.3, 0.45], [0.42, 0.95], [0.3, 1.4], [0.12, 1.85]];
      for (let k = 0; k < path.length - 1; k++) {
        const w0 = size * 0.11 * (1 - k / path.length), w1 = size * 0.11 * (1 - (k + 1) / path.length);
        const p = (i: number, dv: number, du: number): V3 => e(u + s * (path[i][0] * size + du), dv, zRidge + path[i][1] * size);
        b.quad(p(k, -w0, 0), p(k, w0, 0), p(k + 1, w1, 0), p(k + 1, -w1, 0), C.gold);
        b.quad(p(k, 0, -w0), p(k, 0, w0), p(k + 1, 0, w1), p(k + 1, 0, -w1), C.gold);
      }
    }
    // Hang hong (หางหงส์): the upturned tail where the bargeboard meets the eave.
    const hh = Math.min(0.9, hw * 0.12);
    for (const side of [-1, 1]) {
      const v = side * hw, zz = zEave - low;
      b.tri(e(u, v, zz - 0.1), e(u, v * 0.93, zz + 0.05), e(u + s * hh * 0.3, v + side * hh * 0.45, zz + hh), C.gold);
      b.tri(e(u, v, zz - 0.1), e(u - s * 0.25, v, zz), e(u + s * hh * 0.3, v + side * hh * 0.45, zz + hh), C.gold);
    }
  }
}

/** A complete Thai roof: a middle section, and lower sections stepping out. */
function thaiRoof(b: Builder, r: Rect, hl: number, hw: number, zEave: number, zRidge: number, steps: number, o: RoofOpts) {
  const n = Math.max(1, Math.min(4, steps));
  const drop = n > 1 ? Math.min((zRidge - zEave) * 0.16, 1.5) : 0;
  const inner = hl * (1 - 0.13 * (n - 1));
  const width = n > 1 ? (hl - inner) / (n - 1) : 0;
  for (let i = 0; i < n; i++) {
    const uOut = inner + i * width;
    const dz = i * drop;
    const w = hw * (1 - 0.035 * i);
    if (i === 0) {
      roofSection(b, r, -uOut, uOut, w, zEave, zRidge, [true, true], o);
      continue;
    }
    const uIn = uOut - width - 0.6;
    roofSection(b, r, uIn, uOut, w, zEave - dz, zRidge - dz, [false, true], o);
    roofSection(b, r, -uOut, -uIn, w, zEave - dz, zRidge - dz, [true, false], o);
  }
  return drop * (n - 1);
}

function columns(b: Builder, r: Rect, hl: number, hw: number, z0: number, z1: number, spacing: number, half: number, col: RGB, ends = true) {
  const post = (u: number, v: number) => {
    b.band([at(r, u - half, v - half), at(r, u + half, v - half), at(r, u + half, v + half), at(r, u - half, v + half)],
      [at(r, u - half * 0.86, v - half * 0.86), at(r, u + half * 0.86, v - half * 0.86), at(r, u + half * 0.86, v + half * 0.86), at(r, u - half * 0.86, v + half * 0.86)], z0, z1 - half, col);
    const k = half * 1.35;
    b.prism([at(r, u - k, v - k), at(r, u + k, v - k), at(r, u + k, v + k), at(r, u - k, v + k)], z1 - half, z1, C.gold);
  };
  const nu = Math.max(1, Math.round((2 * hl) / spacing));
  for (let i = 0; i <= nu; i++) for (const s of [-1, 1]) post(-hl + (2 * hl * i) / nu, s * hw);
  if (!ends) return;
  const nv = Math.max(1, Math.round((2 * hw) / spacing));
  for (let i = 1; i < nv; i++) for (const s of [-1, 1]) post(s * hl, -hw + (2 * hw * i) / nv);
}

/** Openings on the four faces of a box: a gilt frame round a dark reveal. */
function openings(b: Builder, r: Rect, hl: number, hw: number, z0: number, z1: number, spacing: number, w: number, frame: RGB, doors: boolean) {
  const side = (rr: Rect, half: number, off: number, door: boolean) => {
    const n = Math.max(door ? 1 : 0, Math.floor((2 * half - 1) / spacing));
    for (let i = 0; i < n; i++) {
      const u = (i - (n - 1) / 2) * spacing;
      for (const s of [-1, 1]) {
        const zb = door ? z0 : z0 + (z1 - z0) * 0.16;
        const q = (k: number, lift: number, out: number, col: RGB) => {
          const p = (uu: number, zz: number): V3 => { const a = at(rr, uu, s * (off + out)); return [a[0], a[1], zz]; };
          b.quad(p(u - w * k, zb + (door ? 0 : lift)), p(u + w * k, zb + (door ? 0 : lift)), p(u + w * k, z1 - lift), p(u - w * k, z1 - lift), col);
          if (k > 1 && frame === C.frame) b.tri(p(u - w * k, z1), p(u + w * k, z1), p(u, z1 + w * 1.5), frame);
        };
        q(1.4, 0, 0.05, frame);
        q(0.85, (z1 - z0) * 0.06, 0.09, C.opening);
      }
    }
  };
  side(r, hl, hw, false);
  side(turned(r), hw, hl, doors);
}

// ── Forms ────────────────────────────────────────────────────────────

/** Ubosot, wihan, throne hall: plinth, walls, colonnade, stepped tiled roof. */
function hall(b: Builder, r: Rect, z0: number, H: number, spec: Pick<FormSpec, "tiers" | "tile">) {
  const big = r.hw > 6.5;
  const o: RoofOpts = { laps: r.hw > 4 ? 3 : 2, tile: spec.tile ?? "orange", ornament: true, zCap: z0 + H };
  const zPl = z0 + Math.min(1.3, 0.07 * H);
  b.prism(rectRing(r, r.hl, r.hw), z0, z0 + (zPl - z0) * 0.55, C.plinth);
  b.prism(rectRing(r, r.hl * 0.975, r.hw * 0.955), z0 + (zPl - z0) * 0.55, zPl, C.step);
  const zRidge = z0 + 0.93 * H;
  const zEave = z0 + (big ? 0.47 : 0.42) * H;
  const steps = spec.tiers;
  const hl = r.hl * 0.98;
  const bodyW = big ? r.hw * 0.7 : r.hw * 0.8;
  const roofW = big ? r.hw * 0.82 : r.hw * 1.0;
  const lowest = thaiRoof(b, r, hl, roofW, zEave, zRidge, steps, o);
  const bodyL = hl * (steps > 1 ? 0.86 : 0.9);
  b.prism(rectRing(r, bodyL, bodyW), zPl, zEave - lowest + 0.25, C.wall);
  // The middle of the body runs up under the raised middle section.
  if (steps > 1) b.prism(rectRing(r, hl * (1 - 0.13 * (steps - 1)) - 0.5, bodyW), zEave - lowest, zEave + 0.25, C.wall);
  const wallTop = big ? z0 + 0.3 * H : zEave - lowest - 0.3;
  openings(b, r, bodyL, bodyW, zPl + 0.1, zPl + (wallTop - zPl) * 0.86, big ? 3.6 : 2.8, big ? 0.62 : 0.45, C.frame, true);
  if (big) {
    // Phalai (พาไล): a lean-to roof all round on a row of columns.
    const T = TILES[o.tile];
    const zo = z0 + 0.33 * H, zi = z0 + 0.42 * H;
    const outL = r.hl * 0.985, outW = r.hw * 0.99, inL = bodyL * 0.98, inW = bodyW;
    b.as(1, () => {
      b.band(rectRing(r, outL, outW), rectRing(r, outL * 0.96 + inL * 0.04, outW * 0.8 + inW * 0.2), zo, zo + (zi - zo) * 0.2, T.border);
      b.band(rectRing(r, outL * 0.96 + inL * 0.04, outW * 0.8 + inW * 0.2), rectRing(r, inL, inW), zo + (zi - zo) * 0.2, zi, T.field);
    });
    b.band(rectRing(r, outL, outW), rectRing(r, outL, outW), zo - 0.22, zo, T.edge);
    columns(b, r, outL * 0.955, outW * 0.92, zPl, zo + 0.05, 4.2, 0.34, C.column);
  } else {
    // A porch of columns under each gable.
    const u = hl * 0.95;
    for (const s of [-1, 1]) for (const v of [-0.78, -0.3, 0.3, 0.78]) {
      const p: Rect = { ...r, cx: at(r, s * u, v * r.hw)[0], cy: at(r, s * u, v * r.hw)[1] };
      const w = Math.min(0.3, r.hw * 0.07);
      b.prism(square(p, w), zPl, zEave - lowest + 0.1, C.column);
    }
  }
}

/** Sala: open on all sides, roof on posts. */
function sala(b: Builder, r: Rect, z0: number, H: number, spec: Pick<FormSpec, "tiers" | "tile">) {
  const zPl = z0 + Math.min(0.9, 0.12 * H);
  b.prism(rectRing(r, r.hl, r.hw), z0, z0 + (zPl - z0) * 0.5, C.plinth);
  b.prism(rectRing(r, r.hl * 0.94, r.hw * 0.94), z0 + (zPl - z0) * 0.5, zPl, C.step);
  const zEave = z0 + 0.44 * H, zRidge = z0 + 0.88 * H;
  const steps = r.hl / r.hw > 1.15 && r.hl > 2.2 ? Math.min(2, Math.max(1, spec.tiers)) : 1;
  const lowest = thaiRoof(b, r, r.hl * 1.02, r.hw * 1.02, zEave, zRidge, steps, { laps: r.hw > 1.6 ? 2 : 1, tile: spec.tile ?? "orange", ornament: true, zCap: z0 + H });
  const half = Math.min(0.28, Math.max(0.12, r.hw * 0.07));
  columns(b, r, r.hl * 0.86, r.hw * 0.82, zPl, zEave - lowest + 0.15, Math.max(2.2, r.hl * 0.86), half, C.column, false);
  b.prism(rectRing(r, r.hl * 0.88, r.hw * 0.86), zEave - lowest + 0.02, zEave - lowest + 0.16, C.frame, C.pediment);
}

/** Bell chedi. `redent` gives the redented (ทรงเครื่อง / ย่อมุม) kind. */
function chedi(b: Builder, r: Rect, z0: number, H: number, finish: Finish, redent: boolean, glaze?: string) {
  const R = Math.min(r.hl, r.hw);
  const body: RGB = glaze ? hex(glaze) : finish === "gold" ? C.gold : finish === "ceramic" ? C.ceramic : C.wall;
  const dark: RGB = finish === "gold" ? C.goldDeep : mix(body, C.plinth, 0.6);
  const Z = (f: number) => z0 + f * H;
  // A chedi two metres across is a few pixels: same outline, fewer facets.
  const fine = R > 3;
  const plan = (s: number) => redented(r, R * s, 0.16, fine ? 2 : 1);
  // Three redented terraces, each with a moulded lip.
  let z = 0;
  for (const [s, h] of [[1, 0.07], [0.87, 0.065], [0.75, 0.065]]) {
    b.sweep(plan, fine ? [[Z(z), s], [Z(z + h * 0.18), s], [Z(z + h * 0.24), s * 0.95], [Z(z + h * 0.78), s * 0.95], [Z(z + h * 0.84), s], [Z(z + h), s]] : [[Z(z), s], [Z(z + h * 0.7), s * 0.94], [Z(z + h), s]], (_, k) => (k === 2 ? dark : body));
    z += h;
  }
  const bell: P2[] = [[0.2, 0.66], [0.215, 0.67], [0.228, 0.63], [0.243, 0.64], [0.256, 0.6], [0.271, 0.61], [0.284, 0.565], [0.3, 0.6], [0.32, 0.575], [0.36, 0.535], [0.4, 0.51], [0.44, 0.48], [0.47, 0.44], [0.495, 0.37], [0.51, 0.26]];
  const shape = redent ? (s: number) => redented(r, R * s * 0.94, 0.13, fine ? 2 : 1) : (s: number) => circle(r, R * s, fine ? 36 : 16);
  b.as(finish === "ceramic" || glaze ? 2 : 0, () => b.sweep(shape, (fine ? bell : bell.filter((_, i) => i === 0 || i > 5)).map(([f, s]): P2 => [Z(f), s]), (_, k) => (fine && k < 6 && k % 2 ? dark : body)));
  // Harmika (บัลลังก์) and its ring of little columns.
  b.sweep((s) => square(r, R * s), [[Z(0.51), 0.24], [Z(0.518), 0.27], [Z(0.55), 0.25], [Z(0.558), 0.27], [Z(0.565), 0.27]], () => (finish === "white" ? C.gold : body));
  b.prism(circle(r, R * 0.13, 12), Z(0.565), Z(0.595), dark);
  // Ringed spire (ปล้องไฉน), then the plain upper spire (ปลี) and the orb.
  const rings: P2[] = [];
  const n = fine ? 14 : 5;
  for (let k = 0; k < n; k++) {
    const f = 0.595 + (k / n) * 0.235, s = 0.2 * (1 - k / n) + 0.055;
    const d = 0.235 / n;
    rings.push([Z(f), s * 0.8], [Z(f + d * 0.3), s], [Z(f + d * 0.65), s], [Z(f + d * 0.98), s * 0.8]);
  }
  b.sweep((s) => circle(r, R * s, fine ? 16 : 6), rings, () => (finish === "gold" ? C.gold : mix(body, C.gold, 0.25)));
  b.sweep((s) => circle(r, R * s, fine ? 12 : 5), [[Z(0.83), 0.048], [Z(0.86), 0.058], [Z(0.92), 0.03], [Z(0.935), 0.022], [Z(0.945), 0.045], [Z(0.955), 0.04], [Z(0.965), 0.015], [Z(1), 0.003]], () => C.gold);
}

/** The trident (นภศูล) that finishes a prang. */
function trident(b: Builder, r: Rect, R: number, z0: number, z1: number) {
  const h = z1 - z0;
  b.sweep((s) => circle(r, s, 8), [[z0, R * 0.05], [z0 + h * 0.25, R * 0.03], [z1, 0.01]], () => C.gold);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    const p = (d: number, zz: number, w: number): [V3, V3] => {
      const c = [Math.cos(a) * d, Math.sin(a) * d];
      const q0 = at(r, c[0] - Math.sin(a) * w, c[1] + Math.cos(a) * w), q1 = at(r, c[0] + Math.sin(a) * w, c[1] - Math.cos(a) * w);
      return [[q0[0], q0[1], zz], [q1[0], q1[1], zz]];
    };
    const path: [number, number, number][] = [[0.02, 0.2, 0.02], [0.12, 0.3, 0.018], [0.14, 0.5, 0.014], [0.1, 0.72, 0.004]];
    for (let i = 0; i < path.length - 1; i++) {
      const [a0, a1] = p(R * path[i][0], z0 + h * path[i][1], R * path[i][2]);
      const [b0, b1] = p(R * path[i + 1][0], z0 + h * path[i + 1][1], R * path[i + 1][2]);
      b.quad(a0, a1, b1, b0, C.gold);
    }
  }
}

/** A gabled niche porch (ซุ้มทิศ) projecting from one face of a prang. */
function portico(b: Builder, r: Rect, k: number, from: number, out: number, halfW: number, z0: number, zTop: number, body: RGB) {
  const f = k % 2 ? turned(r) : r, s = k < 2 ? 1 : -1;
  const p = (u: number, v: number, z: number): V3 => { const q = at(f, s * u, v); return [q[0], q[1], z]; };
  const zw = z0 + (zTop - z0) * 0.58;
  for (const v of [-halfW, halfW]) b.quad(p(from, v, z0), p(out, v, z0), p(out, v, zw), p(from, v, zw), body);
  b.quad(p(out, -halfW, z0), p(out, halfW, z0), p(out, halfW, zw), p(out, -halfW, zw), body);
  const w = halfW * 0.5;
  b.quad(p(out + 0.06, -w, z0), p(out + 0.06, w, z0), p(out + 0.06, w, zw * 0.94 + z0 * 0.06), p(out + 0.06, -w, zw * 0.94 + z0 * 0.06), C.opening);
  const e = halfW * 1.18;
  b.quad(p(from, -e, zw), p(out + 0.2, -e, zw), p(out + 0.2, 0, zTop), p(from, 0, zTop), mix(body, C.ceramicBand, 0.5));
  b.quad(p(from, e, zw), p(out + 0.2, e, zw), p(out + 0.2, 0, zTop), p(from, 0, zTop), mix(body, C.ceramicBand, 0.5));
  b.tri(p(out + 0.16, -e, zw), p(out + 0.16, e, zw), p(out + 0.16, 0, zTop), mix(body, C.gold, 0.35));
}

/**
 * Khmer-derived prang: redented terraces, a cell with a niche on each face,
 * then a corn-cob of closely banded tiers that swells before it closes.
 */
function prang(b: Builder, r: Rect, z0: number, H: number, spec: Pick<FormSpec, "finish" | "glaze" | "major">) {
  const R = Math.min(r.hl, r.hw);
  const body: RGB = spec.glaze ? hex(spec.glaze) : spec.finish === "gold" ? C.gold : spec.finish === "white" ? C.wall : C.ceramic;
  const pale: RGB = spec.glaze ? mix(body, C.wall, 0.72) : spec.finish === "gold" ? C.goldDeep : C.ceramic;
  const band: RGB = spec.glaze ? mix(body, C.opening, 0.28) : spec.finish === "gold" ? C.goldDeep : C.ceramicBand;
  const Z = (f: number) => z0 + f * H;
  const plan = (s: number) => redented(r, R * s, 0.13);
  // [scale, bottom, top] — broad and low for Wat Arun, narrower for the rest.
  const terraces = spec.major
    ? [[1, 0, 0.075], [0.84, 0.075, 0.16], [0.68, 0.16, 0.25], [0.54, 0.25, 0.325]]
    : [[1, 0, 0.085], [0.84, 0.085, 0.165], [0.71, 0.165, 0.24], [0.6, 0.24, 0.3]];
  for (const [s, a, c] of terraces) {
    const h = c - a;
    b.as(2, () => b.sweep(plan, [[Z(a), s], [Z(a + h * 0.14), s], [Z(a + h * 0.2), s * 0.955], [Z(a + h * 0.48), s * 0.93], [Z(a + h * 0.8), s * 0.955], [Z(a + h * 0.86), s], [Z(c), s]], (_, k) => (k === 2 || k === 3 ? mix(pale, band, 0.35) : pale)));
  }
  const cell = terraces[3][2], cobAt = cell + 0.135;
  const cs = spec.major ? 0.385 : 0.45;
  b.as(2, () => b.sweep(plan, [[Z(cell), cs * 1.12], [Z(cell + 0.012), cs * 1.12], [Z(cell + 0.02), cs], [Z(cobAt - 0.022), cs], [Z(cobAt - 0.014), cs * 1.12], [Z(cobAt), cs * 1.12]], (_, k) => (k === 2 ? body : pale)));
  for (let k = 0; k < 4; k++) portico(b, r, k, R * cs * 0.9, R * cs * (spec.major ? 1.36 : 1.2), R * cs * 0.34, Z(cell), Z(cobAt + 0.03), pale);
  // The cob: a bullet, not a cone. Each tier leans out to a lip, then steps in.
  const cobTop = 0.915, tiers = spec.major ? 9 : 7;
  const bullet = (t: number) => cs * 1.02 * Math.pow(1 - Math.pow(0.965 * t, 2.3), 0.8);
  const prof: P2[] = [];
  for (let k = 0; k < tiers; k++) {
    const t0 = k / tiers, t1 = (k + 1) / tiers, f = (t: number) => Z(cobAt + (cobTop - cobAt) * t);
    const d = t1 - t0, s0 = bullet(t0), s1 = bullet(t1);
    prof.push([f(t0), s0 * 0.9], [f(t0 + d * 0.62), (s0 * 0.45 + s1 * 0.55) * 0.95], [f(t0 + d * 0.7), s0 * 0.5 + s1 * 0.52], [f(t0 + d * 0.88), s0 * 0.4 + s1 * 0.6], [f(t0 + d * 0.96), s1 * 0.93]);
  }
  b.as(2, () => b.sweep(plan, prof, (_, k) => (k % 5 === 2 ? band : k % 5 === 1 ? pale : body)));
  // Antefixes (กลีบขนุน): a leaf on each face at every lip.
  for (let k = 0; k < tiers - 1; k++) {
    const t = (k + 0.62) / tiers, s = bullet(k / tiers) * 0.5 + bullet((k + 1) / tiers) * 0.52;
    const za = Z(cobAt + (cobTop - cobAt) * t), zb = Z(cobAt + (cobTop - cobAt) * (t + 0.72 / tiers));
    for (let q = 0; q < 4; q++) for (const v of [-0.52, 0, 0.52]) {
      const f = q % 2 ? turned(r) : r, sg = q < 2 ? 1 : -1, d = R * s * 1.01, w = R * s * 0.2;
      const p = (vv: number, z: number, o: number): V3 => { const a = at(f, sg * (d + o), vv); return [a[0], a[1], z]; };
      b.tri(p(v * R * s - w, za, 0), p(v * R * s + w, za, 0), p(v * R * s, zb, -R * s * 0.05), v === 0 ? mix(pale, C.gold, 0.4) : pale);
    }
  }
  trident(b, r, R, Z(cobTop - 0.004), Z(1));
  if (spec.major) {
    // The four steep stairs, one up each face.
    for (let k = 0; k < 4; k++) {
      const f = k % 2 ? turned(r) : r, s = k < 2 ? 1 : -1, w = R * 0.11;
      const p = (u: number, v: number, z: number): V3 => { const q = at(f, s * u, v); return [q[0], q[1], z]; };
      const u0 = R * 1.06, u1 = R * 0.6, zt = Z(terraces[2][2]);
      const N = 18;
      for (let i = 0; i < N; i++) {
        const a = u0 + ((u1 - u0) * i) / N, c = u0 + ((u1 - u0) * (i + 1)) / N, zb = z0 + ((zt - z0) * i) / N, zc = z0 + ((zt - z0) * (i + 1)) / N;
        b.quad(p(a, -w, zb), p(a, w, zb), p(a, w, zc), p(a, -w, zc), C.step);
        b.quad(p(a, -w, zc), p(a, w, zc), p(c, w, zc), p(c, -w, zc), C.plinth);
      }
      for (const v of [-w, w]) for (const e of [0, Math.sign(v) * 0.5]) b.quad(p(u0, v + e, z0), p(u1, v + e, z0), p(u1, v + e, zt + 0.5), p(u0, v + e, z0 + 0.8), C.wallShade);
    }
  }
}

/** The seven receding tiers of a mondop spire, then its needle. */
function tieredSpire(b: Builder, r: Rect, R: number, z0: number, z1: number, tile: Tile, tiers = 7) {
  const T = TILES[tile];
  const h = z1 - z0, zNeedle = z0 + h * 0.62;
  let z = z0;
  for (let k = 0; k < tiers; k++) {
    const t = k / tiers, s = R * (1 - 0.86 * Math.pow(t, 0.82)), sn = R * (1 - 0.86 * Math.pow((k + 1) / tiers, 0.82));
    const dz = ((zNeedle - z0) * (1.35 - 0.1 * k)) / (tiers * 1.05);
    const top = Math.min(z + dz, zNeedle);
    b.as(1, () => b.sweep((q) => redented(r, q, 0.11), [[z, s * 1.1], [z + (top - z) * 0.55, sn * 0.98 + s * 0.06]], () => (k % 2 ? T.border : T.field)));
    b.sweep((q) => redented(r, q, 0.11), [[z - 0.02, s * 1.1], [z + (top - z) * 0.1, s * 1.12]], () => C.gold);
    b.sweep((q) => redented(r, q, 0.11), [[z + (top - z) * 0.5, sn * 0.92], [top, sn * 0.92]], () => C.gold);
    // A little gable (บันแถลง) on each face.
    for (let q = 0; q < 4; q++) {
      const f = q % 2 ? turned(r) : r, sg = q < 2 ? 1 : -1, d = s * 1.13, w = s * 0.42;
      const p = (v: number, zz: number, o = 0): V3 => { const a = at(f, sg * (d - o), v); return [a[0], a[1], zz]; };
      b.tri(p(-w, z), p(w, z), p(0, z + (top - z) * 1.15, s * 0.1), C.gold);
    }
    z = top;
  }
  const needle: P2[] = [[z, 0.13], [z + h * 0.03, 0.15], [z + h * 0.07, 0.085], [z + h * 0.1, 0.1], [z + h * 0.16, 0.055], [z + h * 0.19, 0.07], [z + h * 0.27, 0.03], [z1, 0.004]];
  b.sweep((s) => circle(r, R * s, 10), needle, () => C.gold);
}

function mondop(b: Builder, r: Rect, z0: number, H: number, finish: Finish, tile: Tile = "orange") {
  const R = Math.min(r.hl, r.hw);
  const Z = (f: number) => z0 + f * H;
  const plan = (s: number) => redented(r, R * s, 0.1);
  b.sweep(plan, [[Z(0), 1], [Z(0.05), 1], [Z(0.055), 0.93], [Z(0.1), 0.93]], () => C.plinth);
  b.prism(plan(0.86), Z(0.1), Z(0.14), C.step);
  const body: RGB = finish === "gold" ? C.gold : C.wall;
  b.prism(plan(0.58), Z(0.14), Z(0.43), body);
  openings(b, r, R * 0.58, R * 0.58, Z(0.15), Z(0.36), R * 1.4, Math.min(0.9, R * 0.16), finish === "gold" ? C.goldDeep : C.frame, true);
  columns(b, r, R * 0.76, R * 0.76, Z(0.14), Z(0.42), Math.max(1.4, R * 0.5), Math.min(0.32, R * 0.06), finish === "gold" ? C.gold : C.column);
  b.prism(plan(0.84), Z(0.415), Z(0.435), C.gold, C.goldDeep);
  tieredSpire(b, r, R * 0.8, Z(0.435), Z(1), finish === "gold" ? "green" : tile);
}

/** Cruciform hall: two halls crossing, for the prasat type. */
function cruciform(b: Builder, r: Rect, z0: number, H: number, tiers: number, tile: Tile) {
  const arm = Math.min(r.hl, r.hw) * 0.5;
  hall(b, { ...r, hw: arm }, z0, H, { tiers, tile });
  hall(b, { ...turned(r), hw: arm }, z0, H, { tiers, tile });
}

function fort(b: Builder, local: P2[], r: Rect, z0: number, H: number) {
  const wallTop = z0 + 0.52 * H;
  b.prism(local, z0, wallTop, C.wall, C.plinth);
  // Merlons (ใบเสมา) every ~1.8 m along the parapet.
  for (let i = 0; i < local.length; i++) {
    const [x0, y0] = local[i], [x1, y1] = local[(i + 1) % local.length];
    const len = Math.hypot(x1 - x0, y1 - y0), n = Math.floor(len / 1.8);
    if (!n) continue;
    const ux = (x1 - x0) / len, uy = (y1 - y0) / len, w = 0.42, d = 0.22;
    for (let k = 0; k < n; k++) {
      const cx = x0 + (ux * len * (k + 0.5)) / n, cy = y0 + (uy * len * (k + 0.5)) / n;
      const ring = (s: number): P2[] => [[cx - ux * w * s - uy * d, cy - uy * w * s + ux * d], [cx + ux * w * s - uy * d, cy + uy * w * s + ux * d], [cx + ux * w * s + uy * d, cy + uy * w * s - ux * d], [cx - ux * w * s + uy * d, cy - uy * w * s - ux * d]];
      b.band(ring(1), ring(0.95), wallTop, wallTop + 0.65, C.wall);
      b.band(ring(0.95), ring(0.15), wallTop + 0.65, wallTop + 1.15, C.wall, C.wall);
    }
  }
  const pav: Rect = { ...r, hl: Math.min(5.5, Math.max(2.2, r.hl * 0.42)), hw: Math.min(4, Math.max(1.8, r.hw * 0.42)) };
  sala(b, pav, wallTop, H * 0.48, { tiers: 2 });
}

/** A plain hipped tile roof on each wing: monks' quarters and halls of the
 *  compound that nothing records as an ubosot. No ornament is claimed. */
function residence(b: Builder, local: P2[], z0: number, H: number, spec: Pick<FormSpec, "tile">) {
  const T = TILES[spec.tile ?? "plain"];
  const wings = coverRects(local, 8);
  const wallTop = z0 + 0.62 * H;
  b.prism(local, z0, wallTop, C.wall, C.wallShade);
  wings.forEach((w, i) => {
    const over = Math.min(0.7, w.hw * 0.14), eave = wallTop - 0.05 - i * 0.03;
    const ridge = Math.min(z0 + H, eave + w.hw * 0.95);
    const ru = Math.max(0, w.hl - w.hw * 0.92);
    const e = (u: number, v: number, z: number): V3 => { const p = at(w, u, v); return [p[0], p[1], z]; };
    const L = w.hl + over, W = w.hw + over;
    b.as(1, () => {
      for (const s of [-1, 1]) {
        b.quad(e(-L, s * W, eave), e(L, s * W, eave), e(ru, 0, ridge), e(-ru, 0, ridge), T.field);
        b.tri(e(s * L, -W, eave), e(s * L, W, eave), e(s * ru, 0, ridge), T.field);
      }
    });
    b.prism(rectRing(w, L, W), eave - 0.2, eave, T.border);
    b.prism(rectRing(w, ru + 0.15, 0.16), ridge - 0.12, Math.min(z0 + H, ridge + 0.14), T.border);
    if (i < 3) openings(b, w, w.hl, w.hw, z0 + 0.5, z0 + 0.42 * H, 3.2, 0.5, C.wallShade, false);
  });
}

/** Storeys of a European façade: string courses, pilasters and windows. */
function facade(b: Builder, local: P2[], z0: number, z1: number, storeys: number, wall: RGB, trim: RGB) {
  b.prism(local, z0, z1, wall, C.wallShade);
  const h = (z1 - z0) / storeys;
  let area = 0;
  for (let i = 0; i < local.length; i++) { const [x0, y0] = local[i], [x1, y1] = local[(i + 1) % local.length]; area += x0 * y1 - x1 * y0; }
  const out = area > 0 ? 1 : -1;
  for (let i = 0; i < local.length; i++) {
    const [x0, y0] = local[i], [x1, y1] = local[(i + 1) % local.length];
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 0.4) continue;
    const ux = (x1 - x0) / len, uy = (y1 - y0) / len, nx = uy * out, ny = -ux * out;
    const p = (u: number, o: number, z: number): V3 => [x0 + ux * u + nx * o, y0 + uy * u + ny * o, z];
    const slab = (u0: number, u1: number, o: number, za: number, zb: number, col: RGB) => {
      b.quad(p(u0, o, za), p(u1, o, za), p(u1, o, zb), p(u0, o, zb), col);
      b.quad(p(u0, o, zb), p(u1, o, zb), p(u1, 0, zb), p(u0, 0, zb), col);
    };
    for (let s = 0; s < storeys; s++) {
      slab(0, len, s === storeys - 1 ? 0.45 : 0.22, z0 + h * (s + 1) - 0.38, z0 + h * (s + 1), trim);
      const n = Math.floor(len / 3.1);
      for (let k = 0; k < n; k++) {
        const u = (len * (k + 0.5)) / n, za = z0 + h * s + (s ? 0.75 : 0.35), zb = z0 + h * (s + 1) - 0.85;
        b.quad(p(u - 0.78, 0.06, za - 0.12), p(u + 0.78, 0.06, za - 0.12), p(u + 0.78, 0.06, zb + 0.16), p(u - 0.78, 0.06, zb + 0.16), trim);
        b.quad(p(u - 0.55, 0.1, za), p(u + 0.55, 0.1, za), p(u + 0.55, 0.1, zb), p(u - 0.55, 0.1, zb), C.opening);
        b.tri(p(u - 0.55, 0.1, zb), p(u + 0.55, 0.1, zb), p(u, 0.1, zb + 0.32), C.opening);
      }
      if (n > 1) for (let k = 0; k <= n; k++) { const u = Math.min(len - 0.18, Math.max(0.18, (len * k) / n)); slab(u - 0.18, u + 0.18, 0.18, z0 + h * s, z0 + h * (s + 1) - 0.38, trim); }
    }
  }
}

/** Chakri group: a three-storey European front under a Thai roof and spire. */
function palace(b: Builder, spec: FormSpec, local: P2[], r: Rect, z0: number, H: number) {
  const wallTop = z0 + 0.46 * H;
  facade(b, local, z0, wallTop, 3, hex("#efe6d2"), hex("#fbf7ec"));
  const o: RoofOpts = { laps: 3, tile: spec.tile ?? "green", ornament: true, zCap: z0 + 0.74 * H };
  const zE = wallTop + 0.1, zR = z0 + 0.68 * H;
  const s = spec.spireAt ? toLocal(spec.spireAt) : [r.cx, r.cy] as P2;
  const long = r.hl / r.hw > 1.5;
  const w = Math.min(r.hl, r.hw);
  if (long) {
    thaiRoof(b, r, r.hl * 1.01, w * 1.04, zE, zR - 0.02 * H, 3, o);
    // The cross-gable that carries the spire at the wing's outer end.
    const x: Rect = { ...turned(r), cx: s[0], cy: s[1], hl: w * 1.12, hw: w * 0.62 };
    thaiRoof(b, x, x.hl, x.hw, zE + 0.02 * H, zR + 0.015 * H, 2, o);
  } else {
    // Both axes: a gable over the portico and one along the front.
    thaiRoof(b, r, r.hl * 1.02, w * 0.62, zE + 0.03 * H, zR + 0.03 * H, 3, o);
    thaiRoof(b, turned(r), r.hw * 1.02, w * 0.62, zE + 0.03 * H, zR + 0.03 * H, 3, o);
  }
  const at0: Rect = { ...r, cx: s[0], cy: s[1] };
  const half = w * (long ? 0.5 : 0.42);
  b.prism(redented(at0, half * 0.92, 0.1), zR - 0.12 * H, zR + 0.01 * H, C.gold);
  tieredSpire(b, at0, half, zR + 0.01 * H, z0 + H, o.tile);
}

/** Boromphiman: two storeys under a curved slate (mansard) roof. */
function mansard(b: Builder, local: P2[], z0: number, H: number) {
  const wallTop = z0 + 0.58 * H;
  facade(b, local, z0, wallTop, 2, hex("#e6d9bd"), hex("#f6f0e2"));
  for (const w of coverRects(local, 8)) {
    const D = Math.min(w.hw * 0.8, 4.2), rise = Math.min(0.42 * H, w.hw * 0.95);
    const prof: P2[] = [[0, -0.25], [0.12, 0.1], [0.42, 0.28], [0.72, 0.5], [0.86, 0.74], [0.9, 1]];
    b.as(1, () => {
      for (let k = 0; k < prof.length - 1; k++) {
        const [h0, i0] = prof[k], [h1, i1] = prof[k + 1];
        b.band(rectRing(w, w.hl - i0 * D, w.hw - i0 * D), rectRing(w, w.hl - i1 * D, w.hw - i1 * D), wallTop + rise * h0, wallTop + rise * h1, k < 2 ? C.slateLight : C.slate);
      }
    });
    b.prism(rectRing(w, w.hl - D, w.hw - D), wallTop + rise * 0.88, wallTop + rise * 0.96, C.slateLight, C.slate);
    // Dormers along the long sides.
    const n = Math.floor((2 * w.hl - 2 * D) / 5);
    for (let k = 0; k < n; k++) for (const s of [-1, 1]) {
      const [cx, cy] = at(w, (k - (n - 1) / 2) * 5, s * (w.hw - D * 0.32));
      const d: Rect = { ...w, cx, cy };
      b.prism(rectRing(d, 0.7, 0.75), wallTop + rise * 0.12, wallTop + rise * 0.56, C.wall, C.slate);
    }
  }
}

/** Loha Prasat: three receding storeys carrying 24, 12 and 1 spires — 37. */
function loha(b: Builder, r: Rect, z0: number, H: number) {
  const R = Math.min(r.hl, r.hw);
  const levels: [number, number, number, number][] = [[1, 0, 0.3, 7], [0.68, 0.3, 0.52, 4], [0.34, 0.52, 0.7, 1]];
  for (const [s, a, c, n] of levels) {
    const za = z0 + a * H, zc = z0 + c * H, half = R * s;
    b.prism(square(r, half), za, zc, C.wall, C.plinth);
    b.prism(square(r, half * 1.03), zc - 0.35, zc, C.step);
    openings(b, r, half, half, za + 0.4, za + (zc - za) * 0.8, 3.3, 0.6, C.wallShade, false);
    const spots: P2[] = [];
    if (n === 1) spots.push([0, 0]);
    else for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i === 0 || j === 0 || i === n - 1 || j === n - 1) spots.push([-1 + (2 * i) / (n - 1), -1 + (2 * j) / (n - 1)]);
    const pitch = n === 1 ? half * 0.72 : (half * 0.9 * 2) / (n - 1) / 2;
    const w = Math.min(pitch * 0.5, half * 0.6), top = n === 1 ? z0 + H : zc + Math.min(H * 0.27, w * 6.5);
    for (const [u, v] of spots) {
      const [cx, cy] = at(r, u * half * 0.86, v * half * 0.86);
      const p: Rect = { ...r, cx, cy };
      const h = top - zc;
      b.prism(square(p, w), zc, zc + h * 0.24, C.wall);
      openings(b, p, w, w, zc, zc + h * 0.17, w * 3, w * 0.34, C.wallShade, true);
      // Iron spires: dark bronze-black tiers with a gilt finial.
      const tiers = 5, prof: P2[] = [];
      for (let k = 0; k < tiers; k++) { const f = 0.24 + (k / tiers) * 0.42, q = w * 1.16 * (1 - k / (tiers + 0.7)); prof.push([zc + h * f, q], [zc + h * (f + 0.03), q], [zc + h * (f + 0.075), q * 0.78]); }
      b.sweep((q) => redented(p, q, 0.12), prof, () => C.iron);
      b.sweep((q) => circle(p, q, 8), [[zc + h * 0.65, w * 0.24], [zc + h * 0.72, w * 0.16], [zc + h * 0.8, w * 0.1], [top, 0.01]], () => (n === 1 ? C.gold : mix(C.iron, C.gold, 0.6)));
    }
  }
}

/** The Golden Mount: a walled artificial hill, a spiral stair and its chedi. */
function mount(b: Builder, local: P2[], r: Rect, z0: number, H: number) {
  const R = Math.min(r.hl, r.hw), hillTop = 0.72;
  const Z = (f: number) => z0 + f * H;
  const N = 40;
  const hill: P2[] = [[0, 1], [0.055, 0.995], [0.056, 0.93], [0.13, 0.9], [0.21, 0.84], [0.3, 0.8], [0.38, 0.72], [0.46, 0.68], [0.54, 0.6], [0.62, 0.55]];
  b.band(circle(r, R, N), circle(r, R * 0.995, N), Z(0), Z(0.055), C.wall, C.step);
  // Brick and rock under planting: each facet takes its own tone and depth.
  const noise = (i: number, k: number) => { const q = Math.sin((i % N) * 12.9898 + k * 78.233) * 43758.5453; return q - Math.floor(q); };
  const pt = (i: number, k: number): V3 => {
    const [f, sc] = hill[k], a = ((i % N) / N) * 2 * Math.PI, d = R * sc * (1 - (k > 2 && k < hill.length - 1 ? 0.07 * noise(i, k) : 0));
    const q = at(r, d * Math.cos(a), d * Math.sin(a));
    return [q[0], q[1], Z(f)];
  };
  for (let k = 2; k < hill.length - 1; k++) for (let i = 0; i < N; i++) {
    const g = noise(i * 3 + 1, k);
    b.quad(pt(i, k), pt(i + 1, k), pt(i + 1, k + 1), pt(i, k + 1), g > 0.42 ? mix(C.hillGreen, C.hill, noise(i, k + 9) * 0.35) : mix(C.hill, C.hillGreen, g));
  }
  // The stair winds up as a pale ledge.
  const turns = 1.6, S = 90, radius = (f: number) => { for (let i = 0; i < hill.length - 1; i++) if (f <= hill[i + 1][0]) { const t = (f - hill[i][0]) / (hill[i + 1][0] - hill[i][0]); return R * (hill[i][1] + (hill[i + 1][1] - hill[i][1]) * t); } return R * 0.54; };
  for (let i = 0; i < S; i++) {
    const p = (k: number, o: number, dz: number): V3 => { const f = 0.06 + (0.56 * k) / S, a = (k / S) * turns * 2 * Math.PI, q = at(r, (radius(f) + o) * Math.cos(a), (radius(f) + o) * Math.sin(a)); return [q[0], q[1], Z(f) + dz]; };
    b.quad(p(i, 1.4, 0.2), p(i + 1, 1.4, 0.2), p(i + 1, -1.2, 0.2), p(i, -1.2, 0.2), C.step);
    b.quad(p(i, 1.4, -0.8), p(i + 1, 1.4, -0.8), p(i + 1, 1.4, 1), p(i, 1.4, 1), C.wall);
  }
  // The terrace building, white with arched openings, then the golden chedi.
  const t: Rect = { ...r, hl: R * 0.44, hw: R * 0.44 };
  b.prism(square(t, R * 0.44), Z(0.6), Z(hillTop), C.wall, C.plinth);
  b.prism(square(t, R * 0.46), Z(hillTop) - 0.5, Z(hillTop), C.step);
  openings(b, t, R * 0.44, R * 0.44, Z(0.64), Z(hillTop - 0.03), 3.6, 0.8, C.wallShade, false);
  const h = H * (1 - hillTop);
  chedi(b, { ...r, hl: Math.min(R * 0.36, h * 0.34), hw: Math.min(R * 0.36, h * 0.34) }, Z(hillTop), h, "gold", false);
}

/** Build a spec into triangles. */
export function buildForm(spec: FormSpec): Mesh {
  const b = new Builder();
  const local = openRing(spec.ring).map(toLocal);
  const r = fitRect(local);
  const { base: z0, height: H } = spec;
  const tile = spec.tile ?? "orange";
  switch (spec.kind) {
    case "hall": {
      // A viharn that turns a corner carries a roof on each wing.
      const wings = polygonArea(local) / (4 * r.hl * r.hw) < 0.72 ? coverRects(local, 4).filter((w) => w.hw > 1.8) : [r];
      for (const w of wings.length ? wings : [r]) hall(b, w, z0, H, spec);
      break;
    }
    case "sala": sala(b, r, z0, H, spec); break;
    case "chedi": chedi(b, r, z0, H, spec.finish, spec.finish === "ceramic", spec.glaze); break;
    case "prang": prang(b, r, z0, H, spec); break;
    case "mondop": mondop(b, r, z0, H, spec.finish, tile); break;
    case "prasat": {
      cruciform(b, r, z0, H * 0.6, 3, tile);
      const w = Math.min(r.hl, r.hw) * 0.34;
      const p: Rect = { ...r, hl: w, hw: w };
      prang(b, p, z0 + 0.5 * H, 0.5 * H, { finish: "gold", glaze: undefined });
      break;
    }
    case "throne": {
      const roofH = spec.spires ? H * 0.62 : H;
      if (spec.spires === 1 && r.hl / r.hw < 1.6) cruciform(b, r, z0, roofH, spec.tiers, tile);
      else hall(b, r, z0, roofH, spec);
      if (spec.spires) {
        const half = Math.min(r.hw, r.hl) * 0.34;
        b.prism(redented(r, half * 0.9, 0.1), z0 + 0.42 * H, z0 + 0.56 * H, C.gold);
        tieredSpire(b, r, half, z0 + 0.56 * H, z0 + H, tile);
      }
      break;
    }
    case "fort": fort(b, local, r, z0, H); break;
    case "residence": case "gallery": residence(b, local, z0, H, spec); break;
    case "platform":
      b.prism(local, z0, z0 + H * 0.8, C.wall, C.step);
      b.prism(local.map(([x, y]): P2 => [r.cx + (x - r.cx) * 1.02, r.cy + (y - r.cy) * 1.02]), z0 + H * 0.8, z0 + H, C.step);
      break;
    case "palace": palace(b, spec, local, r, z0, H); break;
    case "mansard": mansard(b, local, z0, H); break;
    case "loha": loha(b, r, z0, H); break;
    case "mount": mount(b, local, r, z0, H); break;
  }
  return { positions: b.positions, colors: b.colors, mats: b.mats };
}
