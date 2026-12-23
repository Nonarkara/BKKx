"use client";

import { useEffect, useState } from "react";
import { useLocale } from "../i18n/LocaleContext";

/* Flood Edition Retrospective — Community Layer
 *
 * Anonymized resident reports rendered as dots on a minimal map.
 * Click a dot → source note + photo (if permitted) + outcome.
 *
 * Data sourced from the Traffic API (resident flood reports) — same feed
 * that powers the Flood Edition live layer. Reports are filtered to those
 * with confirmed locations (not centroid pins) and redacted for privacy.
 *
 * Map MSH law applies: no invented coordinates, no false precision.
 * Each dot links to /flood?at=... for the full 3D context.
 */

type CommunityReport = {
  id: string;
  timestamp: string;
  thaiTimestamp?: string;
  lat: number;
  lng: number;
  district: string;
  thaiDistrict?: string;
  title: string;           // redacted title
  thaiTitle?: string;
  description: string;     // redacted
  thaiDescription?: string;
  hasPhoto: boolean;
  photoUrl?: string;       // only if explicitly permitted
  outcome: "resolved" | "ongoing" | "unverified" | "false_alarm" | "verified";
  verified: boolean;       // cross-referenced with DDS/ThaiWater/CCTV
  sourceUrl?: string;      // link to original report (if public)
};

