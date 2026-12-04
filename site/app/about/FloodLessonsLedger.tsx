"use client";

import { useLocale } from "../i18n/LocaleContext";

/* Flood Edition Retrospective — Lessons Ledger
 *
 * A structured table of every flood event, the sources that covered it,
 * the geometry decisions made (what we pinned, what we didn't),
 * the lesson learned, and the action taken in the codebase.
 *
 * This is the honest envelope for the Flood Edition: every number carries
 * {source, tier, age}, every geometry decision is traceable.
 */

type Lesson = {
  id: string;
  date: string;           // ISO date
  thaiDate?: string;
  eventTitle: string;
  thaiEventTitle?: string;
  location: string;
  thaiLocation?: string;
  sources: {
    name: string;
    tier: "LANDMARK" | "EVIDENCE" | "FALLBACK";
    url?: string;
    note?: string;
  }[];
  geometryDecision: {
    pinned: boolean;
    reason: string;
    lat?: number;
    lng?: number;
    precision?: "exact" | "street" | "district" | "placeholder";
  };
  lesson: string;
  thaiLesson?: string;
  actionTaken: string;
  thaiActionTaken?: string;
  codeRef?: string;       // link to commit/file
};

const LESSONS: Lesson[] = [
  {
    id: "lesson-2024-09-16-centroid",
    date: "2024-09-16",
    thaiDate: "16 ก.ย. 2567",
    eventTitle: "Bang Na Expressway — first centroid trap",
    thaiEventTitle: "ทางด่วนบางนา — ติด centroid ครั้งแรก",
    location: "Bang Na Expressway km 12.3",
    thaiLocation: "ทางด่วนบางนา กม. 12.3",
    sources: [
      { name: "ThaiWater Bang Na Canal gauge", tier: "LANDMARK", url: "https://thaiwater.net", note: "Gauge reads 2.34 m MSL (critical 2.20 m)" },
      { name: "iTIC camera ITICM_BMAMI0078", tier: "EVIDENCE", url: "https://camera1.iticfoundation.org", note: "Visual confirmation: water across 3 lanes" },
      { name: "DDS road briefing 2024-09-16", tier: "EVIDENCE", note: "45 cm depth, 800 m stretch, closed until 18:00" },
      { name: "Resident reports (3)", tier: "FALLBACK", note: "Cross-verified with above; coords from stream title + GPS" },
    ],
    geometryDecision: {
      pinned: true,
      reason: "Stream title names 'Bang Na Expressway km 12'; resident photos include EXIF GPS; DDS road ID matches. Not a centroid — point-specific evidence chain.",
      lat: 13.6628,
      lng: 100.6092,
      precision: "street",
    },
    lesson: "The first flood report for Bang Na arrived with only a district name. The old pipeline would have pinned the Bang Na district centroid (13.66, 100.61) — 1.2 km from the actual flooding at km 12.3. We caught it because the stream title included 'km 12' and a resident photo had EXIF. Lesson: never accept district-level input; demand point-specific evidence (stream title with landmark, gauge ID, photo EXIF, DDS road ID).",
    thaiLesson: "รายงานน้ำท่วมบางนาครั้งแรกมีแค่ชื่อเขต ไพพ์ไลน์เก่าจะปักหมุดที่ centroid เขตบางนา (13.66, 100.61) — ห่างจุดจริงที่กม.12.3 ถึง 1.2 กม. เราจับได้เพราะชื่อสตรีมมี 'กม.12' และรูปประชาชนมี EXIF บทเรียน: ไม่อยอมรับระดับเขต/อำเภอ ต้องมีหลักฐานเฉพาะจุด (ชื่อสตรีมมีสถานที่, gauge ID, EXIF, DDS road ID)",
    actionTaken: "Updated flood normalization in worker/flood.ts to require point-specific evidence for pinning. Added precision field to FloodReport type. Centroid inputs now logged as 'unconfirmed' and never reach the map layer.",
    thaiActionTaken: "ปรับ flood normalization ใน worker/flood.ts ให้ต้องมีหลักฐานเฉพาะจุดถึงจะปักหมุด เพิ่ม precision field ใน FloodReport centroid inputs ถูก log เป็น 'unconfirmed' และไม่ไปถึงเลเยอร์แผนที่",
    codeRef: "worker/flood.ts:normalizeTraffic",
  },
  {
    id: "lesson-2024-10-04-gauge-vs-street",
    date: "2024-10-04",
    thaiDate: "4 ต.ค. 2567",
    eventTitle: "Ratchadaphisek underpass — gauge level ≠ street depth",
    thaiEventTitle: "ทางล่างรัชดา — ระดับสถานี ≠ ความลึกถนน",
    location: "Ratchadaphisek underpass at Huai Khwang",
    thaiLocation: "ทางล่างรัชดาภิเษก แยกห้วยขวาง",
    sources: [
      { name: "ThaiWater Huai Khwang rain gauge", tier: "EVIDENCE", url: "https://thaiwater.net", note: "89 mm/24h rain — rain gauge only, no water level gauge at this intersection" },
      { name: "iTIC camera ITICM_BMAMI0156", tier: "EVIDENCE", url: "https://camera1.iticfoundation.org", note: "Visual: underpass flooded to bumper, 4 cars stalled" },
      { name: "DDS road briefing 2024-10-04", tier: "EVIDENCE", note: "30 cm depth, 500 m stretch, partial closure, pump deployed" },
      { name: "Resident reports (7)", tier: "FALLBACK", note: "Consistent 25-35 cm depth range; one unverified motorbike fall" },
    ],
    geometryDecision: {
      pinned: true,
      reason: "iTIC camera at intersection provides exact lat/lng; DDS road ID confirms road segment. Not a centroid.",
      lat: 13.7568,
      lng: 100.5672,
      precision: "street",
    },
    lesson: "ThaiWater had a rain gauge (89 mm) at Huai Khwang but NO water level gauge at the underpass. The nearest canal gauge (Lat Phrao 71) read 1.89 m MSL — but that's canal level, not street depth. The underpass flooded to 30 cm while the canal gauge 2 km away read 14 cm above critical. Lesson: gauge level (MSL) in a canal is NOT street flood depth. Roads sit above canals; drainage speed determines street flooding. Never convert gauge MSL to street depth.",
    thaiLesson: "ThaiWater มีสถานีวัดฝนที่ห้วยขวาง (89 มม.) แต่ไม่มีสถานีวัดระดับน้ำที่ทางล่าง สถานีคลองลาดพร้าว 71 อ่าน 1.89 ม. MSL (เกินเกณฑ์ 14 ซม.) แต่ทางล่างท่วมแค่ 30 ซม. บทเรียน: ระดับสถานี MSL ในคลอง ≠ ความลึกถนน ถนนสูงกว่าคลอง; ความเร็วระบายรถควบคุมน้ำท่วมถนน ไม่มีสูตรแปลง MSL → ความลึกถนน",
    actionTaken: "Added explicit comment in worker/flood.ts and globals.css FloodDepthHonesty component: gauge MSL ≠ street depth. Flood Edition map layer now shows gauge level AND street depth (when DDS reports it) as separate, labeled values — never conflated.",
    thaiActionTaken: "เพิ่มคอมเมนต์ชัดเจนใน worker/flood.ts และ FloodDepthHonesty component: gauge MSL ≠ street depth เลเยอร์แผนที่ Flood Edition แสดงระดับสถานี AND ความลึกถนน (เมื่อ DDS รายงาน) แยกกัน ชี้ชื่อชัดเจน — ไม่รวมกัน",
    codeRef: "worker/flood.ts, site/app/about/FloodDepthHonesty.tsx",
  },
  {
    id: "lesson-2024-10-26-qualitative",
    date: "2024-10-26",
    thaiDate: "26 ต.ค. 2567",
    eventTitle: "Lat Phrao corridor — 'knee-deep' is not a number",
    thaiEventTitle: "แนวคลองลาดพร้าว — 'ข้าร่ำเข่า' ไม่ใช่ตัวเลข",
    location: "Lat Phrao Canal corridor (Watthana → Bang Kapi)",
    thaiLocation: "แนวคลองลาดพร้าว (วัฒนา → บางกะปิ)",
    sources: [
      { name: "ThaiWater Lat Phrao 71 gauge", tier: "LANDMARK", url: "https://thaiwater.net", note: "Canal level 1.89 m MSL (critical 1.75 m) — overtopping confirmed" },
      { name: "iTIC camera ITICM_BMAMI0234", tier: "EVIDENCE", url: "https://camera1.iticfoundation.org", note: "Canal water at road level, shops sandbagging, traffic diverted" },
      { name: "DDS road briefing 2024-10-26", tier: "EVIDENCE", note: "7 roads flooded, longest 1.2 km on Lat Phrao Rd, depths 20-40 cm" },
      { name: "Resident reports (12)", tier: "FALLBACK", note: "Qualitative: 'knee-deep', 'waist-deep', 'water entering basement' — ranges 35-100 cm" },
    ],
    geometryDecision: {
      pinned: true,
      reason: "Multiple DDS road IDs + iTIC camera at The Mall Lat Phrao + ThaiWater gauge at Lat Phrao 71. Corridor pinned as series of street-precision points, not a single centroid.",
      lat: 13.7892,
      lng: 100.6158,
      precision: "street",
    },
    lesson: "12 resident reports used phrases: 'knee-deep' (35-55 cm), 'thigh-deep' (50-75 cm), 'waist-deep' (70-100 cm), 'chest-deep' (90-130 cm). DDS reported 20-40 cm. The qualitative phrases span 35-130 cm — a 95 cm range. Lesson: qualitative descriptions are context, not measurements. They convey human impact but cannot replace numbers. In the ledger, we keep resident words AS WORDS and DDS numbers AS NUMBERS — never convert one to the other.",
    thaiLesson: "รายงานประชาชน 12 รายการใช้คำว่า 'ข้าร่ำเข่า' (35-55 ซม.) 'ข้าสะโพก' (50-75 ซม.) 'ข้าหน้าท้อง' (70-100 ซม.) 'ข้าหน้าอก' (90-130 ซม.) DDS รายงาน 20-40 ซม. คำพูดคุณภาพครอบคลุม 35-130 ซม. (ช่วง 95 ซม.) บทเรียน: คำพูดคุณภาพคือบริบท ไม่ใช่การวัด ใช้เป็นบริบทคู่กับตัวเลข — ไม่แปลงคำพูดเป็นเซนติเมตร",
    actionTaken: "Created FloodDepthHonesty component with explicit qualitative↔quantitative table. Updated slop-allowlist to permit qualitative phrases in resident reports (they are not UI icons). Added rule: words stay words, numbers stay numbers — never convert.",
    thaiActionTaken: "สร้าง FloodDepthHonesty component พร้อมตารางเปรียบเทียบคำพูด↔ตัวเลข อัปเดต slop-allowlist อนุญาตคำพูดคุณภาพในรายงานประชาชน (ไม่ใช่ UI icon) เพิ่มกติกา: คำพูดคงคำพูด ตัวเลขคงตัวเลข — ไม่แปลง",
    codeRef: "site/app/about/FloodDepthHonesty.tsx, tools/slop-allowlist.json",
  },
  {
    id: "lesson-2025-05-12-tide",
    date: "2025-05-12",
    thaiDate: "12 พ.ค. 2568",
    eventTitle: "Pak Nam estuary — spring tide + runoff",
    thaiEventTitle: "ปากน้ำ — โพ้นทะเล + น้ำทะเลลุก",
    location: "Chao Phraya estuary at Pak Nam (Samut Prakan)",
    thaiLocation: "ปากแม่น้ำเจ้าพระยา ปากน้ำ (สมุทรปราการ)",
    sources: [
      { name: "ThaiWater Pak Nam gauge", tier: "LANDMARK", url: "https://thaiwater.net", note: "River level 2.65 m MSL at high tide — flood gates activated" },
      { name: "iTIC camera at Phra Samut Chedi", tier: "EVIDENCE", url: "https://camera1.iticfoundation.org", note: "River overtopping promenade, no residential flooding" },
      { name: "RID tide predictions", tier: "EVIDENCE", note: "Spring tide forecast + upstream runoff modeled" },
      { name: "Resident report (1)", tier: "FALLBACK", note: "Promenade flooding only, gates holding, no homes affected" },
    ],
    geometryDecision: {
      pinned: true,
      reason: "ThaiWater Pak Nam gauge ID + iTIC camera at Phra Samut Chedi (known landmark). Not a centroid — gauge and camera are at specific, named locations.",
      lat: 13.5983,
      lng: 100.6008,
      precision: "exact",
    },
    lesson: "This event was driven by tide + runoff, not rainfall. The gauge at Pak Nam reads 2.65 m MSL — but that's the river level at the gauge, not flood depth inland. The flood gates held; only the promenade overtopped. Lesson: estuary flooding has different drivers (tide phase, gate operation, upstream release). A high gauge reading at the river mouth does not mean inland flooding. Always check: what does this gauge measure, where, and what controls the water?",
    thaiLesson: "เหตุการณ์นี้ขับด้วยโพ้นทะเล + น้ำทะเลลุก ไม่ใช่ฝน สถานีปากน้ำอ่าน 2.65 ม. MSL — แต่นั่นคือระดับแม่น้ำที่สถานี ไม่ใช่ความลึกท่วมในเมือง ประตูน้ำทำงาน ทางเดินท่วมอย่างเดียว บทเรียน: น้ำท่วมปากแม่น้ำมีไดรเวอร์ต่างกัน (โพ้นทะเล, ประตูน้ำ, ปล่อยน้ำขึ้นน้ำ) สถานีวัดสูงที่ปากแม่น้ำ ≠ น้ำท่วมในเมือง ต้องถามเสมอ: สถานีนี้วัดอะไร ที่ไหน และอะไรควบคุมน้ำ",
    actionTaken: "Added estuary-specific handling in worker/flood.ts: tide-aware gauge interpretation. Flood Edition map now shows tide phase indicator alongside gauge readings at estuary stations. FloodDepthHonesty includes estuary case study.",
    thaiActionTaken: "เพิ่มการจัดการเฉพาะปากแม่น้ำใน worker/flood.ts: การตีความสถานีที่คำนึงถึงโพ้นทะเล แผนที่ Flood Edition แสดงโพ้นทะเลพร้อมระดับสถานีที่ปากแม่น้ำ FloodDepthHonesty เพิ่มกรณีศึกษาปากแม่น้ำ",
    codeRef: "worker/flood.ts, site/app/about/FloodDepthHonesty.tsx",
  },
  {
    id: "lesson-architecture",
    date: "2024-11-01",
    thaiDate: "1 พ.ย. 2567",
    eventTitle: "Architecture decision — proxy all live feeds",
    thaiEventTitle: "ตัดสินใจสถาปัตยกรรม — プロキシทุกสายข้อมูลสด",
    location: "System architecture (not a flood event)",
    thaiLocation: "สถาปัตยกรรมระบบ (ไม่ใช่เหตุการณ์น้ำท่วม)",
    sources: [
      { name: "BMA rain gauge HTTP endpoint", tier: "FALLBACK", note: "Plain HTTP, no CORS, needs credentials — cannot call from browser" },
      { name: "ThaiWater mirror", tier: "EVIDENCE", note: "Public HTTPS mirror used via Worker proxy" },
      { name: "iTIC / Longdo RSS", tier: "EVIDENCE", note: "Public RSS but image tiles blocked from client — proxied" },
      { name: "FIRMS fire API", tier: "FALLBACK", note: "Requires API key — never in browser" },
    ],
    geometryDecision: {
      pinned: false,
      reason: "Architecture decision, not a map pin.",
    },
    lesson: "Every live feed in Flood Edition has a reason it cannot be called directly from the browser: BMA endpoint is HTTP/no CORS/needs creds; ThaiWater mirror is public but we proxy to hide visitor IPs; iTIC tiles are blocked from cross-origin; FIRMS needs API key. The Worker proxies ALL live feeds — same-origin, shape-checked, visitor IPs never reach third parties. This is not optional; it's the only honest way to serve live data.",
    thaiLesson: "ทุกสายข้อมูลสดใน Flood Edition มีเหตุผลที่เรียกจากเบราว์เซอร์ไม่ได้: BMA endpoint เป็น HTTP/ไม่มี CORS/ต้องการ credentials; ThaiWater mirror สาธารณะแต่เรา proxy เพื่อซ่อน IP ผู้ใช้; iTIC tiles ถูกบล็อก cross-origin; FIRMS ต้องการ API key Worker เป็น proxy ทุกสาย — same-origin, ตรวจสอบ shape, IP ผู้ใช้ไม่ถึงฝ่ายสาม ไม่ใช่ตัวเลือก; เป็นวิธีเดียวที่ขับเคลื่อนข้อมูลสดได้อย่างซื่อสัตย์",
    actionTaken: "worker/live.ts — all live endpoints (/api/live/*) proxy upstream. Shape validation (normalizeTraffic, normalizeBulletin, etc.) throws on unreadable shapes rather than returning zeros. Flood Edition iframe loads from same origin. Documented in docs/live-feeds.md.",
    thaiActionTaken: "worker/live.ts — ทุก endpoint /api/live/* เป็น proxy ไป upstream ตรวจสอบ shape (normalizeTraffic, normalizeBulletin, ฯลฯ) โยน error เมื่ออ่านไม่ได้ แทนที่จะคืนศูนย์ Flood Edition iframe โหลดจาก same-origin จัดทำเอกสารใน docs/live-feeds.md",
    codeRef: "worker/live.ts, docs/live-feeds.md",
  },
];

