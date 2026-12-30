import { CURATED_CAMERAS } from "../app/data/cctv-cameras.ts";

/**
 * Live civic feeds, proxied server-side.
 *
 * Three reasons this cannot be a browser fetch. The BMA drainage feed is
 * plain HTTP, and an HTTPS page may not fetch it (mixed content); it sends
 * no CORS headers, so even over HTTPS the browser would refuse the
 * response; and it now requires credentials. The Worker has none of those
 * restrictions — but credentials were never granted, so the gauge leg of
 * this module reads the same agency's network through its public mirror:
 * the Hydro-Informatics Institute's ThaiWater API republishes the BMA
 * drainage gauges (plus HII, TMD and DWR stations in Bangkok) keyless at
 * api-v3.thaiwater.net, the same upstream the bangkok.thaiwater.net
 * dashboard drinks from. One agency's rain, two pipes; this one is open.
 *
 * The contract with the war room is that this endpoint NEVER invents a
 * reading. Every response carries `ok`, and on failure it carries `reason` —
 * the panel renders the reason rather than a zero, because a zero millimetre
 * reading and an unreachable gauge network are opposite facts.
 */

const RAIN_DIRECT_UPSTREAM = "http://weather.bangkok.go.th/dds_webservices/api/rain/lastdata";
const THAIWATER_RAIN_UPSTREAM =
  "https://api-v3.thaiwater.net/api/v1/thaiwater30/provinces/rain24?include_zero=1&province_code=10";
const THAIWATER_WARNINGS_UPSTREAM =
  "https://api-v3.thaiwater.net/api/v1/thaiwater30/public/warning_province";
const UPSTREAM_TIMEOUT_MS = 6_000;
const TTL_SECONDS = 300;
const THAIWATER_TTL_SECONDS = 900;
// A rate-limited isolate must not immediately retry for every new visitor.
// No stale warning counts are returned through the current CityGlance contract.
let thaiwaterWarningCooldown: { retryAt: number; fetchedAt: string } | undefined;

export type LiveEnvelope<T> = {
  ok: boolean;
  /** ISO timestamp of this Worker's fetch, not of the upstream reading. */
  fetchedAt: string;
  source: string;
  /** Present when ok. */
  data?: T;
  /** Present when !ok — shown to the operator verbatim. */
  reason?: string;
};

function envelope<T>(body: LiveEnvelope<T>, ttl = TTL_SECONDS, status = 200): Response {
  return Response.json(body, {
    status,
    headers: {
      "cache-control": body.ok
        ? `public, max-age=${ttl}, s-maxage=${ttl}, stale-while-revalidate=600`
        : "no-store",
      "x-bkkx-live": body.ok ? "hit" : "degraded",
    },
  });
}

/**
 * Normalise the ThaiWater Bangkok rain table into a station list.
 *
 * Upstream shape (read 2026-09-16): `{ result: "OK", data: [...] }` where
 * each row carries `rain_24h`, `rain_1h`, `rainfall_datetime`,
 * `agency.agency_shortname.{th,en}`, `geocode.amphoe_name.{th,en}` and
 * `station.tele_station_name.{th}` with `tele_station_lat/long`. Read
 * defensively: first plausible key wins, anything
 * unreadable becomes null, and a station with no usable reading is dropped
 * rather than defaulted to zero.
 */
export function normaliseThaiwaterRain(raw: unknown): { stations: RainStation[]; parsed: number; skipped: number } {
  const rows: unknown[] = Array.isArray((raw as { data?: unknown })?.data)
    ? ((raw as { data: unknown[] }).data)
    : [];
  const th = (o: Record<string, unknown>, path: string[]): string | null => {
    let cur: unknown = o;
    for (const key of path) {
      if (!cur || typeof cur !== "object") return null;
      cur = (cur as Record<string, unknown>)[key];
    }
    if (typeof cur === "string" && cur.trim()) return cur.trim();
    // ThaiWater nests { th, en }: prefer the Thai string, fall back to English.
    if (cur && typeof cur === "object") {
      const r = cur as Record<string, unknown>;
      for (const k of ["th", "en"]) {
        if (typeof r[k] === "string" && (r[k] as string).trim()) return (r[k] as string).trim();
      }
    }
    return null;
  };
  const num = (o: Record<string, unknown>, path: string[]): number | null => {
    let cur: unknown = o;
    for (const key of path) {
      if (!cur || typeof cur !== "object") return null;
      cur = (cur as Record<string, unknown>)[key];
    }
    if ((typeof cur !== "number" && typeof cur !== "string") || (typeof cur === "string" && !cur.trim())) return null;
    const n = Number(cur);
    return Number.isFinite(n) ? n : null;
  };

  const stations: RainStation[] = [];
  let skipped = 0;
  for (const row of rows) {
    if (!row || typeof row !== "object") { skipped += 1; continue; }
    const o = row as Record<string, unknown>;
    const mm = num(o, ["rain_24h"]) ?? num(o, ["rain_1d"]) ?? num(o, ["rainfall"]);
    if (mm === null || mm < 0) { skipped += 1; continue; }
    const station = (o["station"] ?? {}) as Record<string, unknown>;
    const geo = (o["geocode"] ?? {}) as Record<string, unknown>;
    const agency = (o["agency"] ?? {}) as Record<string, unknown>;
    stations.push({
      id: String((o["id"] as string | number | undefined) ?? (station["id"] as string | number | undefined) ?? `station-${stations.length + 1}`),
      name: th(station, ["tele_station_name"]) ?? th(o, ["station_name"]),
      district: th(geo, ["amphoe_name"]) ?? th(geo, ["district"]),
      mm,
      observedAt: th(o, ["rainfall_datetime"]) ?? th(o, ["datetime"]),
      lat: num(station, ["tele_station_lat"]) ?? num(station, ["lat"]) ?? num(o, ["lat"]),
      lon: num(station, ["tele_station_long"]) ?? num(station, ["lon"]) ?? num(o, ["lng"]) ?? num(o, ["lon"]),
      hour1Mm: (() => { const n = num(o, ["rain_1h"]); return n !== null && n >= 0 ? n : null; })(),
      agency: th(agency, ["agency_shortname"]) ?? th(agency, ["agency_name"]),
    });
  }
  return { stations, parsed: stations.length, skipped };
}

