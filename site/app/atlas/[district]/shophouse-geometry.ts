// The Old Town's ordinary rows: a footprint, its street walls and a storey
// count in; a small mesh out. scripts/build-shophouse-forms.mjs decides which
// footprints qualify, which walls face a street and which style applies.
//
// The styles follow the periodisation the site already publishes
// (app/data/shophouse-research.ts, ERAS):
//
//   tile    rows documented before 1936, one or two storeys: load-bearing
//           masonry under a tiled gable, ridge along the street
//   slab    three storeys or more, or a documented post-war row: concrete
//           frame, flat slab, parapet
//   timber  documented timber canal rows: boarded walls, tiled gable
//   plain   no period recorded: walls and a flat roof, no era claimed
//
// Bays are the legal 4 m module and storeys 3.5 m then 3 m, the numbers the
// atlas already extrudes. Doors, shutters and windows are drawn in the
// shader from those two modules. They show the TYPE; no facade was surveyed.
//
// Pure: no three.js, no DOM. Local metres as in heritage-geometry.ts.
import { earClip, wallRect } from "./heritage-geometry.ts";

export type ShopStyle = "tile" | "slab" | "timber" | "plain";
export const STYLES: readonly ShopStyle[] = ["tile", "slab", "timber", "plain"];
/** One character per wall: s street front, w other exposed wall, x party wall. */
export type WallCode = "s" | "w" | "x";

export type ShopForm = {
  /** Drawn in place of an Old Town footprint (0) or a free-standing screened candidate (1). */
  g: 0 | 1;
  s: number;            // index into STYLES
  h: number;            // wall height, metres
  n: number;            // storeys
  r: number[];          // ring: x, y, dx, dy, … in decimetres from ORIGIN
  w: string;            // WallCode per edge
  id: string;           // the box it replaces
};

export const GROUND_M = 3.5;
export const UPPER_M = 3;
export const BAY_M = 4;
const CANOPY_M = 1.2;

export type ShopMesh = {
  positions: number[];
  /** Wall colour, or the roof's own. */
  colors: number[];
  /** Per vertex: distance along the wall, wall length, face code, seed. */
  faces: number[];
};
/** Face codes read by the shader. */
export const FACE = { blank: 0, roof: 1, street: 2, window: 3 } as const;

type P2 = [number, number];
type RGB = readonly [number, number, number];
const hex = (h: string): RGB => [0, 2, 4].map((i) => parseInt(h.slice(1 + i, 3 + i), 16) / 255) as unknown as RGB;
const WALLS: Record<ShopStyle, RGB[]> = {
  tile: ["#e2d3ae", "#d9c79b", "#e8dfc8", "#cdd0ba", "#dbc2a6"].map(hex),
  slab: ["#cdc8be", "#c2bdb3", "#d6d1c5", "#b9b8b1", "#c9c1b4"].map(hex),
  timber: ["#8a6a4c", "#7b5d43", "#94765a"].map(hex),
  plain: ["#c9c0ae", "#bfb6a5", "#d1c9b8"].map(hex),
};
const ROOF_TILE = ["#9c5a3c", "#8e5238", "#a5654a"].map(hex);
const ROOF_TIMBER = ["#7a5a48", "#6f6a62"].map(hex);
const SLAB = hex("#a39d92");
const CANOPY = ["#7c6a55", "#5d7466", "#8a5a48", "#8b8271"].map(hex);

export function ringOf(f: ShopForm): P2[] {
  const out: P2[] = [];
  let x = 0, y = 0;
  for (let i = 0; i < f.r.length; i += 2) {
    x += f.r[i];
    y += f.r[i + 1];
    out.push([x / 10, y / 10]);
  }
  return out;
}