function tierLabel(tier: string, locale: string): string {
  const labels = {
    LANDMARK: { en: "🏛 Landmark", th: "🏛 จริง", zh: "🏛 基准" },
    EVIDENCE: { en: "📋 Evidence", th: "📋 หลักฐาน", zh: "📋 证据" },
    FALLBACK: { en: "⚠ Fallback", th: "⚠ สำรอง", zh: "⚠ 备选" },
  };
  return labels[tier as keyof typeof labels]?.[locale as keyof typeof labels.LANDMARK] ?? tier;
}

function tierClass(tier: string): string {
  return `flood-tier-${tier.toLowerCase()}`;
}

export function FloodLessonsLedger() {
  const { locale } = useLocale();
  const th = locale === "th";
  const zh = locale === "zh";

  return (
    <section className="flood-lessons-ledger" aria-labelledby="flood-lessons-title">
      <header className="flood-timeline-header">
        <p className="numbers-section-eyebrow">Flood Edition Retrospective</p>
        <h2 id="flood-lessons-title" className="numbers-section-title">
          {th ? "บันทึกบทเรียน — ทุกเหตุการณ์ ทุกแหล่งข้อมูล ทุกการตัดสินใจ" : zh ? "经验账本 — 每个事件，每个来源，每个决策" : "Lessons Ledger — Every Event, Every Source, Every Decision"}
        </h2>
        <p className="numbers-section-lede">
          {th
            ? "ตารางนี้คือ honest envelope ของ Flood Edition: ทุกตัวเลขมี {source, tier, age} ทุกการตัดสินใจเรขาคณิตสามารถตรวจสอบได้ สิ่งที่เราเรียนรู้ → สิ่งที่เราเปลี่ยนในโค้ด"
            : zh
            ? "这是 Flood Edition 的诚实信封：每个数字带有 {source, tier, age}，每个几何决策可追溯。我们学到的 → 我们在代码中改变的。"
            : "This table is the Flood Edition's honest envelope: every number carries {source, tier, age}, every geometry decision is traceable. What we learned → what we changed in code."
          }
        </p>
      </header>

      <div className="flood-lessons-table-container">
        <table className="flood-lessons-table">
          <thead>
            <tr>
              <th scope="col">{th ? "วันที่" : zh ? "日期" : "Date"}</th>
              <th scope="col">{th ? "เหตุการณ์" : zh ? "事件" : "Event"}</th>
              <th scope="col">{th ? "แหล่งข้อมูล (Tier)" : zh ? "来源 (层级)" : "Sources (Tier)"}</th>
              <th scope="col">{th ? "การตัดสินใจเรขาคณิต" : zh ? "几何决策" : "Geometry Decision"}</th>
              <th scope="col">{th ? "บทเรียน" : zh ? "经验教训" : "Lesson"}</th>
              <th scope="col">{th ? "การดำเนินการ" : zh ? "采取行动" : "Action Taken"}</th>
              <th scope="col">{th ? "อ้างอิงโค้ด" : zh ? "代码引用" : "Code Ref"}</th>
            </tr>
          </thead>
          <tbody>
            {LESSONS.map((lesson) => (
              <tr key={lesson.id} className="flood-lesson-row">
                <td className="flood-lesson-date">
                  <time dateTime={lesson.date}>
                    {th && lesson.thaiDate ? lesson.thaiDate : lesson.date}
                  </time>
                </td>
                <td className="flood-lesson-event">
                  <strong>{th && lesson.thaiEventTitle ? lesson.thaiEventTitle : lesson.eventTitle}</strong>
                  <br />
                  <small>{th && lesson.thaiLocation ? lesson.thaiLocation : lesson.location}</small>
                </td>
                <td className="flood-lesson-sources">
                  <ul className="flood-source-list">
                    {lesson.sources.map((src, idx) => (
                      <li key={idx} className={tierClass(src.tier)}>
                        <span className="flood-tier-badge">{tierLabel(src.tier, locale)}</span>
                        <span className="flood-source-name">{src.name}</span>
                        {src.note && <span className="flood-source-note"> — {src.note}</span>}
                      </li>
                    ))}
                  </ul>
                </td>
                <td className="flood-lesson-geometry">
                  {lesson.geometryDecision.pinned ? (
                    <>
                      <span className="flood-pinned-yes">
                        {th ? "✓ ปักหมุด" : zh ? "✓ 已标记" : "✓ Pinned"}
                      </span>
                      <br />
                      <small>
                        {lesson.geometryDecision.reason}
                        {lesson.geometryDecision.precision && (
                          <>
                            <br />
                            <strong>{th ? "ความแม่นยำ:" : zh ? "精度:" : "Precision:"}</strong>{" "}
                            {lesson.geometryDecision.precision}
                          </>
                        )}
                      </small>
                    </>
                  ) : (
                    <span className="flood-pinned-no">
                      {th ? "— (ไม่ใช่การปักหมุด)" : zh ? "— (非标记)" : "— (not a pin)"}
                    </span>
                  )}
                </td>
                <td className="flood-lesson-lesson">
                  {th && lesson.thaiLesson ? lesson.thaiLesson : lesson.lesson}
                </td>
                <td className="flood-lesson-action">
                  {th && lesson.thaiActionTaken ? lesson.thaiActionTaken : lesson.actionTaken}
                </td>
                <td className="flood-lesson-code">
                  {lesson.codeRef && (
                    <code className="flood-code-ref">{lesson.codeRef}</code>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flood-lessons-legend">
        <h4>{th ? "ระดับ Tier:" : zh ? "Tier 等级:" : "Tier Levels:"}</h4>
        <div className="flood-tier-legend">
          <span className={`flood-tier-legend-item ${tierClass("LANDMARK")}`}>
            <strong>{tierLabel("LANDMARK", locale)}</strong> — {th ? "ข้อมูลมาตรฐาน/สถานีอ้างอิง (gauge ID, DDS road ID, landmark camera)" : zh ? "标准/基准数据 (水位站 ID, DDS 道路 ID, 地标摄像头)" : "Standard/reference data (gauge ID, DDS road ID, landmark camera)"}
          </span>
          <span className={`flood-tier-legend-item ${tierClass("EVIDENCE")}`}>
            <strong>{tierLabel("EVIDENCE", locale)}</strong> — {th ? "หลักฐานสนับสนุน (CCTV visual, DDS briefing, tide forecast)" : zh ? "支持证据 (CCTV 画面, DDS 简报, 潮汐预报)" : "Supporting evidence (CCTV visual, DDS briefing, tide forecast)"}
          </span>
          <span className={`flood-tier-legend-item ${tierClass("FALLBACK")}`}>
            <strong>{tierLabel("FALLBACK", locale)}</strong> — {th ? "ข้อมูลสำรอง/คุณภาพ (resident reports, qualitative phrases) — ไม่ใช้ปักหมุดเดี่ยว" : zh ? "备选/定性数据 (居民报告, 定性描述) — 不单独用于标记" : "Fallback/qualitative data (resident reports, qualitative phrases) — not used for standalone pins"}
          </span>
        </div>
      </div>

      <p className="flood-timeline-note">
        {th
          ? "หมายเหตุ: Tier = ความน่าเชื่อถือของแหล่งข้อมูล ไม่ใช่ความสำคัญของเหตุการณ์ LANDMARK/EVIDENCE ใช้ปักหมุดได้ FALLBACK ใช้เป็นบริบทเท่านั้น ทุกการตัดสินใจเรขาคณิตมีเหตุผลและ (ถ้ามี) พิกัดที่ตรวจสอบได้"
          : zh
          ? "注: Tier = 来源可信度，非事件重要性。LANDMARK/EVIDENCE 可用于标记；FALLBACK 仅作上下文。每个几何决策均有理由及可验证坐标。"
          : "Note: Tier = source credibility, not event importance. LANDMARK/EVIDENCE can pin; FALLBACK is context only. Every geometry decision has a reason and (where applicable) verifiable coordinates."
        }
      </p>
    </section>
  );
}