export type RainStation = {
  id: string;
  name: string | null;
  district: string | null;
  /** Millimetres in the trailing 24 h, as reported. */
  mm: number;
  observedAt: string | null;
  lat: number | null;
  lon: number | null;
  /** Millimetres in the trailing hour, when the upstream carries it. */
  hour1Mm: number | null;
  /** Owning network: BMA drainage, HII, TMD or DWR. */
  agency: string | null;
};

export type RainPayload = {
  stations: RainStation[];
  stationCount: number;
  /** Stations reporting any rain at all. */
  wet: number;
  maxMm: number;
  /** Rows the upstream sent that carried no readable reading. */
  unreadable: number;
  agency: string;
};

export async function handleLiveRain(): Promise<Response> {
  const fetchedAt = new Date().toISOString();
  const base = { fetchedAt, source: THAIWATER_RAIN_UPSTREAM };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const res = await fetch(THAIWATER_RAIN_UPSTREAM, {
      signal: ctrl.signal,
      headers: { accept: "application/json", "user-agent": "BKKx/1.0 (+https://bkk.nonarkara.org)" },
    });
    if (!res.ok) {
      return envelope({ ...base, ok: false, reason: `ThaiWater rain table returned HTTP ${res.status}.` });
    }
    const raw = await res.json().catch(() => null);
    if (raw === null) {
      return envelope({ ...base, ok: false, reason: "ThaiWater rain table returned a body that is not JSON." });
    }
    if (raw && typeof raw === "object" && (raw as { result?: unknown }).result !== "OK") {
      return envelope({
        ...base,
        ok: false,
        reason: `ThaiWater rain table refused the query (result is not OK). The provinces/rain24 shape has probably changed — normaliseThaiwaterRain() in worker/live.ts needs updating.`,
      });
    }
    const { stations, skipped } = normaliseThaiwaterRain(raw);
    if (stations.length === 0) {
      return envelope({
        ...base,
        ok: false,
        reason: `ThaiWater responded, but no Bangkok station carried a readable 24 h value (${skipped} row(s) unreadable). The upstream shape has probably changed — normaliseThaiwaterRain() in worker/live.ts needs updating.`,
      });
    }
    const agencies = [...new Set(stations.map((s) => s.agency).filter(Boolean))].sort();
    return envelope<RainPayload>({
      ...base,
      ok: true,
      data: {
        stations,
        stationCount: stations.length,
        wet: stations.filter((s) => s.mm > 0).length,
        maxMm: stations.reduce((m, s) => Math.max(m, s.mm), 0),
        unreadable: skipped,
        agency: `Bangkok gauges via HII ThaiWater (${agencies.join(" · ") || "agency unstated"}) — the BMA drainage network's own readings through its public mirror; the direct BMA endpoint (${RAIN_DIRECT_UPSTREAM}) now requires credentials`,
      },
    }, THAIWATER_TTL_SECONDS);
  } catch (err) {
    const reason =
      (err as Error)?.name === "AbortError"
        ? `ThaiWater did not respond within ${UPSTREAM_TIMEOUT_MS / 1000}s.`
        : `ThaiWater unreachable: ${(err as Error)?.message ?? "unknown error"}.`;
    return envelope({ ...base, ok: false, reason });
  } finally {
    clearTimeout(timer);
  }
}

/* ==================================================================== *
 * ThaiWater flash-flood warnings.
 *
 * The same public API's warning_province table: one row per active warning
 * nationwide, each with a Thai message, a colour, a type and a geocode.
 * This route keeps the national count (so "no Bangkok warning" reads as
 * quiet, not as broken) and returns the Bangkok rows — province_code 10 —
 * in full. Keyless, like the rain table above.
 * ==================================================================== */

export type ThaiWarning = {
  datetime: string | null;
  message: string;
  province: string | null;
  district: string | null;
  lat: number | null;
  lon: number | null;
  kind: string | null;
  color: string | null;
};

export type ThaiWarningsPayload = {
  bangkok: ThaiWarning[];
  bangkokCount: number;
  nationalCount: number;
  attribution: string;
};

export function normaliseThaiwaterWarnings(raw: unknown): { bangkok: ThaiWarning[]; national: number } {
  const rows: unknown[] = Array.isArray((raw as { data?: unknown })?.data)
    ? ((raw as { data: unknown[] }).data)
    : [];
  const str = (o: Record<string, unknown>, key: string): string | null => {
    const v = o[key];
    return typeof v === "string" && v.trim() ? v.trim() : null;
  };
  const nested = (o: Record<string, unknown>, outer: string, inner: string): string | null => {
    const g = o[outer];
    if (g && typeof g === "object") {
      const v = (g as Record<string, unknown>)[inner];
      if (typeof v === "string" && v.trim()) return v.trim();
    }
    return null;
  };
  const bangkok: ThaiWarning[] = [];
  const coordinate = (value: unknown, limit: number): number | null => {
    if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return null;
    const n = Number(value);
    return Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
  };
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const o = row as Record<string, unknown>;
    const message = str(o, "message");
    if (!message) continue;
    const provinceCode = nested(o, "geocode", "province_code");
    if (provinceCode !== "10" && provinceCode !== "10499") continue;
    const lat = coordinate(o["lat"], 90);
    const lon = coordinate(o["lng"] ?? o["lon"], 180);
    const located = lat !== null && lon !== null && !(lat === 0 && lon === 0);
    bangkok.push({
      datetime: str(o, "datetime"),
      message,
      province: nested(o, "geocode", "province_name") ?? "กรุงเทพมหานคร",
      district: nested(o, "geocode", "amphoe_name"),
      lat: located ? lat : null,
      lon: located ? lon : null,
      kind: str(o, "type"),
      color: str(o, "warning_color"),
    });
  }
  return { bangkok, national: rows.length };
}

/** How long one data centre may share a warning table. */
const THAIWATER_WARNINGS_SHARED_SECONDS = 300;

