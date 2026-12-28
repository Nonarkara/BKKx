import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeTraffic,evidenceIsFresh} from '../app/flood/evidence.ts';
import {parseRain,parseBulletin,observationTime,readingCurrent,nearbyGauges} from '../app/flood/context-data.ts';
import {handleLiveThaiwaterWarnings,normaliseThaiwaterRain,normaliseThaiwaterWarnings} from '../worker/live.ts';

test('ThaiWater honours a bounded 429 cooldown without publishing a warning count', async () => {
  const { handleLiveThaiwaterWarnings: warnings } = await import('../worker/live.ts?warning-cooldown');
  const original = globalThis.fetch;
  const originalNow = Date.now;
  let clock = originalNow();
  Date.now = () => clock;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return new Response(null, { status: 429, headers: { 'retry-after': '900' } });
  };
  try {
    let firstAttempt;
    for (let i = 0; i < 2; i++) {
      const r = await warnings();
      assert.equal(r.headers.get('cache-control'), 'no-store');
      assert.ok(Number(r.headers.get('retry-after')) > 0 && Number(r.headers.get('retry-after')) <= 300);
      const body = await r.json();
      assert.equal(body.ok, false);
      assert.equal(body.data, undefined);
      firstAttempt ??= body.fetchedAt;
      assert.equal(body.fetchedAt, firstAttempt);
      clock += 1000;
    }
    assert.equal(calls, 1);
    clock += 300000;
    await warnings();
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = original;
    Date.now = originalNow;
  }
});
import {waterCanalGatesResponse,waterRoadsFloodedResponse,waterDamsResponse,waterEmergencyPointsResponse,waterAlertsResponse,waterNewsWatchResponse,waterSourcesHealthResponse,waterRoadsXrefResponse} from '../worker/flood.ts';
const now=Date.parse('2026-09-27T12:00:00Z');

test('ThaiWater warning failures are not cacheable zero-warning reports',async()=>{
  const original=globalThis.fetch;
  try{
    for(const payload of [{result:'ERROR',data:[]},{result:'OK'},{result:'OK',data:{}},[]]){
      globalThis.fetch=async()=>Response.json(payload);
      const response=await handleLiveThaiwaterWarnings();
      assert.equal(response.headers.get('cache-control'),'no-store');
      const body=await response.json();
      assert.equal(body.ok,false);
      assert.equal(body.data,undefined);
    }
    globalThis.fetch=async()=>Response.json({result:'OK',data:[]});
    const response=await handleLiveThaiwaterWarnings();
    const body=await response.json();
    assert.equal(body.ok,true);
    assert.equal(body.data.bangkokCount,0);
    assert.equal(body.data.nationalCount,0);
  }finally{globalThis.fetch=original;}
});

test('ThaiWater warnings retain text but do not invent missing coordinates',()=>{
  const warning={message:'Bangkok warning',geocode:{province_code:'10'}};
  for(const coords of [{lat:null,lng:null},{lat:'',lng:100.5},{lat:13.7,lng:false},{lat:91,lng:100.5},{lat:0,lng:0}]){
    const {bangkok}=normaliseThaiwaterWarnings({data:[{...warning,...coords}]});
    assert.equal(bangkok.length,1);
    assert.deepEqual([bangkok[0].lat,bangkok[0].lon],[null,null]);
  }
  const {bangkok}=normaliseThaiwaterWarnings({data:[{...warning,lat:'13.7',lng:100.5}]});
  assert.deepEqual([bangkok[0].lat,bangkok[0].lon],[13.7,100.5]);
});
const report={id:'1',category:'flood',lat:13.75,lng:100.5,start:'2026-09-27T11:00:00Z',title_th:'น้ำท่วม ถนนทดสอบ รายงานโดย 0812345678',desc_th:'private name',depth_cm:null};
test('reports stay located evidence, not passability or inferred depth',()=>{const j=normalizeTraffic({fetched_at:new Date(now).toISOString(),events:[report,report]},now);assert.equal(j.reports.length,1);assert.equal(j.reports[0].depthCm,null);assert.ok(!JSON.stringify(j).includes('0812345678'));assert.ok(!JSON.stringify(j).includes('private name'));assert.equal(j.reports[0].passable,undefined);});
test('exclude invalid geometry, old and future reports, other categories',()=>{for(const change of [{lat:NaN},{lng:Infinity},{lat:0},{category:'accident'},{start:'invalid'},{start:'2026-09-26T00:00:00Z'},{start:'2026-09-28T00:00:00Z'}])assert.equal(normalizeTraffic({events:[{...report,...change}]},now).reports.length,0);assert.throws(()=>normalizeTraffic({}));});
test('freshness expires with time and never promotes unknown age',()=>{assert.equal(evidenceIsFresh(new Date(now).toISOString(),now),true);assert.equal(evidenceIsFresh(new Date(now).toISOString(),now+16*60000),false);assert.equal(evidenceIsFresh(null,now),false);});

