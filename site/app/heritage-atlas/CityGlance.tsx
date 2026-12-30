"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CAMERA_TALLY } from "../data/cctv-cameras";
import type { RainPayload, WeatherPayload, ThaiWarningsPayload } from "../../worker/live";

/* CityGlance — the landing page's first line.
 *
 * The reader's question is "what is it like out there right now?", so the
 * strip answers it in one sentence and lets three quieter facts follow. It
 * used to be five equal cells, a record the reader had to assemble. Each part
 * links to the war room, where the full panels and their failure modes live.
 * Fetched once on mount: this is a glance, not a monitor.
 *
 * Nothing here renders a reading it did not receive. A feed that fails says
 * so in words, with the exact upstream reason in title=.
 *
 * grid: column / accents: 0 / the one loud thing is the lead sentence */

type Envelope<T> = { ok: boolean; fetchedAt: string; source: string; data?: T; reason?: string };

/** How long a feed may take to answer before the cell admits it is unavailable.
 *  Without this a request that never settles leaves the strip saying
 *  "polling…" for the life of the page: the unmount signal only fires when
 *  the reader leaves, so a hung upstream was indistinguishable from a slow
 *  one. The same deadline the flood rail uses. */
export const FEED_TIMEOUT_MS = 12_000;

type Glance = {
  wx?: Envelope<WeatherPayload>;
  rain?: Envelope<RainPayload>;
  warn?: Envelope<ThaiWarningsPayload>;
};

/** The cell shows a plain state; the exact upstream reason stays in title=.
 *  "ThaiWater warning table returned HTTP 429." read as a raw server log on
 *  the front page (MSH audit 2026-11-01). Still never a zero: a failed feed
 *  says it failed. */
function plainReason(reason?: string): string {
  if (!reason) return "no feed";
  return reason.replace(/ returned HTTP \d+\.?$/, " unavailable now");
}

type Copy = {
  lead: string;
  chance: string;
  air: string;
  warnings: string;
  alert: boolean;
};

/** The strip's words. `undefined` envelopes are still loading; a settled
 *  failure is `ok: false` and is reported, never smoothed over. */
function glanceCopy(g: Glance, th: boolean): Copy {
  const wx = g.wx?.ok ? g.wx.data : undefined;
  const rain = g.rain?.ok ? g.rain.data : undefined;
  const warn = g.warn?.ok ? g.warn.data : undefined;
  const missing = (env: Envelope<unknown> | undefined, en: string, thai: string) =>
    env === undefined
      ? (th ? `กำลังโหลด${thai}…` : `polling ${en}…`)
      : (th ? `ไม่มีข้อมูล${thai}ขณะนี้` : `${en}: ${plainReason(env.reason)}`);

  const temp = wx?.temperatureC == null ? null : `${Math.round(wx.temperatureC)}°C`;
  const heaviest = rain ? [...rain.stations].sort((a, b) => b.mm - a.mm)[0] : undefined;
  const wet = !rain
    ? missing(g.rain, "rain gauges", "มาตรวัดฝน")
    : rain.stationCount === 0
      ? (th ? "ไม่มีมาตรวัดฝนรายงาน" : "no rain gauges reporting")
      : rain.wet === 0
        ? (th
            ? `ไม่มีฝนที่มาตรวัดทั้ง ${rain.stationCount} จุดใน 24 ชม.`
            : `no rain at any of ${rain.stationCount} gauges in 24 h`)
        : (th
            ? `ฝนตก ${rain.wet} จาก ${rain.stationCount} จุดใน 24 ชม. มากสุด ${rain.maxMm.toFixed(1)} มม.${heaviest?.district ? ` ที่${heaviest.district}` : ""}`
            : `rain at ${rain.wet} of ${rain.stationCount} gauges in 24 h, most ${rain.maxMm.toFixed(1)} mm${heaviest?.district ? ` in ${heaviest.district}` : ""}`);

  const alert = (warn?.bangkokCount ?? 0) > 0;
  const message = warn?.bangkok[0]?.message;
  const weather = temp ? `${temp}, ${wet}` : wet.charAt(0).toUpperCase() + wet.slice(1);

  return {
    alert,
    lead: alert && message ? message : weather,
    chance:
      wx?.rainChanceNext24h == null
        ? missing(g.wx, "forecast", "พยากรณ์อากาศ")
        : (th
            ? `โอกาสฝน ${Math.round(wx.rainChanceNext24h)}%${wx.rainNext24hMm != null ? ` ราว ${wx.rainNext24hMm.toFixed(1)} มม.` : ""} ใน 24 ชม. (แบบจำลอง)`
            : `${Math.round(wx.rainChanceNext24h)}% chance of rain${wx.rainNext24hMm != null ? `, ≈${wx.rainNext24hMm.toFixed(1)} mm` : ""}, next 24 h (model, not gauges)`),
    air:
      wx?.pm25 == null
        ? missing(g.wx, "air quality", "คุณภาพอากาศ")
        : `PM2.5 ${wx.pm25.toFixed(0)} µg/m³${wx.pm25 > 37.5 ? (th ? " เกินเกณฑ์ 24 ชม." : ", above the 24 h guideline") : ""} (${th ? "แบบจำลอง CAMS" : "CAMS model"})`,
    warnings: !warn
      ? missing(g.warn, "warnings", "ประกาศเตือนภัย")
      : alert
        ? (message
            ? weather
            : (th ? `เตือนภัยในกรุงเทพฯ ${warn.bangkokCount} รายการ` : `${warn.bangkokCount} warnings in Bangkok`))
        : (th
            ? `ไม่มีเตือนภัยในกรุงเทพฯ (ทั่วประเทศ ${warn.nationalCount})`
            : `No warnings in Bangkok (${warn.nationalCount} nationwide)`),
  };
}