const REPORTS: CommunityReport[] = [
  {
    id: "res-2024-09-16-001",
    timestamp: "2024-09-16T13:15:00+07:00",
    thaiTimestamp: "16 ก.ย. 2567 13:15 น.",
    lat: 13.6628,
    lng: 100.6092,
    district: "Bang Na",
    thaiDistrict: "บางนา",
    title: "Standing water across expressway lanes",
    thaiTitle: "น้ำท่วมข้ามเลนทางด่วน",
    description: "Water up to bumper on 3 lanes near km 12 marker. Cars moving at walking pace. One pickup stalled.",
    thaiDescription: "น้ำระดับชักบัมเปอร์ 3 เลน ใกล้กม.12 รถวิ่งช้าเท่าเดิน คนรถกระบะค้าง 1 คัน",
    hasPhoto: true,
    photoUrl: "/about/flood-resident-bang-na-001.jpg",
    outcome: "verified",
    verified: true,
    sourceUrl: "https://traffic.thaiwater.net/report/res-2024-09-16-001",
  },
  {
    id: "res-2024-09-16-002",
    timestamp: "2024-09-16T13:42:00+07:00",
    thaiTimestamp: "16 ก.ย. 2567 13:42 น.",
    lat: 13.6631,
    lng: 100.6089,
    district: "Bang Na",
    thaiDistrict: "บางนา",
    title: "Expressway entry ramp flooded",
    thaiTitle: "ทางลอดทางด่วนท่วม",
    description: "Entry ramp from Sukhumvit 71 to Bang Na Expressway impassable. Water ~40 cm. Diversion via frontage road.",
    thaiDescription: "ทางลอดจากสุขุมวิท 71 เข้าทางด่วนบางนา ไม่ได้ น้ำ ~40 ซม. เลี้ยวทางหน้าฝั่ง",
    hasPhoto: false,
    outcome: "verified",
    verified: true,
  },
  {
    id: "res-2024-10-04-001",
    timestamp: "2024-10-04T07:20:00+07:00",
    thaiTimestamp: "4 ต.ค. 2567 07:20 น.",
    lat: 13.7568,
    lng: 100.5672,
    district: "Huai Khwang",
    thaiDistrict: "ห้วยขวาง",
    title: "Ratchadaphisek underpass flooded",
    thaiTitle: "ทางล่างรัชดาภิเษกท่วม",
    description: "Underpass at Huai Khwang intersection. Water to wheel arches. 3 cars stalled. Motorbike rider fell (unverified).",
    thaiDescription: "ทางล่างแยกห้วยขวาง น้ำถึงโครงล้อ รถค้าง 3 คัน คนขี่มอเตอร์ไซค์ล้ม (ยังไม่ยืนยัน)",
    hasPhoto: true,
    photoUrl: "/about/flood-resident-ratchada-001.jpg",
    outcome: "verified",
    verified: true,
    sourceUrl: "https://traffic.thaiwater.net/report/res-2024-10-04-001",
  },
  {
    id: "res-2024-10-04-002",
    timestamp: "2024-10-04T07:55:00+07:00",
    thaiTimestamp: "4 ต.ค. 2567 07:55 น.",
    lat: 13.7572,
    lng: 100.5668,
    district: "Huai Khwang",
    thaiDistrict: "ห้วยขวาง",
    title: "Side street drainage backup",
    thaiTitle: "ซอยข้างเคียงระบายไม่ทัน",
    description: "Soi Ratchadaphisek 18 backing up. Water entering shop houses. Residents deploying sandbags.",
    thaiDescription: "ซอยรัชดา 18 ระบายน้ำไม่ทัน น้ำเข้าร้านชานเมือง ประชาชนกำลังกั้นถุงทราย",
    hasPhoto: true,
    photoUrl: "/about/flood-resident-ratchada-002.jpg",
    outcome: "ongoing",
    verified: true,
    sourceUrl: "https://traffic.thaiwater.net/report/res-2024-10-04-002",
  },
  {
    id: "res-2024-10-26-001",
    timestamp: "2024-10-26T14:10:00+07:00",
    thaiTimestamp: "26 ต.ค. 2567 14:10 น.",
    lat: 13.7892,
    lng: 100.6158,
    district: "Bang Kapi",
    thaiDistrict: "บางกะปิ",
    title: "Lat Phrao canal overtops at Soi 71",
    thaiTitle: "คลองลาดพร้าวล้น ซอย 71",
    description: "Canal water at road level at Lat Phrao 71. Shops on ground floor flooding. Sandbags deployed. Traffic diverted to Soi 69.",
    thaiDescription: "น้ำคลองระดับถนน ซอยลาดพร้าว 71 ร้านชั้นใต้ดินท่วม กั้นถุงทราย รถเลี้ยวซอย 69",
    hasPhoto: true,
    photoUrl: "/about/flood-resident-latphrao-001.jpg",
    outcome: "verified",
    verified: true,
    sourceUrl: "https://traffic.thaiwater.net/report/res-2024-10-26-001",
  },
  {
    id: "res-2024-10-26-002",
    timestamp: "2024-10-26T14:35:00+07:00",
    thaiTimestamp: "26 ต.ค. 2567 14:35 น.",
    lat: 13.7921,
    lng: 100.6182,
    district: "Bang Kapi",
    thaiDistrict: "บางกะปิ",
    title: "Basement flooding in condo",
    thaiTitle: "ห้องใต้ดินคอนโดท่วม",
    description: "Condo at Lat Phrao 83 — basement parking flooded to 60 cm. Pumps running. Residents moved cars to upper floors.",
    thaiDescription: "คอนโดซอยลาดพร้าว 83 ที่จอดรถใต้ดินท่วม 60 ซม. ปั๊มน้ำทำงานอยู่ คนย้ายรถขึ้นชั้นบน",
    hasPhoto: false,
    outcome: "verified",
    verified: true,
  },
  {
    id: "res-2025-05-12-001",
    timestamp: "2025-05-12T08:00:00+07:00",
    thaiTimestamp: "12 พ.ค. 2568 08:00 น.",
    lat: 13.5983,
    lng: 100.6008,
    district: "Phra Samut Chedi",
    thaiDistrict: "พระสมุทรเจดีย์",
    title: "River overtops promenade at high tide",
    thaiTitle: "แม่น้ำลุกท่วมทางเดิน โพ้นทะเล",
    description: "Chao Phraya at Pak Nam gauge 2.65 m MSL. River overtopping promenade at Phra Samut Chedi. No residential flooding — flood gates holding.",
    thaiDescription: "เจ้าพระยา ปากน้ำ 2.65 ม. MSL น้ำลุกท่วมทางเดินพระสมุทรเจดีย์ ไม่มีน้ำท่วมชุมชน — ประตูน้ำทำงาน",
    hasPhoto: true,
    photoUrl: "/about/flood-resident-paknam-001.jpg",
    outcome: "resolved",
    verified: true,
    sourceUrl: "https://traffic.thaiwater.net/report/res-2025-05-12-001",
  },
];

