#!/usr/bin/env node
// Deterministic browser check for the served Flood Edition. Fixtures never go
// to a production host. Use the compiled site's localhost Worker.
import assert from 'node:assert/strict';
import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {chromiumMapArgs,compositorShot} from './lib/compositor.mjs';
import {accessibilityControls} from './lib/accessibility-controls.mjs';

const [base = 'http://127.0.0.1:43172', out = '/tmp/bkkx-dds-browser'] = process.argv.slice(2);
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(new URL(base).hostname), 'Use a local build, never production');
mkdirSync(out, {recursive: true});
const browser = await chromium.launch({executablePath:process.env.CHROME, args:chromiumMapArgs});
const report = [];
const limit = 10000;
const fetchedAt = '2026-12-12T01:30:00.000Z';
const day = '2026-12-12';
const road = {id:'fixture-dds-road', district:'เขตทดสอบ', road:'DDS fixture road', depthCm:0,
  floodedAt:'2026-12-12T01:00:00.000Z', clearedAt:null, status:'clearance-unrecorded'};
const names = {
  th:{summary:'ถนนที่ สนน. รายงานว่าท่วม', refresh:'ตรวจอีกครั้ง', date:'ดึงสำเนารายงานถนนเมื่อ',
    empty:'ไม่มีบันทึกถนนในช่วงรายงานนี้', unavailable:'ไม่มีข้อมูลรายงานถนน', previous:'สำเนาเก่าหรือไม่ครบ',
    warning:'ไม่ได้แปลว่าถนนแห้ง', caution:'ไม่ใช่การบอกว่าเส้นไหนผ่านได้'},
  en:{summary:'Roads DDS reported flooded', refresh:'Refresh', date:'Road copy retrieved',
    empty:'No road records in this bulletin window', unavailable:'Road records unavailable', previous:'Older or incomplete copy',
    warning:'not evidence of dry roads', caution:'not passability advice'},
};

try {
  for (const width of [390,1440]) for (const lang of ['th','en']) {
    const locale = lang === 'th' ? 'th-TH' : 'en-GB';
    const list = names[lang];
    const ctx = await browser.newContext({viewport:{width,height:width===390?844:900},
      deviceScaleFactor:1, hasTouch:width===390, isMobile:width===390, locale, reducedMotion:'reduce', timezoneId:'Asia/Bangkok'});
    try {
      const page = await ctx.newPage();
      let fixture = 'good';
      await page.route('**/api/flood/bulletin', async route => {
        if (fixture==='outage') return route.fulfill({status:503,json:{ok:false},headers:{'cache-control':'no-store'}});
        const noRoads=fixture==='missing';
        return route.fulfill({json:{ok:true,fetchedAt:new Date().toISOString(),data:{
          date:day, bulletinFetchedAt:fetchedAt, bulletinStale:false, stations:[], stale:noRoads,
          errors:noRoads?{roads:'fixture: missing extract'}:{},
          roadsFetchedAt:noRoads?null:fetchedAt, roadsState:noRoads?'unavailable':'reported',
          roads:fixture==='good'?[road]:[],
        }}});
      });
      await page.route('**/api/flood/evidence', route=>route.fulfill({json:{fetchedAt:new Date().toISOString(),reports:[]}}));
      await page.route('**/api/flood/roads', route=>route.fulfill({status:503,json:{ok:false}}));
      await page.route('**/api/live/rain', route=>route.fulfill({json:{ok:true,data:{stations:[]}}}));
      const [response, bulletin] = await Promise.all([
        page.goto(`${base}/flood`,{waitUntil:'domcontentloaded',timeout:limit}),
        page.waitForResponse(r=>new URL(r.url()).pathname==='/api/flood/bulletin',{timeout:limit}),
      ]);
      assert.equal(response?.status(),200);
      assert.equal(bulletin.status(),200);
      if(lang==='en') {
        const switcher = page.locator('.flood-rail header').getByRole('button',{name:'English'});
        await switcher.click({timeout:limit});
        await page.locator('.flood-rail').getByRole('heading',{name:'Bangkok · Flood watch'}).waitFor({timeout:limit});
      }
      const summary = page.locator('.flood-context summary').filter({hasText:list.summary});
      const section = summary.locator('..');
      await section.getByText(road.road,{exact:false}).waitFor({state:'attached',timeout:limit});
      await summary.focus({timeout:limit});
      await page.keyboard.press('Enter');
      assert.equal(await section.evaluate(el=>el.open),true);
      const visible = text => section.getByText(text,{exact:false}).waitFor({state:'visible',timeout:limit});
      await visible(road.road);
      await visible('0 cm');
      await visible(list.caution);
      const date = new Date(fetchedAt).toLocaleString(locale,{timeZone:'Asia/Bangkok',dateStyle:'short',timeStyle:'short'});
      await visible(date);
      const ax = await accessibilityControls(page);
      assert.equal(ax.unnamed.length,0,`Unnamed exposed controls: ${JSON.stringify(ax.unnamed)}`);
      const refresh = page.locator('.flood-actions').getByRole('button',{name:list.refresh,exact:true});

      async function change(next, status, message, mustNotShow) {
        fixture=next;
        const [result] = await Promise.all([
          page.waitForResponse(r=>new URL(r.url()).pathname==='/api/flood/bulletin',{timeout:limit}),
          refresh.click({timeout:limit}),
        ]);
        assert.equal(result.status(),status);
        await visible(message);
        assert.equal(await section.getByText(mustNotShow,{exact:false}).count(),0);
      }
      await change('outage',503,list.previous,list.empty);
      await visible(road.road);
      await visible(date);
      await section.getByText(list.previous,{exact:false}).evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
      const shot = join(out,`${width}-${lang}-previous.png`);
      // Capture the open decision. A capture timeout is a test failure.
      writeFileSync(shot,await compositorShot(ctx,page,limit));
      await change('empty',200,list.empty,list.unavailable);
      await visible(list.warning);
      assert.equal(await section.getByText(road.road,{exact:false}).count(),0);
      await change('missing',200,list.unavailable,list.empty);
      await visible(list.warning);
      report.push({width,lang,cases:['503 retains dated row','valid empty','missing'],ax,shot});
      writeFileSync(join(out,'dds-browser.json'),JSON.stringify(report,null,2)+'\n');
      console.log(`${width} ${lang}: transitions pass; ${ax.unnamed.length}/${ax.controls} unnamed AX controls`);
    } finally { await ctx.close(); }
  }
} finally { await browser.close(); }
