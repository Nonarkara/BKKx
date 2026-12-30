// Which Thai architectural form each important Old Town building gets.
//
// The heritage-detail layer draws every building as a flat-topped extrusion.
// That reads as massing, not as Rattanakosin. This module reads a footprint,
// a name, a type and a height and decides the form; heritage-geometry.ts
// builds it.
//
//   hall       ubosot / wihan / หอพระ / Thai throne halls
//   sala       open pavilion on posts
//   chedi, prang, mondop, prasat, throne, fort
//   residence  a plain hipped tile roof: compound buildings nothing records
//              as an ubosot. No ornament is claimed.
//   gallery    พระระเบียง, the roofed cloister round an ubosot
//   platform   a shared base that carries several chedis
//   palace     the Chakri group: European front, Thai roof, spire
//   mansard    Phra Thinang Borom Phiman
//   loha       Loha Prasat, 37 spires · mount  the Golden Mount
//
// Honesty: names decide before shapes; a published description decides before
// a type; what nothing records keeps the plainest form that fits. Every spec
// carries `confidence`, and `formSource` where a description was followed.
//
// Pure: no three.js, no DOM.
import { fitRect, openRing, polygonArea, toLocal, toLngLat } from "./heritage-geometry.ts";
import type { Finish, FormKind, FormSpec, Tile } from "./heritage-geometry.ts";

export { buildForm, coverRects, earClip, fitRect, openRing, ORIGIN, polygonArea, toLocal, toLngLat } from "./heritage-geometry.ts";
export type { Finish, FormKind, FormSpec, Mesh, Rect, Tile } from "./heritage-geometry.ts";

// ── Classification ───────────────────────────────────────────────────

// Wat Phra Kaew's eight Phra Atthamaha Chedi are prangs, though named chedi,
// and each has its own glaze. Matched on a stem, because the register and
// OpenStreetMap spell the last two differently (โพธิสัตว์กฤษฎา, อริยเมตตะ):
// matched on full names, those two were drawn as bell chedis.
const ATTHAMAHA_SOURCE = "Glaze colour per prang as listed by Thai guides to พระอัษฎามหาเจดีย์; the fifth is given as grey by most and purple by one.";
const ATTHAMAHA_PRANGS: [RegExp, string][] = [
  [/สัมมาสัมพุทธมหาเจดีย์/, "#ebe7dc"],            // white
  [/สัทธรรมปริยัติ/, "#5f83a3"],                   // dusky blue (สีขาบ)
  [/อริยสงฆ์สาวก/, "#c98f93"],                     // pink
  [/อริยสาวิกา/, "#5f8d6b"],                       // green
  [/ปัจเจกโพธิ/, "#8f8d92"],                       // grey
  [/บรมจักรวรรดิ/, "#8fa9b8"],                     // greyish sky blue
  [/โพธิสัตว/, "#a9503f"],                         // red
  [/ศรีอริยเมต/, "#cfa83f"],                       // yellow
];
const GOLD_CHEDI = ["พระศรีรัตนเจดีย์", "พระสุวรรณเจดีย์"];
// Grand Palace throne halls built in the Thai manner (Boromphiman, which is
// European, is deliberately absent and gets its own mansard form).
const THAI_THRONE_HALLS = [
  "พระที่นั่งพิมานรัตยา", "พระที่นั่งพุทไธสวรรย์", "พระที่นั่งศิวโมกขพิมาน",
  "พระที่นั่งอมรินทรวินิจฉัย", "พระที่นั่งไพศาลทักษิณ", "พระที่นั่งจักรพรรดิพิมาน", "พระที่นั่งราชกรัณยสภา",
];
const OPEN_THRONE_PAVILIONS = ["พระที่นั่งสนามจันทร์", "พระที่นั่งมังคลาภิเษก"];
const THAI_THRONE_PAVILIONS = ["พระที่นั่งดุสิตาภิรมย์", "พระที่นั่งราชฤดี", "พระที่นั่งไชยชุมพล", "พระที่นั่งสีตลาภิรมย์"];


