// Short, mechanical UI chrome strings — hand-translated, not swarm-translated
// (the swarm handled the long-form editorial prose in heritage-translations-th.ts).
// Long-form content that has no Thai translation falls back to English via
// useLocale()'s t(); this dictionary must do the same for any missing key.

export type DictKey = 
  | "nav_quarters" | "nav_walks" | "nav_register" | "nav_about" | "nav_worlds" | "nav_github"
  | "hero_eyebrow"
  | "section_quarters_title" | "section_walks_title" | "section_register_title"
  | "quarters_lede"
  | "home_quarters_heading" | "home_source_label" | "home_source_github"
  | "quarters_index_lede"
  | "walks_index_lede"
  | "register_mapped_lede"
  | "by_bicycle"
  | "filter_all" | "filter_registered" | "filter_walkable"
  | "status_gazetted" | "status_awaiting"
  | "walk_eyebrow" | "walk_stops" | "walk_distance" | "walk_on_foot" | "walk_mode" | "walk_mode_walking" | "walk_mode_bike"
  | "walk_by_the_numbers" | "walk_on_register" | "walk_oldest_gazette" | "walk_walkable_minecraft" | "walk_pace" | "walk_longest_shortest"
  | "walk_of" | "walk_stops_lower" | "walk_years_ago" | "walk_newest" | "walk_gazetted_label"
  | "walk_from_stop" | "walk_min_walk"
  | "walk_nearby_eyebrow" | "walk_nearby_source"
  | "poi_legend_label" | "poi_legend_caption" | "poi_pin_label" | "poi_pins_label"
  | "quests_heading" | "quests_lede" | "quests_address_label" | "quests_map_link"
  | "oldtown_callout_label"
  | "nav_global"
  | "lang_toggle_label";

