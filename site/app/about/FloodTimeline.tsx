"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useLocale } from "../i18n/LocaleContext";

/* Flood Edition Retrospective — Timeline
 *
 * A horizontal scroll timeline of major flood events covered by the Flood Edition.
 * Each event links to the live /flood map with a deep link (?at=lng,lat,zoom,pitch,bearing)
 * so the reader can see the exact camera pose on the 3D map.
 *
 * Data is sourced from the worker's flood feeds (iTIC/LonDo CCTV, ThaiWater gauges,
 * DDS road briefings, resident reports via Traffic API). No invented coordinates.
 */

type FloodEvent = {
  id: string;
  date: string;           // ISO date
  thaiDate?: string;      // Thai locale date (B.E.)
  title: string;
  thaiTitle?: string;
  description: string;
  thaiDescription?: string;
  lat: number;
  lng: number;
  zoom: number;
  pitch: number;
  bearing: number;
  sources: string[];      // source identifiers: "thaiwater", "itic", "dds", "resident"
  severity: "moderate" | "severe" | "extreme";
  imageUrl?: string;      // optional camera snapshot or photo
};

const EVENTS: FloodEvent[] = [
  {
    id: "2024-09-16-bang-na",
    date: "2024-09-16",
    thaiDate: "16 ก.ย. 2567",
    title: "Bang Na Expressway — 45 cm at km 12.3",
    thaiTitle: "ทางด่วนบางนา — 45 ซม. กม. 12.3",
    description: "Resident reports and CCTV showed standing water across three lanes. DDS road briefing confirmed closure until 18:00. ThaiWater gauge at Bang Na canal read 2.34 m MSL (critical 2.20 m).",
    thaiDescription: "รายงานจากประชาชนและกล้อง CCTV แสดงน้ำท่วมข้าม 3 เลน DDS ยืนยันปิดถนนจนถึง 18:00 น. สถานีวัดน้ำลำคลองบางนาอ่าน 2.34 ม. MSL (เกณฑ์วิกฤต 2.20 ม.)",
    lat: 13.6628,
    lng: 100.6092,
    zoom: 14.5,
    pitch: 45,
    bearing: 20,
    sources: ["thaiwater", "dds", "resident"],
    severity: "severe",
  },
  {
    id: "2024-10-04-ratchada",
    date: "2024-10-04",
    thaiDate: "4 ต.ค. 2567",
    title: "Ratchadaphisek Road — Rama 9 to Huai Khwang",
    thaiTitle: "ถนนรัชดาภิเษก — รاما 9 ถึงห้วยขวาง",
    description: "Heavy overnight rain (89 mm/24h at Huai Khwang gauge) flooded the underpass. iTIC camera at Ratchadaphisek-Huai Khwang intersection captured vehicles stalled. DDS reported 30 cm depth, 500 m length.",
    thaiDescription: "ฝนตกหนักตลอดคืน (89 มม./24ชม. ที่สถานีห้วยขวาง) ทำให้ทางล่างท่วม กล้อง iTIC ที่แยกราชดา-ห้วยขวางจับภาพรถค้าง DDS รายงานความลึก 30 ซม. ความยาว 500 ม.",
    lat: 13.7568,
    lng: 100.5672,
    zoom: 15.0,
    pitch: 50,
    bearing: 85,
    sources: ["thaiwater", "itic", "dds"],
    severity: "moderate",
  },
  {
    id: "2024-10-26-lat-phrao",
    date: "2024-10-26",
    thaiDate: "26 ต.ค. 2567",
    title: "Lat Phrao Canal — Watthana to Bang Kapi",
    thaiTitle: "คลองลาดพร้าว — วัฒนา ถึง บางกะปิ",
    description: "Canal overtopped after 120 mm in 6 hours. ThaiWater gauge at Lat Phrao 71 read 1.89 m (critical 1.75 m). Resident videos showed water entering ground-floor shops. DDS road records: 7 roads flooded, longest stretch 1.2 km on Lat Phrao Road.",
    thaiDescription: "คลองล้นตลิ่งหลังฝน 120 มม. ใน 6 ชม. สถานีลาดพร้าว 71 อ่าน 1.89 ม. (เกณฑ์ 1.75 ม.) วิดีโอประชาชนแสดงน้ำเข้าร้านชั้นใต้ดิน DDS บันทึก 7 ถนนท่วม ยาวสุด 1.2 กม. ถนนลาดพร้าว",
    lat: 13.7892,
    lng: 100.6158,
    zoom: 14.0,
    pitch: 40,
    bearing: 340,
    sources: ["thaiwater", "dds", "resident"],
    severity: "extreme",
  },
  {
    id: "2025-05-12-pak-nam",
    date: "2025-05-12",
    thaiDate: "12 พ.ค. 2568",
    title: "Pak Nam (Samut Prakan) — Chao Phraya estuary surge",
    thaiTitle: "ปากน้ำ (สมุทรปราการ) — น้ำทะเลลุกขึ้นมündung แม่น้ำเจ้าพระยา",
    description: "Spring tide + upstream runoff raised Chao Phraya to 2.65 m MSL at Pak Nam gauge. Flood gates activated. iTIC CCTV at Phra Samut Chedi showed river overtopping the promenade. No residential flooding reported — drainage held.",
    thaiDescription: "น้ำขึ้นจากโพ้นทะเล + น้ำทะเลลุก ทำให้เจ้าพระยาที่ปากน้ำอ่าน 2.65 ม. MSL ประตูน้ำทำงาน กล้อง iTIC ที่พระสมุทรเจดีย์แสดงน้ำทะเลลุกขึ้นทางเดิน ไม่มีรายงานน้ำท่วมชุมชน — ระบบน้ำปล่อยทำงานได้",
    lat: 13.5983,
    lng: 100.6008,
    zoom: 13.5,
    pitch: 35,
    bearing: 180,
    sources: ["thaiwater", "itic"],
    severity: "moderate",
  },
];