export async function handleLiveThaiwaterWarnings(): Promise<Response> {
  const now = Date.now();
  const fetchedAt = new Date(now).toISOString();
  const base = { fetchedAt, source: THAIWATER_WARNINGS_UPSTREAM };
  const limited = ({ retryAt, fetchedAt: attemptedAt }: NonNullable<typeof thaiwaterWarningCooldown>) => {
    const response = envelope({
      ...base, fetchedAt: attemptedAt, ok: false,
      reason: "ThaiWater warning table returned HTTP 429. Current warnings are unknown.",
    });
    response.headers.set("retry-after", String(Math.max(1, Math.ceil((retryAt - Date.now()) / 1000))));
    return response;
  };
  if (thaiwaterWarningCooldown && now < thaiwaterWarningCooldown.retryAt)
    return limited(thaiwaterWarningCooldown);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    // The cooldown above lives in one isolate, so a busy edge still asked
    // ThaiWater once per isolate and earned the 429 for everybody. Caching the
    // upstream answer lets a data centre share one request. Failures are never
    // cached here: a refusal must not outlive the cooldown it asked for.
    const res = await fetch(THAIWATER_WARNINGS_UPSTREAM, {
      signal: ctrl.signal,
      headers: { accept: "application/json", "user-agent": "BKKx/1.0 (+https://bkk.nonarkara.org)" },
      cf: {
        cacheEverything: true,
        cacheTtlByStatus: { "200-299": THAIWATER_WARNINGS_SHARED_SECONDS, "300-599": -1 },
      },
    } as RequestInit);
    // A shared copy is as old as its Age header says, and is dated that way.
    const age = Number(res.headers.get("age") ?? 0);
    if (Number.isFinite(age) && age > 0) base.fetchedAt = new Date(now - age * 1000).toISOString();
    if (res.status === 429) {
      const retryAfter = res.headers.get("retry-after")?.trim() ?? "";
      const observedAt = Date.now();
      const requested = /^\d+$/.test(retryAfter)
        ? Number(retryAfter)
        : (Date.parse(retryAfter) - observedAt) / 1000;
      const seconds = Number.isFinite(requested) ? Math.min(300, Math.max(30, requested)) : 60;
      const retryAt = observedAt + seconds * 1000;
      if (!thaiwaterWarningCooldown || retryAt > thaiwaterWarningCooldown.retryAt)
        thaiwaterWarningCooldown = { retryAt, fetchedAt };
      return limited(thaiwaterWarningCooldown);
    }
    if (!res.ok) {
      return envelope({ ...base, ok: false, reason: `ThaiWater warning table returned HTTP ${res.status}.` });
    }
    const raw = await res.json().catch(() => null);
    if (raw === null) {
      return envelope({ ...base, ok: false, reason: "ThaiWater warning table returned a body that is not JSON." });
    }
    const table = raw as { result?: unknown; data?: unknown };
    if (table.result !== "OK" || !Array.isArray(table.data)) {
      return envelope({
        ...base,
        ok: false,
        reason: "ThaiWater did not return a valid warning table. Current warnings are unknown.",
      });
    }
    const { bangkok, national } = normaliseThaiwaterWarnings(table);
    return envelope<ThaiWarningsPayload>({
      ...base,
      ok: true,
      data: {
        bangkok,
        bangkokCount: bangkok.length,
        nationalCount: national,
        attribution: "HII ThaiWater flash-flood warnings · สถาบันสารสนเทศทรัพยากรน้ำ",
      },
    }, THAIWATER_TTL_SECONDS);
  } catch (err) {
    const reason =
      (err as Error)?.name === "AbortError"
        ? `ThaiWater did not respond within ${UPSTREAM_TIMEOUT_MS / 1000}s.`
        : `ThaiWater unreachable: ${(err as Error)?.message ?? "unknown error"}.`;
    return envelope({ ...base, ok: false, reason });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The CCTV registry.
 *
 * Default source is the public Longdo / iTIC RSS at camera.longdo.com/feed/
 * — no API key. That feed lists 200+ traffic cameras nationwide. Most
 * snapshot URLs are placeholders (`camid=X.X.X.X:YYYY`, a 43-byte ASCII
 * body served as image/jpeg). Those are kept in the directory so the
 * count is honest, and withheld from the rail so a dead still is never
 * dressed up as a live camera. A camera is `still: true` only when its
 * snapshot URL carries a real camid on a host we have seen return a
 * JPEG. Point CCTV_SOURCE_URL at an extra JSON registry to merge more.
 *
 * Expected extra-registry item shape:
 *   { id, name, district?, lat?, lon?, snapshotUrl?, pageUrl?, attribution? }
 */
export type Camera = {
  id: string;
  name: string;
  district: string | null;
  lat: number | null;
  lon: number | null;
  /** Proxied still, only when the upstream URL is not a placeholder. */
  snapshotUrl: string | null;
  /** An HLS (or other) live stream. Opened on demand — never autoplayed. */
  streamUrl: string | null;
  /** Where a human can watch it properly. */
  pageUrl: string | null;
  attribution: string | null;
  /** True only when snapshotUrl points at a non-placeholder still. */
  still: boolean;
};

export type CctvPayload = {
  cameras: Camera[];
  cameraCount: number;
  stillCount: number;
  configured: boolean;
  feed: string;
  /** Present when an optional extra registry was requested and failed.
      The public Longdo feed is still returned. */
  partialReason: string | null;
};

const LONGDO_CAMERA_FEED = "https://camera.longdo.com/feed/";
const ITIC_LIVE = "https://live.iticfoundation.org/";
const CCTV_TTL = 120;
// Same city box as FIRMS — one Bangkok, two feeds.
const CCTV_BBOX = { west: 100.2, south: 13.4, east: 101.0, north: 14.2 };
// STILL_HOSTS = every host the upstream cameras actually publish on.
// Longdo's RSS uses both `camera1.iticfoundation.org` (the jpeg host)
// and `camerai1.iticfoundation.org` (the HLS host — note the `i` before
// the `1`). Missing one of these silently rejects ~25% of the BKKx
// rail as "Host not allowlisted" even when the camera is live.
const STILL_HOSTS = new Set([
  "camera1.iticfoundation.org",
  "camera2.iticfoundation.org",
  "camera3.iticfoundation.org",
  "camerai1.iticfoundation.org",
  "camerai2.iticfoundation.org",
  "camerai3.iticfoundation.org",
  "cameras.iticfoundation.org",
  "bma-itic1.iticfoundation.org",
  "camera.longdo.com",
]);

function itemTag(block: string, name: string): string {
  const open = `<${name}>`;
  const close = `</${name}>`;
  const i = block.indexOf(open);
  if (i < 0) return "";
  const j = block.indexOf(close, i + open.length);
  if (j < 0) return "";
  return block
    .slice(i + open.length, j)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .trim();
}

function rewriteStillHost(url: string): string {
  return url
    .replace("://camear3.iticfoundation.org", "://camera3.iticfoundation.org")
    .replace(/^http:\/\//, "https://");
}

function isPlaceholderStill(url: string): boolean {
  return /X\.X\.X\.X/i.test(url) || /camid=$/i.test(url) || /camid=&/i.test(url);
}

/** A still we have seen return a real JPEG: IPv4[:port] camid on an allowlisted host.
 *  Department of Highways uses PER-* ids on a host that currently 404s. */
function hasLiveCamid(url: string): boolean {
  return /[?&]camid=\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?(?:&|$)/i.test(url);
}

function inCctvBbox(lat: number | null, lon: number | null): boolean {
  if (lat === null || lon === null) return false;
  return lat >= CCTV_BBOX.south && lat <= CCTV_BBOX.north && lon >= CCTV_BBOX.west && lon <= CCTV_BBOX.east;
}

function resolveStream(hls: string, img: string): string | null {
  if (!hls || hls === "null") return null;
  if (isPlaceholderStill(hls)) return null;
  if (/^https?:\/\//i.test(hls)) return rewriteStillHost(hls);
  if (hls.endsWith(".m3u8")) {
    try {
      const host = new URL(rewriteStillHost(img)).host;
      if (STILL_HOSTS.has(host)) return `https://${host}/hls/${hls}`;
    } catch {
      return `https://camera1.iticfoundation.org/hls/${hls}`;
    }
  }
  return null;
}

function stillProxy(url: string): string {
  return `/api/live/camera-still?u=${encodeURIComponent(url)}`;
}

/** Same gates for Longdo items and an optional extra registry: allowlisted
 *  host, real IPv4 camid, not a placeholder, then proxied. A raw snapshot
 *  URL never reaches the rail. */
function gateStill(raw: string | null): { snapshotUrl: string | null; still: boolean } {
  if (!raw) return { snapshotUrl: null, still: false };
  const url = rewriteStillHost(raw);
  let hostOk = false;
  try {
    hostOk = STILL_HOSTS.has(new URL(url).host);
  } catch {
    hostOk = false;
  }
  const still = hostOk && hasLiveCamid(url) && !isPlaceholderStill(url);
  return { snapshotUrl: still ? stillProxy(url) : null, still };
}

function parseLongdoItems(xml: string): Camera[] {
  const cameras: Camera[] = [];
  const parts = xml.split("<item>");
  for (let i = 1; i < parts.length; i += 1) {
    const block = parts[i];
    const name = itemTag(block, "title") || itemTag(block, "location");
    if (!name) continue;
    const latN = Number(itemTag(block, "latitude"));
    const lonN = Number(itemTag(block, "longitude"));
    const lat = Number.isFinite(latN) ? latN : null;
    const lon = Number.isFinite(lonN) ? lonN : null;
    if (!inCctvBbox(lat, lon)) continue;
    const rawImg = rewriteStillHost(itemTag(block, "imgurl"));
    const gated = gateStill(rawImg);
    const link = itemTag(block, "link");
    cameras.push({
      id: itemTag(block, "camid") || `cam-${cameras.length + 1}`,
      name,
      district: null,
      lat,
      lon,
      snapshotUrl: gated.snapshotUrl,
      streamUrl: resolveStream(itemTag(block, "hls_url"), rawImg),
      pageUrl: link && !isPlaceholderStill(link) ? rewriteStillHost(link) : ITIC_LIVE,
      attribution: itemTag(block, "organization") || "iTIC / Longdo",
      still: gated.still,
    });
  }
  cameras.sort((a, b) => Number(b.still) - Number(a.still) || a.name.localeCompare(b.name, "th"));
  return cameras;
}

function parseExtraRegistry(raw: unknown): Camera[] {
  const rows: unknown[] = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as { cameras?: unknown[] })?.cameras)
      ? (raw as { cameras: unknown[] }).cameras
      : [];
  return rows.flatMap((row, i) => {
    if (!row || typeof row !== "object") return [];
    const o = row as Record<string, unknown>;
    const str = (k: string[]): string | null => {
      for (const key of Object.keys(o)) {
        if (k.some((c) => key.toLowerCase().includes(c))) {
          const v = o[key];
          if (typeof v === "string" && v.trim()) return v.trim();
        }
      }
      return null;
    };
    const num = (k: string[]): number | null => {
      for (const key of Object.keys(o)) {
        if (k.some((c) => key.toLowerCase().includes(c))) {
          const n = Number(o[key]);
          if (Number.isFinite(n)) return n;
        }
      }
      return null;
    };
    const name = str(["name", "title", "location", "ชื่อ"]);
    if (!name) return [];
    const gated = gateStill(str(["snapshot", "image", "thumb", "jpg"]));
    return [{
      id: str(["id", "code"]) ?? `extra-${i + 1}`,
      name,
      district: str(["district", "area", "เขต"]),
      lat: num(["lat"]),
      lon: num(["lon", "lng", "long"]),
      snapshotUrl: gated.snapshotUrl,
      streamUrl: str(["stream", "hls", "m3u8", "video"]),
      pageUrl: str(["page", "url", "link"]),
      attribution: str(["attribution", "owner", "agency"]),
      still: gated.still,
    }];
  });
}

async function fetchLongdoCameras(): Promise<{ cameras: Camera[]; reason?: string }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const res = await fetch(LONGDO_CAMERA_FEED, {
      signal: ctrl.signal,
      headers: { accept: "application/rss+xml, application/xml, text/xml, */*" },
    });
    if (!res.ok) return { cameras: [], reason: `Longdo camera feed returned HTTP ${res.status}.` };
    const xml = await res.text();
    if (!xml.includes("<item>")) return { cameras: [], reason: "Longdo camera feed returned no <item> entries." };
    return { cameras: parseLongdoItems(xml) };
  } catch (err) {
    return {
      cameras: [],
      reason: `Longdo camera feed unreachable: ${(err as Error)?.message ?? "unknown error"}.`,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function handleLiveCctv(sourceUrl: string | undefined): Promise<Response> {
  const fetchedAt = new Date().toISOString();
  const publicFeed = await fetchLongdoCameras();
  let extra: Camera[] = [];
  let extraReason: string | null = null;
  if (sourceUrl) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), UPSTREAM_TIMEOUT_MS);
    try {
      const res = await fetch(sourceUrl, { signal: ctrl.signal, headers: { accept: "application/json" } });
      if (!res.ok) {
        extraReason = `Extra camera registry returned HTTP ${res.status}.`;
      } else {
        extra = parseExtraRegistry(await res.json().catch(() => null));
      }
    } catch (err) {
      extraReason = `Extra camera registry unreachable: ${(err as Error)?.message ?? "unknown error"}.`;
    } finally {
      clearTimeout(timer);
    }
  }

  const cameras = [...publicFeed.cameras, ...extra];
  if (cameras.length === 0) {
    return envelope({
      ok: false,
      fetchedAt,
      source: LONGDO_CAMERA_FEED,
      reason: [publicFeed.reason, extraReason].filter(Boolean).join(" ") || "No cameras in the Bangkok box.",
    });
  }

  return envelope<CctvPayload>({
    ok: true,
    fetchedAt,
    source: LONGDO_CAMERA_FEED,
    data: {
      cameras,
      cameraCount: cameras.length,
      stillCount: cameras.filter((c) => c.still).length,
      configured: Boolean(sourceUrl),
      feed: LONGDO_CAMERA_FEED,
      partialReason: extraReason,
    },
  }, CCTV_TTL);
}

