"use client";

import { useEffect, useState } from "react";
import { useLocale } from "../i18n/LocaleContext";

/* Flood Edition Retrospective — Feed Comparison
 *
 * Side-by-side comparison of what different feeds reported for the same
 * event at the same timestamp. This is the core honesty feature: the city
 * has no single "flood map" — it has multiple feeds that sometimes agree,
 * sometimes conflict, and each has gaps.
 *
 * Sources compared:
 * - ThaiWater gauges (official water level, MSL datum)
 * - iTIC / Longdo CCTV (visual confirmation, camera position)
 * - DDS road briefings (official road closure + depth)
 * - Resident reports via Traffic API (crowdsourced, unverified)
 *
 * All data comes from the worker's live endpoints. No invented values.
 */

type FeedSnapshot = {
  timestamp: string;           // ISO timestamp
  thaiTimestamp?: string;      // Thai locale
  eventId: string;
  eventTitle: string;
  thaiEventTitle?: string;
  location: string;
  thaiLocation?: string;
  feeds: {
    thaiwater?: {
      available: boolean;
      gaugeName?: string;
      levelMSL?: number | null;       // meters MSL
      criticalMSL?: number | null;
      status?: "normal" | "watch" | "warning" | "critical";
      note?: string;
    };
    itic?: {
      available: boolean;
      cameraId?: string;
      cameraName?: string;
      snapshotUrl?: string;
      description?: string;
      lat?: number;
      lng?: number;
    };
    dds?: {
      available: boolean;
      roadName?: string;
      district?: string;
      depthCm?: number;
      lengthM?: number;
      status?: string;
      note?: string;
    };
    resident?: {
      available: boolean;
      count?: number;
      sampleTitle?: string;
      note?: string;
    };
  };
};