test('a report the source still lists as current survives the 24-hour window',()=>{
  // Replays the shape FloodDash actually sends. On 2026-10-29 the upstream
  // carried a Bangkok road closure on Highway 400 that started 29 hours
  // earlier and was still listed as running until 10:00 the next morning.
  // Measured from its start, the 24-hour window threw it away, and the page
  // read "no reports" while the road was impassable.
  const upstream={fetched_at:'2026-10-29T20:24:22.802Z',events:[
    {id:'986705',category:'flood',lat:13.764020156784,lng:100.5382805478,start:'2026-10-28T15:05:31.000Z',stop:'2026-10-30T03:00:01.000Z',passable:false,severity:1,depth_cm:null,title_th:'น้ำท่วมทางหลวง 400 ช่วงห้วยยาง - บางสะพาน (ผ่านไม่ได้)'},
    {id:'986704',category:'flood',lat:13.7,lng:100.6,start:'2026-10-27T15:05:31.000Z',stop:'2026-10-29T10:00:01.000Z',passable:false,title_th:'closed and over'},
    {id:'986703',category:'flood',lat:13.7,lng:100.6,start:'2026-10-27T15:05:31.000Z',title_th:'no end time at all'},
    {id:'986702',category:'flood',lat:13.7,lng:100.6,start:'2026-10-29T19:00:00.000Z',stop:'2026-10-30T03:00:01.000Z',title_th:'recent'}]};
  const j=normalizeTraffic(upstream,Date.parse('2026-10-29T20:24:22.802Z'));
  const ids=j.reports.map(r=>r.id);
  assert.ok(ids.includes('986705'),'a road the source still lists as current was dropped');
  assert.equal(j.reports.find(r=>r.id==='986705').ongoing,true);
  assert.ok(!ids.includes('986704'),'a report that ended and is older than the window was kept');
  assert.ok(!ids.includes('986703'),'a report with no end time was treated as still current');
  assert.ok(ids.includes('986702'),'a recent report was dropped');
  // Passability is still not republished: the source is a public report, not
  // a verified closure.
  assert.equal(j.reports.find(r=>r.id==='986705').passable,undefined);
  assert.ok(!JSON.stringify(j).includes('passable'));
});

