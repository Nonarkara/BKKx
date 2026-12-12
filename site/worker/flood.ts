import {normalizeTraffic} from '../app/flood/evidence.ts';
import {normalizeRoads} from '../app/flood/roads.ts';
import {observationTime,type DdsRoadsState} from '../app/flood/context-data.ts';
const DDS_BRIEFING='https://flood.nonarkara.org/api/dds/briefing';
export async function floodEvidenceResponse():Promise<Response> {
  try {
    const r=await fetch('https://flood.nonarkara.org/api/traffic',{signal:AbortSignal.timeout(10000)});
    if(!r.ok)throw Error('Upstream unavailable');
    return Response.json(normalizeTraffic(await r.json()),{headers:{'Cache-Control':'public, max-age=60'}});
  } catch {
    return Response.json({error:'Flood reports unavailable; absence does not mean safe.'},{status:503,headers:{'Cache-Control':'no-store'}});
  }
}
// The DDS morning bulletin, proxied same-origin like every other live feed:
// the browser must not depend on a third host at incident time, and visitor
// IPs must not reach it on every page view. Roads, rain and bulletin pass
// through structurally validated but otherwise untouched — this route is a
// pipe with a shape check, not an editor. Anything unreadable is a 503 with
// a reason, never a trimmed or zeroed bulletin.
export type DdsBulletin = {
  ok:boolean;fetchedAt:string;source:string;
  data?:{date:string|null;bulletinFetchedAt:string|null;stale:boolean;bulletinStale:boolean;errors:Record<string,string>;
    roadsFetchedAt:string|null;roadsState:DdsRoadsState;
    stations:{name:string;level:number;critical:number;observedAt:string|null}[];
    roads:{id:string;date:string|null;district:string|null;road:string|null;location:string|null;depthCm:number|null;lengthM:number|null;lanes:string|null;floodedAt:string|null;clearedAt:string|null;status:string}[];
    rain:{name:string;lat:number|null;lng:number|null;obsTime:string|null;ageMin:number|null;rain1h:number|null;rain24h:number|null;confidence:string|null}[]};
  reason?:string;
};
const finite=(v:unknown):number|null=>typeof v==='number'&&Number.isFinite(v)?v:null;
const cleanText=(v:unknown):string|null=>typeof v==='string'&&v.trim()?v.trim():null;
export function normalizeBulletin(raw:unknown):DdsBulletin['data']{
  if(!raw||typeof raw!=='object')throw Error('DDS bulletin is not an object');
  const r=raw as Record<string,unknown>;
  if(r.source!=='Bangkok DDS')throw Error('DDS bulletin from an unexpected source');
  const b=(r.bulletin&&typeof r.bulletin==='object'?r.bulletin:{}) as Record<string,unknown>;
  if(!Array.isArray(b.stations))throw Error('DDS bulletin carries no canal stations');
  const stations:NonNullable<DdsBulletin['data']>['stations'] = [];
  for(const v of b.stations){
    if(!v||typeof v!=='object')continue;
    const s=v as Record<string,unknown>,level=finite(s.levelMsl),critical=finite(s.criticalMsl),name=cleanText(s.name);
    if(!name||level===null||critical===null)continue;
    stations.push({name,level,critical,observedAt:cleanText(s.observedAt)});
  }
  const roads:NonNullable<DdsBulletin['data']>['roads'] = [];
  const rr=r.roads&&typeof r.roads==='object'?(r.roads as Record<string,unknown>):{};
  const roadRows=Array.isArray(rr.records)?rr.records:null;
  if(roadRows)for(const v of roadRows){
    if(!v||typeof v!=='object')continue;
    const s=v as Record<string,unknown>,id=cleanText(s.id);
    if(!id)continue;
    roads.push({id,date:cleanText(s.date),district:cleanText(s.district),road:cleanText(s.road),location:cleanText(s.location),
      depthCm:finite(s.depthCm)??(typeof s.depthCm==='string'&&s.depthCm.trim()!==''&&Number.isFinite(Number(s.depthCm))?Number(s.depthCm):null),
      lengthM:finite(s.lengthM)??(typeof s.lengthM==='string'&&s.lengthM.trim()!==''&&Number.isFinite(Number(s.lengthM))?Number(s.lengthM):null),
      lanes:cleanText(s.lanes),floodedAt:cleanText(s.floodedAt),clearedAt:cleanText(s.clearedAt)??null,status:cleanText(s.status)??'unknown'});
  }
  const rain:NonNullable<DdsBulletin['data']>['rain'] = [];
  if(Array.isArray(r.rain))for(const v of r.rain){
    if(!v||typeof v!=='object')continue;
    const s=v as Record<string,unknown>,name=cleanText(s.name_th)??cleanText(s.name_en);
    if(!name)continue;
    const lat=finite(s.lat),lng=finite(s.lng);
    rain.push({name,lat,lng,obsTime:cleanText(s.obs_time),ageMin:finite(s.age_min),
      rain1h:finite(s.rain_1h),rain24h:finite(s.rain_24h),confidence:cleanText(s.data_confidence)});
  }
  const errs=r.errors&&typeof r.errors==='object'?r.errors:{};
  const errors:Record<string,string>={};
  for(const[k,v]of Object.entries(errs))if(typeof v==='string'&&v)errors[k]=v;
  const roadsFetchedAt=observationTime(rr.fetchedAt);
  const overallStale=r.stale===true;
  const incompleteRoads=!roadRows||roads.length!==roadRows.length||!roadsFetchedAt||
    overallStale||rr.stale===true||Boolean(errors.roads);
  // An actual empty extract is evidence of zero records in that window.
  // A stale, missing or unreadable extract is not an observed zero.
  const roadsState:DdsRoadsState=incompleteRoads?(roads.length?'previous':'unavailable'):'reported';
  return {date:cleanText(b.date),bulletinFetchedAt:cleanText(b.fetchedAt),
    stale:overallStale||b.stale===true||roadsState!=='reported',
    bulletinStale:overallStale||b.stale===true,roadsFetchedAt,roadsState,errors,stations,roads,rain};
}
export async function floodBulletinResponse():Promise<Response>{
  const fetchedAt=new Date().toISOString();
  const unavailable=(reason:string)=>Response.json({ok:false,fetchedAt,source:DDS_BRIEFING,reason},
    {status:503,headers:{'Cache-Control':'no-store'}});
  try{
    const r=await fetch(DDS_BRIEFING,{signal:AbortSignal.timeout(10000),headers:{accept:'application/json','user-agent':'BKKx/1.0 (+https://bkk.nonarkara.org)'}});
    if(!r.ok)return unavailable(`DDS briefing returned HTTP ${r.status}. Dated canal and road records are unavailable; this says nothing about current water.`);
    const data=normalizeBulletin(await r.json());
    return Response.json({ok:true,fetchedAt,source:DDS_BRIEFING,data},{headers:{'Cache-Control':'public, max-age=900, s-maxage=900, stale-while-revalidate=3600','x-bkkx-live':'hit'}});
  }catch{
    return unavailable('DDS briefing unavailable or unreadable. Dated records are unavailable; this says nothing about current water.');
  }
}