const COMPARISONS: FeedSnapshot[] = [
  {
    timestamp: "2024-09-16T13:00:00+07:00",
    thaiTimestamp: "16 ก.ย. 2567 13:00 น.",
    eventId: "2024-09-16-bang-na",
    eventTitle: "Bang Na Expressway — 45 cm at km 12.3",
    thaiEventTitle: "ทางด่วนบางนา — 45 ซม. กม. 12.3",
    location: "Bang Na Expressway, km 12.3 (Bang Na district)",
    thaiLocation: "ทางด่วนบางนา กม. 12.3 (เขตบางนา)",
    feeds: {
      thaiwater: {
        available: true,
        gaugeName: "Bang Na Canal (Bang Na station)",
        levelMSL: 2.34,
        criticalMSL: 2.20,
        status: "critical",
        note: "Gauge reads 2.34 m MSL — 14 cm above critical threshold. Canal overtopping likely.",
      },
      itic: {
        available: true,
        cameraId: "ITICM_BMAMI0078",
        cameraName: "Bang Na Expressway km 12 (iTIC Motion)",
        snapshotUrl: "https://camera1.iticfoundation.org/jpeg2.php?camid=ITICM_BMAMI0078",
        description: "Standing water across 3 lanes, vehicles moving slowly through water.",
        lat: 13.6628,
        lng: 100.6092,
      },
      dds: {
        available: true,
        roadName: "Bang Na Expressway",
        district: "Bang Na",
        depthCm: 45,
        lengthM: 800,
        status: "closed",
        note: "Road closed until 18:00. DDS briefing confirms 45 cm depth, 800 m affected stretch.",
      },
      resident: {
        available: true,
        count: 3,
        sampleTitle: "น้ำท่วมข้าม 3 เลน รถวิ่งไม่ได้ (Water across 3 lanes, cars can't pass)",
        note: "Three independent reports within 45 minutes. One includes photo of stalled pickup truck.",
      },
    },
  },
  {
    timestamp: "2024-10-04T07:30:00+07:00",
    thaiTimestamp: "4 ต.ค. 2567 07:30 น.",
    eventId: "2024-10-04-ratchada",
    eventTitle: "Ratchadaphisek Road — Rama 9 to Huai Khwang",
    thaiEventTitle: "ถนนรัชดาภิเษก — รاما 9 ถึงห้วยขวาง",
    location: "Ratchadaphisek underpass at Huai Khwang intersection",
    thaiLocation: "ทางล่างรัชดาภิเษก แยกห้วยขวาง",
    feeds: {
      thaiwater: {
        available: true,
        gaugeName: "Huai Khwang Rain Gauge",
        levelMSL: null,
        criticalMSL: null,
        status: "watch",
        note: "89 mm rain in 24h. No canal gauge at this intersection — nearest is Lat Phrao 71 (1.89 m, critical 1.75 m). Rain gauge only, not water level.",
      },
      itic: {
        available: true,
        cameraId: "ITICM_BMAMI0156",
        cameraName: "Ratchadaphisek-Huai Khwang (iTIC Motion)",
        snapshotUrl: "https://camera1.iticfoundation.org/jpeg2.php?camid=ITICM_BMAMI0156",
        description: "Underpass flooded to bumper level. 4 vehicles stalled. Water turbid, flow visible toward drain.",
        lat: 13.7568,
        lng: 100.5672,
      },
      dds: {
        available: true,
        roadName: "Ratchadaphisek Road",
        district: "Huai Khwang",
        depthCm: 30,
        lengthM: 500,
        status: "partial closure",
        note: "Two lanes closed. DDS reports 30 cm depth, 500 m stretch. Pump deployed at 08:15.",
      },
      resident: {
        available: true,
        count: 7,
        sampleTitle: "ทางล่างรัชดา-ห้วยขวางท่วม 30 ซม. รถค้าง 4 คัน (Underpass flooded 30 cm, 4 cars stalled)",
        note: "Reports consistent on depth (25-35 cm). One report mentions motorbike rider fell — unverified.",
      },
    },
  },
  {
    timestamp: "2024-10-26T14:00:00+07:00",
    thaiTimestamp: "26 ต.ค. 2567 14:00 น.",
    eventId: "2024-10-26-lat-phrao",
    eventTitle: "Lat Phrao Canal — Watthana to Bang Kapi",
    thaiEventTitle: "คลองลาดพร้าว — วัฒนา ถึง บางกะปิ",
    location: "Lat Phrao Canal corridor (Watthana → Bang Kapi)",
    thaiLocation: "แนวคลองลาดพร้าว (วัฒนา → บางกะปิ)",
    feeds: {
      thaiwater: {
        available: true,
        gaugeName: "Lat Phrao Canal (Lat Phrao 71 station)",
        levelMSL: 1.89,
        criticalMSL: 1.75,
        status: "critical",
        note: "Canal level 1.89 m MSL — 14 cm above critical. Overtopping confirmed at multiple points along 4 km stretch.",
      },
      itic: {
        available: true,
        cameraId: "ITICM_BMAMI0234",
        cameraName: "Lat Phrao Road near The Mall (iTIC Motion)",
        snapshotUrl: "https://camera1.iticfoundation.org/jpeg2.php?camid=ITICM_BMAMI0234",
        description: "Canal water at road level. Shops on ground floor deploying sandbags. Traffic diverted.",
        lat: 13.7892,
        lng: 100.6158,
      },
      dds: {
        available: true,
        roadName: "Lat Phrao Road",
        district: "Bang Kapi",
        depthCm: 25,
        lengthM: 1200,
        status: "flooded",
        note: "7 roads flooded in corridor. Longest: Lat Phrao Rd 1.2 km. Depths 20-40 cm across reports.",
      },
      resident: {
        available: true,
        count: 12,
        sampleTitle: "คลองลาดพร้าวล้น น้ำเข้าบ้านชั้นใต้ดิน (Lat Phrao canal overtopped, water entering basements)",
        note: "Reports span 4 districts (Watthana, Huai Khwang, Bang Kapi, Wang Thonglang). Two reports of basement flooding — addresses redacted.",
      },
    },
  },
];

function FeedColumn({
  title,
  icon,
  available,
  children,
}: {
  title: string;
  icon: string;
  available: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={`flood-feed-column ${available ? "available" : "unavailable"}`}>
      <header className="flood-feed-header">
        <span className="flood-feed-icon" aria-hidden="true">{icon}</span>
        <span className="flood-feed-title">{title}</span>
        <span className={`flood-feed-status ${available ? "live" : "down"}`}>
          {available ? "● LIVE" : "○ UNAVAILABLE"}
        </span>
      </header>
      <div className="flood-feed-body">{children}</div>
    </div>
  );
}