test('a report without an end time is treated as ended, not as open',()=>{
  const old={id:'1',category:'flood',lat:13.75,lng:100.5,start:'2026-09-26T00:00:00Z',title_th:'น้ำท่วม ถนนทดสอบ'};
  const j=normalizeTraffic({events:[old]},now);
  assert.equal(j.reports.length,0);
  const fresh={...old,id:'2',start:'2026-09-27T11:00:00Z'};
  const k=normalizeTraffic({events:[fresh]},now);
  assert.equal(k.reports.length,1);
  assert.equal(k.reports[0].ongoing,false);
});
test('contact details with separators and Thai digits are not republished',()=>{for(const contact of ['081-234-5678','081 234 5678','๐๘๑-๒๓๔-๕๖๗๘','test@example.com']){const j=normalizeTraffic({events:[{...report,title_th:'น้ำท่วม ถนนทดสอบ '+contact}]},now);assert.ok(!j.reports[0].title.includes(contact));}});
test('ThaiWater never converts missing or invalid rainfall to dry readings',()=>{
  for(const v of [null,undefined,'', ' ',false,[],{},-999,'-999'])assert.equal(normaliseThaiwaterRain({data:[{rain_24h:v}]}).stations.length,0);
  const j=normaliseThaiwaterRain({data:[{rain_24h:'0',rain_1h:null,station:{tele_station_lat:null,tele_station_long:''}}]});
  assert.equal(j.stations[0].mm,0);assert.equal(j.stations[0].hour1Mm,null);assert.equal(j.stations[0].lat,null);assert.equal(j.stations[0].lon,null);
});
test('Bangkok observation times are timezone-independent and freshness advances',()=>{
  for(const invalid of ['2026-02-30 12:00','2026-09-27 24:00','2026-09-27T12:60:00Z'])assert.equal(observationTime(invalid),null);
  const at=observationTime('2026-09-27 19:00');assert.equal(at,'2026-09-27T12:00:00.000Z');assert.equal(readingCurrent(at,now),true);assert.equal(readingCurrent(at,now+121*60000),false);assert.equal(readingCurrent(at,now-6*60000),false);assert.equal(readingCurrent(null,now),false);assert.equal(observationTime('yesterday'),null);
});
const station={id:'s1',name:'Gauge',agency:'BMA',lat:13.75,lon:100.5,mm:0,hour1Mm:null,observedAt:'2026-09-27 19:00'};
test('rain map accepts only valid located readings, preserving unknown one-hour rain',()=>{
  const j=parseRain({ok:true,data:{stations:[station,station,{...station,id:'s2',lat:null},{...station,id:'s3',mm:-1},{...station,id:'s4',lon:0}]}});
  assert.equal(j.stations.length,1);assert.equal(j.stations[0].hour1Mm,null);assert.equal(j.stations[0].mm,0);assert.equal(j.fetchedAt,null);assert.throws(()=>parseRain({ok:false,data:{stations:[]}}));
});
test('nearby gauges use bounded straight-line distance, not a flood interpolation',()=>{
  const gauges=parseRain({ok:true,data:{stations:[station,{...station,id:'near',lat:13.76},{...station,id:'far',lat:14.15}]}}).stations;
  const near=nearbyGauges(gauges,{lat:13.75,lng:100.5});assert.deepEqual(near.map(s=>s.id),['s1','near']);assert.equal(near[0].distanceKm,0);assert.ok(near[1].distanceKm>1&&near[1].distanceKm<1.2);
});
test('DDS retains dated MSL reference and rejects missing levels instead of zero',()=>{
  const j=parseBulletin({source:'Bangkok DDS',bulletin:{date:'2026-09-25',stale:true,stations:[{name:'Canal',levelMsl:-0.04,criticalMsl:0.4,observedAt:'2026-09-25T07:00:00+07:00'},{name:'Missing',levelMsl:null,criticalMsl:1}]}});
  assert.equal(j.stations.length,1);assert.equal(j.stations[0].level,-0.04);assert.equal(j.stale,true);assert.equal(j.date,'2026-09-25');assert.throws(()=>parseBulletin({}));
});
test('DDS briefing proxies structurally, failing loudly on wrong shapes', async () => {
  const { normalizeBulletin, floodBulletinResponse } = await import('../worker/flood.ts');
  const raw = { source: 'Bangkok DDS', stale: true, errors: { roads: 'DDS road total mismatch' },
    bulletin: { date: '2026-09-25', fetchedAt: '2026-09-26T01:00:00Z', stale: true,
      stations: [{ name: 'ปตร.คลองสอง', levelMsl: 1.65, criticalMsl: 1.8, observedAt: '2026-09-25T07:00:00+07:00' }, { name: 'No level', levelMsl: null, criticalMsl: 1 }] },
    roads: { records: [{ id: 'r1', district: 'จตุจักร', road: 'พหลโยธิน', location: 'BTSเกษตร', depthCm: '20', lengthM: 300, floodedAt: '2026-09-25T15:45:00+07:00', clearedAt: null, status: 'clearance-unrecorded' }, { noId: true }] },
    rain: [{ name_th: 'คลองลาดพร้าว', lat: 13.8, lng: 100.6, obs_time: '2026-09-27 17:00', age_min: 30, rain_1h: 5, rain_24h: 40, data_confidence: 'high' }] };
  const d = normalizeBulletin(raw);
  assert.equal(d.stations.length, 1);
  assert.equal(d.roads.length, 1);
  assert.equal(d.roads[0].depthCm, 20);
  assert.equal(d.roads[0].clearedAt, null);
  assert.equal(d.rain.length, 1);
  assert.equal(d.errors.roads, 'DDS road total mismatch');
  assert.throws(() => normalizeBulletin({ source: 'Someone else' }));
  assert.throws(() => normalizeBulletin(null));
  const original = globalThis.fetch;
  globalThis.fetch = async () => Response.json(raw);
  try {
    const ok = await (await floodBulletinResponse()).json();
    assert.equal(ok.ok, true);
    assert.equal(ok.data.roads.length, 1);
  } finally { globalThis.fetch = original; }
  globalThis.fetch = async () => new Response('down', { status: 502 });
  try {
    const down = await (await floodBulletinResponse()).json();
    assert.equal(down.ok, false);
    assert.match(down.reason, /HTTP 502/);
  } finally { globalThis.fetch = original; }
});
test('proxied roads sort clearance-unknown first and never invent clearance', async () => {
  const { parseProxiedBulletin } = await import('../app/flood/context-data.ts');
  const env = { ok: true, fetchedAt: '2026-09-27T17:20:00Z', data: { date: '2026-09-25', bulletinFetchedAt: '2026-09-26T01:00:00Z', stale: true, errors: {},
    stations: [{ name: 'C', level: 1, critical: 2, observedAt: null }],
    roads: [
      { id: 'a', road: 'Cleared Rd', floodedAt: '2026-09-25T16:40:00+07:00', clearedAt: '2026-09-25T18:05:00+07:00', status: 'reported-cleared' },
      { id: 'b', road: 'Unknown Rd', floodedAt: '2026-09-24T03:30:00+07:00', clearedAt: null, status: 'clearance-unrecorded' },
      { id: 'a', road: 'dup' },
    ] } };
  const j = parseProxiedBulletin(env);
  assert.deepEqual(j.roads.map((r) => r.id), ['b', 'a']);
  assert.equal(j.roads[0].clearedAt, null);
  assert.equal(j.stale, true);
  assert.throws(() => parseProxiedBulletin({ ok: false, reason: 'down' }));
});
test('DDS road copy keeps its own age, separately from a freshly retrieved canal bulletin', async () => {
  const { floodBulletinResponse } = await import('../worker/flood.ts');
  const { parseProxiedBulletin } = await import('../app/flood/context-data.ts');
  const original = globalThis.fetch;
  const roadTime = '2026-09-26T03:00:00Z';
  const raw = {source:'Bangkok DDS',bulletin:{date:'2026-09-27',fetchedAt:'2026-09-27T12:00:00Z',stale:false,
    stations:[{name:'Canal',levelMsl:0,criticalMsl:1,observedAt:'2026-09-26T01:00:00Z'}]},
    roads:{records:[{id:'r1',depthCm:0}],fetchedAt:roadTime,stale:true}};
  globalThis.fetch = async () => Response.json(raw);
  try {
    const res = await floodBulletinResponse();
    assert.equal(res.status, 200);
    const wire = await res.json();
    assert.equal(wire.data.stale, true); // legacy aggregate remains conservative
    const view = parseProxiedBulletin(wire);
    assert.equal(view.bulletin.stale, false);
    assert.equal(view.bulletin.stations[0].observedAt, '2026-09-26T01:00:00.000Z');
    assert.equal(view.bulletin.stations[0].level, 0);
    assert.equal(view.roadsFetchedAt, '2026-09-26T03:00:00.000Z');
    assert.equal(view.roadsState, 'previous');
    assert.equal(view.roads[0].depthCm, 0);
  } finally { globalThis.fetch = original; }
});
test('DDS distinguishes a reported zero, missing road extract and total outage', async () => {
  const { floodBulletinResponse } = await import('../worker/flood.ts');
  const { parseProxiedBulletin } = await import('../app/flood/context-data.ts');
  const original = globalThis.fetch;
  const base = {source:'Bangkok DDS',bulletin:{stations:[],stale:false}};
  const fetchedAt = '2026-09-27T12:00:00Z';
  try {
    for (const [roads,errors,expected] of [
      [{records:[],fetchedAt,stale:false}, {}, 'reported'],
      [{records:[],fetchedAt,stale:true}, {}, 'unavailable'],
      [{records:[{}],fetchedAt}, {}, 'unavailable'],
      [undefined, {}, 'unavailable'],
      [{records:[],fetchedAt}, {roads:'extract failed'}, 'unavailable'],
      [{records:[{id:'old'}],fetchedAt}, {roads:'extract failed'}, 'previous'],
      [{records:[{id:'valid'},{id:'  '}],fetchedAt}, {}, 'previous'],
      [{records:[]}, {}, 'unavailable'],
    ]) {
      globalThis.fetch = async () => Response.json({...base,roads,errors});
      const response = await floodBulletinResponse();
      assert.equal(response.status, 200);
      const view = parseProxiedBulletin(await response.json());
      assert.equal(view.roadsState, expected);
    }
    for (const failure of [
      () => new Response('down',{status:502}),
      () => new Response('not-json'),
      () => Response.json({source:'Unexpected source'}),
    ]) {
      globalThis.fetch = async () => failure();
      const response = await floodBulletinResponse();
      assert.equal(response.status,503);
      assert.equal(response.headers.get('cache-control'),'no-store');
      const data = await response.json();
      assert.equal(data.ok,false);
      assert.equal(data.data,undefined);
    }
  } finally { globalThis.fetch = original; }
});
test('recurrence snapshot is licensed, dated and shaped', async () => {
  const { readFileSync } = await import('node:fs');
  const s = JSON.parse(readFileSync(new URL('../public/data/flood-road-recurrence.json', import.meta.url), 'utf8'));
  assert.match(s.licence, /Creative Commons/i);
  assert.ok(Date.parse(s.fetchedAt) > Date.parse('2026-09-01'));
  assert.ok(s.roads.length > 100);
  for (const r of s.roads.slice(0, 20)) {
    assert.ok(r.district && r.road && Array.isArray(r.years) && r.years.length >= 1);
    assert.ok(Number.isInteger(r.events) && r.events >= r.years.length);
  }
  assert.ok(s.roads[0].years.length >= s.roads[Math.min(10, s.roads.length - 1)].years.length, 'sorted by recurrence');
});