export const DICTIONARY = {
  en: {
    nav_quarters: "Quarters",
    nav_walks: "Walks",
    nav_register: "Register",
    nav_about: "About",
    nav_worlds: "The worlds",
    nav_github: "GitHub",

    hero_eyebrow: "Why this exists",

    section_quarters_title: "The quarters",
    section_walks_title: "The walks",
    section_register_title: "The register, mapped",
    quarters_lede: "From the royal island to the green lung. Click to fly the map.",
    home_quarters_heading: "Nine quarters",
    home_source_label: "Source",
    home_source_github: "Source on GitHub",
    quarters_index_lede: "Heritage in Bangkok is not scattered evenly — it pools in quarters, each with its own founding story. Nine of them, from the royal island to the green lung, each with its monuments, its walks and its own page.",
    walks_index_lede: "Seven routes, seven different ways of moving through the city's heritage — sacred sites, trading lanes, the royal axis, a market morning, a green loop by bicycle. Every line is a real street-following route; every stop is a documented place.",
    register_mapped_lede: "Every monument with a position precise enough to draw. Filled marks are gazetted; hollow marks await consideration. Pick one for its history, its Royal Gazette entry, and — inside a generated world — the block to stand on.",
    by_bicycle: "by bicycle",

    filter_all: "Every located monument",
    filter_registered: "Gazetted only",
    filter_walkable: "Walkable in Minecraft",
    status_gazetted: "gazetted",
    status_awaiting: "awaiting consideration",

    walk_eyebrow: "Heritage walk",
    walk_stops: "Stops",
    walk_distance: "Distance",
    walk_on_foot: "On foot",
    walk_mode: "Mode",
    walk_mode_walking: "Walking",
    walk_mode_bike: "Bicycle",
    walk_by_the_numbers: "By the numbers",
    walk_on_register: "On the Fine Arts register",
    walk_oldest_gazette: "Oldest gazette entry on this walk",
    walk_walkable_minecraft: "Walkable in Minecraft",
    walk_pace: "Pace",
    walk_longest_shortest: "Longest / shortest leg",
    walk_of: "of",
    walk_stops_lower: "stops",
    walk_years_ago: "years ago",
    walk_newest: "newest",
    walk_gazetted_label: "Gazetted",
    walk_nearby_eyebrow: "Nearby · street economy",
    walk_nearby_source: "OpenStreetMap (ODbL) · sorted by distance from this stop",
    walk_from_stop: "m from stop",
    walk_min_walk: "min walk",

    // data.go.th POI layers (5 toggles in the atlas GIS panel)
    poi_legend_label: "Data.go.th POI Layers",
    poi_legend_caption:
      "From data.go.th & data.bangkok.go.th open-data registries. BKK bbox only (lng 100.2–101.0, lat 13.4–14.2).",
    poi_pin_label: "pin",
    poi_pins_label: "pins",

    quests_heading: "Side quests near here",
    quests_lede: "Real, currently-open spots — not a top-10 list. Verified before publishing; still worth calling ahead.",
    quests_address_label: "Where",
    quests_map_link: "Open in Maps",

    oldtown_callout_label: "Why it matters",

    nav_global: "Global",

    lang_toggle_label: "Language",
  },
  th: {
    nav_quarters: "ย่านต่างๆ",
    nav_walks: "เส้นทางเดิน",
    nav_register: "ทะเบียนโบราณสถาน",
    nav_about: "เกี่ยวกับ",
    nav_worlds: "โลก Minecraft",
    nav_github: "GitHub",

    hero_eyebrow: "ที่มาของโครงการนี้",
    home_quarters_heading: "เก้าย่าน",
    home_source_label: "แหล่งข้อมูล",
    home_source_github: "ซอร์สโค้ดบน GitHub",
    quarters_index_lede: "มรดกของกรุงเทพฯ ไม่ได้กระจายเท่ากันทั่วเมือง แต่รวมตัวอยู่เป็นย่านๆ แต่ละย่านมีเรื่องราวการก่อร่างสร้างตัวของตัวเอง เก้าย่านนี้ ตั้งแต่เกาะรัตนโกสินทร์ไปจนถึงปอดสีเขียว แต่ละแห่งมีโบราณสถาน เส้นทางเดิน และหน้าเพจของตัวเอง",
    walks_index_lede: "เจ็ดเส้นทาง เจ็ดวิธีสัมผัสมรดกของเมืองที่ต่างกัน ทั้งสถานที่ศักดิ์สิทธิ์ ตรอกการค้า แกนราชวงศ์ เช้าวันตลาด และวงรอบสีเขียวด้วยจักรยาน ทุกเส้นทางคือเส้นทางเดินจริงตามถนนจริง ทุกจุดแวะคือสถานที่ที่มีการบันทึกไว้",
    register_mapped_lede: "โบราณสถานทุกแห่งที่ระบุตำแหน่งได้แม่นยำพอจะวาดลงแผนที่ จุดทึบคือขึ้นทะเบียนแล้ว จุดกลวงคือรอการพิจารณา เลือกจุดใดก็ได้เพื่อดูประวัติ รายการในราชกิจจานุเบกษา และ — ถ้าอยู่ในโลกที่สร้างแล้ว — พิกัดบล็อกที่จะไปยืนได้",
    by_bicycle: "โดยจักรยาน",

    section_quarters_title: "ย่านต่างๆ",
    section_walks_title: "เส้นทางเดิน",
    section_register_title: "ทะเบียนโบราณสถานบนแผนที่",
    quarters_lede: "จากเกาะรัตนโกสินทร์ไปจนถึงปอดสีเขียว คลิกเพื่อบินแผนที่",

    filter_all: "โบราณสถานทั้งหมดที่ระบุตำแหน่งได้",
    filter_registered: "ขึ้นทะเบียนแล้วเท่านั้น",
    filter_walkable: "เดินได้ในโลก Minecraft",
    status_gazetted: "ขึ้นทะเบียนแล้ว",
    status_awaiting: "รอพิจารณาขึ้นทะเบียน",

    walk_eyebrow: "เส้นทางเดินเชิงมรดก",
    walk_stops: "จุดแวะ",
    walk_distance: "ระยะทาง",
    walk_on_foot: "เวลาเดิน",
    walk_mode: "รูปแบบ",
    walk_mode_walking: "เดินเท้า",
    walk_mode_bike: "จักรยาน",
    walk_by_the_numbers: "ตัวเลขที่น่าสนใจ",
    walk_on_register: "อยู่ในทะเบียนกรมศิลปากร",
    walk_oldest_gazette: "รายการขึ้นทะเบียนที่เก่าแก่ที่สุดในเส้นทางนี้",
    walk_walkable_minecraft: "เดินได้ในโลก Minecraft",
    walk_pace: "ความเร็วเฉลี่ย",
    walk_longest_shortest: "ช่วงที่ยาวที่สุด / สั้นที่สุด",
    walk_of: "จาก",
    walk_stops_lower: "จุด",
    walk_years_ago: "ปีที่แล้ว",
    walk_newest: "ล่าสุด",
    walk_gazetted_label: "ขึ้นทะเบียนปี",
    walk_from_stop: "เมตร จากจุดที่",
    walk_min_walk: "นาทีเดิน",
    walk_nearby_eyebrow: "ใกล้เคียง · เศรษฐกิจริมถนน",
    walk_nearby_source: "OpenStreetMap (ODbL) · เรียงตามระยะทางจากจุด",

    poi_legend_label: "ชั้นข้อมูล POI จาก data.go.th",
    poi_legend_caption:
      "จากทะเบียนข้อมูลเปิด data.go.th และ data.bangkok.go.th กรองเฉพาะในกรุงเทพมหานคร (lng 100.2–101.0, lat 13.4–14.2)",
    poi_pin_label: "จุด",
    poi_pins_label: "จุด",

    quests_heading: "ภารกิจใกล้เคียง",
    quests_lede: "สถานที่จริงที่ยังเปิดอยู่ ไม่ใช่ลิสต์ท็อปเทน ตรวจสอบก่อนเผยแพร่แล้ว แต่ควรโทรเช็คก่อนไปอยู่ดี",
    quests_address_label: "ที่ตั้ง",
    quests_map_link: "เปิดในแผนที่",

    oldtown_callout_label: "ทำไมจึงสำคัญ",

    nav_global: "ทั่วโลก",

    lang_toggle_label: "ภาษา",
  },
  zh: {} as Record<DictKey, string>,
} as const satisfies Record<"en" | "th" | "zh", Record<DictKey, string>>;

// Compile-time guard: adding a key to one language without the other is a
// type error here, not a silent runtime fallback discovered by a user.
type _AssertBothLocalesCoverAllKeys = Record<DictKey, string> & typeof DICTIONARY.th;
const _check: _AssertBothLocalesCoverAllKeys = DICTIONARY.th;
void _check;