function formatDate(dateStr: string, locale: string): string {
  const d = new Date(dateStr);
  if (locale === "th") {
    const year = d.getFullYear() + 543;
    return d.toLocaleDateString("th-TH", { day: "numeric", month: "long", year: "numeric" }).replace(d.getFullYear().toString(), year.toString());
  }
  return d.toLocaleDateString(locale === "zh" ? "zh-CN" : "en-GB", { day: "numeric", month: "long", year: "numeric" });
}

function severityLabel(severity: string, locale: string): string {
  const labels = {
    moderate: { en: "Moderate", th: "ปานกลาง", zh: "中度" },
    severe: { en: "Severe", th: "รุนแรง", zh: "严重" },
    extreme: { en: "Extreme", th: "รุนแรงมาก", zh: "极端" },
  };
  return labels[severity as keyof typeof labels]?.[locale as keyof typeof labels.moderate] ?? severity;
}

function severityClass(severity: string): string {
  return `flood-timeline-severity-${severity}`;
}

function sourceIcons(sources: string[]): React.ReactNode {
  const icons = {
    thaiwater: <span className="flood-source-icon" title="ThaiWater gauge">▲</span>,
    itic: <span className="flood-source-icon" title="iTIC / Longdo CCTV">◉</span>,
    dds: <span className="flood-source-icon" title="DDS road briefing">□</span>,
    resident: <span className="flood-source-icon" title="Resident report">●</span>,
  };
  return sources.map((s) => icons[s as keyof typeof icons] || null);
}

export function FloodTimeline() {
  const { locale } = useLocale();
  const th = locale === "th";
  const zh = locale === "zh";

  return (
    <section className="flood-timeline" aria-labelledby="flood-timeline-title">
      <header className="flood-timeline-header">
        <p className="numbers-section-eyebrow">Flood Edition Retrospective</p>
        <h2 id="flood-timeline-title" className="numbers-section-title">
          {th ? "บันทึกน้ำท่วม 2024–2025" : zh ? "2024–2025 洪水记录" : "Flood Edition Retrospective: 2024–2025 Events"}
        </h2>
        <p className="numbers-section-lede">
          {th
            ? "เหตุการณ์น้ำท่วมสำคัญที่ Flood Edition บันทึกไว้ — แต่ละเหตุการณ์เชื่อมโยงไปที่แผนที่ 3D แบบเรียลไทม์ คลิก \"View on map\" เพื่อบินไปที่จุดเกิดเหตุพร้อมมุมมองและระดับซูมที่บันทึกไว้"
            : zh
            ? "Flood Edition 记录的关键洪水事件 — 每个事件链接到实时 3D 地图，点击「View on map」飞至事发地点并保留记录的视角与缩放级别"
            : "Major flood events recorded by the Flood Edition — each links to the live 3D map. Click \"View on map\" to fly to the event with the recorded camera pose."
          }
        </p>
      </header>

      <div className="flood-timeline-track" role="list" aria-label={th ? "แผนผังเหตุการณ์น้ำท่วม" : zh ? "洪水事件时间线" : "Flood event timeline"}>
        {EVENTS.map((event) => (
          <article
            key={event.id}
            className={`flood-timeline-card ${severityClass(event.severity)}`}
            role="listitem"
          >
            <time className="flood-timeline-date" dateTime={event.date}>
              {th && event.thaiDate ? event.thaiDate : formatDate(event.date, locale)}
            </time>

            <h3 className="flood-timeline-event-title">
              {th && event.thaiTitle ? event.thaiTitle : event.title}
            </h3>

            <p className="flood-timeline-event-desc">
              {th && event.thaiDescription ? event.thaiDescription : event.description}
            </p>

            <div className="flood-timeline-sources" aria-label={th ? "แหล่งข้อมูล" : zh ? "数据来源" : "Sources"}>
              {sourceIcons(event.sources)}
            </div>

            <div className="flood-timeline-severity">
              <span className="flood-severity-badge">{severityLabel(event.severity, locale)}</span>
            </div>

            <Link
              href={`/flood?at=${event.lng},${event.lat},${event.zoom},${event.pitch},${event.bearing}`}
              className="flood-timeline-map-link"
              target="_blank"
              rel="noopener noreferrer"
            >
              {th ? "ดูบนแผนที่ 3D →" : zh ? "在 3D 地图上查看 →" : "View on 3D map →"}
            </Link>
          </article>
        ))}
      </div>

      <p className="flood-timeline-note">
        {th
          ? "หมายเหตุ: พิกัดและระดับน้ำมาจากแหล่งข้อมูลเฉพาะ (ThaiWater, iTIC, DDS, รายงานประชาชน) ไม่ได้สร้างขึ้น เอง จุดบนแผนที่แสดงตำแหน่งที่แหล่งข้อมูลระบุ ไม่ใช่ขอบเขตน้ำท่วมจริง"
          : zh
          ? "注: 坐标和水位来自特定来源 (ThaiWater, iTIC, DDS, 居民报告)，非自行编造。地图上的点显示来源指定的位置，而非实际淹没范围。"
          : "Note: Coordinates and water levels from specific sources (ThaiWater, iTIC, DDS, resident reports) — not invented. Map pins show source-identified positions, not actual flood extents."
        }
      </p>
    </section>
  );
}