/** Stable per-building number in [0, 1): colour choice, never data. */
export function seedOf(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

export function buildShophouse(f: ShopForm): ShopMesh {
  const m: ShopMesh = { positions: [], colors: [], faces: [] };
  const style = STYLES[f.s];
  const ring = ringOf(f);
  const seed = seedOf(f.id);
  const pick = <T,>(a: readonly T[], k = 1) => a[Math.floor(((seed * 997 * k) % 1) * a.length)];
  const wall = pick(WALLS[style]);
  const code = (face: number) => face + 10 * f.s;
  type V = [number, number, number];
  const tri = (a: V, b: V, c: V, col: RGB, fc: number, u: [number, number, number] = [0, 0, 0], len = 0) => {
    m.positions.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) { m.colors.push(col[0], col[1], col[2]); m.faces.push(u[i], len, fc, seed); }
  };
  const quad = (a: V, b: V, c: V, d: V, col: RGB, fc: number, u0 = 0, u1 = 0, len = 0) => {
    tri(a, b, c, col, fc, [u0, u1, u1], len);
    tri(a, c, d, col, fc, [u0, u1, u0], len);
  };

  let area = 0;
  for (let i = 0; i < ring.length; i++) { const [x0, y0] = ring[i], [x1, y1] = ring[(i + 1) % ring.length]; area += x0 * y1 - x1 * y0; }
  const out = area > 0 ? 1 : -1;
  const pitched = style === "tile" || style === "timber";

  // The street front sets the ridge: rows are gabled parallel to the street.
  let front = -1, best = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, y0] = ring[i], [x1, y1] = ring[(i + 1) % ring.length];
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (f.w[i] === "s" && len > best) { best = len; front = i; }
  }
  const top = f.h + (pitched ? 0 : 0.9);

  for (let i = 0; i < ring.length; i++) {
    const [x0, y0] = ring[i], [x1, y1] = ring[(i + 1) % ring.length];
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 0.05) continue;
    const face = f.w[i] === "s" ? FACE.street : f.w[i] === "w" ? FACE.window : FACE.blank;
    quad([x0, y0, 0], [x1, y1, 0], [x1, y1, top], [x0, y0, top], wall, code(face), 0, len, len);
    if (f.w[i] === "s" && len >= 2.2) {
      // The canopy over the pavement, one per front.
      const nx = ((y1 - y0) / len) * out * CANOPY_M, ny = (-(x1 - x0) / len) * out * CANOPY_M;
      const c = pick(CANOPY, i + 3), zi = 3.15, zo = 2.85;
      quad([x0, y0, zi], [x1, y1, zi], [x1 + nx, y1 + ny, zo], [x0 + nx, y0 + ny, zo], c, FACE.blank);
      quad([x0 + nx, y0 + ny, zo], [x1 + nx, y1 + ny, zo], [x1 + nx, y1 + ny, zo - 0.16], [x0 + nx, y0 + ny, zo - 0.16], c, FACE.blank);
    }
  }

  if (!pitched) {
    for (const [a, b, c] of earClip(ring)) tri([...ring[a], f.h] as V, [...ring[b], f.h] as V, [...ring[c], f.h] as V, SLAB, FACE.blank);
    return m;
  }

  // Tiled gable over the footprint's own rectangle, ridge along the front.
  let r = wallRect(ring);
  if (front >= 0) {
    const [x0, y0] = ring[front], [x1, y1] = ring[(front + 1) % ring.length];
    const ux = (x1 - x0) / best, uy = (y1 - y0) / best;
    if (Math.abs(ux * r.ux + uy * r.uy) < 0.7) r = { ...r, ux: -r.uy, uy: r.ux, hl: r.hw, hw: r.hl };
  } else if (r.hw > r.hl) r = { ...r, ux: -r.uy, uy: r.ux, hl: r.hw, hw: r.hl };
  const tile = pick(style === "tile" ? ROOF_TILE : ROOF_TIMBER, 5);
  const fill = Math.abs(area) / 2 / (4 * r.hl * r.hw);
  if (fill < 0.84) {
    // Too irregular for one gable: tiles laid flat to the plan, no pitch claimed.
    for (const [a, b, c] of earClip(ring)) tri([...ring[a], f.h] as V, [...ring[b], f.h] as V, [...ring[c], f.h] as V, tile, FACE.blank);
    return m;
  }
  const e = 0.35, L = r.hl + 0.05, W = r.hw + e;
  const rise = Math.min(3.4, r.hw * 0.52);
  const p = (u: number, v: number, z: number): V => [r.cx + u * r.ux - v * r.uy, r.cy + u * r.uy + v * r.ux, z];
  const eave = f.h - 0.12, ridge = f.h + rise;
  for (const s of [-1, 1]) {
    quad(p(-L, s * W, eave), p(L, s * W, eave), p(L, 0, ridge), p(-L, 0, ridge), tile, FACE.roof);
    quad(p(-L, s * W, eave), p(L, s * W, eave), p(L, s * W, eave - 0.18), p(-L, s * W, eave - 0.18), tile, FACE.blank);
    tri(p(s * r.hl, -r.hw, f.h - 0.1), p(s * r.hl, r.hw, f.h - 0.1), p(s * r.hl, 0, ridge - 0.12), wall, FACE.blank);
  }
  return m;
}