test('flooded roads: shape-checked, outside-Bangkok and malformed stretches dropped, no false calm', async () => {
  const { normalizeRoads, roadsAreFresh } = await import('../app/flood/roads.ts');
  const line = { type: 'Feature', geometry: { type: 'LineString', coordinates: [[100.6, 13.75], [100.601, 13.751]] },
    properties: { road: 'ถนนลาดพร้าว', n: 2, traffy: 2, itic: 0, dds: 0, depth: 4, depthEn: 'knee', depthTh: 'หัวเข่า', closed: false, latest: '2026-09-27T11:00:00Z', score: 0.6, placed: 'report' } };
  const raw = { tool: 'flood-roads', fetchedAt: '2026-09-27T12:00:00Z', sources: { traffy: { ok: true, count: 900, error: null } },
    roads: { features: [line, { ...line, geometry: { type: 'LineString', coordinates: [[10, 10], [11, 11]] } }, { ...line, properties: { ...line.properties, score: 7 } }, { ...line, geometry: { type: 'Point', coordinates: [100.6, 13.75] } }] },
    heat: { features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [100.6, 13.75] }, properties: { w: 0.8, n: 3 } }, { type: 'Feature', geometry: { type: 'Point', coordinates: [100.6, 13.75] }, properties: { w: -1 } }] } };
  const j = normalizeRoads(raw);
  assert.equal(j.stretches, 1); assert.equal(j.heat.features.length, 1); assert.equal(j.roads.features[0].properties.depthEn, 'knee');
  assert.equal(j.sources.traffy.count, 900);
  for (const bad of [null, {}, { tool: 'other' }, { ...raw, fetchedAt: 'yesterday' }, { ...raw, roads: {} }]) assert.throws(() => normalizeRoads(bad));
  assert.equal(roadsAreFresh(raw.fetchedAt, now), true); assert.equal(roadsAreFresh(raw.fetchedAt, now + 21 * 60000), false); assert.equal(roadsAreFresh(null, now), false);
});