export function CityGlance({
  timeoutMs = FEED_TIMEOUT_MS,
  locale = "en",
}: { timeoutMs?: number; locale?: string } = {}) {
  const [g, setG] = useState<Glance>({});

  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    // Two reasons to stop: the reader left, or the feed took too long. The
    // second one is what stops "polling…" from being the answer forever.
    const deadline = AbortSignal.any([controller.signal, AbortSignal.timeout(timeoutMs)]);
    (async () => {
      const get = async <T,>(path: string): Promise<Envelope<T>> => {
        try {
          const res = await fetch(path, { headers: { accept: "application/json" }, signal: deadline });
          if (!res.ok) throw new Error("Feed request failed");
          const payload = await res.json();
          if (!payload || typeof payload !== "object" || !("ok" in payload) || typeof payload.ok !== "boolean") throw new Error("Feed envelope unreadable");
          return payload as Envelope<T>;
        } catch {
          // Undefined is the initial loading state. A settled failed request
          // must not keep saying "polling" or invent an empty/clear payload.
          return { ok: false, fetchedAt: new Date().toISOString(), source: path, reason: "Feed unavailable" };
        }
      };
      const [wx, rain, warn] = await Promise.all([
        get<WeatherPayload>("/api/live/weather"),
        get<RainPayload>("/api/live/rain"),
        get<ThaiWarningsPayload>("/api/live/thaiwater-warnings"),
      ]);
      if (live) setG({ wx, rain, warn });
    })();
    return () => {
      live = false;
      controller.abort();
    };
  }, [timeoutMs]);

  const th = locale === "th";
  const copy = glanceCopy(g, th);
  const lang = th ? "th" : undefined;

  return (
    <section className="city-glance" aria-label={th ? "กรุงเทพฯ ขณะนี้" : "Bangkok right now"} lang={lang}>
      <Link
        className={`city-glance-lead${copy.alert ? " is-alert" : ""}`}
        href="/warroom"
        title={g.rain?.ok ? (g.rain.data?.agency ?? "") : (g.rain?.reason ?? "Rain gauges: BMA via ThaiWater. Temperature: Open-Meteo forecast.")}
      >
        {copy.lead}
      </Link>
      <Link
        href="/warroom"
        title="Open-Meteo hourly precipitation probability, next 24 h. When it disagrees with a gauge, the gauge is what happened."
      >
        {copy.chance}
      </Link>
      <Link
        href="/warroom"
        title="Modelled PM2.5 (CAMS), not a roadside sensor. Air4Thai's station network is the ground truth and is not yet wired."
      >
        {copy.air}
      </Link>
      {/* The source table itself: the war room has no warnings panel. */}
      <a
        href="https://www.thaiwater.net/"
        target="_blank"
        rel="noreferrer"
        title={g.warn?.ok ? (g.warn.data?.attribution ?? "") : (g.warn?.reason ?? "Warning table unavailable")}
      >
        {copy.warnings}
      </a>
      {/* Attribution is read on a phone, where title= cannot be. */}
      <span className="city-glance-source">
        ◉ {CAMERA_TALLY.located} {th ? "กล้อง" : "cameras"} · BMA via ThaiWater · Open-Meteo
      </span>
    </section>
  );
}
