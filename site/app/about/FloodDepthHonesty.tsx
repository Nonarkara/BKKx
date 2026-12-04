"use client";

import { useLocale } from "../i18n/LocaleContext";

/* Flood Edition Retrospective — Depth Honesty
 *
 * Visual explainer for Map MSH law: why "knee-deep" ≠ depth in meters,
 * why gauge level ≠ street depth, why centroid pins are not locations.
 *
 * This is the Map MSH law made visible: never invent a depth.
 * Depth only when the source states a number at that place.
 * "Knee-deep" stays words; rain mm is never flood depth;
 * gauge levels only from the official series.
 */

export function FloodDepthHonesty() {
  const { locale } = useLocale();
  const th = locale === "th";
  const zh = locale === "zh";

  return (
    <section className="flood-depth-honesty" aria-labelledby="flood-depth-title">
      <header className="flood-timeline-header">
        <p className="numbers-section-eyebrow">Flood Edition Retrospective</p>
        <h2 id="flood-depth-title" className="numbers-section-title">
          {th ? "ความจริงของ \"ความลึก\" — ทำไมคำพูดไม่ใช่ตัวเลข" : zh ? "\"深度\"的真相 — 为什么文字不是数字" : "The Truth About \"Depth\" — Why Words Are Not Numbers"}
        </h2>
        <p className="numbers-section-lede">
          {th
            ? "กฎ Map MSH: ไม่อุตลุทการสร้างความลึก ความลึกมีเฉพาะเมื่อแหล่งข้อมูลระบุตัวเลข ณ ที่นั้น ไม่ใช่ \"ข้าร่ำเข่า\" ไม่ใช่ \"ฝน 50 มม.\" ไม่ใช่ \"จุดกลางจังหวัด\" — นี่คือเหตุผล"
            : zh
            ? "Map MSH 定律：不编造深度。深度仅在来源在该地给出数字时存在。不是\"及膝深\"、不是\"雨量 50 毫米\"、不是\"省级中心点\" — 这就是原因。"
            : "Map MSH law: never invent a depth. Depth exists only when the source states a number at that place. Not \"knee-deep\", not \"50 mm rain\", not \"province centroid\" — here is why."
          }
        </p>
      </header>

      <div className="flood-depth-principles">
        <article className="flood-depth-card">
          <header className="flood-depth-card-header">
            <span className="flood-depth-icon" aria-hidden="true">▲</span>
            <h3>{th ? "ฝน ≠ น้ำท่วม" : zh ? "雨量 ≠ 洪水深度" : "Rain ≠ Flood Depth"}</h3>
          </header>
          <div className="flood-depth-card-body">
            <p>
              {th
                ? "สถานีวัดฝน (ThaiWater rain gauges) รายงานปริมาณน้ำที่ตกจากฟ้า — หน่วยเป็นมิลลิเมตร (mm) เป็นความลึกของน้ำบนพื้นราบถ้าน้ำไม่อะไรไหลออกไป แต่กรุงเทพฯ ไม่ใช่พื้นราบ: มีน้ำมาราคีบ, ระบบน้ำปล่อย, คลอง, ท่อระบายน้ำ และดินที่ดูดซับน้ำได้ต่างกัน"
                : zh
                ? "雨量站报告从天上落下的水量 — 单位毫米，假设水不流走在平地上的深度。但曼谷不是平地：有水文、排水系统、运河、管道，土壤渗透率各异。"
                : "Rain gauges (ThaiWater) report water falling from sky — mm is depth on flat ground if nothing drains. Bangkok is not flat: canals, drains, pipes, pumps, and soil absorption vary wildly."
              }
            </p>
            <div className="flood-depth-example">
              <p className="flood-depth-example-label">{th ? "ตัวอย่าง:" : zh ? "例:" : "Example:"}</p>
              <p>
                {th
                  ? "ฝน 80 mm/ชม. บนถนนรัชดาภิเษก → ทางล่างท่วม 30 ซม. (น้ำไหลออกช้า) แต่นอกซอยลาดพร้าว 71 → แห้งสนิท (ระบบน้ำปล่อยทำงานได้)"
                  : zh
                  ? "80 mm/小时雨量在 Ratchadaphisek 路 → 立交桥下 30 cm 淹水（排水慢）但 Lat Phrao 71 巷 → 完全干燥（排水系统工作）"
                  : "80 mm/hr on Ratchadaphisek Road → underpass 30 cm deep (slow drainage) but Lat Phrao Soi 71 → bone dry (drains working)"
                }
              </p>
            </div>
            <p className="flood-depth-rule">
              {th ? "กฎ: ไม่รายงาน \"ฝน X mm\" ว่าเป็น \"น้ำท่วม X cm\" — ต่างกันทุกจุด" : zh ? "法则: 不把\"雨量 X mm\"当作\"洪水深度 X cm\" — 每个点都不同" : "Rule: Never report \"rain X mm\" as \"flood depth X cm\" — different everywhere"}
            </p>
          </div>
        </article>

        <article className="flood-depth-card">
          <header className="flood-depth-card-header">
            <span className="flood-depth-icon" aria-hidden="true">▲</span>
            <h3>{th ? "ระดับสถานี (MSL) ≠ ความลึกถนน" : zh ? "水位站高程 (MSL) ≠ 道路深度" : "Gauge Level (MSL) ≠ Street Depth"}</h3>
          </header>
          <div className="flood-depth-card-body">
            <p>
              {th
                ? "ThaiWater รายงานระดับน้ำในคลอง/แม่น้ำเป็น m MSL (เมตรเหนือระดับน้ำทะเลเฉลี่ย) แต่นั่นคือระดับน้ำ *ในคลอง* — ไม่ใช่ความลึกบนถนน ถนนสูงกว่าคลอง (โดยเฉลี่ย 0.5–1.5 m) และระดับน้ำบนถนนขึ้นอยู่กับว่าน้ำไหลออกเร็วแค่ไหน"
                : zh
                ? "ThaiWater 报告河道/运河水位为 m MSL (平均海拔)。但那是*河道内*水位 — 不是路面深度。道路比河道高（平均 0.5–1.5 m），路面积水深度取决于排水速度。"
                : "ThaiWater reports canal/river level in m MSL (meters above mean sea level). But that's water level *in the canal* — not depth on the street. Roads sit above canals (typically 0.5–1.5 m higher) and street flooding depends on drainage speed."
              }
            </p>
            <div className="flood-depth-diagram">
              <svg viewBox="0 0 400 200" className="flood-depth-svg" aria-labelledby="depth-diagram-title">
                <title id="depth-diagram-title">{th ? "สัมพันธ์ระดับน้ำ MSL กับความลึกถนน" : zh ? "MSL 水位与道路深度关系" : "MSL Level vs Street Depth Relationship"}</title>
                {/* Ground */}
                <rect x="20" y="140" width="360" height="40" fill="#e8dfd0" />
                {/* Canal */}
                <path d="M20,140 Q100,120 200,120 Q300,120 380,140" fill="#4a90d9" opacity="0.7" />
                {/* Road */}
                <rect x="20" y="100" width="360" height="20" fill="#555" />
                {/* MSL line */}
                <line x1="20" y1="160" x2="380" y2="160" stroke="#8c2f23" strokeWidth="2" strokeDasharray="8,4" />
                <text x="385" y="164" fontSize="11" fill="#8c2f23" textAnchor="end">MSL datum</text>
                {/* Gauge level */}
                <line x1="60" y1="125" x2="120" y2="125" stroke="#c9ff38" strokeWidth="3" />
                <text x="125" y="128" fontSize="11" fill="#c9ff38">Gauge: 1.89 m MSL</text>
                {/* Road level */}
                <line x1="200" y1="100" x2="260" y2="100" stroke="#f59e0b" strokeWidth="3" />
                <text x="265" y="103" fontSize="11" fill="#f59e0b">Road: ~1.2 m MSL</text>
                {/* Flood depth arrow */}
                <line x1="200" y1="100" x2="200" y2="115" stroke="#ef4444" strokeWidth="2" markerEnd="url(#arrow)" />
                <text x="180" y="108" fontSize="11" fill="#ef4444">Street flood: 15 cm</text>
                <defs>
                  <marker id="arrow" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto" markerUnits="strokeWidth">
                    <path d="M0,0 L0,6 L9,3 Z" fill="#ef4444" />
                  </marker>
                </defs>
              </svg>
            </div>
            <p className="flood-depth-rule">
              {th ? "กฎ: ไม่เปลี่ยน \"สถานีอ่าน 1.89 m MSL\" เป็น \"ถนนท่วม 1.89 m\" — ผิดทุกครั้ง" : zh ? "法则: 不把\"水位站 1.89 m MSL\"当作\"道路淹水 1.89 m\" — 每次都错" : "Rule: Never convert \"gauge reads 1.89 m MSL\" to \"street flooded 1.89 m\" — wrong every time"}
            </p>
          </div>
        </article>

        <article className="flood-depth-card">
          <header className="flood-depth-card-header">
            <span className="flood-depth-icon" aria-hidden="true">◉</span>
            <h3>{th ? "จุดกลางจังหวัด/อำเภอ ≠ ตำแหน่งจริง" : zh ? "省/区中心点 ≠ 真实位置" : "Centroid Pins ≠ Real Locations"}</h3>
          </header>
          <div className="flood-depth-card-body">
            <p>
              {th
                ? "หลายแหล่งข้อมูล (รวมถึงข้อมูลเปิดบางชุด) ให้พิกัดเป็น \"จุดกลางจังหวัด\" หรือ \"จุดกลางอำเภอ\" — centroid ที่คำนวณจากขอบเขตปกครอง การวางหมุดที่ centroid ทำให้ดูเหมือนเหตุการณ์เกิด *ที่นั่น* แท้จริงแล้วอาจห่าง 5–15 กม."
                : zh
                ? "许多数据源（含部分开放数据）给出\"省中心\"或\"区中心\"坐标 — 根据行政边界计算的 centroid。在 centroid 打标记会让事件看起来发生在*那里*，实际上可能偏离 5–15 公里。"
                : "Many data sources (including some open datasets) give \"province centroid\" or \"district centroid\" coordinates — calculated from admin boundaries. Pinning at centroid makes the event look like it happened *there*; reality may be 5–15 km away."
              }
            </p>
            <div className="flood-depth-example">
              <p className="flood-depth-example-label">{th ? "ตัวอย่างจริง:" : zh ? "真实案例:" : "Real example:"}</p>
              <p>
                {th
                  ? "รายงานน้ำท่วม \"บางนา\" พร้อมพิกัดจุดกลางเขตบางนา (13.66, 100.61) → จริงท่วมที่ทางด่วนกม.12.3 (13.6628, 100.6092) — ห่าง 1.2 กม. แต่อยู่ในเขตเดียวกัน รายงาน \"ลาดพร้าว\" จุดกลางเขต → จริงท่วมที่ซอยลาดพร้าว 71 (13.7892, 100.6158) — ห่าง 2.8 กม."
                  : zh
                  ? "报告\"Bang Na\"洪水配以 Bang Na 区中心点 (13.66, 100.61) → 实际在高速公路 12.3 公里处 (13.6628, 100.6092) — 偏离 1.2 公里但同一区。报告\"Lat Phrao\"区中心 → 实际在 Lat Phrao 71 巷 (13.7892, 100.6158) — 偏离 2.8 公里。"
                  : "Report \"Bang Na\" flood with Bang Na district centroid (13.66, 100.61) → actual at Expressway km 12.3 (13.6628, 100.6092) — 1.2 km off but same district. Report \"Lat Phrao\" centroid → actual at Soi Lat Phrao 71 (13.7892, 100.6158) — 2.8 km off."
                }
              </p>
            </div>
            <p className="flood-depth-rule">
              {th ? "กฎ: ไม่ยอมรับ centroid pin — ต้องมีหลักฐานเฉพาะจุด (stream title, gauge ID, resident photo with EXIF, DDS road ID)" : zh ? "法则: 不接受 centroid 标记 — 必须有具体证据 (流标题, 水位站 ID, 居民照片 EXIF, DDS 道路 ID)" : "Rule: No centroid pins accepted — require point-specific evidence (stream title, gauge ID, resident photo EXIF, DDS road ID)"}
            </p>
          </div>
        </article>

        <article className="flood-depth-card">
          <header className="flood-depth-card-header">
            <span className="flood-depth-icon" aria-hidden="true">●</span>
            <h3>{th ? "\"ข้าร่ำเข่า\" / \"ข้าหน้าอก\" ≠ เซนติเมตร" : zh ? "\"及膝\" / \"及胸\" ≠ 厘米" : "\"Knee-deep\" / \"Chest-deep\" ≠ Centimeters"}</h3>
          </header>
          <div className="flood-depth-card-body">
            <p>
              {th
                ? "คำอธิบายเชิงคุณภาพ (qualitative) มีค่าเป็นบริบท — บอกความรู้สึกและผลกระทบต่อมนุษย์ แต่มันไม่ใช่ตัวเลขที่วัดได้ 2 คนเดินทางเดียวกัน อาจมีความสูงต่างกัน 30 cm \"ข้าร่ำเข่า\" ของคนหนึ่งอาจเป็น 40 cm อีกคนเป็น 55 cm"
                : zh
                ? "定性描述有语境价值 — 传达感受和对人的影响，但不是可测量的数字。同一地点两人身高差 30 cm，一个的\"及膝\"可能 40 cm，另一个 55 cm。"
                : "Qualitative descriptions have context value — they convey feeling and human impact. But they are not measurable numbers. Two people at the same spot, 30 cm height difference: one's \"knee-deep\" is 40 cm, another's 55 cm."
              }
            </p>
            <table className="flood-depth-table">
              <thead>
                <tr>
                  <th>{th ? "คำพูด" : zh ? "描述" : "Phrase"}</th>
                  <th>{th ? "ช่วงความลึกที่เป็นไปได้ (cm)" : zh ? "可能深度范围 (cm)" : "Plausible depth range (cm)"}</th>
                  <th>{th ? "ใช้แทนตัวเลขได้ไหม" : zh ? "可替代数字?" : "Substitute for number?"}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>&quot;Knee-deep&quot; / {th ? "ข้าร่ำเข่า" : zh ? "及膝" : ""}</td>
                  <td>35–55</td>
                  <td className="flood-no">{th ? "ไม่" : zh ? "否" : "No"}</td>
                </tr>
                <tr>
                  <td>&quot;Thigh-deep&quot; / {th ? "ข้าสะโพก" : zh ? "及大腿" : ""}</td>
                  <td>50–75</td>
                  <td className="flood-no">{th ? "ไม่" : zh ? "否" : "No"}</td>
                </tr>
                <tr>
                  <td>&quot;Waist-deep&quot; / {th ? "ข้าหน้าท้อง" : zh ? "及腰" : ""}</td>
                  <td>70–100</td>
                  <td className="flood-no">{th ? "ไม่" : zh ? "否" : "No"}</td>
                </tr>
                <tr>
                  <td>&quot;Chest-deep&quot; / {th ? "ข้าหน้าอก" : zh ? "及胸" : ""}</td>
                  <td>90–130</td>
                  <td className="flood-no">{th ? "ไม่" : zh ? "否" : "No"}</td>
                </tr>
                <tr>
                  <td>{th ? "DDS รายงาน 45 cm" : zh ? "DDS 报告 45 cm" : "DDS reports 45 cm"}</td>
                  <td>45 ± 5</td>
                  <td className="flood-yes">{th ? "ใช่" : zh ? "是" : "Yes"}</td>
                </tr>
                <tr>
                  <td>{th ? "ThaiWater gauge 1.89 m MSL" : zh ? "ThaiWater 水位站 1.89 m MSL" : "ThaiWater gauge 1.89 m MSL"}</td>
                  <td>— (canal level)</td>
                  <td className="flood-yes">{th ? "ใช่ (แต่ไม่ใช่ความลึกถนน)" : zh ? "是 (但非道路深度)" : "Yes (but not street depth)"}</td>
                </tr>
              </tbody>
            </table>
            <p className="flood-depth-rule">
              {th ? "กฎ: คำพูดคงคำพูด ตัวเลขคงตัวเลข — ไม่แปลงคำพูดเป็นตัวเลข ไม่แทนที่ตัวเลขด้วยคำพูด" : zh ? "法则: 话留作话，数留作数 — 不把话变数字，不拿数字换话" : "Rule: Words stay words, numbers stay numbers — don't convert words to numbers, don't replace numbers with words"}
            </p>
          </div>
        </article>
      </div>

      <div className="flood-depth-law">
        <h3>{th ? "กฎ Map MSH (สรุป)" : zh ? "Map MSH 定律 (摘要)" : "Map MSH Law (Summary)"}</h3>
        <ol className="flood-depth-law-list">
          <li>
            <strong>{th ? "ไม่สร้างความลึก:" : zh ? "不编造深度:" : "Never invent depth:"}</strong>{" "}
            {th ? "ความลึกมีเฉพาะเมื่อแหล่งข้อมูลระบุตัวเลข ณ ที่นั้น ณ เวลานั้น" : zh ? "深度仅当来源在该地该时给出数字时存在" : "Depth exists only when a source states a number at that place and time"}
          </li>
          <li>
            <strong>{th ? "\"ข้าร่ำเข่า\" อยู่เป็นคำพูด:" : zh ? "\"及膝深\"留作文字:" : "\"Knee-deep\" stays words:"}</strong>{" "}
            {th ? "ไม่แปลงเป็นเซนติเมตร — ใช้เป็นบริบทคู่กับตัวเลข (ถ้ามี)" : zh ? "不换算成厘米 — 作为数字的语境（若有）" : "Not converted to cm — used as context alongside numbers (if any)"}
          </li>
          <li>
            <strong>{th ? "ฝน mm ≠ น้ำท่วม cm:" : zh ? "雨量 mm ≠ 洪水 cm:" : "Rain mm ≠ Flood cm:"}</strong>{" "}
            {th ? "ไม่มีสูตรแปลงครอบคลุมกรุงเทพฯ ทุกจุด" : zh ? "没有覆盖曼谷全境的换算公式" : "No conversion formula covers all of Bangkok"}
          </li>
          <li>
            <strong>{th ? "Gauge level (MSL) ≠ Street depth:" : zh ? "水位站高程 (MSL) ≠ 道路深度:" : "Gauge level (MSL) ≠ Street depth:"}</strong>{" "}
            {th ? "ระดับน้ำในคลองไม่ใช่ระดับน้ำบนถนน — ถนนสูงกว่าคลอง" : zh ? "河道水位不是路面水位 — 道路比河道高" : "Canal water level is not street water level — roads sit above canals"}
          </li>
          <li>
            <strong>{th ? "Centroid pin = hallucination:" : zh ? "中心点标记 = 幻觉:" : "Centroid pin = hallucination:"}</strong>{" "}
            {th ? "จุดกลางจังหวัด/อำเภอไม่ใช่ตำแหน่งเหตุการณ์ — ต้องมีหลักฐานเฉพาะจุด" : zh ? "省/区中心不是事件位置 — 必须有点位证据" : "Province/district centroid is not the event location — require point-specific evidence"}
          </li>
        </ol>
      </div>
    </section>
  );
}