// Buildings where a published description, or their place in a documented
// group, says more than the name rules can.
const UBOSOT_WPK = "23482983";
const TILE_SOURCE = "Tile colours from the Princess Maha Chakri Sirindhorn Anthropology Centre's Arts in Southeast Asia record: blue field, orange and yellow borders.";
const SALA_RAI_SOURCE = "One of the ศาลาราย round the ubosot: open pavilions without walls, two bays, blue tiles with an orange border (Thai Wikipedia; Silpakorn University Library).";
const BOROMPHIMAN = "82543520";
const GREAT_CHEDI_SOURCE = "Tile colours by reign as described for the Phra Maha Chedi: green, white, yellow, blue for Rama I, II, III, IV.";
const CHAKRI = { centre: "229891996", east: "229891966", west: "229891969" };
const CHAKRI_SOURCE = "Three storeys in a European manner under a Thai tiled roof with three spires of seven tiers each (The Nation; Smarthistory).";

type Feature = { geometry: { type: string; coordinates: unknown }; properties: Record<string, unknown> };

export function outerRing(f: Feature): [number, number][] | null {
  const g = f.geometry;
  if (g?.type === "Polygon") return (g.coordinates as [number, number][][])[0] ?? null;
  if (g?.type === "MultiPolygon") {
    let best: [number, number][] | null = null, bestA = -1;
    for (const p of g.coordinates as [number, number][][][]) {
      const a = polygonArea(openRing(p[0]).map(toLocal));
      if (a > bestA) { bestA = a; best = p[0]; }
    }
    return best;
  }
  return null;
}

/** Wat Pho, where OpenStreetMap maps every small chedi but names none. */
const WAT_PHO_UBOSOT = "23630098";
const WAT_PHO_SOURCE = "Wat Pho's small chedis (พระเจดีย์ราย, 71), groups of five on one base (พระเจดีย์หมู่ห้าฐานเดียว, 20) and four prang-shaped พระมหาสถูป are documented (watpho.com; Silpakorn University Library); OpenStreetMap maps each footprint without a name.";

/**
 * Wat Pho's compound. The groups of five are mapped as a base plus five
 * chedis, and the base alone carried the name and a 40 m default — one giant
 * chedi. Here the base is a base, and the five stand on it.
 */
export function watPhoForms(detail: Feature[], detailByOsm: Map<string, Feature>): FormSpec[] {
  const ubosot = detailByOsm.get(WAT_PHO_UBOSOT);
  const uRing = ubosot && outerRing(ubosot);
  if (!uRing) return [];
  const centre = fitRect(openRing(uRing).map(toLocal));
  const PLATFORM_M = 1.6;
  const near = detail.flatMap((f) => {
    const ring = outerRing(f);
    if (!ring || f.properties.hide_3d === true) return [];
    const r = fitRect(openRing(ring).map(toLocal));
    return Math.hypot(r.cx - centre.cx, r.cy - centre.cy) < 130 ? [{ f, ring, r, s: shapeOf(ring), name: String(f.properties.name ?? "") }] : [];
  });
  const bases = near.filter((q) => q.name.includes("หมู่ห้าฐานเดียว"));
  const spec = (q: (typeof near)[number], kind: FormKind, height: number, extra: Partial<FormSpec>): FormSpec => ({
    id: String(q.f.properties.id), kind, name: q.name || null, nameEn: null, ring: q.ring, base: 0, height, tiers: 1, spires: 0,
    finish: "white", confidence: "identified", heightSource: "typology", heightConfidence: null,
    osmId: String(q.f.properties.id).replace(/^bkk-building-/, ""), replaces: { detail: [String(q.f.properties.id)], hero: [] }, formSource: WAT_PHO_SOURCE, ...extra,
  });
  const out: FormSpec[] = bases.map((q) => spec(q, "platform", PLATFORM_M, {}));
  for (const q of near) {
    if (q.name || q.f.properties.building !== "yes") continue;
    if (q.s.area >= 4 && q.s.area <= 30 && q.s.aspect < 1.25 && q.s.vertices <= 8) {
      const on = bases.some((g) => Math.hypot(g.r.cx - q.r.cx, g.r.cy - q.r.cy) < Math.max(g.r.hl, g.r.hw) * 0.95);
      const side = 2 * q.r.hw;
      if (q.s.vertices === 8 && !on) out.push(spec(q, "prang", 3.5 * side, { name: "พระมหาสถูป วัดพระเชตุพนวิมลมังคลาราม", finish: "white" }));
      else out.push(spec(q, "chedi", 3.5 * side, { name: on ? "พระเจดีย์หมู่ห้าฐานเดียว" : "พระเจดีย์ราย", finish: "ceramic", base: on ? PLATFORM_M : 0 }));
    } else if (q.s.vertices >= 12 && q.s.fill < 0.45 && q.s.area > 120) {
      out.push(spec(q, "gallery", 9, { name: "พระระเบียง วัดพระเชตุพนวิมลมังคลาราม", tile: "orange", heightSource: String(q.f.properties.height_source ?? "") || null, formSource: "The double cloister round Wat Pho's ubosot." }));
    }
  }
  return out;
}