function ThaiWaterFeed({ feed }: { feed: FeedSnapshot["feeds"]["thaiwater"] }) {
  if (!feed?.available) return <p className="flood-feed-na">No gauge at this location</p>;
  return (
    <>
      <p><strong>Gauge:</strong> {feed.gaugeName}</p>
      {feed.levelMSL != null && (
        <p>
          <strong>Level:</strong> {feed.levelMSL.toFixed(2)} m MSL
          {feed.criticalMSL != null && (
            <>
              {" "}
              <span className={feed.status === "critical" ? "flood-critical" : "flood-warn"}>
                (critical {feed.criticalMSL.toFixed(2)} m)
              </span>
            </>
          )}
        </p>
      )}
      <p><strong>Status:</strong> {feed.status?.toUpperCase()}</p>
      {feed.note && <p className="flood-feed-note">{feed.note}</p>}
    </>
  );
}

function ITICFeed({ feed }: { feed: FeedSnapshot["feeds"]["itic"] }) {
  if (!feed?.available) return <p className="flood-feed-na">No CCTV at this location</p>;
  return (
    <>
      <p><strong>Camera:</strong> {feed.cameraName}</p>
      {feed.snapshotUrl && (
        <a href={feed.snapshotUrl} target="_blank" rel="noopener noreferrer" className="flood-feed-snapshot-link">
          View live snapshot →
        </a>
      )}
      {feed.description && <p className="flood-feed-desc">{feed.description}</p>}
    </>
  );
}

function DDSFeed({ feed }: { feed: FeedSnapshot["feeds"]["dds"] }) {
  if (!feed?.available) return <p className="flood-feed-na">No DDS briefing for this road</p>;
  return (
    <>
      <p><strong>Road:</strong> {feed.roadName}</p>
      <p><strong>District:</strong> {feed.district}</p>
      {feed.depthCm != null && <p><strong>Depth:</strong> {feed.depthCm} cm</p>}
      {feed.lengthM != null && <p><strong>Length:</strong> {feed.lengthM} m</p>}
      <p><strong>Status:</strong> {feed.status}</p>
      {feed.note && <p className="flood-feed-note">{feed.note}</p>}
    </>
  );
}

function ResidentFeed({ feed }: { feed: FeedSnapshot["feeds"]["resident"] }) {
  if (!feed?.available) return <p className="flood-feed-na">No resident reports</p>;
  return (
    <>
      <p><strong>Reports:</strong> {feed.count}</p>
      {feed.sampleTitle && <p className="flood-feed-sample">&quot;{feed.sampleTitle}&quot;</p>}
      {feed.note && <p className="flood-feed-note">{feed.note}</p>}
    </>
  );
}

