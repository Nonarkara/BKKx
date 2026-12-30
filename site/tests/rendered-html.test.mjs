import assert from "node:assert/strict";
import test from "node:test";
// The built Worker imports `cloudflare:workers`, which only the Workers runtime
// can load; this installs the resolver that lets Node import the artifact.
import './support/cloudflare-scheme.mjs';

test('Flood Edition preserves the 3D atlas and exposes evidence controls', async()=>{
  const response=await render('/flood');
  assert.equal(response.status,200);
  const html=await response.text();
  for(const text of ['Flood evidence','3D map of','iTIC / Longdo','1784','Rain and drainage evidence']) assert.ok(html.includes(text),text);
});

async function render(path = "/") {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request(`http://localhost${path}`, {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

async function callWorker(path, env) {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("api-test", `${process.pid}-${Date.now()}-${path}`);
  const { default: worker } = await import(workerUrl.href);
  return worker.fetch(
    new Request(`http://localhost${path}`, { headers: { accept: "application/json" } }),
    env,
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("optional live feeds degrade honestly when the runtime provides no env object", async () => {
  // CCTV now reads a public RSS and does not need env. FIRMS and Longdo
  // search still do.
  const fires = await callWorker("/api/live/fires", undefined);
  assert.equal(fires.status, 200);
  const firesBody = await fires.json();
  assert.equal(firesBody.ok, false);
  assert.match(firesBody.reason, /No .*key configured/i);

  const search = await callWorker("/api/live/longdo/search?q=%E0%B8%A7%E0%B8%B1%E0%B8%94", undefined);
  assert.equal(search.status, 200);
  const searchBody = await search.json();
  assert.equal(searchBody.ok, false);
  assert.match(searchBody.reason, /No .*key configured/i);
});

test("the public Longdo camera feed tiles real stills and lists placeholders", async () => {
  const { handleLiveCctv, handleCameraStill } = await import("../worker/live.ts");
  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<item>
  <title>แยกสาทร-สุรศักดิ์</title>
  <camid>ITICM_BMAMI0078</camid>
  <latitude>13.71883</latitude>
  <longitude>100.519854</longitude>
  <organization>iTIC Motion</organization>
  <imgurl>https://camera1.iticfoundation.org/jpeg2.php?camid=10.8.0.17:8002</imgurl>
  <hls_url>https://camera1.iticfoundation.org/hls/10.8.0.17_8002.m3u8</hls_url>
  <link>https://camera1.iticfoundation.org/mjpeg2.php?camid=10.8.0.17:8002</link>
</item>
<item>
  <title>placeholder cam</title>
  <camid>ITICM_FAKE</camid>
  <latitude>13.75</latitude>
  <longitude>100.55</longitude>
  <organization>iTIC Motion</organization>
  <imgurl>https://camera1.iticfoundation.org/jpeg2.php?camid=X.X.X.X:YYYY</imgurl>
  <hls_url></hls_url>
  <link>https://camera1.iticfoundation.org/mjpeg2.php?camid=X.X.X.X:YYYY</link>
</item>
<item>
  <title>outside Bangkok</title>
  <camid>DOH-FAR</camid>
  <latitude>18.8</latitude>
  <longitude>98.9</longitude>
  <organization>กรมทางหลวง</organization>
  <imgurl>https://camera1.iticfoundation.org/jpeg2.php?camid=10.1.1.1:80</imgurl>
</item>
</channel></rss>`;

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    if (String(input).includes("camera.longdo.com/feed")) {
      return new Response(rss, { headers: { "content-type": "application/xml" } });
    }
    return originalFetch(input);
  };
  try {
    const response = await handleLiveCctv(undefined);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.configured, false, "configured means an extra registry was requested");
    assert.equal(body.data.partialReason, null);
    assert.equal(body.data.cameraCount, 2, "outside-box cameras are dropped");
    assert.equal(body.data.stillCount, 1);
    const still = body.data.cameras.find((c) => c.still);
    const listed = body.data.cameras.find((c) => !c.still);
    assert.ok(still, "the IPv4 camid is tiled");
    assert.match(still.snapshotUrl, /\/api\/live\/camera-still\?u=/);
    assert.equal(listed.name, "placeholder cam");
    assert.equal(listed.snapshotUrl, null);

    const blocked = await handleCameraStill("https://camera1.iticfoundation.org/jpeg2.php?camid=X.X.X.X:YYYY");
    assert.equal(blocked.status, 404);
    const rejected = await handleCameraStill("https://evil.example/jpeg.jpg");
    assert.equal(rejected.status, 400);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("an extra camera registry cannot dress a placeholder as a live still, and cannot take down the public feed", async () => {
  const { handleLiveCctv } = await import("../worker/live.ts");
  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<item>
  <title>แยกสาทร-สุรศักดิ์</title>
  <camid>ITICM_BMAMI0078</camid>
  <latitude>13.71883</latitude>
  <longitude>100.519854</longitude>
  <organization>iTIC Motion</organization>
  <imgurl>https://camera1.iticfoundation.org/jpeg2.php?camid=10.8.0.17:8002</imgurl>
</item>
</channel></rss>`;

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes("camera.longdo.com/feed")) {
      return new Response(rss, { headers: { "content-type": "application/xml" } });
    }
    if (url.includes("extra-registry.example")) {
      return Response.json([
        {
          id: "bogus",
          name: "fake still",
          snapshotUrl: "https://camera1.iticfoundation.org/jpeg2.php?camid=X.X.X.X:YYYY",
        },
      ]);
    }
    if (url.includes("down-registry.example")) {
      return new Response("nope", { status: 503 });
    }
    return originalFetch(input);
  };
  try {
    const merged = await (await handleLiveCctv("https://extra-registry.example/cams.json")).json();
    assert.equal(merged.ok, true);
    assert.equal(merged.data.configured, true);
    const bogus = merged.data.cameras.find((c) => c.id === "bogus");
    assert.ok(bogus, "extra camera is listed");
    assert.equal(bogus.still, false);
    assert.equal(bogus.snapshotUrl, null);
    assert.equal(merged.data.cameras.some((c) => c.still), true, "public still survives the merge");

    const degraded = await (await handleLiveCctv("https://down-registry.example/cams.json")).json();
    assert.equal(degraded.ok, true, "a dead extra registry must not hide the public feed");
    assert.match(degraded.data.partialReason, /HTTP 503/);
    assert.equal(degraded.data.stillCount, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("weather keeps valid air observations when the forecast is rate-limited", async () => {
  const { handleLiveWeather } = await import("../worker/live.ts");
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes("air-quality-api.open-meteo.com")) {
      return Response.json({ current: { time: "2026-09-01T10:00", pm2_5: 12.4, pm10: 18.2, ozone: 31 } });
    }
    return Response.json({ reason: "Daily API request limit exceeded" }, { status: 429 });
  };

  try {
    const response = await handleLiveWeather();
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.forecastAvailable, false);
    assert.equal(body.data.airAvailable, true);
    assert.equal(body.data.pm25, 12.4);
    assert.equal(body.data.temperatureC, null);
    assert.match(body.data.partialReason, /Forecast unavailable: HTTP 429/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("rain reads the BMA network through its ThaiWater mirror, never a zero", async () => {
  const { handleLiveRain } = await import("../worker/live.ts");
  const originalFetch = globalThis.fetch;
  const thaiwater = {
    result: "OK",
    data: [
      {
        id: 1,
        rain_24h: 72.5,
        rain_1h: 0,
        rainfall_datetime: "2026-09-16 13:00",
        agency: { agency_shortname: { th: "สนน กทม.", en: "BMA" } },
        geocode: { amphoe_name: { th: "บางรัก", en: "Bang Rak" }, province_code: "10" },
        station: { tele_station_name: { th: "สนข.บางรัก" }, tele_station_lat: 13.73, tele_station_long: 100.51 },
      },
      { id: 2, rain_24h: "not a number", rainfall_datetime: "2026-09-16 13:00" },
    ],
  };
  globalThis.fetch = async () => Response.json(thaiwater);

  try {
    const response = await handleLiveRain();
    const body = await response.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.stationCount, 1, "the unreadable row is dropped, not zeroed");
    assert.equal(body.data.unreadable, 1);
    assert.equal(body.data.maxMm, 72.5);
    assert.equal(body.data.stations[0].name, "สนข.บางรัก");
    assert.equal(body.data.stations[0].district, "บางรัก");
    assert.equal(body.data.stations[0].agency, "สนน กทม.");
    assert.match(body.data.agency, /ThaiWater/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("rain reports an unreadable ThaiWater shape instead of an empty city", async () => {
  const { handleLiveRain } = await import("../worker/live.ts");
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ result: "OK", data: [{ id: 1 }] });

  try {
    const response = await handleLiveRain();
    const body = await response.json();
    assert.equal(body.ok, false);
    assert.match(body.reason, /no Bangkok station carried a readable/);
    assert.equal(response.headers.get("x-bkkx-live"), "degraded");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("warnings keep the national count so a quiet Bangkok reads as quiet", async () => {
  const { handleLiveThaiwaterWarnings } = await import("../worker/live.ts");
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    Response.json({
      result: "OK",
      data: [
        {
          datetime: "2026-09-16 07:00",
          message: "ฝนตกหนักมาก จ.ลำปาง",
          type: "rain1h",
          warning_color: "#FF0000",
          lat: 18.5,
          lng: 99.6,
          geocode: { province_code: "52", province_name: "ลำปาง", amphoe_name: "แจ้ห่ม" },
        },
        {
          datetime: "2026-09-16 08:00",
          message: "ฝนตกหนัก เขตบางนา",
          type: "raintoday",
          warning_color: "#FFA500",
          lat: 13.66,
          lng: 100.6,
          geocode: { province_code: "10", province_name: "กรุงเทพมหานคร", amphoe_name: "บางนา" },
        },
        { datetime: "2026-09-16 08:00", type: "raintoday" },
      ],
    });

  try {
    const response = await handleLiveThaiwaterWarnings();
    const body = await response.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.nationalCount, 3);
    assert.equal(body.data.bangkokCount, 1, "only province_code 10; the messageless row is dropped");
    assert.equal(body.data.bangkok[0].district, "บางนา");
    assert.match(body.data.attribution, /ThaiWater/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("renders the Bangkok walkthrough at /worlds", async () => {
  const response = await render("/worlds");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<title>The Minecraft worlds · BKKxC\(ulture\)<\/title>/i);
  assert.match(html, /Bangkok,/);
  assert.match(html, /block by block\./);
  assert.match(html, /Ratchathewi/);
  assert.match(html, /Historic Core/);
  assert.match(html, /Walk in 3D/);
  assert.match(html, /\/atlas\/ratchathewi/);
  assert.match(html, /application\/ld\+json/);
  assert.doesNotMatch(html, /codex-preview|Building your site|react-loading-skeleton/i);
});

test("renders the 3D atlas page for a district", async () => {
  const response = await render("/atlas/ratchathewi");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<title>Ratchathewi — 3D atlas · BKKxC\(ulture\)<\/title>/i);
  assert.match(html, /Ratchathewi/);
  assert.match(html, /ราชเทวี/);
  assert.match(html, /Victory Monument/);
  assert.match(html, /Download world/);
  assert.match(html, /Walk in 3D|atlas-page|bkkx-marker/);
  assert.doesNotMatch(html, /Heritage\s*\([^)]*16|Historic context/);
});

test("limits Old Town context layers to Historic Core", async () => {
  const response = await render("/atlas/historic-core");
  assert.equal(response.status, 200);

  const html = await response.text();
  assert.match(html, /Heritage\s*\([^)]*16/);
  assert.match(html, /Conservation zones/);
  assert.match(html, /Public transport/);
  assert.match(html, /Map key/);
  assert.match(html, /Candidates\s*\(/);
  assert.match(html, /Live cams/);
  assert.match(html, /orientation only/i);
});

test("the atlas deck folds away on a phone and keeps its notes one tap away", async () => {
  // 2026-10-17 phone fix: the deck is a toggle (closed by default under
  // 760 px), the long layer note sits behind a summary instead of printing
  // as a wall of text, and the deck's buttons carry no emoji.
  const response = await render("/atlas/historic-core");
  const html = await response.text();
  assert.match(html, /class="control-header control-toggle"[^>]*aria-controls="atlas-deck-body"/);
  assert.match(html, /id="atlas-deck-body"/);
  assert.match(html, /<details class="control-notes"><summary>About these layers · sources<\/summary>/);
  assert.match(html, /class="atlas-download-label">Download world</);
  const deck = html.slice(html.indexOf('id="atlas-deck-body"'), html.indexOf("atlas-panel"));
  assert.ok(deck.length > 0, "deck markup found");
  assert.doesNotMatch(deck, /[\p{Emoji_Presentation}\uFE0F]/u, "no emoji in the Atmosphere deck");
  // Before hydration the toggle claims nothing: no aria-expanded, and the
  // Show/Hide word comes from CSS, so it can't contradict a closed phone sheet.
  assert.doesNotMatch(html, /class="control-header control-toggle"[^>]*aria-expanded=/);
  // The map key's body is hidden on a phone until hydration folds it.
  assert.doesNotMatch(html, /class="atlas-page[^"]*is-hydrated/);

  // The phone layout itself lives in CSS; pin the rules that keep the map first.
  const { readFileSync } = await import("node:fs");
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  const phone = css.slice(css.indexOf("@media (max-width: 760px) {\n  .atlas-header {"));
  assert.ok(phone.length > 0, "phone media block present");
  const phoneBlock = phone.slice(0, phone.indexOf("\n}\n") + 3);
  assert.match(phoneBlock, /\.atlas-control-overlay:not\(\.is-open\) \.control-body \{ display: none; \}/);
  assert.match(phoneBlock, /max-height: min\(45dvh, calc\(100% - 8px\)\)/);
  assert.match(phoneBlock, /\.atlas-map:has\(\.atlas-control-overlay\.is-open\) \.maplibregl-ctrl-bottom-right/);
  assert.match(phoneBlock, /\.atlas-page:not\(\.is-embedded\) \.atlas-map \.maplibregl-ctrl-bottom-left/);
  assert.match(phoneBlock, /\.atlas-page:not\(\.is-hydrated\) \.atlas-map-key > div \{ display: none; \}/);
});

test("returns 404 for an unknown atlas district", async () => {
  const response = await render("/atlas/atlantis");
  assert.equal(response.status, 404);
});

test("serves the 3D map heritage atlas as the front door", async () => {
  // The 3D map is the homepage (2026-08-11 redesign). The Editorial
  // register content moved to /heritage; BKK's own heritage map iframe
  // fills the page, with the sourced rowhouse atlas first and the nine
  // quarter jumps one tab away. No "choose your district" gate.
  const response = await render("/");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  // 3D map front door
  assert.match(html, /atlas-shell/);
  assert.match(html, /atlas-shell-map/);
  assert.match(html, /atlas-shell-index-toggle/);
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /src="\/atlas\/historic-core\?embed=1"/);
  assert.doesNotMatch(html, /src="https:\/\/atlas\.nonarkara\.org/i);
  // Rowhouses are the useful default; quarters remain in the client tab.
  assert.match(html, /Bangkok rowhouse atlas/);
  assert.match(html, /Rowhouses 32/);
  assert.match(html, /Quarters 9/);
  assert.match(html, /Na Phra Lan shophouses/);
  assert.match(html, /Hua Takhe old canal market/);
  // Register/Walks nav connects to the real anchors on /heritage, not a
  // dead #register on this page or a bare /heritage top scroll.
  assert.match(html, /href="\/heritage#register"/);
  assert.match(html, /href="\/heritage#walks"/);
  // The Minecraft-worlds CTAs and nav tab were placeholders from the
  // pre-redesign era (worlds built before the heritage pivot) and are
  // gone from primary chrome as of 2026-08-11 — the front door promotes
  // the register and walks, not a world download.
  assert.doesNotMatch(html, /Walk Ratchathewi/);
  assert.doesNotMatch(html, /Walk Old Town/);
  assert.doesNotMatch(html, />The worlds</);
  // One weather readout. The masthead once carried an unstyled second copy
  // that printed "02:01:07ICT23°PM 24" as a single word.
  assert.doesNotMatch(html, /atlas-live-strip/);
  assert.equal(html.match(/class="city-glance"/g)?.length, 1);
  assert.match(html, /href="\/warroom"/);
  assert.match(html, /href="\/datasets"/);
  // Editorial register chrome (the shell) is here, the actual
  // register moved to /heritage.
  assert.match(html, /block by block/);
  assert.match(html, /application\/ld\+json/);
});

test("heritage navigation exposes all destinations behind its phone disclosure", async () => {
  const response = await render("/");
  const html = await response.text();
  assert.match(html, /aria-controls="heritage-destinations"/);
  assert.match(html, /id="heritage-destinations"/);
  for (const destination of ["/rowhouses", "https://shophouses.nonarkara.org", "/warroom", "/datasets", "/heritage#register", "/heritage#walks", "/about"]) {
    assert.ok(html.includes(`href="${destination}"`), `missing destination ${destination}`);
  }
});

test("interface typography retains the Thai fallback before a generic family", async () => {
  const { readFileSync } = await import("node:fs");
  const layout = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");
  assert.match(layout, /const latin = Jost\(/);
  // The default next/font Jost variable includes sans-serif. That swallows
  // Thai before the later Prompt variable is ever tried.
  assert.match(layout, /fallback: \["Prompt"\]/);
  assert.match(layout, /const thai = Prompt\(/);
  assert.doesNotMatch(layout, /IBM_Plex_Sans_Thai|JetBrains_Mono/);
  const typology = readFileSync(new URL("../app/shophouses/typology/typology.css", import.meta.url), "utf8");
  assert.doesNotMatch(typology, /--font-plex-thai/);
  assert.match(typology, /var\(--font-jost\), var\(--font-zh\), var\(--font-prompt\)/);
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /grid-template-columns: clamp\(280px, 24vw, 340px\) minmax\(0, 1fr\)/);
  assert.doesNotMatch(css, /@container shellnav|container-name: shellnav/);
});

test("every quarter photo URL resolves (page.tsx must use the photo slot, not the slug)", async () => {
  // Regression: the front door once built each quarter thumbnail from
  // `${a.slug}.jpg` — but two of nine areas use a photo slot that
  // differs from the area slug (yaowarat-sampheng → yaowarat, plus
  // charoen-krung which is fine, but nang-loeng/sam-phraeng also have
  // different conventions). The build must read `a.photo` from
  // heritage-places.json and build the URL from that, or chips 404
  // and render as gray empty boxes.
  const fs = await import("node:fs");
  const path = await import("node:path");
  const url = await import("node:url");
  const pageHtml = await render("/");
  const html = await pageHtml.text();
  const { default: places } = await import("../app/data/heritage-places.json", { with: { type: "json" } });
  for (const area of places.areas) {
    if (!area.photo) continue;
    const expected = `/heritage/photos/${area.photo}.jpg`;
    assert.match(html, new RegExp(expected.replace(/[/.]/g, "\\$&")), `front-door HTML should reference ${expected} for ${area.slug}`);
    // Resolved against this file, not the shell's cwd: keying off
    // process.cwd() made the suite pass from site/ and fail from the repo
    // root with "photo not on disk", which reads as missing data rather
    // than as a test that cannot find it.
    const onDisk = path.join(
      path.dirname(url.fileURLToPath(import.meta.url)),
      "../public/heritage/photos",
      `${area.photo}.jpg`,
    );
    assert.ok(fs.existsSync(onDisk), `${area.slug}: photo ${area.photo}.jpg not on disk`);
  }
});

test("rowhouse atlas entries are sourced, geolocated, and evidence-labelled", async () => {
  const { OLDTOWN_SPOTS } = await import("../app/data/oldtown-spots.ts");
  assert.ok(OLDTOWN_SPOTS.length >= 29, "rowhouse atlas must cover at least 29 clusters");
  const slugs = new Set();
  for (const spot of OLDTOWN_SPOTS) {
    assert.ok(!slugs.has(spot.slug), `duplicate rowhouse slug: ${spot.slug}`);
    slugs.add(spot.slug);
    assert.ok(spot.sourceUrl.startsWith("https://"), `${spot.slug}: source must be HTTPS`);
    assert.ok(["registered", "published inventory", "mapped corridor"].includes(spot.evidence), `${spot.slug}: invalid evidence label`);
    const [lng, lat] = spot.center;
    assert.ok(lng >= 100.2 && lng <= 101.0 && lat >= 13.4 && lat <= 14.2, `${spot.slug}: outside Bangkok bbox`);
    assert.ok(spot.note.length > 60, `${spot.slug}: note is too thin`);
    assert.ok(spot.explorerTip.length > 30, `${spot.slug}: explorer tip is too thin`);
    assert.ok(spot.fabric.coordinates.length >= 2, `${spot.slug}: corridor needs at least two coordinates`);
    assert.ok(["high", "medium", "low"].includes(spot.fabric.geometryConfidence), `${spot.slug}: invalid geometry confidence`);
    for (const [fabricLng, fabricLat] of spot.fabric.coordinates) {
      assert.ok(fabricLng >= 100.2 && fabricLng <= 101.0 && fabricLat >= 13.4 && fabricLat <= 14.2, `${spot.slug}: fabric coordinate outside Bangkok bbox`);
    }
  }
});

test("reconciles the complete ONEP Rattanakosin category-E survey", async () => {
  const { OLDTOWN_SPOTS } = await import("../app/data/oldtown-spots.ts");
  const {
    ONEP_MAPPING_QUEUE,
    ONEP_MAPPED_RECORDS,
    ONEP_ROWHOUSE_RECORDS,
    ONEP_ROWHOUSE_SURVEY,
  } = await import("../app/data/onep-rowhouse-register.ts");
  assert.equal(ONEP_ROWHOUSE_RECORDS.length, 46);
  assert.equal(ONEP_ROWHOUSE_SURVEY.recordCount, 46);
  assert.equal(ONEP_MAPPED_RECORDS.length + ONEP_MAPPING_QUEUE.length, 46);
  assert.ok(ONEP_MAPPED_RECORDS.length >= 26);
  const recordIds = new Set();
  const knownSlugs = new Set(OLDTOWN_SPOTS.map((spot) => spot.slug));
  for (const record of ONEP_ROWHOUSE_RECORDS) {
    assert.ok(!recordIds.has(record.id), `duplicate ONEP record: ${record.id}`);
    recordIds.add(record.id);
    assert.equal(record.scores.reduce((sum, score) => sum + score, 0), record.total, `${record.id}: score total mismatch`);
    assert.ok([3, 4, 5].includes(record.priority), `${record.id}: invalid conservation priority`);
    for (const slug of record.mappedSlugs) assert.ok(knownSlugs.has(slug), `${record.id}: unknown mapped corridor ${slug}`);
  }
  assert.equal(ONEP_ROWHOUSE_RECORDS.filter((record) => record.recordType === "rowhouse ensemble").length, 41);
  assert.equal(ONEP_ROWHOUSE_RECORDS.filter((record) => record.recordType === "commercial building").length, 4);
  assert.equal(ONEP_ROWHOUSE_RECORDS.filter((record) => record.recordType === "related structure").length, 1);
});

test("serves the rowhouse research directory", async () => {
  const response = await render("/rowhouses");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Bangkok is a city of rows/);
  assert.match(html, /Evidence, not aesthetic guesswork/);
  assert.match(html, /Na Phra Lan shophouses/);
  assert.match(html, /Talat Phlu railway-market rows/);
  assert.match(html, /Patpong modern shophouse rows/);
  assert.match(html, /Bowonniwet Temple rows/);
  assert.match(html, /Srasong–Longtha rows/);
  assert.match(html, /Official coverage spine · 46 records/);
  assert.match(html, /20<!-- -->.*mapping queue|20.*mapping queue/i);
  assert.match(html, /shapes worth looking at—not/);
  assert.match(html, /heritage claims/i);
  assert.match(html, /not confirmed rowhouses/i);
  assert.match(html, /Candidate footprints/);
  assert.match(html, /application\/ld\+json/);
  assert.match(html, /GeoJSON/);
  assert.match(html, /solid lines for high-confidence axes/i);
  assert.match(html, /Old Bangkok without a car/);
  assert.match(html, /Chao Phraya Tourist Boat/);
  assert.match(html, /Nearest public transport/);
  assert.match(html, /Eight doors into the city/);
  assert.match(html, /From (?:<!-- -->)?Tha Tien/);
  assert.match(html, /rowhouse-explorer-arrival/);
  assert.match(html, /Evidence room 01/);
  assert.match(html, /Evidence room 02/);
  assert.match(html, /Evidence room 03/);
  assert.equal((html.match(/<details class="rowhouse-research-disclosure">/g) ?? []).length, 3);
  assert.doesNotMatch(html, /<details class="rowhouse-research-disclosure" open/);
});

test("heritage mobility routes are sourced, connected, and inside Bangkok", async () => {
  const {
    HERITAGE_MOBILITY_SERVICES,
    HERITAGE_MOBILITY_STOPS,
  } = await import("../app/data/heritage-mobility.ts");
  assert.ok(HERITAGE_MOBILITY_SERVICES.length >= 6);
  assert.ok(HERITAGE_MOBILITY_STOPS.length >= 20);
  const stopIds = new Set(HERITAGE_MOBILITY_STOPS.map((stop) => stop.id));
  const serviceIds = new Set(HERITAGE_MOBILITY_SERVICES.map((service) => service.id));
  assert.equal(stopIds.size, HERITAGE_MOBILITY_STOPS.length, "duplicate mobility stop ID");
  assert.equal(serviceIds.size, HERITAGE_MOBILITY_SERVICES.length, "duplicate mobility service ID");
  for (const service of HERITAGE_MOBILITY_SERVICES) {
    assert.ok(service.sourceUrl.startsWith("https://"), `${service.id}: source must be HTTPS`);
    assert.ok(service.geometry.length >= 2, `${service.id}: route needs at least two coordinates`);
    for (const stopId of service.stopIds) assert.ok(stopIds.has(stopId), `${service.id}: unknown stop ${stopId}`);
  }
  for (const stop of HERITAGE_MOBILITY_STOPS) {
    const [lng, lat] = stop.coordinates;
    assert.ok(lng >= 100.2 && lng <= 101.0 && lat >= 13.4 && lat <= 14.2, `${stop.id}: outside Bangkok bbox`);
    for (const serviceId of stop.serviceIds) assert.ok(serviceIds.has(serviceId), `${stop.id}: unknown service ${serviceId}`);
  }
});

test("exports the rowhouse atlas as open confidence-labelled GeoJSON", async () => {
  const { readFileSync } = await import("node:fs");
  const { fileURLToPath } = await import("node:url");
  const { OLDTOWN_SPOTS } = await import("../app/data/oldtown-spots.ts");
  const path = fileURLToPath(new URL("../public/data/bangkok-rowhouse-atlas.geojson", import.meta.url));
  const data = JSON.parse(readFileSync(path, "utf8"));
  assert.equal(data.type, "FeatureCollection");
  assert.match(data.caveat, /not cadastral parcels/i);
  assert.equal(data.features.length, OLDTOWN_SPOTS.length * 2);
  assert.equal(data.features.filter((feature) => feature.geometry.type === "LineString").length, OLDTOWN_SPOTS.length);
  assert.equal(data.features.filter((feature) => feature.geometry.type === "Point").length, OLDTOWN_SPOTS.length);
  const exportedSlugs = [...new Set(data.features.map((feature) => feature.properties.slug))].sort();
  assert.deepEqual(exportedSlugs, OLDTOWN_SPOTS.map((spot) => spot.slug).sort(), "GeoJSON export is stale");
  for (const feature of data.features) {
    assert.ok(feature.properties.source_url.startsWith("https://"));
    assert.ok(["high", "medium", "low"].includes(feature.properties.geometry_confidence));
  }
});

test("exports a transparent Overture footprint review queue", async () => {
  const { readFileSync } = await import("node:fs");
  const { fileURLToPath } = await import("node:url");
  const { OLDTOWN_SPOTS } = await import("../app/data/oldtown-spots.ts");
  const candidatePath = fileURLToPath(new URL("../public/data/bangkok-rowhouse-footprint-candidates.geojson", import.meta.url));
  const summaryPath = fileURLToPath(new URL("../app/data/rowhouse-footprint-summary.json", import.meta.url));
  const data = JSON.parse(readFileSync(candidatePath, "utf8"));
  const summary = JSON.parse(readFileSync(summaryPath, "utf8"));
  const knownSlugs = new Set(OLDTOWN_SPOTS.map((spot) => spot.slug));
  assert.equal(data.type, "FeatureCollection");
  assert.match(data.source, /Overture Maps buildings release/);
  assert.match(data.caveat, /not confirmed rowhouses/i);
  assert.match(data.caveat, /not.*heritage designations/i);
  assert.ok(data.features.length > 500, "candidate queue is unexpectedly thin");
  assert.equal(data.candidate_count, data.features.length);
  assert.equal(summary.candidate_count, data.features.length);
  assert.equal(summary.strong_count + summary.possible_count, data.features.length);
  assert.equal(summary.overture_release, data.features[0].properties.overture_release);
  const ids = new Set();
  for (const feature of data.features) {
    assert.ok(["Polygon", "MultiPolygon"].includes(feature.geometry.type));
    assert.ok(!ids.has(feature.properties.overture_id), `duplicate Overture ID: ${feature.properties.overture_id}`);
    ids.add(feature.properties.overture_id);
    assert.ok(knownSlugs.has(feature.properties.cluster_slug), `unknown corridor: ${feature.properties.cluster_slug}`);
    assert.ok(feature.properties.morphology_score >= data.method.score_threshold && feature.properties.morphology_score <= 1);
    assert.equal(feature.properties.review_status, "unverified candidate");
    assert.equal(feature.properties.not_heritage_designation, true);
  }
  for (const slug of knownSlugs) {
    assert.ok(summary.by_cluster[slug] > 0, `${slug}: no building candidates returned`);
  }
});

test("serves an evidence-led comparative case for Old Bangkok", async () => {
  const response = await render("/case-for-bangkok");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Bangkok is not one old town/);
  assert.match(html, /Better is the wrong first word\. Richer is testable/);
  assert.match(html, /What the evidence can—and cannot—say/);
  for (const comparator of ["George Town", "Vigan", "Hoi An", "Luang Prabang", "Galle Fort"]) {
    assert.match(html, new RegExp(comparator), `comparison missing: ${comparator}`);
  }
  assert.match(html, /Not proved/);
  assert.match(html, /Download open GeoJSON/);
});

test("keeps the editorial heritage register at /heritage", async () => {
  // Pre-2026-08-11 the register was at /, with /heritage as a
  // permanentRedirect. After the redesign, /heritage is the actual
  // register page (200), and the homepage is the 3D map. Anyone who
  // saved /heritage during the redirect-stub era now lands on the
  // real register, not a redirect.
  const response = await render("/heritage");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /Bangkok&#x27;s heritage,|Bangkok's heritage,/);
  assert.match(html, /monument by monument/);
  assert.match(html, /register-canvas/);
  assert.match(html, /register-filters/);
  assert.match(html, /Fine Arts Department/);
  assert.match(html, /application\/ld\+json/);
});

test("ships a heritage register whose Minecraft coordinates are inside the worlds", async () => {
  // The whole point of the page is that a block coordinate walks you to a
  // real monument. This is the check that fails if the projection, the world
  // bounds, or the register build ever drift apart.
  const { default: register } = await import("../public/heritage-register.json", {
    with: { type: "json" },
  });

  assert.ok(register.counts.walkable > 100, "expected 100+ walkable monuments");
  assert.equal(
    register.sites.filter((site) => site.block).length,
    register.counts.walkable,
  );

  for (const site of register.sites) {
    if (!site.block) continue;
    const world = register.worlds[site.world];
    assert.ok(world, `${site.id} names a world that is not in the payload`);
    assert.ok(
      site.block.x >= 0 && site.block.x <= world.blocks.maxX,
      `${site.id} x=${site.block.x} outside 0..${world.blocks.maxX}`,
    );
    assert.ok(
      site.block.z >= 0 && site.block.z <= world.blocks.maxZ,
      `${site.id} z=${site.block.z} outside 0..${world.blocks.maxZ}`,
    );
  }

  // A district-precision row must never carry a coordinate — that is the
  // difference between "we do not know" and a plausible-looking guess.
  for (const site of register.sites) {
    if (site.precision !== "district") continue;
    assert.equal(site.lat, undefined, `${site.id} is district-precision but pinned`);
    assert.equal(site.block, undefined, `${site.id} is district-precision but walkable`);
  }
});

test("serves the Bangkok-by-the-numbers about page", async () => {
  // The /about page is the dry frame for the city: 30+ stats with
  // source attribution on every line, then the Dr Non essay (the
  // qualitative side). Numbers first, photos+prose second.
  const response = await render("/about");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  // Numbers
  assert.match(html, /Bangkok by the numbers/);
  assert.match(html, /<div class="register"><header class="register-masthead">/);
  assert.match(html, /numbers-page/);
  assert.match(html, /numbers-stat-grid/);
  // 10.54M population, 39.9M visitors, 571 monuments, 432,077 buildings
  assert.match(html, /10\.54/);
  assert.match(html, /39\.9/);
  assert.match(html, /571/);
  assert.match(html, /432,077/);
  // The first read is intentionally short: four essential sections remain
  // open, while the 30-measure ledger and personal essay use native,
  // keyboard-accessible disclosure controls.
  assert.match(html, /<details class="numbers-disclosure numbers-ledger" id="full-ledger">/);
  assert.match(html, /Open 30 more measures/);
  assert.match(html, /<details class="numbers-disclosure numbers-essay-disclosure" id="essay">/);
  assert.match(html, /Read Dr Non(?:&#x27;|&apos;|')s Bangkok/);
  assert.doesNotMatch(html, /<details[^>]+(?:full-ledger|essay)[^>]+open/);
  // The 8 section eyebrows are present (the middot renders fine in HTML)
  for (const eyebrow of [
    "People",
    "Economy",
    "Tourism",
    "Sentiment",
    "Air",
    "Safety",
    "Heritage",
    "Food (?:&|&amp;) street economy",
  ]) {
    assert.match(html, new RegExp(eyebrow));
  }
  // Source attributions are visible on every stat
  assert.match(html, /NSO/);
  assert.match(html, /TAT/);
  assert.match(html, /PCD/);
  assert.match(html, /Numbeo/);
  // The Dr Non essay is the qualitative second half
  assert.match(html, /numbers-essay/);
  assert.match(html, /dr-non-siam-square\.jpg/);
  assert.match(html, /application\/ld\+json/);
});

test("renders a heritage quarter page with photo attribution", async () => {
  const response = await render("/areas/kudi-chin");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Kudi Chin/);
  assert.match(html, /Santa Cruz/);
  assert.match(html, /Wikimedia Commons/);
  assert.match(html, /CC BY/i);
  assert.match(html, /In the Fine Arts register/);
  assert.match(html, /Arrive without a car/);
  assert.match(html, /The nearest useful stops/);
  assert.match(html, /See every route in 3D/);
  assert.match(html, /Cross-river ferry|MRT Blue|Express Boat|Tourist Boat/);
});

test("renders a heritage walk page with numbered stops", async () => {
  const response = await render("/walks/six-faiths");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Six Faiths of Kudi Chin/);
  assert.match(html, /Wat Kalayanamit/);
  assert.match(html, /Bang Luang Mosque/);
  assert.match(html, /walk-stop-n/);
  assert.match(html, /OSRM foot profile/);
});

test("walk pages show real gazette and leg-distance numbers, not estimates", async () => {
  const response = await render("/walks/six-faiths");
  assert.equal(response.status, 200);
  const html = await response.text();
  // "By the numbers" block: gazetted/awaiting split, oldest gazette age
  assert.match(html, /By the numbers/);
  assert.match(html, /gazetted/);
  assert.match(html, /Oldest gazette entry/);
  assert.match(html, /years ago/);
  // Per-stop: at least one real OSRM leg distance rendered. React splits
  // adjacent JSX expressions with hydration comment markers, so match
  // loosely rather than assuming the numbers sit next to their words.
  assert.match(html, /walk-stop-numbers/);
  assert.match(html, /m from stop/);
  assert.match(html, /min walk/);
});

test("heritage-places.json carries real per-stop and per-walk numbers", async () => {
  const { default: places } = await import("../app/data/heritage-places.json", {
    with: { type: "json" },
  });
  for (const walk of places.walks) {
    assert.ok(walk.stats, `${walk.slug}: missing stats`);
    assert.ok(
      walk.stats.gazetted + walk.stats.awaitingConsideration === walk.stats.citedInRegister,
      `${walk.slug}: gazetted+awaiting must equal citedInRegister`,
    );
    // Every stop after the first on a routed walk carries a real OSRM leg —
    // never a straight-line guess standing in for one.
    if (walk.distanceM) {
      for (const stop of walk.stops.slice(1)) {
        assert.ok(
          typeof stop.distanceFromPrevM === "number" && stop.distanceFromPrevM > 0,
          `${walk.slug}/${stop.name}: missing real leg distance`,
        );
      }
    }
  }
});

test("404s an unknown quarter and an unknown walk", async () => {
  assert.equal((await render("/areas/atlantis")).status, 404);
  assert.equal((await render("/walks/atlantis")).status, 404);
});

test("heritage places data is internally consistent", async () => {
  const { default: places } = await import("../app/data/heritage-places.json", {
    with: { type: "json" },
  });
  const { default: photos } = await import("../public/heritage/photos.json", {
    with: { type: "json" },
  });
  const { default: geometry } = await import("../public/heritage-walk-geometry.json", {
    with: { type: "json" },
  });
  const { existsSync } = await import("node:fs");
  const { fileURLToPath } = await import("node:url");

  const walkSlugs = new Set(places.walks.map((w) => w.slug));
  const okLicence = /^(PD|Public domain|CC0|CC[ -]?BY)/i;

  for (const area of places.areas) {
    // every walk an area advertises must exist
    for (const w of area.walks) assert.ok(walkSlugs.has(w), `${area.slug} -> missing walk ${w}`);
    // every area photo must exist on disk with a free licence on record
    const photo = photos[area.photo];
    assert.ok(photo, `${area.slug}: no attribution entry for photo '${area.photo}'`);
    assert.match(photo.licence, okLicence, `${area.slug}: licence '${photo.licence}' not free`);
    const onDisk = fileURLToPath(new URL(`../public${photo.file}`, import.meta.url));
    assert.ok(existsSync(onDisk), `${area.slug}: photo file missing ${photo.file}`);
  }

  // no photo reused across slots
  const titles = Object.values(photos).map((p) => p.title);
  assert.equal(new Set(titles).size, titles.length, "a Commons photo is used twice");

  for (const walk of places.walks) {
    assert.ok(walk.stops.length >= 4, `${walk.slug}: fewer than 4 stops`);
    for (const stop of walk.stops) {
      assert.ok(
        typeof stop.lat === "number" && typeof stop.lon === "number",
        `${walk.slug}/${stop.name}: unresolved stop`,
      );
      // a hand-placed stop must say so and say why
      if (stop.locatedBy === "hand") {
        assert.ok(stop.approx && stop.approxWhy, `${walk.slug}/${stop.name}: silent hand placement`);
      }
    }
    // routed walks carry a line whose ends sit near the first and last stop
    const geom = geometry[walk.slug];
    if (walk.distanceM) {
      assert.ok(geom?.line?.length > 10, `${walk.slug}: distance without a line`);
      const [flon, flat] = geom.line[0];
      const near = (a, b) => Math.abs(a - b) < 0.005;
      assert.ok(
        near(flat, walk.stops[0].lat) && near(flon, walk.stops[0].lon),
        `${walk.slug}: route line does not start at stop 1`,
      );
    }
  }
});

test("renders the About page with all nine essay photos", async () => {
  const response = await render("/about");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /The city that never got the plaque/);
  assert.match(html, /Thammasat/);
  assert.match(html, /Penang.*Kyoto.*Vienna.*Graz.*Prague.*Warsaw.*Krakow.*Wigan/s);
  assert.match(html, /571 monuments/);
  for (const file of [
    "dr-non-siam-square.jpg", "dr-non-thammasat.jpg", "wat-arun-lasers.jpg",
    "temples-everywhere.jpg", "foodstalls-at-night.jpg", "safe-city-night.jpg",
    "shophouses-midnight.jpg", "alley-wat-arun-view.jpg", "bangkok-waterfront.jpg",
    "open-space-oldtown.jpg",
  ]) {
    assert.match(html, new RegExp(`/about/${file}`), `missing photo ${file}`);
  }
});

test("Thai translations cover every area and walk slug, with no stray keys", async () => {
  const { default: places } = await import("../app/data/heritage-places.json", {
    with: { type: "json" },
  });
  const { AREA_TH, WALK_TH, ABOUT_TH } = await import("../app/data/heritage-translations-th.ts");

  const areaSlugs = new Set(places.areas.map((a) => a.slug));
  const walkSlugs = new Set(places.walks.map((w) => w.slug));

  for (const slug of areaSlugs) {
    assert.ok(AREA_TH[slug], `AREA_TH missing translation for ${slug}`);
    assert.ok(AREA_TH[slug].prose.length >= 1, `AREA_TH[${slug}] has no prose`);
  }
  for (const key of Object.keys(AREA_TH)) {
    assert.ok(areaSlugs.has(key), `AREA_TH has a stray slug not in heritage-places.json: ${key}`);
  }

  for (const walk of places.walks) {
    const t = WALK_TH[walk.slug];
    assert.ok(t, `WALK_TH missing translation for ${walk.slug}`);
    for (const stop of walk.stops) {
      assert.ok(
        typeof t.stops[stop.name] === "string" && t.stops[stop.name].length > 0,
        `WALK_TH[${walk.slug}] missing stop translation for "${stop.name}"`,
      );
    }
  }
  for (const key of Object.keys(WALK_TH)) {
    assert.ok(walkSlugs.has(key), `WALK_TH has a stray slug not in heritage-places.json: ${key}`);
  }

  assert.equal(ABOUT_TH.paragraphs.length, 9, "About essay Thai translation must have exactly 9 paragraphs");
  for (const key of ["portrait", "thammasat", "watarun1", "temples", "foodstalls", "safecity", "shophouses", "alley", "waterfront", "openspace"]) {
    assert.ok(ABOUT_TH.captions[key], `ABOUT_TH.captions missing "${key}"`);
  }
});

test("EN and TH dictionaries have exactly matching key sets", async () => {
  const { DICTIONARY } = await import("../app/i18n/dictionary.ts");
  const enKeys = Object.keys(DICTIONARY.en).sort();
  const thKeys = Object.keys(DICTIONARY.th).sort();
  assert.deepEqual(thKeys, enKeys, "dictionary.ts: en/th key sets diverged");
});

// ---------------------------------------------------------------------------
// data.go.th POI layers — 5 GeoJSON files under site/public/pois/
// Every feature is asserted to be inside the BKK bbox. The 5 files are
// the only source of truth for the 5 atlas layer toggles; if any of them
// shrink below 1 feature or ships an out-of-bbox pin, the BKK-bbox test
// catches it here rather than as a broken-pin ghost on the live map.
// ---------------------------------------------------------------------------

const BKK_BBOX = { lngMin: 100.2, lngMax: 101.0, latMin: 13.4, latMax: 14.2 };
const POI_FILES = [
  "temples",
  "royal-temples",
  "national-museums",
  "national-libraries",
  "national-archives",
  "oldtown",
];

test("the 6 POI GeoJSON files exist and parse (5 data.go.th + 1 BKKx rowhouse atlas)", async () => {
  const { readFileSync } = await import("node:fs");
  const { fileURLToPath } = await import("node:url");
  for (const kind of POI_FILES) {
    const path = fileURLToPath(new URL(`../public/pois/${kind}.geojson`, import.meta.url));
    const data = JSON.parse(readFileSync(path, "utf8"));
    assert.equal(data.type, "FeatureCollection", `${kind}.geojson: not a FeatureCollection`);
    assert.ok(data.features.length > 0, `${kind}.geojson: empty FeatureCollection`);
    assert.ok(data.source_url?.startsWith("http"), `${kind}.geojson: missing source_url`);
    assert.equal(data.bbox.length, 4, `${kind}.geojson: bbox must be 4-tuple`);
  }
});

test("every data.go.th POI pin is inside the BKK bbox", async () => {
  const { readFileSync } = await import("node:fs");
  const { fileURLToPath } = await import("node:url");
  for (const kind of POI_FILES) {
    const path = fileURLToPath(new URL(`../public/pois/${kind}.geojson`, import.meta.url));
    const data = JSON.parse(readFileSync(path, "utf8"));
    for (const f of data.features) {
      const [lng, lat] = f.geometry.coordinates;
      assert.ok(
        lng >= BKK_BBOX.lngMin && lng <= BKK_BBOX.lngMax,
        `${kind}/${f.properties.id}: lng ${lng} outside ${BKK_BBOX.lngMin}–${BKK_BBOX.lngMax}`,
      );
      assert.ok(
        lat >= BKK_BBOX.latMin && lat <= BKK_BBOX.latMax,
        `${kind}/${f.properties.id}: lat ${lat} outside ${BKK_BBOX.latMin}–${BKK_BBOX.latMax}`,
      );
      assert.ok(typeof f.properties.name_th === "string" && f.properties.name_th.length > 0,
        `${kind}/${f.properties.id}: missing Thai name`);
    }
  }
});

test("the 6 POI files are valid GeoJSON, parseable, and have non-zero features", async () => {
  // The test worker stubs out static assets, so we read the files directly
  // from disk. The real production worker (wrangler deploy) serves these as
  // immutable static assets under /pois/, which is verified by the
  // `bkkx-ship-verified` curl probe in scripts/verify-live.sh.
  const { readFileSync, statSync } = await import("node:fs");
  const { fileURLToPath } = await import("node:url");
  for (const kind of POI_FILES) {
    const path = fileURLToPath(new URL(`../public/pois/${kind}.geojson`, import.meta.url));
    const bytes = statSync(path).size;
    assert.ok(bytes > 200, `${kind}.geojson unexpectedly small (${bytes} bytes)`);
    const text = readFileSync(path, "utf8");
    assert.match(text, /"type":\s*"FeatureCollection"/, `${kind}.geojson did not look like a FeatureCollection`);
  }
});

test("ships the Old Town architectural-detail tier with explicit provenance", async () => {
  const { readFileSync } = await import("node:fs");
  const { fileURLToPath } = await import("node:url");
  const detailPath = fileURLToPath(new URL("../public/data/bkk-heritage-detail.geojson", import.meta.url));
  const landmarksPath = fileURLToPath(new URL("../public/data/bkk-landmarks.geojson", import.meta.url));
  const detail = JSON.parse(readFileSync(detailPath, "utf8"));
  const landmarks = JSON.parse(readFileSync(landmarksPath, "utf8"));

  assert.equal(detail.type, "FeatureCollection");
  assert.equal(detail.featureCount, 9_275);
  assert.equal(detail.features.length, detail.featureCount);
  assert.match(detail.description, /full OSM footprints/i);
  assert.match(detail.description, /no roof meshes/i);
  assert.equal(landmarks.featureCount, 73);
  assert.equal(landmarks.features.length, landmarks.featureCount);
  assert.ok(landmarks.features.every((feature) => feature.properties.source),
    "every landmark part must describe its height source");
  assert.ok(landmarks.features.every((feature) => Number(feature.properties.height) > 0),
    "every landmark part must have a positive massing height");
});

test("builds Wat Arun, Wat Phra Kaew and Wat Pho as sourced, evidence-labelled hero models", async () => {
  const { readFileSync } = await import("node:fs");
  const { fileURLToPath } = await import("node:url");
  const heroPath = fileURLToPath(new URL("../public/data/bkk-hero-monuments.geojson", import.meta.url));
  const sourcePath = fileURLToPath(new URL("../public/data/sources/wat-arun-osm-way-snapshot.json", import.meta.url));
  const hero = JSON.parse(readFileSync(heroPath, "utf8"));
  const source = JSON.parse(readFileSync(sourcePath, "utf8"));

  assert.equal(source.elements.length, 5, "Wat Arun source snapshot must carry one central and four satellite footprints");
  assert.match(source.attribution, /OpenStreetMap contributors/);
  assert.equal(source.retrieved_at, "2026-08-17");
  assert.equal(hero.featureCount, 88);
  assert.equal(hero.features.length, hero.featureCount);
  assert.deepEqual(hero.complexes, {
    "wat-arun-prang-group": 23,
    "wat-phra-kaew-hero-structures": 20,
    "wat-pho-four-great-chedis": 24,
    "loha-prasat": 4,
    "dusit-maha-prasat": 5,
    "aphonphimok-prasat": 4,
    "siwalai-maha-prasat": 4,
    "golden-mount-chedi": 4,
  });
  assert.match(hero.modelStatus, /not a measured conservation model/i);
  assert.match(hero.sourceConflict, /Fine Arts: 82 m/);
  assert.match(hero.sourceConflict, /BMA Bangkok Yai: 67 m/);
  assert.equal(Math.max(...hero.features.map((feature) => feature.properties.height)), 82);
  assert.equal(hero.features.filter((feature) => feature.properties.kind === "hero_prang").length, 7);
  assert.equal(hero.features.filter((feature) => feature.properties.kind === "satellite_prang").length, 16);
  assert.equal(hero.features.filter((feature) => feature.properties.model_status === "official-plan matched schematic").length, 33);
  assert.equal(hero.features.filter((feature) => feature.properties.kind === "hero_wat_pho_chedi").length, 24);
  assert.equal(new Set(hero.features.filter((feature) => feature.properties.kind === "hero_wat_pho_chedi").map((feature) => feature.properties.hero_id)).size, 4);
  assert.ok(hero.features.some((feature) => feature.properties.id === "grand-palace-phra-mondop-roof-7"),
    "Phra Mondop must carry the Fine Arts-documented seventh roof tier");
  assert.ok(hero.features.some((feature) => feature.properties.id === "loha-prasat-spire"));
  assert.ok(hero.features.some((feature) => feature.properties.id === "dusit-maha-prasat-finial"));
  assert.ok(hero.features.some((feature) => feature.properties.id === "golden-mount-chedi-spire"));
  assert.equal(
    Math.min(...hero.features.filter((feature) => feature.properties.hero_id === "golden-mount-chedi").map((feature) => feature.properties.base_height)),
    45,
    "Golden Mount chedi must sit on the 45 m hill, not start at grade",
  );
  for (const feature of hero.features) {
    assert.equal(feature.properties.not_measured_survey, true);
    assert.ok(feature.properties.source_url?.startsWith("https://"));
    assert.ok(feature.properties.base_height < feature.properties.height, `${feature.properties.id}: collapsed tier`);
    const ring = feature.geometry.coordinates[0];
    assert.deepEqual(ring[0], ring.at(-1), `${feature.properties.id}: footprint is not closed`);
  }
});

test("the 3D atlas shell renders the 5 POI layer toggles", async () => {
  const response = await render("/atlas/historic-core");
  const html = await response.text();
  // 5 layer chips — labels are short Thai/English and must show up in the markup
  for (const label of ["Royal Temples", "National Museums", "National Archives", "National Libraries"]) {
    assert.match(html, new RegExp(label), `chip missing in markup: ${label}`);
  }
  // Caption references the open-data registries
  assert.match(html, /data\.go\.th/);
  // 460 temples chip is opt-in (off by default) but the button still renders
  assert.match(html, /Temples/);
  assert.match(html, /Solid lines: high-confidence documented axes/);
  assert.match(html, /Satellite aerosol/);
  assert.match(html, /NASA aerosol is a dated regional optical-depth composite/);
  assert.match(html, /Old Town 3D/);
  assert.match(html, /9,275/);
  assert.match(html, /full-resolution OSM footprints/);
  assert.match(html, /evidence-labelled schematic, not measured conservation documentation/);
  assert.match(html, /88(?:<!-- -->)? hero parts across Wat Arun, Wat Phra Kaew, Wat Pho, Loha Prasat, the palace prasats and the Golden Mount/);
  assert.match(html, /Evidence-labelled hero model/);
});

test("why shophouses are good for cities is a bilingual section with credited diagrams", async () => {
  const { CAROUSEL, PRINCIPLES, SOURCES, STOREYS } = await import("../app/data/shophouse-why.ts");
  assert.equal(CAROUSEL.author, "Abhinav Bhardwaj");
  assert.equal(CAROUSEL.handle, "@abhinavbwj");
  assert.equal(CAROUSEL.postUrl, "https://www.instagram.com/p/DdydSbEkqR-/");
  assert.equal(PRINCIPLES.length, 9);
  assert.equal(STOREYS.missing + STOREYS.known, 2433);
  assert.ok(SOURCES.some((source) => source.id === "jacobs"));
  assert.ok(SOURCES.some((source) => source.id === "glaeser"));
  assert.ok(SOURCES.some((source) => source.id === "salerno"));

  const response = await render("/shophouses/why");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Why shophouses are good for cities/);
  assert.match(html, /ทำไมตึกแถวจึงดีต่อเมือง/);
  assert.match(html, /Diagram: Abhinav Bhardwaj @abhinavbwj/);
  assert.match(html, /instagram\.com\/p\/DdydSbEkqR-/);
  assert.match(html, /slide-7\.png/);
  assert.match(html, /slide-12\.png/);
  assert.match(html, /5\.1/);
  assert.match(html, /19\.6/);
  assert.match(html, /2,433/);
  assert.match(html, /1,664/);
  assert.match(html, /Close encounters with buildings/);
  assert.match(html, /Kaefer/);
  assert.match(html, /not a controlled study/);
  assert.match(html, /reproduced with credit for educational commentary/);
  assert.match(html, /lang="th"/);
  assert.match(html, /href="#grew-up"/);
  assert.match(html, /Where I grew up/);
  assert.match(html, /บ้านที่ผมโตมา/);
  assert.match(html, /The Death and Life of Great American Cities/);
  assert.match(html, /Triumph of the City/);
  assert.match(html, /Joseph P\. Salerno/);
  assert.match(html, /as far as I could tell from the building code/i);
  assert.match(html, /href="\/shophouses\/typology"/);
  assert.doesNotMatch(html, /typo-shell/);

  const essay = await (await render("/shophouses")).text();
  assert.match(essay, /href="\/shophouses\/why"/);
  const typology = await (await render("/shophouses/typology")).text();
  assert.match(typology, /href="\/shophouses\/why"/);
  assert.match(typology, /class="typo-shell"/);
});

test("the why page credits Bhardwaj’s four street measures without his temperatures or his art", async () => {
  const { NUMBERS_POST, SOURCES, STREET_METRICS, STREET_METRICS_LEDE, STREET_METRICS_NOTE } = await import(
    "../app/data/shophouse-why.ts"
  );
  assert.equal(NUMBERS_POST.postUrl, "https://www.instagram.com/p/De7LxGmCMHa/");
  assert.equal(NUMBERS_POST.handle, "@abhinavbwj");
  assert.equal(STREET_METRICS.length, 4);
  assert.deepEqual(
    STREET_METRICS.map((metric) => metric.id),
    ["enclosure", "sky", "shade", "junctions"],
  );
  for (const metric of STREET_METRICS) {
    assert.match(metric.en, /Bhardwaj’s model/);
    assert.match(metric.en, /not a Bangkok field measurement/);
    assert.match(metric.th, /แบบจำลองของ Bhardwaj/);
    assert.match(metric.th, /ไม่ใช่การวัดภาคสนามในกรุงเทพฯ/);
    assert.doesNotMatch(`${metric.en} ${metric.th}`, /°C|5\.9|cooler/i);
  }
  assert.match(STREET_METRICS_LEDE[0].en, /Bhardwaj’s model/);
  assert.match(STREET_METRICS_LEDE[0].en, /not a Bangkok field measurement/);
  assert.match(STREET_METRICS_LEDE[1].en, /OpenStreetMap/);
  assert.match(STREET_METRICS_LEDE[1].en, /building heights/);
  assert.match(
    STREET_METRICS.find((metric) => metric.id === "enclosure").en,
    /does not set 2\.3× as a Bangkok design target/,
  );
  assert.match(STREET_METRICS.find((metric) => metric.id === "shade").en, /first day/);
  assert.match(STREET_METRICS.find((metric) => metric.id === "shade").en, /buildings themselves/);
  assert.match(STREET_METRICS.find((metric) => metric.id === "junctions").en, /Ewing and Cervero 2010/);
  assert.match(STREET_METRICS.find((metric) => metric.id === "junctions").en, /Gehl, Kaefer and Reigstad 2006/);
  assert.match(STREET_METRICS_NOTE.en, /No temperature from the post/);
  const numbersSource = SOURCES.find((source) => source.id === "bhardwaj-2026-numbers");
  assert.ok(numbersSource);
  assert.equal(numbersSource.url, NUMBERS_POST.postUrl);
  assert.doesNotMatch(numbersSource.usedFor, /°C|5\.9/);

  const response = await render("/shophouses/why");
  assert.equal(response.status, 200);
  const html = await response.text();
  const section = html.slice(html.indexOf('id="four-measures"'), html.indexOf('id="sources"'));
  assert.ok(section.length > 500, "four-measures section missing");
  assert.match(section, /Four measures this file has not taken/);
  assert.match(section, /สี่มาตรวัดที่ไฟล์นี้ยังไม่ได้วัด/);
  assert.match(section, /การโอบล้อม/);
  assert.match(section, /ท้องฟ้าที่เปิด/);
  assert.match(section, /ชั่วโมงร่ม/);
  assert.match(section, /ความหนาแน่นทางแยก/);
  assert.match(section, /href="https:\/\/www\.instagram\.com\/p\/De7LxGmCMHa\/"/);
  assert.match(section, /@abhinavbwj/);
  assert.match(section, /No drawing from this post is hosted here/);
  assert.match(section, /ไม่ได้โฮสต์ไว้ที่นี่/);
  assert.match(section, /not a Bangkok field measurement/);
  assert.match(section, /does not set 2\.3× as a Bangkok design target/);
  assert.match(section, /1\.4×/);
  assert.match(section, /36%/);
  assert.match(section, /67%/);
  assert.match(section, /11\.0/);
  assert.match(section, /9\.2/);
  assert.match(section, /384/);
  assert.match(section, /189/);
  assert.match(section, /first day/);
  assert.match(section, /Goethert/);
  assert.match(section, /Wall height divided by street width/);
  assert.match(section, /share of sky seen from the street/);
  assert.doesNotMatch(section, /<img\b/);
  assert.doesNotMatch(section, /°C/);
  assert.doesNotMatch(section, /5\.9/);
  assert.doesNotMatch(section, /cooler/i);
  assert.doesNotMatch(html, /instagram-media/);
  assert.doesNotMatch(html, /src="[^"]*De7LxGmCMHa/);
  assert.doesNotMatch(html, /°C/);
  assert.doesNotMatch(html, /5\.9/);
  assert.match(html, /www\.instagram\.com\/p\/De7LxGmCMHa\//);
});

test("the shophouse essay is a short front door plus five parts that lose no section or note", async () => {
  const response = await render("/shophouses");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /The ten-minute version/);
  assert.match(html, /run out of excuses for not counting them/);
  assert.match(html, /documented clusters/);
  assert.match(html, /candidate footprints/);
  assert.match(html, /Open Bangkok(?:&#x27;|')s rowhouse register/);
  const { ESSAY } = await import("../app/data/shophouse-essay.ts");
  const pages = [];
  for (let n = 1; n <= 5; n++) {
    assert.match(html, new RegExp(`href="/shophouses/read/${n}"`));
    const r = await render(`/shophouses/read/${n}`);
    assert.equal(r.status, 200);
    const t = await r.text();
    assert.match(t, /aria-label="Parts"/);
    pages.push(t);
  }
  const all = pages.join("\n");
  const esc = (x) => x.replace(/&/g, "&amp;").replace(/'/g, "&#x27;").replace(/"/g, "&quot;");
  for (const b of ESSAY) {
    if (b.kind === "h2") assert.ok(all.includes(esc(b.text)), `heading "${b.text}" is in a part`);
  }
  const cited = new Set([...JSON.stringify(ESSAY).matchAll(/\[\[(\d+)\]\]/g)].map((m) => m[1]));
  for (const n of cited) assert.ok(all.includes(`id=\"note-${n}\"`) || all.includes(`id="note-${n}"`), `note ${n} is printed in a part`);
});

test("every primary public route renders successfully", async () => {
  for (const route of [
    "/", "/about", "/heritage", "/rowhouses", "/case-for-bangkok", "/worlds",
    "/atlas/historic-core", "/areas/kudi-chin", "/walks/six-faiths",
    "/shophouses", "/shophouses/read/1", "/shophouses/read/5", "/shophouses/why", "/shophouses/typology", "/shophouses/bible", "/shophouses/global",
    "/shophouses/print", "/shophouses/research",
  ]) {
    const response = await render(route);
    assert.equal(response.status, 200, `${route} is not shippable`);
    assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i, `${route} is not HTML`);
  }
});

test("serves the global shophouse research page with map, origins, and verdicts", async () => {
  const response = await render("/shophouses/global");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);
  const html = await response.text();

  // Lede
  assert.match(html, /The shophouse outside Bangkok/);
  // Subtitle counts are derived from the data now (8 UNESCO among 19)
  assert.match(html, /UNESCO World Heritage towns among the(?:\s|<!-- -->)*\d+/);
  // Page map renders the schematic SVG
  assert.match(html, /sh-globalmap/);
  // Origin ports — all five
  for (const port of ["Quanzhou", "Xiamen", "Guangzhou", "Chaozhou", "Fuzhou"]) {
    assert.match(html, new RegExp(port), `origin port missing: ${port}`);
  }
  // UNESCO towns (4) all rendered
  for (const town of ["Melaka", "George Town", "Hoi An", "Vigan"]) {
    assert.match(html, new RegExp(town), `UNESCO town missing: ${town}`);
  }
  // Migration routes — at least 3 of the 9 vector names
  for (const vec of ["Hokkien", "Cantonese", "Teochew"]) {
    assert.match(html, new RegExp(vec), `migration community missing: ${vec}`);
  }
  // Verdict tags appear
  assert.match(html, /overtouristed/);
  assert.match(html, /gentrified/);
  // All sources are HTTPS
  const hrefs = [...html.matchAll(/href="(https:\/\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(hrefs.length > 5, `expected multiple HTTPS sources, got ${hrefs.length}`);
  for (const h of hrefs) {
    assert.ok(h.startsWith("https://"), `non-HTTPS source: ${h}`);
  }
  // Application/ld+json
  assert.match(html, /application\/ld\+json/);
  // Photos link out, not host
  assert.match(html, /upload\.wikimedia\.org/);
});

test("every global shophouse town has a real source URL and a verdict", async () => {
  const { TOWNS, MIGRATION_ROUTES } = await import("../app/data/shophouse-global.ts");
  assert.ok(TOWNS.length >= 14, `expected at least 14 towns, got ${TOWNS.length}`);
  for (const t of TOWNS) {
    assert.ok(t.name.length > 1, `${t.id}: missing name`);
    assert.ok(t.countryCode.length === 2, `${t.id}: countryCode must be ISO-2`);
    assert.ok(t.lat >= -8 && t.lat <= 42 && t.lon >= 78 && t.lon <= 125, `${t.id}: outside the map bbox (${t.lat},${t.lon})`);
    assert.ok(
      ["UNESCO", "national", "regional", "precinct", "none"].includes(t.protection),
      `${t.id}: invalid protection`,
    );
    assert.ok(
      [
        "five-foot way", "tubular Chinese", "qilou", "bahay na bato",
        "shikumen", "lianpai", "store-residence", "riverside shop",
        "ruko", "colonial townhouse",
      ].includes(t.kind),
      `${t.id}: invalid kind`,
    );
    assert.ok(
      [
        "family-firm surviving", "gentrified", "overtouristed",
        "transformed", "frozen", "abandoned", "research-stage",
      ].includes(t.impact.verdict),
      `${t.id}: invalid impact verdict`,
    );
    assert.ok(t.impact.body.length > 50, `${t.id}: impact body is too thin`);
    assert.ok(t.sources.length >= 1, `${t.id}: no sources`);
    for (const s of t.sources) {
      assert.ok(s.url.startsWith("https://"), `${t.id}: non-HTTPS source ${s.url}`);
    }
  }
  // Migration routes are consistent (from + to must exist)
  for (const r of MIGRATION_ROUTES) {
    const to = TOWNS.find((t) => t.id === r.to);
    assert.ok(to, `migration route ${r.id} points at unknown town: ${r.to}`);
    assert.ok(r.source.url.startsWith("https://"), `route ${r.id}: non-HTTPS source`);
  }
});

test("the essay masthead has a Global nav link", async () => {
  const response = await render("/shophouses");
  const html = await response.text();
  assert.match(html, /href="\/shophouses\/global"/, "essay masthead missing Global link");
  assert.match(html, /href="\/shophouses\/why"/, "essay masthead missing Why link");
  assert.match(html, /href="\/shophouses\/typology"/, "essay masthead missing Typology link");
});

test("the shophouse typology library credits its sources and does not copy the drawings", async () => {
  const response = await render("/shophouses/typology");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /The type Non grew up in/);
  assert.match(html, /Lat Phrao Road/);
  assert.match(html, /ถนนลาดพร้าว/);
  assert.match(html, /keep its core identity/);
  assert.match(html, /https:\/\/www\.penguinrandomhouse\.com\/books\/303439\/triumph-of-the-city-by-edward-glaeser\//);
  assert.match(html, /https:\/\/web\.archive\.org\/web\/20231226060819\/http:\/\/sigus\.mit\.edu\/about\.php/);
  assert.match(html, /id="typology-map"/);
  assert.match(html, /https:\/\/urbancreature\.co\/shophouse-supply\//);
  assert.match(html, /https:\/\/www\.instagram\.com\/p\/DeG4utWGjvO\//);
  assert.match(html, /https:\/\/www\.instagram\.com\/p\/DeaILEpk_xF\//);
  assert.match(html, /https:\/\/www\.instagram\.com\/p\/DeUKkA8kvDF\//);
  assert.match(html, /https:\/\/www\.instagram\.com\/p\/Dedgqo9jFOM\//);
  assert.match(html, /@avanidoesart/);
  assert.match(html, /@urbanistcomix/);
  assert.match(html, /img_index=4/);
  assert.match(html, /https:\/\/www\.instagram\.com\/shophouse\.supply\//);
  assert.match(html, /blockquote/);
  assert.match(html, /instagram-media/);
  assert.match(html, /Pheangporn Khanti/);
  assert.match(html, /Abhinav Bhardwaj/);
  assert.match(html, /img_index=3/);
  assert.match(html, /https:\/\/www\.instagram\.com\/p\/DeNAO6ZEvAV\//);
  assert.match(html, /img_index=14/);
  assert.match(html, /Social capital/);
  assert.match(html, /usage is her own/);
  assert.match(html, /typo-funfact/);
  assert.match(html, /Fun fact/);
  assert.match(html, /typo-social-pair/);
  assert.match(html, /Hanifan/);
  assert.match(html, /unrelated/);
  assert.doesNotMatch(html, /typo-social-note/);
  assert.doesNotMatch(html, /first known use/);
  assert.doesNotMatch(html, /did not invent/);
  assert.doesNotMatch(html, /<script[^>]+instagram\.com\/embed\.js/);
  assert.doesNotMatch(html, /urbancreature\.co\/wp-content/);
  assert.match(html, /typo-top/);
  assert.match(html, /typo-bottom/);
});

test("the Shophouse Health Index renders the ranking, comparison, and the Singapore caution", async () => {
  const response = await render("/shophouses/global");
  assert.equal(response.status, 200);
  const html = await response.text();

  // Ranking table
  assert.match(html, /The Shophouse Health Index/);
  assert.match(html, /sh-rank-table/);
  // All 18 towns (14 from before + Ipoh + Kuching + KL + Bangkok) are scored
  for (const name of [
    "Melaka", "George Town", "Vigan", "Hoi An",
    "Phuket", "Pingyao", "Lijiang", "Singapore",
    "Phnom Penh", "Jakarta", "Galle", "Luang Prabang",
    "Zhouzhuang", "Ipoh", "Kuching", "Kuala Lumpur",
    "Bangkok — Sukhumvit 71",
  ]) {
    assert.match(html, new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), `town missing from index: ${name}`);
  }
  // Singapore's caution is stated without asserting a rank the table
  // could contradict — the rank sentence above the board is derived.
  assert.match(html, /bottom tier/i);
  // Bangkok baseline tagged
  assert.match(html, /Bangkok baseline/);
  // Comparison board pre-pinned with Singapore + Bangkok
  assert.match(html, /Side by side/);
  // Pin / Unpin controls
  assert.match(html, /Unpin/);
});

test("every town in the index has the five 1-5 metric scores plus a verdict", async () => {
  const { TOWNS, RANKED_TOWNS, BANGKOK_BASELINE_ID, SINGAPORE_ID, compositeScore } = await import(
    "../app/data/shophouse-global.ts"
  );
  assert.equal(TOWNS.length, RANKED_TOWNS.length, "RANKED_TOWNS must mirror TOWNS");
  // Sorted descending by composite
  for (let i = 1; i < RANKED_TOWNS.length; i++) {
    const prev = compositeScore(RANKED_TOWNS[i - 1].score);
    const curr = compositeScore(RANKED_TOWNS[i].score);
    assert.ok(prev >= curr, `ranked order broken at index ${i}: ${prev} -> ${curr}`);
  }
  // Singapore is below the Bangkok baseline on the index (by the user's brief)
  const baseline = TOWNS.find((t) => t.id === BANGKOK_BASELINE_ID);
  const sg = TOWNS.find((t) => t.id === SINGAPORE_ID);
  assert.ok(baseline && sg, "both baseline and Singapore entries must exist");
  const baselineComposite = compositeScore(baseline.score);
  const sgComposite = compositeScore(sg.score);
  assert.ok(sgComposite < baselineComposite, `Singapore (${sgComposite}) should be below Bangkok baseline (${baselineComposite})`);
  for (const t of TOWNS) {
    for (const m of ["authenticity", "continuity", "vitality", "restraint", "wisdom"]) {
      const v = t.score[m];
      assert.ok(Number.isInteger(v) && v >= 1 && v <= 5, `${t.id}.${m} = ${v} (must be 1..5 integer)`);
    }
    assert.ok(
      ["ideal", "thriving", "stable", "vulnerable", "lost"].includes(t.score.verdict),
      `${t.id}: invalid score verdict`,
    );
    assert.ok(t.score.editorial.length > 20, `${t.id}: editorial too thin`);
  }
});

test("Bangkok reference photos are real Wikimedia URLs and the page lists them", async () => {
  const response = await render("/shophouses/global");
  const html = await response.text();
  // 6 Bangkok photos from the search
  const bkkPhotos = [
    "Old_shophouses_in_the_Yaowarat_Road_area_01",
    "Old_shophouses_in_the_Yaowarat_Road_area_02",
    "TMB_Thanachart_Chinatown",
    "The_Chinatown_Rama_07.23",
    "%E6%9B%BC%E8%B0%B7%E5%94%90%E4%BA%BA%E8%A1%9720190824_03",
    "Bangkok_architecture%2C_Banglamphu",
  ];
  for (const name of bkkPhotos) {
    assert.match(html, new RegExp(name), `Bangkok photo missing: ${name}`);
  }
  // Each Bangkok photo links to its Commons source page
  assert.match(html, /commons\.wikimedia\.org\/wiki\/File:/);
  // Each photo has a credit line
  assert.match(html, /Supanut Arunoprayote/);
  assert.match(html, /MOS ss/);
});

test("each UNESCO town carries the WHC metadata block and OUV summary", async () => {
  const response = await render("/shophouses/global");
  const html = await response.text();

  // 8 UNESCO pills + 8 criteria blocks
  const unescoPills = (html.match(/sh-unesco-pill/g) ?? []).length;
  const criteriaBlocks = (html.match(/sh-unesco-criteria/g) ?? []).length;
  assert.ok(unescoPills >= 8, `expected at least 8 UNESCO pills, got ${unescoPills}`);
  assert.ok(criteriaBlocks >= 8, `expected at least 8 criteria blocks, got ${criteriaBlocks}`);

  // OUV quote is the lead-in for each
  const ouvCount = (html.match(/Outstanding Universal Value/g) ?? []).length;
  assert.ok(ouvCount >= 8, `expected at least 8 OUV quotes, got ${ouvCount}`);

  // The 7 WHC map links
  for (const id of [1223, 948, 502, 812, 811, 451, 479]) {
    assert.match(html, new RegExp(`whc\\.unesco\\.org/en/list/${id}/maps`), `map link missing for WHC ${id}`);
  }

  // Specific criteria show up (entity-encoded &amp; is fine)
  assert.match(html, /Criteria .*ii, iii, iv/);
  assert.match(html, /Criteria .*ii, v/);
  assert.match(html, /Criteria .*iv/);

  // Each UNESCO town gets a "official boundary map" link
  const mapLinks = (html.match(/official boundary map/g) ?? []).length;
  assert.ok(mapLinks >= 8, `expected 8 official map links, got ${mapLinks}`);
});

test("the key academic references list is rendered with all 8 canonical works", async () => {
  const { KEY_REFERENCES } = await import("../app/data/shophouse-global.ts");
  const response = await render("/shophouses/global");
  const html = await response.text();
  assert.match(html, /Key references/);
  // The labels contain "&" which gets HTML-encoded to &amp; — match either form
  for (const [key, ref] of Object.entries(KEY_REFERENCES)) {
    // Replace & with a non-capturing group that matches both forms, then
    // escape the rest for use as a regex.
    const safe = ref.label
      .replace(/&/g, "§AMP§")
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replace(/§AMP§/g, "(?:&amp;|&)");
    assert.match(html, new RegExp(safe), `key reference missing: ${key}`);
  }
  assert.equal(Object.keys(KEY_REFERENCES).length, 8, "expected 8 key references");
});

test("the Health Index bottom-of-table sentence is derived, not asserted", async () => {
  const { RANKED_TOWNS, TOWNS, SINGAPORE_ID, compositeScore } = await import(
    "../app/data/shophouse-global.ts"
  );
  const response = await render("/shophouses/global");
  const html = await response.text();

  const sg = TOWNS.find((t) => t.id === SINGAPORE_ID);
  const sgComposite = compositeScore(sg.score);
  const below = RANKED_TOWNS.filter((t) => compositeScore(t.score) < sgComposite);

  // The sentence must name every town actually ranked below Singapore …
  for (const t of below) {
    const short = t.name.replace(/\s*\(.*\)$/, "");
    assert.match(
      html,
      new RegExp(`above only [^<]*${short}`),
      `the Singapore sentence must name ${short}, which ranks below it`,
    );
  }
  // … and may claim "the floor of the index" only when Singapore truly is it.
  // An earlier revision asserted the floor while the table showed Shanghai lower.
  if (below.length > 0) {
    // Not just the lede sentence: the claim once survived in the pinned
    // comparison card and the how-to-read note after being killed above.
    assert.doesNotMatch(html, /the floor of the index/);
    assert.doesNotMatch(html, /the floor on purpose/);
  }
});

test("a serial UNESCO listing says its area is the whole listing's total", async () => {
  const { TOWNS } = await import("../app/data/shophouse-global.ts");
  const response = await render("/shophouses/global");
  const html = await response.text();

  // Towns sharing one WHC id are components of a serial listing (Melaka &
  // George Town, WHC 1223). The WHC publishes one property total for the
  // pair, so each component's card must say the figures are shared.
  const byId = new Map();
  for (const t of TOWNS) {
    if (t.unesco) byId.set(t.unesco.whcId, (byId.get(t.unesco.whcId) ?? 0) + 1);
  }
  let serialComponents = 0;
  for (const t of TOWNS) {
    if (t.unesco && byId.get(t.unesco.whcId) > 1) {
      serialComponents += 1;
      assert.ok(
        t.unesco.serialWith,
        `${t.id} shares WHC ${t.unesco.whcId} but declares no serialWith`,
      );
    }
  }
  // Rendered strings appear in the DOM and again in the RSC flight payload,
  // so count >= (the pill test above uses the same convention).
  const labels = (html.match(/serial listing total, shared with/g) ?? []).length;
  assert.ok(
    labels >= serialComponents,
    `expected at least ${serialComponents} serial-listing labels rendered, got ${labels}`,
  );
});

test("every count in the global page prose is derived from the data", async () => {
  const { TOWNS } = await import("../app/data/shophouse-global.ts");
  const response = await render("/shophouses/global");
  const html = await response.text();
  // The hand-written counts of an earlier revision must not return
  assert.doesNotMatch(html, /Fourteen towns/);
  assert.doesNotMatch(html, /Four UNESCO World Heritage towns/);
  assert.match(html, new RegExp(`${TOWNS.length}(?:<!-- -->)? towns, each with a photo`));
});

test("the score verdict follows its stated rules: lost ⇔ continuity 1", async () => {
  const { TOWNS } = await import("../app/data/shophouse-global.ts");
  for (const t of TOWNS) {
    if (t.score.continuity === 1) {
      assert.equal(t.score.verdict, "lost", `${t.id}: continuity 1 must read lost`);
    }
    if (t.score.verdict === "lost") {
      assert.equal(t.score.continuity, 1, `${t.id}: lost requires continuity 1`);
    }
  }
});

test("the pressure atlas has an address of its own at /shophouses/atlas", async () => {
  const { PRESSURE_TOTAL, PRESSURE_DISTRICTS, QUADRANTS } = await import(
    "../app/data/shophouse-pressure.ts"
  );
  const response = await render("/shophouses/atlas");
  assert.equal(response.status, 200);
  const html = await response.text();

  // The headline count and every quadrant, with their computed counts
  assert.match(html, new RegExp(PRESSURE_TOTAL.toLocaleString("en-US")));
  for (const q of QUADRANTS) {
    assert.match(html, new RegExp(q.count.toLocaleString("en-US")), `quadrant count ${q.id}`);
  }

  // The full district table — the one thing the essay's embed leaves out —
  // with every district named and the totals row summing to the whole set
  for (const d of PRESSURE_DISTRICTS) {
    assert.match(html, new RegExp(d.district), `district row ${d.district}`);
  }
  const sum = PRESSURE_DISTRICTS.reduce((n, d) => n + d.count, 0);
  assert.equal(sum, PRESSURE_TOTAL, "district counts must sum to the total");

  // Caveats are printed, not paraphrased away
  assert.match(html, /Morphology is not proof/);
  // Data downloads are offered from this domain
  assert.match(html, /\/data\/shophouse-pressure\.geojson/);
  assert.match(html, /\/data\/bkk-land-price\.geojson/);
});

test("the essay names the atlas's own address", async () => {
  const response = await render("/shophouses");
  const html = await response.text();
  assert.match(html, /\/shophouses\/atlas/);
});

test("/shophouses/manuscript forwards instead of 404ing", async () => {
  const response = await render("/shophouses/manuscript");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /The manuscript left this site/);
  // It offers every surviving surface
  for (const path of [
    "/shophouses/print",
    "/shophouses/atlas",
    "/shophouses/bible",
    "/shophouses/global",
    "/shophouses/research",
  ]) {
    assert.match(html, new RegExp(path.replace(/\//g, "\\/")), `must offer ${path}`);
  }
  // And stays out of the index — it is a forwarding page, not content
  assert.match(html, /noindex/);
});

test("/datasets renders the full catalogue with build-measured truth", async () => {
  const { DATASETS } = await import("../app/data/datasets.ts");
  const { default: manifest } = await import("../app/data/dataset-manifest.json", {
    with: { type: "json" },
  });
  const response = await render("/datasets");
  assert.equal(response.status, 200);
  const html = await response.text();

  // Every annotated dataset appears, with its download path and checksum
  for (const d of DATASETS) {
    assert.ok(html.includes(d.title), `catalogue entry missing: ${d.title}`);
    assert.ok(html.includes(`href="${d.file}"`), `download link missing: ${d.file}`);
    assert.ok(
      html.includes(manifest[d.file].sha256.slice(0, 12)),
      `checksum missing for ${d.file}`,
    );
  }
  // The catalogue and the manifest cover exactly the same files
  assert.deepEqual(
    DATASETS.map((d) => d.file).sort(),
    Object.keys(manifest).sort(),
    "annotations and manifest must cover the same files",
  );
  // Machine-readable catalogue for harvesters
  assert.match(html, /"@type":"DataCatalog"/);
  // Citation lines render
  assert.match(html, /Arkara, N\. \(2026\)\./);
});

test("the dataset manifest matches the files actually on disk", async () => {
  const { createHash } = await import("node:crypto");
  const { readFileSync } = await import("node:fs");
  const { default: manifest } = await import("../app/data/dataset-manifest.json", {
    with: { type: "json" },
  });
  // Spot-check three files end to end: a stale manifest is a lie with a
  // checksum on it, which is worse than no manifest.
  for (const file of [
    "/heritage-register.json",
    "/data/shophouse-pressure.geojson",
    "/data/bkk-hero-monuments.geojson",
  ]) {
    const buf = readFileSync(new URL(`../public${file}`, import.meta.url));
    assert.equal(buf.length, manifest[file].bytes, `${file}: bytes drifted — re-run data:manifest`);
    assert.equal(
      createHash("sha256").update(buf).digest("hex"),
      manifest[file].sha256,
      `${file}: checksum drifted — re-run data:manifest`,
    );
  }
});

test("the atlas offers a citable view link", async () => {
  const response = await render("/atlas/historic-core");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Cite this view/);
});

test("the atlas console carries the operator surface", async () => {
  const response = await render("/atlas/historic-core");
  const html = await response.text();
  // The citable-view control lives in the right-hand key stack (its old
  // bottom-left spot was underneath the control panel), with the cursor
  // readout and the shortcuts hint beside it.
  assert.match(html, /atlas-key-stack/);
  assert.match(html, /Cite this view/);
  assert.match(html, /atlas-cursor-readout/);
  assert.match(html, /Keyboard shortcuts/);
});

test("the ?at= parameter accepts a full camera pose and rejects garbage", async () => {
  // 5-part pose renders
  const posed = await render("/atlas/historic-core?at=100.4914,13.75,16.5,45.0,-90.0");
  assert.equal(posed.status, 200);
  // 3-part legacy links still render
  const legacy = await render("/atlas/historic-core?at=100.4914,13.75,16.5");
  assert.equal(legacy.status, 200);
  // wrong arity or out-of-range pitch degrade to the default view, not an error
  for (const bad of ["100,13", "100.49,13.75,16.5,999,0", "a,b,c"]) {
    const r = await render(`/atlas/historic-core?at=${bad}`);
    assert.equal(r.status, 200, `bad at=${bad} must not break the page`);
  }
});

test("the Health Index headers are sort controls", async () => {
  const response = await render("/shophouses/global");
  const html = await response.text();
  const sortButtons = (html.match(/sh-rank-sort/g) ?? []).length;
  assert.ok(sortButtons >= 6, `expected six sortable headers, got ${sortButtons}`);
});

test("no footer inherits the worlds-only dark chrome", async () => {
  // The bare `footer` tag rule used to paint every footer #0b0c0a; it is
  // scoped to .worlds-footer now. The shophouses footer strong (ink) was
  // invisible against it — assert the class exists only on /worlds.
  const worlds = await (await render("/worlds")).text();
  assert.match(worlds, /worlds-footer/);
  for (const path of ["/shophouses/global", "/datasets", "/heritage"]) {
    const html = await (await render(path)).text();
    assert.doesNotMatch(html, /worlds-footer/, `${path} must not carry the dark footer`);
  }
});

test("the datasets ledger is jumpable and citations are copyable", async () => {
  const { DATASETS } = await import("../app/data/datasets.ts");
  const html = await (await render("/datasets")).text();
  const indexLinks = (html.match(/datasets-index/g) ?? []).length;
  assert.ok(indexLinks >= 1, "jump index missing");
  const copyButtons = (html.match(/datasets-copy/g) ?? []).length;
  assert.ok(copyButtons >= DATASETS.length, `expected ${DATASETS.length} copy buttons, got ${copyButtons}`);
});

test("the war room computes its figures from the shipped corpus", async () => {
  const { default: register } = await import("../public/heritage-register.json", {
    with: { type: "json" },
  });
  const { PRESSURE_TOTAL, QUADRANTS } = await import("../app/data/shophouse-pressure.ts");
  const { DATASETS } = await import("../app/data/datasets.ts");

  const response = await render("/warroom");
  assert.equal(response.status, 200);
  const html = await response.text();

  // Register figures come from the register file, not from prose
  for (const n of [
    register.counts.total,
    register.counts.registered,
    register.counts.awaiting,
    register.counts.buildingPrecision,
    register.counts.districtPrecision,
  ]) {
    assert.match(html, new RegExp(n.toLocaleString("en-US")), `register figure ${n} missing`);
  }
  // Shophouse quadrants and the total
  assert.match(html, new RegExp(PRESSURE_TOTAL.toLocaleString("en-US")));
  for (const q of QUADRANTS) {
    assert.match(html, new RegExp(q.label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), `quadrant ${q.id}`);
  }
  // Dataset count
  assert.match(html, new RegExp(`>${DATASETS.length}<`));
  // It is an operator surface, kept out of the index
  assert.match(html, /noindex/);
});

test("the war room ships all twelve water sources and never fakes a reading", async () => {
  const { WATER_SOURCES, WATER_TALLY } = await import("../app/data/water-sources.ts");
  const html = await (await render("/warroom")).text();

  assert.equal(WATER_SOURCES.length, 12, "twelve datasets were nominated");
  for (const s of WATER_SOURCES) {
    assert.ok(html.includes(s.id), `water source missing from the panel: ${s.id}`);
  }
  // Nothing may claim ingestion until the ingest has actually run
  assert.equal(WATER_TALLY.ingested, 0, "no water dataset has been ingested yet");
  assert.equal(WATER_TALLY.awaiting, 12);
  assert.match(html, /awaiting/i);
  // The ingest route is named on the page so the next operator can run it
  assert.match(html, /ingest-bkk-water\.py/);
});

test("the camera rail renders one line and names the public feed", async () => {
  const html = await (await render("/warroom")).text();
  assert.match(html, /wr-cctv/);
  // No invented camera endpoints ship in the bundle
  assert.doesNotMatch(html, /snapshotUrl":\s*"http/);
  assert.match(html, /CCTV_SOURCE_URL/);
  assert.match(html, /iTIC/);
});

test("the twin source register ships with honest integration status", async () => {
  const { TWIN_SOURCES, TWIN_TALLY } = await import("../app/data/twin-sources.ts");
  const html = await (await render("/warroom")).text();

  // Names round-trip through HTML entity encoding (& -> &amp;)
  const enc = (t) => t.replace(/&/g, "&amp;");
  for (const s of TWIN_SOURCES) {
    assert.ok(html.includes(enc(s.name)), `twin source missing from the panel: ${s.id}`);
  }
  // Every source states a caveat before it is integrated — the field exists
  // so the limit is written down ahead of the chart, not discovered after.
  for (const s of TWIN_SOURCES) {
    assert.ok(s.caveat && s.caveat.length > 40, `${s.id} needs a real caveat`);
    assert.ok(s.unlocks && s.unlocks.length > 40, `${s.id} must say what it unlocks`);
  }
  // Anything needing a credential must be proxied, never browser-reachable
  for (const s of TWIN_SOURCES) {
    if (s.auth !== "none") {
      assert.equal(s.browserReachable, false, `${s.id} needs auth so must not be browser-reachable`);
    }
  }
  assert.ok(TWIN_TALLY.wired >= 1, "at least one source is actually wired");

  // A source whose licence nobody has read cannot be wired or made ready.
  // Publishing a figure derived from data whose terms are unread is the same
  // class of mistake as publishing a height nobody measured, so the state is
  // typed rather than left to a reader of prose.
  for (const s of TWIN_SOURCES) {
    if (s.licenceUnverified) {
      assert.equal(
        s.integration,
        "researched",
        `${s.id} has an unread licence, so it must stay researched`,
      );
      assert.ok(
        s.licenceUnverified.length > 40,
        `${s.id} must say what stopped the licence check`,
      );
    }
  }
});

test("no API key or secret is committed anywhere in the bundle", async () => {
  const { readFileSync } = await import("node:fs");
  // The Longdo key is read from Worker env at request time. Assert the source
  // never carries a literal key, and that the proxy cannot echo one: an error
  // string containing the upstream URL would leak it.
  const live = readFileSync(new URL("../worker/live.ts", import.meta.url), "utf8");
  assert.match(live, /LONGDO|key: string \| undefined|key\?: string/);
  assert.doesNotMatch(live, /key=[A-Za-z0-9]{12,}/, "a literal API key must never be committed");
  // The failure path reports a status code, not the upstream URL
  assert.match(live, /Longdo returned HTTP \$\{res\.status\}/);
  assert.doesNotMatch(live, /reason: `Longdo unreachable: \$\{upstream\}/);
});

test("weather is presented as forecast, distinct from the observed gauges", async () => {
  const html = await (await render("/warroom")).text();
  assert.match(html, /Weather/);
  assert.match(html, /Gauge network/);
  // The page must not let a model reading pass as an observation
  assert.match(html, /Forecast, not observation/);
});

test("curated cameras render as facades and never leak to Google on load", async () => {
  const { CURATED_CAMERAS } = await import("../app/data/cctv-cameras.ts");
  const html = await (await render("/warroom")).text();

  // Every supplied stream is present
  assert.equal(CURATED_CAMERAS.length, 13, "thirteen curated public streams are registered");
  // A camera whose operator does not licence embedding is linked, not taken
  for (const c of CURATED_CAMERAS) {
    if (c.kind === "link") {
      assert.equal(c.videoId, "", "a link-only camera carries no embeddable id");
      assert.ok(html.includes(c.sourceUrl), `link camera must link out: ${c.id}`);
    }
  }
  for (const c of CURATED_CAMERAS.filter((x) => x.kind === "youtube")) {
    assert.ok(html.includes(c.videoId), `camera missing from the rail: ${c.videoId}`);
  }
  // Posters come from this origin, not from Google
  assert.match(html, /\/api\/live\/camera-poster\?v=/);
  assert.doesNotMatch(html, /i\.ytimg\.com/, "poster must be proxied, not hotlinked");
  // No player is constructed until a click — no iframe in the served HTML
  assert.doesNotMatch(html, /youtube-nocookie\.com\/embed/, "the embed must be built on demand only");
});

test("a placeholder camera carries a nominal marker but never a claimed place", async () => {
  // Some streams arrive with zero identifying evidence. Per an explicit
  // operator decision they are pinned at a shared, clearly-nominal marker
  // rather than left without a coordinate — but that marker must never be
  // mistaken for evidence: no place name, no district, and the reasoning
  // must say plainly that it is a stand-in.
  //
  // This asserts the rule, not a count. The original pinned the number at
  // three, which was true of the day it was written and became false the
  // moment a fourth unlocatable stream was added — a test that fails for
  // being out of date teaches nothing about the invariant it was guarding.
  const { CURATED_CAMERAS, isLocated } = await import("../app/data/cctv-cameras.ts");
  const placeholders = CURATED_CAMERAS.filter((c) => c.precision === "placeholder");
  assert.ok(placeholders.length > 0, "the fixture this rule guards must exist");

  const markers = new Set(placeholders.map((c) => `${c.lat},${c.lon}`));
  assert.equal(markers.size, 1, "placeholder cameras must share one nominal marker, never distinct invented positions");

  for (const c of placeholders) {
    assert.equal(c.place, null, `${c.id}: a placeholder marker must not carry a place name`);
    assert.equal(c.district, null, `${c.id}: a placeholder marker must not carry a district`);
    assert.match(c.locatedBy, /placeholder|no evidence/i, `${c.id} must say its coordinate is a stand-in`);
    assert.equal(isLocated(c), false, `${c.id}: a placeholder marker is not "located" for the tally`);
  }

  for (const c of CURATED_CAMERAS) {
    if (isLocated(c)) {
      assert.ok(typeof c.lat === "number" && typeof c.lon === "number", `${c.id} is located but has no coordinate`);
      assert.ok(c.place, `${c.id} is located but carries no place name`);
      assert.ok(c.locatedBy.length > 20, `${c.id} must record how it was located`);
    } else {
      // Not located (placeholder or a true, coordinate-free unconfirmed
      // entry) — either way the tile must not claim a place.
      assert.equal(c.place, null, `${c.id}: an unlocated camera must not carry a place name`);
    }
  }

  // The tile still reads "Location not confirmed" for every unlocated
  // camera, placeholder or not — the marker is invisible in the label.
  const html = await (await render("/warroom")).text();
  assert.match(html, /Location not confirmed/);
  assert.match(html, /awaiting a location/);
});

test("the fire panel is wired and never renders a reading before the client fetch resolves", async () => {
  // Like RainPanel/WeatherPanel, this is a client-fetched panel: the SSR
  // pass can only render its initial "loading" state, never a live reading
  // or a failure reason — those exist only after the browser's own fetch
  // resolves, which this test harness does not execute. Asserting the
  // credential-failure text here would test a state the harness cannot
  // reach, not a real bug.
  const html = await (await render("/warroom")).text();
  assert.match(html, /Active fires/);
  assert.match(html, /Polling NASA FIRMS/);
  // No live number may leak into the static HTML before a fetch has run
  assert.doesNotMatch(html, /Detections, 24 h/);
});

test("the twin source register includes the new hazard and mobility entries with honest fit notes", async () => {
  const { TWIN_SOURCES } = await import("../app/data/twin-sources.ts");
  const ids = TWIN_SOURCES.map((s) => s.id);
  assert.ok(ids.includes("nasa-firms"), "FIRMS must be catalogued");
  assert.ok(ids.includes("opensky-flights"), "OpenSky must be catalogued even though not built");
  assert.ok(ids.includes("usgs-earthquakes"), "USGS earthquakes must be catalogued even though not built");

  const firms = TWIN_SOURCES.find((s) => s.id === "nasa-firms");
  assert.equal(firms.integration, "ready", "FIRMS has a built adapter awaiting a key");
  assert.equal(firms.route, "/api/live/fires");

  const rain = TWIN_SOURCES.find((s) => s.id === "bma-gauges");
  assert.equal(rain.integration, "wired", "the rain adapter is live; credentials fail honestly");
  assert.equal(rain.route, "/api/live/rain");

  const flights = TWIN_SOURCES.find((s) => s.id === "opensky-flights");
  assert.equal(flights.integration, "researched", "flights are catalogued, not built — no thesis fit yet");
  assert.match(flights.caveat, /No thesis fit/i);
});

test("suggest-a-location renders only on unlocated camera tiles, and never auto-submits anywhere", async () => {
  const { CURATED_CAMERAS, isLocated } = await import("../app/data/cctv-cameras.ts");
  const html = await (await render("/warroom")).text();

  const unlocatedCount = CURATED_CAMERAS.filter((c) => !isLocated(c)).length;
  const triggers = (html.match(/Suggest a location/g) ?? []).length;
  assert.equal(triggers, unlocatedCount, `expected one trigger per unlocated camera (${unlocatedCount})`);

  // The picker is closed by default (useState(false)) — its map container
  // and action buttons must not be in the initial server-rendered HTML.
  assert.doesNotMatch(html, /wr-suggest-map/);
  assert.doesNotMatch(html, /File a GitHub issue/);

  // No form action, no fetch target that could silently persist a guess —
  // the only outputs are clipboard and an outbound link the user controls.
  assert.doesNotMatch(html, /<form[^>]*action=/);
});

/* ---------------------------------------------------------------- *
 * bkk — the register is citable, entry by entry
 * ---------------------------------------------------------------- */

test("every register entry has its own page, and an unknown id 404s", async () => {
  const { REGISTER_SITES } = await import("../app/data/heritage-register.ts");
  assert.equal(REGISTER_SITES.length, 571);

  // Ids must be unique, or two monuments would fight over one URL.
  const ids = new Set(REGISTER_SITES.map((s) => s.id));
  assert.equal(ids.size, REGISTER_SITES.length, "register ids must be unique to be permalinks");

  const gone = await render("/heritage/not-a-real-id");
  assert.equal(gone.status, 404, "an id the register does not contain must not render a page");
});

test("a pinned entry states how it was located and offers a citation", async () => {
  const { PINNED_SITES } = await import("../app/data/heritage-register.ts");
  const site = PINNED_SITES.find((s) => s.registered && s.gazette);
  assert.ok(site, "the register must contain at least one gazetted, pinned entry");

  const html = await (await render(`/heritage/${site.id}`)).text();
  assert.match(html, /How this record was located/);
  assert.match(html, /Precision held/);
  assert.match(html, /Cite this record/);
  assert.match(html, /Legal status/);
  // The gazette volume is the citation a Thai conservation officer needs.
  assert.match(html, new RegExp(site.gazette.volume));
  assert.match(html, /Where it stands/);
  // Ranked for a reader: protected? where? and only then the evidence.
  const order = ["Protected by law", "Where it stands", "Legal status", "How this record was located</h2>"]
    .map((needle) => html.indexOf(needle));
  assert.ok(order.every((at) => at > -1), `missing section: ${order}`);
  assert.deepEqual(order, [...order].sort((a, b) => a - b), "the answer must come before its evidence");
});

test("the war room opens on live readings, not on the size of the corpus", async () => {
  const html = await (await render("/warroom")).text();
  assert.ok(html.indexOf("Gauge network") < html.indexOf("Register entries"));
});

test("no stylesheet rule rotates a MapLibre marker element", async () => {
  // MapLibre writes its own inline transform on the marker, so a rotate()
  // there is lost while the label's counter-rotation survives.
  const { readFileSync } = await import("node:fs");
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  for (const [, body] of css.matchAll(/\.bkkx-marker(?:\s+span|:hover[^{]*)?\s*\{([^}]*)\}/g)) {
    assert.doesNotMatch(body.replace(/\/\*[\s\S]*?\*\//g, ""), /rotate\(/);
  }
});

test("an unlocated entry renders no map and says why, rather than inventing a pin", async () => {
  const { REGISTER_SITES, isPinned } = await import("../app/data/heritage-register.ts");
  const site = REGISTER_SITES.find((s) => !isPinned(s));
  assert.ok(site, "the register must contain unlocated entries — 260 of them");

  const html = await (await render(`/heritage/${site.id}`)).text();
  assert.match(html, /There is no map on this page/);
  assert.match(html, /a guess dressed as a fact/);
  assert.doesNotMatch(html, /Where it stands/, "an unpinned entry must not render the map section");
  // No coordinate may appear for a record that holds none.
  assert.doesNotMatch(html, /WGS 84/);
});

test("locatedBy is parsed into something a reader can check, not printed raw", async () => {
  const { parseLocatedBy, REGISTER_SITES } = await import("../app/data/heritage-register.ts");

  const osm = parseLocatedBy("osm:way/304092134:fuzzy");
  assert.equal(osm.kind, "osm");
  assert.equal(osm.match, "fuzzy");
  assert.equal(osm.url, "https://www.openstreetmap.org/way/304092134");

  assert.equal(parseLocatedBy("fine-arts").kind, "fine-arts");
  assert.equal(parseLocatedBy("unlocated").kind, "unlocated");
  assert.equal(parseLocatedBy("something-new").kind, "other");

  // Every locatedBy in the shipped register must parse to a known shape —
  // an "other" would mean the page is showing a provenance it cannot explain.
  const unexplained = REGISTER_SITES.filter((s) => parseLocatedBy(s.locatedBy).kind === "other");
  assert.equal(unexplained.length, 0, `${unexplained.length} entries carry an unrecognised locatedBy`);

  // And an OSM-relocated entry must hand over the object id as a link.
  const relocated = REGISTER_SITES.find((s) => s.locatedBy.startsWith("osm:"));
  const html = await (await render(`/heritage/${relocated.id}`)).text();
  assert.match(html, /openstreetmap\.org\/(way|node|relation)\/\d+/);
  assert.match(html, /Match quality/);
});

/* ---------------------------------------------------------------- *
 * atlas — the massing can show its own uncertainty
 * ---------------------------------------------------------------- */

test("the evidence tally is computed from the layers and every tier is claimed", async () => {
  const { EVIDENCE_TIERS, tierForCandidateBasis, tierForDetailSource, tierForHeroConfidence } = await import(
    "../app/data/evidence-tiers.ts"
  );
  const tally = (await import("../app/data/evidence-tally.json", { with: { type: "json" } })).default;

  // The tally has to add up to the corpus it claims to describe.
  const summed = Object.values(tally.byTier).reduce((a, b) => a + b, 0);
  assert.equal(summed, tally.total, "tier counts must sum to the stated total");

  // And every raw value in the corpus must sit on the ladder — the same
  // guard build-evidence-tally.mjs enforces, asserted here so a stale
  // committed tally cannot pass unnoticed.
  for (const value of Object.keys(tally.detailSources)) {
    assert.ok(tierForDetailSource(value), `no evidence tier claims height_source=${value}`);
  }
  for (const value of Object.keys(tally.heroConfidences)) {
    assert.ok(tierForHeroConfidence(value), `no tier claims height_confidence=${value}`);
  }
  for (const value of Object.keys(tally.candidateBases)) {
    assert.ok(tierForCandidateBasis(value), `no tier claims height_basis=${value}`);
  }

  // The screened shophouses are counted only where they are extruded, and
  // the two halves add up to the whole screen.
  assert.equal(
    Object.values(tally.candidateBases).reduce((a, b) => a + b, 0),
    tally.candidates.extruded,
    "candidate bases must sum to the extruded candidates",
  );
  assert.ok(tally.candidates.onDetailBox > 0, "some candidates stand on an OSM footprint and are outlined only");
  // Boxes hidden under hero models are not extruded and so not counted —
  // 24 under heroes plus the one degenerate sliver data:strips hides.
  assert.equal(tally.hidden.detail + tally.hidden.landmarks, 25);

  // The point of the mode: a real, non-trivial share of the city is inferred.
  assert.ok(tally.byTier.inferred > 0, "if nothing were inferred the mode would have no subject");
  assert.ok(tally.byTier.typological > 0, "the statutory-storeys tier has a subject");
  assert.equal(EVIDENCE_TIERS.length, 5);
});

test("the selected language is readable — the toggle never paints label on ground", async () => {
  // Regression for a shipped defect: `background: currentColor` plus a
  // `color` override on the same element resolves to one colour, so the
  // active language button was ink on ink. Both halves must be named.
  const css = await import("node:fs").then((fs) =>
    fs.readFileSync(new URL("../app/globals.css", import.meta.url), "utf8"),
  );
  const active = css.match(/\.lang-toggle button\.is-active \{[^}]*\}/);
  assert.ok(active, ".lang-toggle button.is-active rule must exist");
  assert.doesNotMatch(
    active[0],
    /background:\s*currentColor/,
    "the active language button must not take its ground from its own text colour",
  );
  assert.match(active[0], /background:\s*var\(--lang-on\)/);
  assert.match(active[0], /color:\s*var\(--lang-on-text\)/);
});

/* ---------------------------------------------------------------- *
 * shophouses — the computed argument, cluster by cluster
 * ---------------------------------------------------------------- */

test("every documented cluster has a page, and the gazetteer and spine agree on the set", async () => {
  const { CLUSTER_RECORDS } = await import("../app/data/shophouse-spine-index.ts");
  const { CLUSTERS } = await import("../app/data/shophouse-gazetteer.ts");

  // The page joins the editorial half to the computed half. If the two
  // sets ever diverge, some cluster loses one of its halves silently.
  const spine = new Set(CLUSTER_RECORDS.map((c) => c.slug));
  const gaz = new Set(CLUSTERS.map((c) => c.slug));
  assert.deepEqual([...gaz].filter((s) => !spine.has(s)), [], "gazetteer clusters missing a spine rollup");
  assert.deepEqual([...spine].filter((s) => !gaz.has(s)), [], "spine rollups missing a gazetteer entry");

  const gone = await render("/shophouses/cluster/not-a-cluster");
  assert.equal(gone.status, 404);
});

test("a cluster page states its figures with the rules that produced them", async () => {
  const { CLUSTER_RECORDS } = await import("../app/data/shophouse-spine-index.ts");
  const c = CLUSTER_RECORDS.find((r) => r.n > 50 && Object.keys(r.bindingClauses).length);
  assert.ok(c, "at least one cluster must be large enough to carry binding clauses");

  const html = await (await render(`/shophouses/cluster/${c.slug}`)).text();
  assert.match(html, /The dimensions actually measured/);
  assert.match(html, /What binds these buildings/);
  assert.match(html, /Where the pressure sits/);
  assert.match(html, /What this page cannot tell you/);
  // The counted figures must be the ones the spine holds, not restated.
  assert.match(html, new RegExp(String(c.n)));
  assert.match(html, new RegExp(String(c.medianDepth).replace(".", "\\.")));
  // Morphology is never allowed to read as a survey.
  assert.match(html, /morphology only|Morphology is not proof/);
});

test("every binding clause the spine records has rule text in the Bible", async () => {
  const { CLUSTER_RECORDS } = await import("../app/data/shophouse-spine-index.ts");
  const { REGULATION } = await import("../app/data/shophouse-bible.ts");

  const keys = new Set();
  for (const c of CLUSTER_RECORDS) for (const k of Object.keys(c.bindingClauses)) keys.add(k);
  assert.ok(keys.size > 0, "the spine must record at least one binding clause");

  for (const key of keys) {
    const clause = key.replace(/^MR55\s+/, "");
    const rule = REGULATION.find((r) => r.clause === clause || r.clause.endsWith(`, ${clause}`));
    assert.ok(rule, `no rule text for binding clause ${key} — the page would print a bare code`);
  }
});

test("a cluster's quadrant split never claims more buildings than it screened", async () => {
  const { CLUSTER_RECORDS } = await import("../app/data/shophouse-spine-index.ts");
  for (const c of CLUSTER_RECORDS) {
    const summed = Object.values(c.quadrants).reduce((a, b) => a + b, 0);
    assert.equal(summed, c.n, `${c.slug}: quadrant counts must account for all ${c.n} footprints`);
    assert.ok(c.storeysKnown <= c.n, `${c.slug}: cannot know storeys for more buildings than exist`);
  }
});

test("the published shophouse figures still match the geojson they claim to come from", async () => {
  // The drift this catches actually happened: the candidate screen was
  // regenerated from 2,311 footprints to 2,433, the geojson grew, and the
  // hand-committed summary did not — 31 figures wrong across two files,
  // internally consistent with each other and wrong about the data, with
  // one district missing entirely. Nothing failed, because nothing
  // compared them.
  const { readFileSync } = await import("node:fs");
  const path = await import("node:path");
  const url = await import("node:url");
  const { PRESSURE_DISTRICTS, PRESSURE_TOTAL, QUADRANTS, SPLITS } = await import(
    "../app/data/shophouse-pressure.ts"
  );
  const { SIGNATURE } = await import("../app/data/shophouse-gazetteer.ts");

  const here = path.dirname(url.fileURLToPath(import.meta.url));
  const rows = JSON.parse(
    readFileSync(path.join(here, "../public/data/shophouse-pressure.geojson"), "utf8"),
  ).features.map((f) => f.properties);

  assert.equal(PRESSURE_TOTAL, rows.length, "PRESSURE_TOTAL must be the footprint count");
  assert.equal(SIGNATURE.n, rows.length, "SIGNATURE.n must be the same corpus");

  for (const q of QUADRANTS) {
    assert.equal(q.count, rows.filter((r) => r.q === q.id).length, `quadrant ${q.id}`);
  }
  assert.equal(
    QUADRANTS.reduce((n, q) => n + q.count, 0),
    rows.length,
    "the four quadrants must account for every footprint",
  );

  // Every district in the data must be published, and vice versa — the
  // omission that hid Phasi Charoen's 39 footprints was invisible to any
  // check that only looked at totals.
  const inData = new Set(rows.map((r) => r.dist));
  const published = new Set(PRESSURE_DISTRICTS.map((d) => d.district));
  assert.deepEqual([...inData].filter((d) => !published.has(d)), [], "districts missing from the table");
  assert.deepEqual([...published].filter((d) => !inData.has(d)), [], "districts published but not in the data");

  for (const d of PRESSURE_DISTRICTS) {
    const group = rows.filter((r) => r.dist === d.district);
    assert.equal(d.count, group.length, `${d.district}.count`);
    assert.equal(d.atRisk, group.filter((r) => r.q === "at-risk").length, `${d.district}.atRisk`);
  }

  assert.equal(
    PRESSURE_DISTRICTS.reduce((n, d) => n + d.count, 0),
    rows.length,
    "district counts must sum to the corpus",
  );
  assert.ok(SPLITS.priceBaht > 0 && SPLITS.depthM > 0);
});

test("the spine's unjoined footprints are reported as a join miss, not as missing coverage", async () => {
  const { CLUSTER_RECORDS, SPINE_TOTAL, SPINE_UNJOINED } = await import(
    "../app/data/shophouse-spine-index.ts"
  );
  const { PRESSURE_TOTAL } = await import("../app/data/shophouse-pressure.ts");

  // Both sets describe the same buildings. If they ever stop agreeing, the
  // "join artefact" wording on the cluster pages becomes a false excuse.
  assert.equal(SPINE_TOTAL, PRESSURE_TOTAL, "spine and pressure describe the same corpus");

  const nulls = CLUSTER_RECORDS.reduce((n, c) => n + (c.quadrants["null"] ?? 0), 0);
  assert.equal(SPINE_UNJOINED, nulls);
  assert.ok(SPINE_UNJOINED < SPINE_TOTAL * 0.2, "a join losing a fifth of the set is a broken join");

  const html = await (await render(`/shophouses/cluster/${CLUSTER_RECORDS[0].slug}`)).text();
  assert.doesNotMatch(
    html,
    /pressure screen[^.]*did not reach/,
    "an unjoined footprint is classified; the page must not call it uncovered",
  );
});

/* ---------------------------------------------------------------- *
 * cameras — more of them, and never on the map without evidence
 * ---------------------------------------------------------------- */

test("a placeholder-located camera never reaches the atlas map layer", async () => {
  const { CURATED_CAMERAS, isLocated } = await import("../app/data/cctv-cameras.ts");

  // The rule the whole camera layer rests on. Four streams share one
  // nominal Bangkok coordinate so their war-room tiles are not pinless;
  // plotting that would put pins where no camera is.
  const placeholders = CURATED_CAMERAS.filter((c) => c.precision === "placeholder");
  assert.ok(placeholders.length > 0, "the fixture for this rule must exist");
  for (const c of placeholders) {
    assert.equal(isLocated(c), false, `${c.id}: a placeholder must never count as located`);
    assert.equal(c.place, null, `${c.id}: a placeholder must not carry a place name`);
  }

  // Every placeholder shares one coordinate, which is what makes it
  // unmistakably nominal rather than three separate false claims.
  const coords = new Set(placeholders.map((c) => `${c.lat},${c.lon}`));
  assert.equal(coords.size, 1, "placeholders must share the single nominal marker");

  // And the mappable set is exactly the evidence-located one.
  const mappable = CURATED_CAMERAS.filter(
    (c) => isLocated(c) && typeof c.lat === "number" && typeof c.lon === "number",
  );
  assert.ok(mappable.length >= 6, "the curated half of the atlas layer must not be empty");
  for (const c of mappable) {
    assert.notEqual(c.precision, "placeholder");
    assert.ok(c.locatedBy.length > 20, `${c.id}: a mapped camera must say how it was located`);
  }
});

test("every camera records how it was located, and no two share an id", async () => {
  const { CURATED_CAMERAS, CAMERA_TALLY } = await import("../app/data/cctv-cameras.ts");
  const ids = new Set(CURATED_CAMERAS.map((c) => c.id));
  assert.equal(ids.size, CURATED_CAMERAS.length, "camera ids must be unique");
  assert.equal(CAMERA_TALLY.total, CURATED_CAMERAS.length);
  assert.equal(CAMERA_TALLY.located + CAMERA_TALLY.unconfirmed, CAMERA_TALLY.total);

  for (const c of CURATED_CAMERAS) {
    assert.ok(c.locatedBy && c.locatedBy.length > 20, `${c.id}: locatedBy must be a real sentence`);
    // A YouTube camera must carry an id the poster proxy will accept; a
    // link camera must carry the page it sends viewers to instead.
    if (c.kind === "youtube") assert.match(c.videoId, /^[A-Za-z0-9_-]{11}$/, `${c.id}: video id`);
    else assert.ok(c.sourceUrl.startsWith("https://"), `${c.id}: link camera needs a page`);
  }
});

test("the atlas camera layer is opt-in and loads no third-party player up front", async () => {
  const html = await (await render("/atlas/historic-core")).text();
  // The layer is off by default, so no marker, card or embed may be in the
  // server-rendered HTML — and above all no YouTube iframe.
  assert.doesNotMatch(html, /bkkx-cam-marker/);
  assert.doesNotMatch(html, /camera-inspector-card/);
  assert.doesNotMatch(html, /youtube-nocookie\.com\/embed/);
  // The control exists, though, or the layer would be unreachable.
  assert.match(html, /Live cams/);
});

test("no page prints markup as text", async () => {
  // A photographer's name and the Chinese typology title once carried a
  // literal span tag inside a string, and readers saw the tag.
  for (const path of ["/shophouses/global", "/shophouses/typology"]) {
    const html = await (await render(path)).text();
    assert.doesNotMatch(html, /&lt;span/, `${path} prints an escaped tag`);
  }
});