test('all eight water relays preserve upstream age and source instead of refreshing stale copies',async()=>{
  const routes=[
    [waterCanalGatesResponse,'canal-gates'],[waterRoadsFloodedResponse,'roads-flooded'],
    [waterDamsResponse,'dams'],[waterEmergencyPointsResponse,'emergency-points'],
    [waterAlertsResponse,'alerts'],[waterNewsWatchResponse,'news-watch'],
    [waterSourcesHealthResponse,'sources-health'],[waterRoadsXrefResponse,'roads-xref'],
  ];
  const upstream={ok:true,fetchedAt:'2020-01-01T00:00:00Z',fetched_at:'2020-01-01T00:00:00Z',source:'BMA original record',stale:true,data:{observedAt:null,value:0}};
  const original=globalThis.fetch;
  try{
    for(const [handler,path]of routes){
      globalThis.fetch=async(url)=>{
        assert.equal(url,`https://atlas.nonarkara.org/api/water/bkk/${path}`);
        return Response.json(upstream);
      };
      const r=await handler();
      assert.equal(r.status,200);
      assert.deepEqual(await r.json(),upstream);
      assert.equal(r.headers.get('Cache-Control'),'public, max-age=60');
      assert.ok(Number.isFinite(Date.parse(r.headers.get('x-bkkx-relayed-at'))));
      assert.equal(r.headers.get('x-bkkx-upstream'),`https://atlas.nonarkara.org/api/water/bkk/${path}`);
    }
  }finally{globalThis.fetch=original;}
});