export function shapeOf(ring: [number, number][]) {
  const local = openRing(ring).map(toLocal);
  const r = fitRect(local);
  const area = polygonArea(local);
  return { area, aspect: r.hl / Math.max(r.hw, 0.01), fill: area / Math.max(4 * r.hl * r.hw, 0.01), vertices: local.length };
}

/** A heritage-detail feature → a form, or null to leave it as an extrusion. */
export function classify(f: Feature): Omit<FormSpec, "replaces"> | null {
  const p = f.properties;
  const ring = outerRing(f);
  if (!ring || ring.length < 4) return null;
  const name = typeof p.name === "string" && p.name.trim() ? p.name.trim() : null;
  const building = String(p.building ?? "");
  const height = Number(p.render_height ?? p.height ?? 0);
  const base = Number(p.render_min_height ?? p.base_height ?? 0) || 0;
  if (!(height > base + 2)) return null;
  const s = shapeOf(ring);
  const spec = (kind: FormKind, extra: Partial<FormSpec> = {}): Omit<FormSpec, "replaces"> => ({
    id: String(p.id), kind, name, nameEn: null, ring, base, height: height - base, tiers: 1, spires: 0,
    finish: "white", confidence: name ? "named" : "inferred",
    heightSource: typeof p.height_source === "string" ? p.height_source : null, heightConfidence: null,
    osmId: String(p.id ?? "").replace(/^bkk-building-/, "") || null, ...extra,
  });
  const n = name ?? "";
  const osm = String(p.id ?? "").replace(/^bkk-building-/, "");
  if (osm === UBOSOT_WPK) return spec("hall", { tiers: 4, tile: "blue", formSource: TILE_SOURCE });
  if (osm === BOROMPHIMAN) return spec("mansard", { formSource: "Two storeys, French Renaissance manner, curved roof in slate (Thai Wikipedia)." });
  if (n.includes("มหาเจดีย์")) {
    const glaze = ATTHAMAHA_PRANGS.find(([re]) => re.test(n))?.[1];
    if (glaze) return spec("prang", { finish: "ceramic", glaze, formSource: ATTHAMAHA_SOURCE });
  }
  if (n.includes("ปรางค์")) return spec("prang", { finish: "ceramic" });
  if (GOLD_CHEDI.some((x) => n.includes(x))) return spec("chedi", { finish: "gold" });
  if (n.includes("พระที่นั่ง")) {
    // Throne halls: only the ปราสาท type carries a spire. Others may be
    // European-style; with no style record they keep the plain extrusion.
    if (THAI_THRONE_HALLS.some((x) => n.includes(x))) return spec("hall", { tiers: 3 });
    if (OPEN_THRONE_PAVILIONS.some((x) => n.includes(x))) return spec("sala", { tiers: 2 });
    if (THAI_THRONE_PAVILIONS.some((x) => n.includes(x))) return spec("hall", { tiers: 2 });
    if (!n.includes("ปราสาท")) return null;
    return spec("throne", { tiers: 3, spires: n.includes("จักรี") ? 3 : 1 });
  }
  if (n.includes("ปราสาท")) return spec("prasat");
  if (n.includes("เจดีย์")) return spec("chedi", { finish: n.includes("พระมหาเจดีย์") || n.includes("ทรงเครื่อง") ? "ceramic" : "white" });
  // มณเฑียร (a scripture repository / library, as at Wat Suthat) is a mondop,
  // not a hall. Its name starts "หอ", which the hall rule below would otherwise
  // claim — so without this, หอพระธาตุมณเฑียร was published as kind "hall".
  if (n.includes("มณฑป") || n.includes("มณเฑียร") || n.includes("หอไตร") || n.includes("หอระฆัง")) return spec("mondop");
  if (n.includes("ป้อม")) return spec("fort");
  if (/อุโบสถ|โบสถ์|วิหาร|พุทธรัตนสถาน/.test(n)) return spec("hall", { tiers: s.area < 150 ? 2 : 3 });
  if (n.includes("หอพระ")) return spec("hall", { tiers: 2 });
  if (n.includes("เปรียญ")) return spec("hall", { tiers: 2 });
  // ศาลา also names civic buildings (ศาลาเฉลิมกรุง is a 1933 theatre): the
  // pavilion form only for small, non-commercial buildings.
  if (n.includes("ศาลา") || n.includes("พลับพลา")) {
    const civic = ["commercial", "retail", "office", "theatre", "government", "civic", "hotel", "public"].includes(building);
    if (civic || s.area < 12) return null;
    // A large hall named ศาลา in a temple is a walled assembly hall.
    return s.area <= 400 ? spec("sala", { tiers: 2 }) : building === "temple" ? spec("residence", { tile: "orange" }) : null;
  }
  // The inner court's residences (ตำหนัก, เรือน, แถวเต๊ง): tiled roofs, no
  // ornament claimed. Halls whose style is recorded as European stay boxes.
  if (/^(พระ)?ตำหนัก|^เรือน|^แถวเต๊ง/.test(n)) return spec("residence", { tile: "plain" });
  // A name that is not a Thai building type (an office, a school, a shrine
  // to a Hindu god) says what the building is not; leave it as it is.
  if (name) return null;
  // Unnamed temple-compound buildings: only shapes that read unambiguously
  // get a named type; the rest get a plain roof and no ornament.
  if (!["temple", "chapel"].includes(building)) return null;
  if (building === "chapel" && s.area < 40 && nearWatPhraKaewUbosot(ring)) {
    return spec("sala", { tiers: 2, tile: "blue", confidence: "identified", formSource: SALA_RAI_SOURCE });
  }
  if (s.fill > 0.82 && s.aspect >= 1.3 && s.aspect <= 4.5 && s.area >= 100 && s.area <= 1400) return spec("hall", { tiers: s.area > 500 ? 3 : s.area > 200 ? 2 : 1 });
  if (s.vertices >= 8 && s.aspect < 1.2 && s.fill > 0.68 && s.fill < 0.86 && s.area <= 900) return spec("chedi");
  return s.area >= 12 ? spec("residence") : null;
}