/* ==================================================================== *
 * Weather + air quality — Open-Meteo.
 *
 * Keyless, and it sends `Access-Control-Allow-Origin: *`, so a browser
 * could call it directly. We proxy it anyway for two reasons, in this
 * order: a direct call hands every visitor's IP to a third party, and
 * this project's privacy rule is explicit that it will not collect that
 * itself — routing through the Worker keeps the same promise about who
 * else receives it. Edge caching is the bonus, not the reason.
 * ==================================================================== */

const BANGKOK = { lat: 13.7563, lon: 100.5018 };
// 15 min — the models do not update faster than this.
const WEATHER_TTL = 900;

const FORECAST_URL =
  `https://api.open-meteo.com/v1/forecast?latitude=${BANGKOK.lat}&longitude=${BANGKOK.lon}` +
  "&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m" +
  "&hourly=precipitation_probability,precipitation" +
  "&forecast_days=2&timezone=Asia%2FBangkok";

const AIR_URL =
  `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${BANGKOK.lat}&longitude=${BANGKOK.lon}` +
  "&current=pm2_5,pm10,ozone&timezone=Asia%2FBangkok";

export type WeatherPayload = {
  forecastAvailable: boolean;
  airAvailable: boolean;
  /** Plain-language upstream failure notes when only one half is available. */
  partialReason: string | null;
  temperatureC: number | null;
  humidityPct: number | null;
  precipitationMm: number | null;
  /** WMO weather code for the current hour (0 clear … 99 thunderstorm). */
  weatherCode: number | null;
  windKph: number | null;
  /** Highest hourly probability of precipitation in the next 24 h. */
  rainChanceNext24h: number | null;
  /** Total forecast precipitation over the next 24 h, mm. */
  rainNext24hMm: number | null;
  pm25: number | null;
  pm10: number | null;
  ozone: number | null;
  observedAt: string | null;
  forecastObservedAt: string | null;
  airObservedAt: string | null;
  attribution: string;
};