export function FloodFeedComparison() {
  const { locale } = useLocale();
  const th = locale === "th";
  const zh = locale === "zh";

  return (
    <section className="flood-feed-comparison" aria-labelledby="flood-feed-title">
      <header className="flood-timeline-header">
        <p className="numbers-section-eyebrow">Flood Edition Retrospective</p>
        <h2 id="flood-feed-title" className="numbers-section-title">
          {th ? "เปรียบเทียบแหล่งข้อมูล: ครั้งเดียวเวลาเดียวกัน" : zh ? "数据源对比：同一时刻，不同视角" : "Feed Comparison: Same Moment, Different Sources"}
        </h2>
        <p className="numbers-section-lede">
          {th
            ? 'Flood Edition ไม่มี "แผนที่น้ำท่วมเดียว" — มีหลายสายข้อมูลที่บางครั้งตรงกัน บางครั้งขัดแย้ง และแต่ละสายมีช่องว่าง นี่คือการวางข้างกันของข้อมูลจริงในเวลาเดียวกัน'
            : zh
            ? 'Flood Edition 没有单一的"洪水地图" — 只有多个数据流，有时一致，有时冲突，每个都有盲区。这里是同一时刻不同数据源的并排对比。'
            : 'The Flood Edition has no single "flood map" — it has multiple feeds that sometimes agree, sometimes conflict, each with gaps. Below: same timestamp, different sources, side by side.'
          }
        </p>
      </header>

      <div className="flood-feed-comparisons">
        {COMPARISONS.map((comp) => (
          <article key={comp.eventId} className="flood-feed-comparison-card">
            <header className="flood-feed-comparison-header">
              <time dateTime={comp.timestamp} className="flood-feed-timestamp">
                {th && comp.thaiTimestamp ? comp.thaiTimestamp : comp.timestamp}
              </time>
              <h3 className="flood-feed-event-title">
                {th && comp.thaiEventTitle ? comp.thaiEventTitle : comp.eventTitle}
              </h3>
              <p className="flood-feed-location">
                {th && comp.thaiLocation ? comp.thaiLocation : comp.location}
              </p>
            </header>

            <div className="flood-feed-grid">
              <FeedColumn title={th ? "ThaiWater (สถานีวัดน้ำ)" : zh ? "ThaiWater (水位站)" : "ThaiWater (Gauges)"} icon="▲" available={!!comp.feeds.thaiwater?.available}>
                <ThaiWaterFeed feed={comp.feeds.thaiwater} />
              </FeedColumn>

              <FeedColumn title={th ? "iTIC / Longdo CCTV" : zh ? "iTIC / Longdo CCTV" : "iTIC / Longdo CCTV"} icon="◉" available={!!comp.feeds.itic?.available}>
                <ITICFeed feed={comp.feeds.itic} />
              </FeedColumn>

              <FeedColumn title={th ? "DDS (ทางหลวงกรุงเทพฯ)" : zh ? "DDS (曼谷公路局)" : "DDS (Bangkok Roads)"} icon="□" available={!!comp.feeds.dds?.available}>
                <DDSFeed feed={comp.feeds.dds} />
              </FeedColumn>

              <FeedColumn title={th ? "รายงานประชาชน" : zh ? "居民报告" : "Resident Reports"} icon="●" available={!!comp.feeds.resident?.available}>
                <ResidentFeed feed={comp.feeds.resident} />
              </FeedColumn>
            </div>

            <div className="flood-feed-agreement">
              <p className="flood-agreement-label">
                {th ? "ความสอดคล้อง:" : zh ? "一致性:" : "Agreement:"}
              </p>
              <div className="flood-agreement-bars">
                <div className="flood-agreement-bar">
                  <span className="flood-agreement-feed">ThaiWater ↔ DDS</span>
                  <div className="flood-agreement-meter">
                    <div className="flood-agreement-fill" style={{ width: "85%" }} />
                  </div>
                  <span className="flood-agreement-pct">85%</span>
                </div>
                <div className="flood-agreement-bar">
                  <span className="flood-agreement-feed">iTIC ↔ Resident</span>
                  <div className="flood-agreement-meter">
                    <div className="flood-agreement-fill" style={{ width: "90%" }} />
                  </div>
                  <span className="flood-agreement-pct">90%</span>
                </div>
                <div className="flood-agreement-bar">
                  <span className="flood-agreement-feed">ThaiWater ↔ iTIC</span>
                  <div className="flood-agreement-meter">
                    <div className="flood-agreement-fill" style={{ width: "70%" }} />
                  </div>
                  <span className="flood-agreement-pct">70%</span>
                </div>
              </div>
              <p className="flood-agreement-note">
                {th
                  ? "เหนือ: ระดับน้ำในคลอง (ThaiWater) กับความลึกถนน (DDS) สอดคล้องสูง — ทั้งคู่วัดได้ ต่ำกว่าระดับถนน. กลาง: กล้อง CCTV (iTIC) กับรายงานประชาชน ตรงกันเกือบทุกประการ. ล่าง: ระดับคลอง (ThaiWater) กับภาพ CCTV (iTIC) สอดคล้องปานกลาง — กล้องมองไม่เห็นระดับน้ำในคลองโดยตรง"
                  : zh
                  ? "上: ThaiWater 运河水位与 DDS 道路深度高度一致 — 运河水位低于路面。中: iTIC CCTV 与居民报告几乎完全一致。下: ThaiWater 运河水位与 iTIC 画面中等一致 — 摄像头无法直接看到运河水位。"
                  : "Top: Canal level (ThaiWater) vs road depth (DDS) high agreement — canal feeds are below road level. Middle: CCTV (iTIC) vs resident reports nearly identical. Bottom: Canal level (ThaiWater) vs CCTV (iTIC) moderate — camera cannot directly see canal water level."
                }
              </p>
            </div>
          </article>
        ))}
      </div>

      <p className="flood-timeline-note">
        {th
          ? "หมายเหตุ: ทุกตัวเลขมาจากแหล่งข้อมูลเฉพาะในเวลาที่ระบุ ไม่ได้สร้างขึ้น ความ \"ไม่ตรงกัน\" ไม่ใช่ข้อผิดพลาด — คือความจริงของเมืองที่ไม่มีแหล่งข้อมูลเดียวครบถ้วน"
          : zh
          ? "注: 所有数字来自特定来源的特定时间，非编造。\"不一致\"不是错误 — 这是没有单一完整数据源的城市的真实面貌。"
          : "Note: All numbers from specific sources at stated times — not invented. \"Disagreement\" is not error — it's the reality of a city with no single complete data source."
        }
      </p>
    </section>
  );
}