/** Within 45 m of the ubosot's centre: the ring of open pavilions. */
function nearWatPhraKaewUbosot(ring: [number, number][]): boolean {
  const [x, y] = toLocal(ring[0]);
  const [cx, cy] = toLocal([100.4926, 13.7514]);
  return Math.hypot(x - cx, y - cy) < 60;
}

/**
 * The Chakri group. OpenStreetMap draws three abutting footprints and names
 * only the outer two (Moonsathan and Sommuttithevarat-uppabat); the unnamed
 * one between them is Phra Thinang Chakri Maha Prasat itself. All three carry
 * a spire, the wings' at their outer ends.
 */
export function chakriForms(detailByOsm: Map<string, Feature>): FormSpec[] {
  const rings = Object.fromEntries(Object.entries(CHAKRI).map(([k, id]) => [k, detailByOsm.has(id) ? outerRing(detailByOsm.get(id)!) : null]));
  if (!rings.centre || !rings.east || !rings.west) return [];
  const c = fitRect(openRing(rings.centre).map(toLocal));
  return (Object.keys(CHAKRI) as (keyof typeof CHAKRI)[]).map((k) => {
    const f = detailByOsm.get(CHAKRI[k])!;
    const r = fitRect(openRing(rings[k]!).map(toLocal));
    const sign = Math.sign((r.cx - c.cx) * r.ux + (r.cy - c.cy) * r.uy);
    const out = k === "centre" ? 0 : sign * (r.hl - r.hw * 0.95);
    const centre = k === "centre";
    return {
      id: `form-chakri-${k}`, kind: "palace" as const,
      name: centre ? "พระที่นั่งจักรีมหาปราสาท" : String(f.properties.name ?? "") || null,
      nameEn: centre ? "Chakri Maha Prasat" : null,
      ring: rings[k]!, base: 0, height: centre ? 31 : 28, tiers: 3, spires: 1, finish: "white" as const,
      confidence: "identified" as const, heightSource: "prasat", heightConfidence: null, osmId: CHAKRI[k],
      replaces: { detail: [String(f.properties.id)], hero: [] }, tile: "green" as const,
      spireAt: toLngLat([r.cx + out * r.ux, r.cy + out * r.uy]), formSource: CHAKRI_SOURCE,
    };
  });
}