function num(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export async function handleLiveWeather(): Promise<Response> {
  const fetchedAt = new Date().toISOString();
  const base = { fetchedAt, source: "open-meteo.com" };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    // Air quality is a separate host; a failure there must not lose the
    // forecast, so it is settled independently.
    const [fRes, aRes] = await Promise.allSettled([
      fetch(FORECAST_URL, { signal: ctrl.signal, headers: { accept: "application/json" } }),
      fetch(AIR_URL, { signal: ctrl.signal, headers: { accept: "application/json" } }),
    ]);

    const f = (fRes.status === "fulfilled" && fRes.value.ok
      ? await fRes.value.json().catch(() => null)
      : null) as {
      current?: Record<string, unknown>;
      hourly?: { precipitation_probability?: unknown[]; precipitation?: unknown[] };
    } | null;

    let air: Record<string, unknown> | null = null;
    if (aRes.status === "fulfilled" && aRes.value.ok) {
      const a = (await aRes.value.json().catch(() => null)) as { current?: Record<string, unknown> } | null;
      air = a?.current ?? null;
    }

    const forecast = f?.current ?? null;
    const settledReason = (name: string, result: PromiseSettledResult<Response>, hasShape: boolean): string | null => {
      if (result.status === "rejected") {
        return `${name} unavailable: ${(result.reason as Error)?.message ?? "unknown error"}.`;
      }
      if (!result.value.ok) return `${name} unavailable: HTTP ${result.value.status}.`;
      return hasShape ? null : `${name} returned an unexpected shape.`;
    };
    const forecastReason = settledReason("Forecast", fRes, Boolean(forecast));
    const airReason = settledReason("Air quality", aRes, Boolean(air));

    if (!forecast && !air) {
      return envelope({
        ...base,
        ok: false,
        reason: [forecastReason, airReason].filter(Boolean).join(" ") || "Weather and air services returned no readings.",
      });
    }

    const probs = (f?.hourly?.precipitation_probability ?? []).slice(0, 24).map(num);
    const rains = (f?.hourly?.precipitation ?? []).slice(0, 24).map(num);
    const forecastObservedAt = typeof forecast?.time === "string" ? forecast.time : null;
    const airObservedAt = typeof air?.time === "string" ? air.time : null;
    const attribution = [
      forecast ? "Open-Meteo forecast · ECMWF / DWD ICON / NOAA GFS" : null,
      air ? "Open-Meteo air quality · CAMS" : null,
    ].filter(Boolean).join(" · ");

    return envelope<WeatherPayload>({
      ...base,
      ok: true,
      data: {
        forecastAvailable: Boolean(forecast),
        airAvailable: Boolean(air),
        partialReason: [forecastReason, airReason].filter(Boolean).join(" ") || null,
        temperatureC: num(forecast?.temperature_2m),
        humidityPct: num(forecast?.relative_humidity_2m),
        precipitationMm: num(forecast?.precipitation),
        // The forecast URL already asks for weather_code; it was fetched and
        // then dropped. The atlas needs it to pick the sky icon, and the
        // atlas must not call Open-Meteo directly to get it — that is what
        // this route exists to prevent.
        weatherCode: num(forecast?.weather_code),
        windKph: num(forecast?.wind_speed_10m),
        rainChanceNext24h: probs.length ? Math.max(...probs.map((p) => p ?? 0)) : null,
        rainNext24hMm: rains.length
          ? Math.round(rains.reduce<number>((s, r) => s + (r ?? 0), 0) * 10) / 10
          : null,
        pm25: air ? num(air.pm2_5) : null,
        pm10: air ? num(air.pm10) : null,
        ozone: air ? num(air.ozone) : null,
        observedAt: forecastObservedAt ?? airObservedAt,
        forecastObservedAt,
        airObservedAt,
        attribution,
      },
    }, WEATHER_TTL);
  } catch (err) {
    const reason =
      (err as Error)?.name === "AbortError"
        ? `Weather service did not respond within ${UPSTREAM_TIMEOUT_MS / 1000}s.`
        : `Weather service unreachable: ${(err as Error)?.message ?? "unknown error"}.`;
    return envelope({ ...base, ok: false, reason });
  } finally {
    clearTimeout(timer);
  }
}