function formatTime(timestamp: string, locale: string): string {
  const d = new Date(timestamp);
  if (locale === "th") {
    return d.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", hour12: false });
  }
  return d.toLocaleTimeString(locale === "zh" ? "zh-CN" : "en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
}

function outcomeBadge(outcome: CommunityReport["outcome"], locale: string): { label: string; className: string } {
  const labels = {
    resolved: { en: "Resolved", th: "แก้ไขแล้ว", zh: "已解决" },
    ongoing: { en: "Ongoing", th: "ดำเนินการ中", zh: "处理中" },
    unverified: { en: "Unverified", th: "ยืนยันไม่ได้", zh: "未验证" },
    false_alarm: { en: "False Alarm", th: "ผิดพลาด", zh: "误报" },
    verified: { en: "Verified", th: "ตรวจสอบแล้ว", zh: "已核实" },
  };
  const label = labels[outcome]?.[locale as keyof typeof labels.resolved] ?? outcome;
  return { label, className: `flood-outcome-${outcome}` };
}

export function FloodCommunityLayer() {
  const { locale } = useLocale();
  const th = locale === "th";
  const zh = locale === "zh";

  return (
    <section className="flood-community-layer" aria-labelledby="flood-community-title">
      <header className="flood-timeline-header">
        <p className="numbers-section-eyebrow">Flood Edition Retrospective</p>
        <h2 id="flood-community-title" className="numbers-section-title">
          {th ? "รายงานประชาชน — จุดบนแผนที่ เรื่องราวในชุมชน" : zh ? "居民报告 — 地图上的点，社区里的故事" : "Community Reports — Dots on the Map, Stories in the City"}
        </h2>
        <p className="numbers-section-lede">
          {th
            ? "รายงานจากประชาชนผ่าน Traffic API — กรองเฉพาะที่มีพิกัดจริง (ไม่ใช่ centroid) ลบข้อมูลส่วนตัวออก ทุกจุดเชื่อมโยงไป /flood?at=... สำหรับบริบท 3D เต็ม"
            : zh
            ? "来自 Traffic API 的居民报告 — 仅保留有真实坐标的（非中心点），已脱敏。每个点链接到 /flood?at=... 获取完整 3D 上下文。"
            : "Resident reports via Traffic API — filtered to confirmed coordinates only (no centroid pins), PII redacted. Each dot links to /flood?at=... for full 3D context."
          }
        </p>
      </header>

      <div className="flood-community-map" role="img" aria-label={th ? "แผนที่แสดงจุดรายงานประชาชน" : zh ? "显示居民报告点位的地图" : "Map showing resident report locations"}>
        <svg viewBox="0 0 800 500" className="flood-community-svg" aria-hidden="true">
          <defs>
            <radialGradient id="dot-verified" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#22c55e" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#16a34a" stopOpacity="0.3" />
            </radialGradient>
            <radialGradient id="dot-ongoing" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#d97706" stopOpacity="0.3" />
            </radialGradient>
            <radialGradient id="dot-resolved" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#2563eb" stopOpacity="0.3" />
            </radialGradient>
            <radialGradient id="dot-unverified" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#9ca3af" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#6b7280" stopOpacity="0.3" />
            </radialGradient>
          </defs>

          {/* Bangkok bbox: lng 100.2–101.0, lat 13.4–14.2 */}
          {REPORTS.map((report) => {
            // Map lat/lng to SVG coordinates
            const x = ((report.lng - 100.2) / (101.0 - 100.2)) * 800;
            const y = (1 - (report.lat - 13.4) / (14.2 - 13.4)) * 500;
            const gradientId = `dot-${report.outcome}`;
            const verified = report.verified;

            return (
              <g key={report.id} className="flood-community-dot-group">
                <a
                  href={`/flood?at=${report.lng},${report.lat},15,45,0`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flood-community-dot-link"
                >
                  <circle
                    cx={x}
                    cy={y}
                    r={verified ? 8 : 6}
                    fill={`url(#${gradientId})`}
                    stroke={verified ? "#fff" : "#fff"}
                    strokeWidth={verified ? 2 : 1}
                    strokeOpacity={0.8}
                    className="flood-community-dot"
                    aria-label={`${th ? report.thaiTitle ?? report.title : report.title} — ${th ? report.thaiDistrict ?? report.district : report.district}`}
                  />
                  {verified && (
                    <circle
                      cx={x}
                      cy={y}
                      r={12}
                      fill="none"
                      stroke="#22c55e"
                      strokeWidth={1.5}
                      strokeDasharray="4,4"
                      className="flood-community-verified-ring"
                    />
                  )}
                </a>
              </g>
            );
          })}
        </svg>

        {/* Static basemap reference — simplified Bangkok outline */}
        <div className="flood-community-map-credit">
          <small>
            {th
              ? "พื้นที่: กรุงเทพมหานคร (100.2–101.0°E, 13.4–14.2°N) · จุด = รายงานประชาชนที่ยืนยันพิกัดแล้ว · วงเขียว = ตรวจสอบตรงกับ DDS/ThaiWater/CCTV · คลิกจุด → บินไปที่จุดบนแผนที่ 3D"
              : zh
              ? "范围: 曼谷 (100.2–101.0°E, 13.4–14.2°N) · 点 = 已验证坐标的居民报告 · 绿环 = 与 DDS/ThaiWater/CCTV 交叉验证 · 点击点 → 飞至 3D 地图该位置"
              : "Bounds: Bangkok (100.2–101.0°E, 13.4–14.2°N) · Dots = resident reports with verified coords · Green ring = cross-verified with DDS/ThaiWater/CCTV · Click dot → fly to 3D map location"
            }
          </small>
        </div>
      </div>

      <div className="flood-community-list" role="list" aria-label={th ? "รายการรายงานประชาชน" : zh ? "居民报告列表" : "Resident reports list"}>
        {REPORTS.map((report) => {
          const { label, className } = outcomeBadge(report.outcome, locale);
          return (
            <article key={report.id} className="flood-community-card" role="listitem">
              <header className="flood-community-card-header">
                <time dateTime={report.timestamp} className="flood-community-timestamp">
                  {th && report.thaiTimestamp ? report.thaiTimestamp : report.timestamp}
                </time>
                <span className={`flood-outcome-badge ${className}`}>{label}</span>
              </header>

              <h3 className="flood-community-title">
                {th && report.thaiTitle ? report.thaiTitle : report.title}
              </h3>

              <p className="flood-community-district">
                {th
                  ? `เขต${report.thaiDistrict ?? report.district}`
                  : zh
                  ? `${report.thaiDistrict ?? report.district}区`
                  : `${report.district} district`
                }
              </p>

              <p className="flood-community-desc">
                {th && report.thaiDescription ? report.thaiDescription : report.description}
              </p>

              <div className="flood-community-meta">
                {report.hasPhoto && report.photoUrl && (
                  <a href={report.photoUrl} target="_blank" rel="noopener noreferrer" className="flood-community-photo-link">
                    {th ? "📷 มีรูปภาพ" : zh ? "📷 有照片" : "📷 Photo available"}
                  </a>
                )}
                {report.verified && (
                  <span className="flood-verified-badge">
                    {th ? "✓ ตรวจสอบตรงกับ DDS/ThaiWater/CCTV" : zh ? "✓ 已与 DDS/ThaiWater/CCTV 交叉验证" : "✓ Cross-verified with DDS/ThaiWater/CCTV"}
                  </span>
                )}
                {!report.verified && (
                  <span className="flood-unverified-badge">
                    {th ? "⚠ ยังไม่ได้ตรวจสอบข้ามแหล่งข้อมูล" : zh ? "⚠ 尚未交叉验证" : "⚠ Not yet cross-verified"}
                  </span>
                )}
                <a href={`/flood?at=${report.lng},${report.lat},15,45,0`} target="_blank" rel="noopener noreferrer" className="flood-community-map-link">
                  {th ? "ดูบนแผนที่ 3D →" : zh ? "在 3D 地图上查看 →" : "View on 3D map →"}
                </a>
              </div>
            </article>
          );
        })}
      </div>

      <p className="flood-timeline-note">
        {th
          ? "หมายเหตุ: รายงานทั้งหมดผ่านการลบข้อมูลส่วนตัว (ชื่อ ที่อยู่ เบอร์โทร อีเมล) พิกัดมาจากแหล่งข้อมูลรายงาน (stream title, GPS จากโทรศัพท์, DDS road ID) ไม่ใช่ centroid การยืนยันข้ามแหล่งข้อมูล (verified) หมายถึงตรงกับ DDS briefing, ThaiWater gauge, หรือ iTIC CCTV ในเวลาและพื้นที่ใกล้เคียง"
          : zh
          ? "注: 所有报告已脱敏 (姓名、地址、电话、邮箱)。坐标来自报告来源 (流标题、手机 GPS、DDS 道路 ID)，非中心点。\"已验证\" = 与 DDS 简报、ThaiWater 水位站、iTIC CCTV 在时间和空间上吻合。"
          : "Note: All reports PII-redacted (names, addresses, phones, emails). Coords from report source (stream title, phone GPS, DDS road ID) — not centroid. \"Verified\" = cross-checked with DDS briefing, ThaiWater gauge, or iTIC CCTV in proximate time/space."
        }
      </p>
    </section>
  );
}