test('water relay cannot turn missing or invalid upstream freshness into a current reading',async()=>{
  const original=globalThis.fetch;
  try{
    for(const upstream of [{ok:true,data:[]},{ok:true,fetchedAt:null,source:null},{ok:true,fetchedAt:'unknown',source:'archive'}]){
      globalThis.fetch=async()=>Response.json(upstream);
      const r=await waterAlertsResponse();
      const body=await r.json();
      assert.deepEqual(body,upstream);
      assert.equal(Object.hasOwn(body,'fetchedAt'),Object.hasOwn(upstream,'fetchedAt'));
    }
  }finally{globalThis.fetch=original;}
});

test('water relay preserves source-declared failure and rejects unreadable upstream responses',async()=>{
  const original=globalThis.fetch;
  try{
    const upstream={ok:false,fetchedAt:null,source:'BMA',reason:'missing observation'};
    globalThis.fetch=async()=>Response.json(upstream);
    const declared=await waterAlertsResponse();
    assert.equal(declared.status,200);
    assert.deepEqual(await declared.json(),upstream);
    for(const response of [()=>new Response('down',{status:502}),()=>new Response('not json'),()=>Response.json(null),()=>Response.json([])]){
      globalThis.fetch=async()=>response();
      const r=await waterAlertsResponse();
      assert.equal(r.status,503);
      assert.equal(r.headers.get('Cache-Control'),'no-store');
      const body=await r.json();
      assert.equal(body.ok,false);
      assert.match(body.reason,/Water data unavailable/);
    }
  }finally{globalThis.fetch=original;}
});

test('a shared ThaiWater warning table is dated by its age, and failures are never shared',async()=>{
  const original=globalThis.fetch;
  let init;
  try{
    globalThis.fetch=async(_url,options)=>{
      init=options;
      return Response.json({result:'OK',data:[]},{headers:{age:'240'}});
    };
    const before=Date.now();
    const body=await (await handleLiveThaiwaterWarnings()).json();
    assert.equal(body.ok,true);
    assert.ok(Date.parse(body.fetchedAt)<=before-239000,'a four-minute-old table must not be stamped as fetched now');
    assert.ok(init.cf.cacheTtlByStatus['200-299']>0);
    assert.ok(init.cf.cacheTtlByStatus['300-599']<0);
  }finally{globalThis.fetch=original;}
});