/* ==================================================================== *
 * Longdo — Thai place search and the iTIC camera network.
 *
 * The key lives in Worker env and never leaves it: it is not imported,
 * not committed, and never echoed in a response or an error message. The
 * browser calls a same-origin route and receives only the result.
 * ==================================================================== */

export type LongdoKind = "search" | "cameras";

export async function handleLiveLongdo(
  kind: LongdoKind,
  key: string | undefined,
  query: URLSearchParams,
): Promise<Response> {
  const fetchedAt = new Date().toISOString();
  if (kind === "cameras") {
    // The keyed overlay is optional. The public RSS is the camera source
    // the war room actually uses; this route falls through to it so a
    // missing LONGDO_API_KEY is not a dead camera list.
    return handleLiveCctv(undefined);
  }
  if (!key) {
    return envelope({
      ok: false,
      fetchedAt,
      source: "longdo",
      reason:
        "No Longdo API key configured on this deployment. Set LONGDO_API_KEY in the Worker environment — never in the repository.",
    });
  }

  // Build upstream from an allowlist of parameters. Never forward the
  // caller's query wholesale: that is how an open proxy is built by accident.
  const q = (query.get("q") ?? "").slice(0, 200);
  if (!q.trim()) {
    return envelope({ ok: false, fetchedAt, source: "longdo", reason: "Missing search term." });
  }
  const p = new URLSearchParams({ keyword: q, limit: "20", key });
  const lat = query.get("lat");
  const lon = query.get("lon");
  if (lat && Number.isFinite(Number(lat))) p.set("lat", lat);
  if (lon && Number.isFinite(Number(lon))) p.set("lon", lon);
  const upstream = `https://search.longdo.com/mapsearch/json/search?${p}`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const res = await fetch(upstream, { signal: ctrl.signal, headers: { accept: "application/json" } });
    if (!res.ok) {
      // Deliberately does not include `upstream` — it carries the key.
      return envelope({ ok: false, fetchedAt, source: "longdo", reason: `Longdo returned HTTP ${res.status}.` });
    }
    const raw = await res.json().catch(() => null);
    if (raw === null) {
      return envelope({ ok: false, fetchedAt, source: "longdo", reason: "Longdo returned a body that is not JSON." });
    }
    return envelope({ ok: true, fetchedAt, source: "longdo", data: raw as Record<string, unknown> });
  } catch (err) {
    return envelope({
      ok: false,
      fetchedAt,
      source: "longdo",
      reason: `Longdo unreachable: ${(err as Error)?.message ?? "unknown error"}.`,
    });
  } finally {
    clearTimeout(timer);
  }
}

/* ==================================================================== *
 * Camera poster proxy.
 *
 * The war room's rail shows a still for each live camera. Loading those
 * stills straight from Google would contact a third party on every page
 * view, before anyone has asked to watch anything — the same objection
 * that sends the weather feed through this Worker. So the poster is
 * fetched here and re-served from our own origin, and Google sees a
 * request only when a viewer actually presses play.
 *
 * Only a YouTube video id is accepted, and it is validated against the
 * id grammar before use: this route must never become a general-purpose
 * image proxy for arbitrary URLs.
 * ==================================================================== */

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const POSTER_TTL = 300; // live thumbnails move; five minutes is plenty