// Flooded roads: the engine runs on atlas.nonarkara.org (it holds the
// OpenStreetMap road index and the cron). Proxied same-origin like the
// other flood feeds, shape-checked, never trimmed into a false calm.
const FLOOD_ROADS='https://atlas.nonarkara.org/api/flood/roads';
export async function floodRoadsResponse():Promise<Response>{
  try{
    const r=await fetch(FLOOD_ROADS,{signal:AbortSignal.timeout(15000),headers:{accept:'application/json','user-agent':'BKKx/1.0 (+https://bkk.nonarkara.org)'}});
    if(!r.ok)throw Error(`HTTP ${r.status}`);
    return Response.json(normalizeRoads(await r.json()),{headers:{'Cache-Control':'public, max-age=60'}});
  }catch(e){
    return Response.json({error:`Flooded roads unavailable (${(e as Error)?.message??'unknown'}); absence does not mean dry streets.`},{status:503,headers:{'Cache-Control':'no-store'}});
  }
}

// Water endpoints proxied from atlas.nonarkara.org (the operational city twin).
// BKKx is the heritage/cultural site; water data lives on atlas. Proxying
// same-origin keeps visitor IPs off third hosts and gives BKKx readers
// real-time water data without cross-origin fetches.
// Preserve upstream timestamps and source attribution, including absent or
// unknown ages. A successful relay is not a new observation. Relay metadata
// belongs in separate headers, never over the source payload's fields.
const WATER_ENDPOINTS:Record<string,string>={
  canalGates:'/api/water/bkk/canal-gates',
  roadsFlooded:'/api/water/bkk/roads-flooded',
  dams:'/api/water/bkk/dams',
  emergencyPoints:'/api/water/bkk/emergency-points',
  alerts:'/api/water/bkk/alerts',
  newsWatch:'/api/water/bkk/news-watch',
  sourcesHealth:'/api/water/bkk/sources-health',
  roadsXref:'/api/water/bkk/roads-xref',
};
const ATLAS_BASE='https://atlas.nonarkara.org';
async function proxyWater(path:string):Promise<Response>{
  try{
    const r=await fetch(`${ATLAS_BASE}${path}`,{signal:AbortSignal.timeout(15000),headers:{accept:'application/json','user-agent':'BKKx/1.0 (+https://bkk.nonarkara.org)'}});
    if(!r.ok)throw Error(`atlas HTTP ${r.status}`);
    const body:unknown=await r.json();
    if(!body||typeof body!=='object'||Array.isArray(body))throw Error('atlas JSON is not an object');
    return Response.json(body,{headers:{'Cache-Control':'public, max-age=60',
      'x-bkkx-relayed-at':new Date().toISOString(),'x-bkkx-upstream':`${ATLAS_BASE}${path}`}});
  }catch(e){
    return Response.json({ok:false,fetchedAt:new Date().toISOString(),source:`atlas.nonarkara.org${path}`,reason:`Water data unavailable (${(e as Error)?.message??'unknown'}).`},{status:503,headers:{'Cache-Control':'no-store'}});
  }
}
export async function waterCanalGatesResponse():Promise<Response>{return proxyWater(WATER_ENDPOINTS.canalGates);}
export async function waterRoadsFloodedResponse():Promise<Response>{return proxyWater(WATER_ENDPOINTS.roadsFlooded);}
export async function waterDamsResponse():Promise<Response>{return proxyWater(WATER_ENDPOINTS.dams);}
export async function waterEmergencyPointsResponse():Promise<Response>{return proxyWater(WATER_ENDPOINTS.emergencyPoints);}
export async function waterAlertsResponse():Promise<Response>{return proxyWater(WATER_ENDPOINTS.alerts);}
export async function waterNewsWatchResponse():Promise<Response>{return proxyWater(WATER_ENDPOINTS.newsWatch);}
export async function waterSourcesHealthResponse():Promise<Response>{return proxyWater(WATER_ENDPOINTS.sourcesHealth);}
export async function waterRoadsXrefResponse():Promise<Response>{return proxyWater(WATER_ENDPOINTS.roadsXref);}