/** Hero monuments → forms on the same footprint and survey envelope. */
export function heroForms(heroFeatures: Feature[], detailByOsm: Map<string, Feature>): FormSpec[] {
  const groups = new Map<string, Feature[]>();
  for (const f of heroFeatures) {
    const id = String(f.properties.id);
    // One form per hero, except Wat Arun: one group holding five prangs.
    const key = id.match(/^wat-arun-(central|satellite-\d)/)?.[0] ?? String(f.properties.hero_id);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(f);
  }
  const KIND: Record<string, [FormKind, Finish, Partial<FormSpec>?]> = {
    "wat-arun-central": ["prang", "ceramic", { major: true }],
    "wat-arun-satellite-1": ["prang", "ceramic"], "wat-arun-satellite-2": ["prang", "ceramic"],
    "wat-arun-satellite-3": ["prang", "ceramic"], "wat-arun-satellite-4": ["prang", "ceramic"],
    "grand-palace-siratana-chedi": ["chedi", "gold"],
    "grand-palace-phra-mondop": ["mondop", "gold"],
    "grand-palace-thepbidorn": ["prasat", "gold"],
    // The Four Great Chedis: green, white, yellow and blue, for Rama I to IV.
    "wat-pho-srisanphetdayan": ["chedi", "ceramic", { glaze: "#5d8a6a", formSource: GREAT_CHEDI_SOURCE }],
    "wat-pho-dilok": ["chedi", "ceramic", { glaze: "#e9e4d6", formSource: GREAT_CHEDI_SOURCE }],
    "wat-pho-munibat": ["chedi", "ceramic", { glaze: "#c9a243", formSource: GREAT_CHEDI_SOURCE }],
    "wat-pho-srisuriyothai": ["chedi", "ceramic", { glaze: "#4c6f96", formSource: GREAT_CHEDI_SOURCE }],
    "dusit-maha-prasat": ["throne", "white", { tiers: 3, spires: 1 }],
    "aphonphimok-prasat": ["throne", "white", { tiers: 2, spires: 1 }],
    "siwalai-maha-prasat": ["throne", "white", { tiers: 3, spires: 1 }],
    "loha-prasat": ["loha", "white"],
  };
  const out: FormSpec[] = [];
  for (const [key, parts] of groups) {
    const kind = KIND[key];
    if (!kind) continue;
    const p0 = parts[0].properties;
    const detail = detailByOsm.get(String(p0.osm_id));
    // The register footprint when the hero was built on one, else the hero's widest part.
    let ring = detail ? outerRing(detail) : null;
    if (!ring) {
      let bestA = -1;
      for (const f of parts) {
        const rr = outerRing(f);
        const a = rr ? polygonArea(openRing(rr).map(toLocal)) : 0;
        if (rr && a > bestA) { bestA = a; ring = rr; }
      }
    }
    if (!ring) continue;
    const base = Math.min(...parts.map((f) => Number(f.properties.base_height ?? 0)));
    const top = Math.max(...parts.map((f) => Number(f.properties.height ?? 0)));
    out.push({
      id: `form-${key}`, kind: kind[0], name: String(p0.name ?? "") || null, nameEn: String(p0.name_en ?? "") || null,
      ring, base, height: top - base, tiers: 1, spires: 0, finish: kind[1], confidence: "envelope",
      heightSource: typeof p0.height_source === "string" ? p0.height_source : null,
      heightConfidence: typeof p0.height_confidence === "string" ? p0.height_confidence : null,
      osmId: p0.osm_id != null ? String(p0.osm_id) : null,
      replaces: { detail: detail ? [String(detail.properties.id)] : [], hero: parts.map((f) => String(f.properties.id)) },
      ...(kind[2] ?? {}),
    });
  }
  // Wat Arun's four mondops stand at the foot of the stairs, midway between
  // the corner prangs. OpenStreetMap does not map them, so their plan is
  // interpretive: midpoints of the satellites, in the central prang's frame.
  const sat = out.filter((f) => /^form-wat-arun-satellite/.test(f.id));
  const main = out.find((f) => f.id === "form-wat-arun-central");
  if (main && sat.length === 4) {
    const c = fitRect(openRing(main.ring).map(toLocal));
    const pts = sat.map((f) => fitRect(openRing(f.ring).map(toLocal))).sort((a, b) => Math.atan2(a.cy - c.cy, a.cx - c.cx) - Math.atan2(b.cy - c.cy, b.cx - c.cx));
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % 4], h = 2.6;
      const cx = (a.cx + b.cx) / 2, cy = (a.cy + b.cy) / 2;
      const corner = (u: number, v: number) => toLngLat([cx + u * h * c.ux - v * h * c.uy, cy + u * h * c.uy + v * h * c.ux]);
      out.push({
        id: `form-wat-arun-mondop-${i + 1}`, kind: "mondop", name: "มณฑปทิศ วัดอรุณราชวราราม", nameEn: "Wat Arun, mondop at the stair foot",
        ring: [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1), corner(-1, -1)], base: 0, height: 17, tiers: 1, spires: 0,
        finish: "white", confidence: "envelope", heightSource: "interpretive", heightConfidence: "interpretive-envelope", osmId: null,
        replaces: { detail: [], hero: [] },
        formSource: "Pavilions at the base of the prang's stairways are documented; their exact plan and height are not in OpenStreetMap and are interpretive here.",
      });
    });
  }
  return out;
}

/** The Golden Mount: hill and chedi, from the curated landmark envelope. */
export function mountForm(detailByOsm: Map<string, Feature>, heroFeatures: Feature[]): FormSpec[] {
  const hill = detailByOsm.get("243936903");
  const parts = heroFeatures.filter((f) => f.properties.hero_id === "golden-mount-chedi");
  const ring = hill && outerRing(hill);
  if (!hill || !ring || !parts.length) return [];
  const top = Math.max(...parts.map((f) => Number(f.properties.height ?? 0)));
  return [{
    id: "form-golden-mount", kind: "mount", name: "บรมบรรพต (ภูเขาทอง) วัดสระเกศ", nameEn: "The Golden Mount, Wat Saket",
    ring, base: 0, height: top, tiers: 1, spires: 0, finish: "gold", confidence: "envelope",
    heightSource: String(parts[0].properties.height_source ?? "") || null,
    heightConfidence: String(parts[0].properties.height_confidence ?? "") || null, osmId: "243936903",
    replaces: { detail: [String(hill.properties.id), "landmark-golden-mount", "landmark-golden-mount-chedi"], hero: parts.map((f) => String(f.properties.id)) },
  }];
}