export async function handleCameraPoster(videoId: string | null): Promise<Response> {
  if (!videoId || !YT_ID.test(videoId)) {
    return new Response("Bad video id", { status: 400 });
  }

  // hqdefault exists for every video; maxresdefault often 404s on live.
  const candidates = [
    `https://i.ytimg.com/vi/${videoId}/maxresdefault_live.jpg`,
    `https://i.ytimg.com/vi/${videoId}/hqdefault_live.jpg`,
    `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  ];

  // Per-candidate timeout. Sharing one AbortController across the
  // fallback loop is a real bug: when the timer fires for the first
  // candidate, every subsequent fetch() with the same already-aborted
  // signal throws synchronously, so the loop never reaches candidates
  // 2 and 3 even if candidate 1 timed out for a one-time reason.
  for (const url of candidates) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), UPSTREAM_TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch(url, { signal: ctrl.signal });
    } catch {
      clearTimeout(timer);
      continue;
    }
    clearTimeout(timer);
    if (!res.ok || !res.body) continue;
    const type = res.headers.get("content-type") ?? "image/jpeg";
    if (!type.startsWith("image/")) continue;
    return new Response(res.body, {
      headers: {
        "content-type": type,
        "cache-control": `public, max-age=${POSTER_TTL}, s-maxage=${POSTER_TTL}, stale-while-revalidate=1800`,
        "x-bkkx-live": "poster",
      },
    });
  }
  // No poster is not an error worth breaking the rail over — the tile
  // falls back to its label.
  return new Response("No poster available", { status: 404 });
}

/* ==================================================================== *
 * Agency still proxy + CCTV health.
 *
 * Snapshot URLs in the Longdo feed are HTTP (or a mistyped host). An
 * HTTPS page cannot load them, and a 43-byte ASCII "jpeg" from a
 * placeholder camid must never be shown as a picture of a street. This
 * route allowlists hosts, rewrites the known typo, rejects placeholders,
 * and only returns a body that is actually an image.
 * ==================================================================== */

const STILL_TTL = 30;
const STILL_MIN_BYTES = 500;

export async function handleCameraStill(rawUrl: string | null): Promise<Response> {
  if (!rawUrl) return new Response("Missing still URL", { status: 400 });
  let parsed: URL;
  try {
    parsed = new URL(rewriteStillHost(rawUrl));
  } catch {
    return new Response("Bad still URL", { status: 400 });
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return new Response("Bad still URL", { status: 400 });
  }
  if (!STILL_HOSTS.has(parsed.host)) return new Response("Host not allowlisted", { status: 400 });
  if (isPlaceholderStill(parsed.href) || !hasLiveCamid(parsed.href)) {
    return new Response("Placeholder still", { status: 404 });
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const res = await fetch(parsed.href, {
      signal: ctrl.signal,
      headers: { accept: "image/*,*/*;q=0.8", "user-agent": "BKKx/1.0 (+https://bkk.nonarkara.org)" },
    });
    if (!res.ok || !res.body) return new Response("Still unavailable", { status: 404 });
    const type = res.headers.get("content-type") ?? "";
    if (!type.startsWith("image/")) return new Response("Still was not an image", { status: 404 });
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength < STILL_MIN_BYTES) return new Response("Still too small to be a frame", { status: 404 });
    return new Response(buf, {
      headers: {
        "content-type": type,
        "cache-control": `public, max-age=${STILL_TTL}, s-maxage=${STILL_TTL}, stale-while-revalidate=120`,
        "x-bkkx-live": "still",
      },
    });
  } catch {
    return new Response("Still unreachable", { status: 504 });
  } finally {
    clearTimeout(timer);
  }
}

export type CctvHealthItem = {
  id: string;
  kind: "youtube" | "link" | "agency";
  ok: boolean;
  title?: string;
  bytes?: number;
  reason?: string;
};

export type CctvHealthPayload = {
  items: CctvHealthItem[];
  curatedOk: number;
  curatedN: number;
  agencyOk: number;
  agencyN: number;
};

async function probeBytes(url: string, timeoutMs: number): Promise<{ ok: boolean; bytes: number; type: string; reason?: string }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { accept: "*/*", "user-agent": "BKKx/1.0 (+https://bkk.nonarkara.org)" } });
    if (!res.ok) return { ok: false, bytes: 0, type: "", reason: `HTTP ${res.status}` };
    const buf = new Uint8Array(await res.arrayBuffer());
    return { ok: true, bytes: buf.byteLength, type: res.headers.get("content-type") ?? "" };
  } catch (err) {
    return { ok: false, bytes: 0, type: "", reason: (err as Error)?.name === "AbortError" ? "timeout" : ((err as Error)?.message ?? "unreachable") };
  } finally {
    clearTimeout(timer);
  }
}

export async function handleCctvHealth(): Promise<Response> {
  const fetchedAt = new Date().toISOString();
  const publicFeed = await fetchLongdoCameras();
  const agency = publicFeed.cameras.filter((c) => c.still).slice(0, 20);

  const curatedProbes = CURATED_CAMERAS.map(async (cam) => {
    if (cam.kind === "link") {
      const p = await probeBytes(cam.sourceUrl, 5_000);
      const item: CctvHealthItem = {
        id: cam.id,
        kind: "link",
        ok: p.ok,
        title: cam.title,
        reason: p.ok ? undefined : p.reason,
      };
      return item;
    }
    const poster = `https://i.ytimg.com/vi/${cam.videoId}/hqdefault.jpg`;
    const oembed = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${cam.videoId}`)}&format=json`;
    const [p, o] = await Promise.all([probeBytes(poster, 5_000), probeBytes(oembed, 5_000)]);
    const title = cam.title;
    let oembedOk = false;
    if (o.ok && o.type.includes("json") && o.bytes > 20) {
      oembedOk = true;
    }
    const item: CctvHealthItem = {
      id: cam.id,
      kind: "youtube",
      ok: p.ok || oembedOk,
      title,
      bytes: p.bytes,
      reason: p.ok || oembedOk ? undefined : [p.reason, o.reason].filter(Boolean).join(" · ") || "poster and oembed both failed",
    };
    return item;
  });

  const agencyProbes = agency.map(async (cam) => {
    const origin = cam.snapshotUrl?.startsWith("/api/live/camera-still?u=")
      ? decodeURIComponent(cam.snapshotUrl.slice("/api/live/camera-still?u=".length))
      : null;
    if (!origin) {
      return { id: cam.id, kind: "agency" as const, ok: false, title: cam.name, reason: "no still URL" };
    }
    const p = await probeBytes(origin, 5_000);
    const ok = p.ok && p.type.startsWith("image/") && p.bytes >= STILL_MIN_BYTES;
    const item: CctvHealthItem = {
      id: cam.id,
      kind: "agency",
      ok,
      title: cam.name,
      bytes: p.bytes,
      reason: ok ? undefined : p.reason ?? (p.bytes < STILL_MIN_BYTES ? `still ${p.bytes} B` : "not an image"),
    };
    return item;
  });

  const items = await Promise.all([...curatedProbes, ...agencyProbes]);
  const curated = items.filter((i) => i.kind !== "agency");
  const agencyItems = items.filter((i) => i.kind === "agency");

  return envelope<CctvHealthPayload>({
    ok: true,
    fetchedAt,
    source: LONGDO_CAMERA_FEED,
    data: {
      items,
      curatedOk: curated.filter((i) => i.ok).length,
      curatedN: curated.length,
      agencyOk: agencyItems.filter((i) => i.ok).length,
      agencyN: agencyItems.length,
    },
  }, 180);
}

/* ==================================================================== *
 * NASA FIRMS — active fire detection.
 *
 * Adapted from the pattern in bilawalsidhu/gods-eye-view: proxy the FIRMS
 * area API server-side (the MAP_KEY must never reach the browser), cache
 * long enough to respect the shared 5,000-transactions-per-10-minutes
 * quota that key carries, and merge the reading against a real question —
 * here, distance to the heritage register's precisely-located monuments,
 * because Bangkok's oldest protected stock is wood-frame construction in
 * narrow lanes and a fire feed with no register nearby to check it against
 * is a curiosity, not a finding.
 *
 * The CSV column layout is read from FIRMS's own header row rather than
 * assumed — this environment could not reach firms.modaps.eosdis.nasa.gov
 * to confirm the schema at build time (egress-blocked), so the same
 * defensive discipline as normaliseThaiwaterRain() applies: pick columns by name,
 * drop what cannot be read, and report the drop count rather than hide it.
 * ==================================================================== */

// Same bounding box scripts/ingest-bkk-water.py uses for its defence-in-depth
// guard: minlon, minlat, maxlon, maxlat.
const FIRMS_BBOX = { west: 100.2, south: 13.4, east: 101.0, north: 14.2 };
const FIRMS_TTL = 1800; // 30 min — matches FIRMS's own quota-respecting cadence
const FIRMS_DAY_RANGE = 1; // trailing 24h, single most-recent VIIRS pass

export type FireDetection = {
  lat: number;
  lon: number;
  /** 0-100 for VIIRS, or "low"/"nominal"/"high" depending on source — kept
      as the raw string so a downstream reader never assumes a numeric scale
      that a different FIRMS source would violate. */
  confidence: string | null;
  /** Fire radiative power, MW, when the column is present. */
  frpMw: number | null;
  acqDate: string | null;
  acqTime: string | null;
  satellite: string | null;
};

export type FirePayload = {
  detections: FireDetection[];
  /** Rows FIRMS sent that carried no readable lat/lon. */
  unreadable: number;
  bbox: typeof FIRMS_BBOX;
  dayRange: number;
  source: "VIIRS_SNPP_NRT";
  attribution: string;
};

function parseCsv(text: string): Record<string, string>[] {
  const lines = text.trim().split("\n");
  if (lines.length < 1) return [];
  const header = lines[0].split(",").map((h) => h.trim().toLowerCase());
  const rows: Record<string, string>[] = [];
  for (const line of lines.slice(1)) {
    const cells = line.split(",");
    if (cells.length < header.length) continue;
    const row: Record<string, string> = {};
    header.forEach((h, i) => (row[h] = (cells[i] ?? "").trim()));
    rows.push(row);
  }
  return rows;
}

export async function handleLiveFires(mapKey: string | undefined): Promise<Response> {
  const fetchedAt = new Date().toISOString();
  const base = { fetchedAt, source: "firms.modaps.eosdis.nasa.gov" };

  if (!mapKey) {
    return envelope({
      ...base,
      ok: false,
      reason:
        "No FIRMS_MAP_KEY configured on this deployment. Request a free key at https://firms.modaps.eosdis.nasa.gov/api_map_key/ and set FIRMS_MAP_KEY in the Worker environment — never in the repository.",
    });
  }

  const bbox = `${FIRMS_BBOX.west},${FIRMS_BBOX.south},${FIRMS_BBOX.east},${FIRMS_BBOX.north}`;
  const upstream = `https://firms.modaps.eosdis.nasa.gov/api/area/csv/${mapKey}/VIIRS_SNPP_NRT/${bbox}/${FIRMS_DAY_RANGE}`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const res = await fetch(upstream, { signal: ctrl.signal });
    if (!res.ok) {
      // Never include `upstream` — it carries the key, same rule as Longdo.
      return envelope({ ...base, ok: false, reason: `FIRMS returned HTTP ${res.status}.` });
    }
    const text = await res.text();
    const rows = parseCsv(text);

    const detections: FireDetection[] = [];
    let unreadable = 0;
    for (const row of rows) {
      const lat = Number(row.latitude);
      const lon = Number(row.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        unreadable += 1;
        continue;
      }
      detections.push({
        lat,
        lon,
        confidence: row.confidence || null,
        frpMw: row.frp && Number.isFinite(Number(row.frp)) ? Number(row.frp) : null,
        acqDate: row.acq_date || null,
        acqTime: row.acq_time || null,
        satellite: row.satellite || null,
      });
    }

    if (rows.length > 0 && detections.length === 0 && unreadable === rows.length) {
      return envelope({
        ...base,
        ok: false,
        reason: `FIRMS responded with ${rows.length} row(s), but none carried a readable latitude/longitude. The CSV column layout has probably changed — parseCsv()/handleLiveFires() in worker/live.ts needs updating.`,
      });
    }

    return envelope<FirePayload>(
      {
        ...base,
        ok: true,
        data: {
          detections,
          unreadable,
          bbox: FIRMS_BBOX,
          dayRange: FIRMS_DAY_RANGE,
          source: "VIIRS_SNPP_NRT",
          attribution: "NASA FIRMS / LANCE, VIIRS Suomi-NPP near-real-time",
        },
      },
      FIRMS_TTL,
    );
  } catch (err) {
    const reason =
      (err as Error)?.name === "AbortError"
        ? `FIRMS did not respond within ${UPSTREAM_TIMEOUT_MS / 1000}s.`
        : `FIRMS unreachable: ${(err as Error)?.message ?? "unknown error"}.`;
    return envelope({ ...base, ok: false, reason });
  } finally {
    clearTimeout(timer);
  }
}
