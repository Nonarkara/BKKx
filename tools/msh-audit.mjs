#!/usr/bin/env node
// msh-audit.mjs — measure every public BKKx route against MSH §6.
//
// The law (docs/MSH-LAW.md, §6) requires five things per viewport, for the
// real interface, at 390 / 1024 / 1440:
//
//   chrome cost · task visibility · geometry failures · hierarchy · preservation
//
// "Source scans and successful builds cannot prove a visual pass." So this
// drives a real browser, measures the rendered geometry, and writes
// screenshots next to the numbers. A route that renders nothing is reported
// as UNVERIFIED, never as a pass.
//
// Usage:
//   node msh-audit.mjs --base=http://localhost:8788 --out=/tmp/bkkx-msh
//   node msh-audit.mjs --base=https://bkk.nonarkara.org --only=/,/heritage
//
// It vendors tools/slop-lint.mjs for the AI-slop half of the house rules and
// adds the MSH-specific measurements the linter does not make: what the
// chrome costs, whether the task is on the screen, what geometry failed, what
// the hierarchy is, and what survived the change.
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { measureDom, pixelStats, score, applyRuleWaivers } from './slop-lint.mjs';
import { auditBlocked, landmarkMatches, mapPaintEvidence } from './lib/map-audit-evidence.mjs';
import { chromiumMapArgs, compositorShot } from './lib/compositor.mjs';
import { accessibilityControls } from './lib/accessibility-controls.mjs';

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const BASE = arg('base', 'http://localhost:8788').replace(/\/$/, '');
const OUT = arg('out', '/tmp/bkkx-msh');
const ONLY = arg('only', '');
const SHOTS = args.includes('--shots');
const SETTLE = Number(arg('settle', '3500'));
const REQUIRED_MAPS = new Set(['/', '/atlas/historic-core']);
// Reviewed BKKx record identifiers, not inferred from the card being tested.
// The default camera can crop different places on phones and desktop.
const LANDMARKS = [
  ['The Grand Palace & Emerald Buddha Temple','FA-BKK-001'],
  ['Wat Phra Chetuphon (Wat Pho)','FA-BKK-002'],
  ['Wat Arun Ratchawararam','FA-BKK-003'],
  ['The Giant Swing (Sao Chingcha)','FA-BKK-004'],
  ['Wat Suthat Thepwararam','FA-BKK-005'],
  ['Phra Sumen Fort','FA-BKK-006'],
  ['Mahakan Fort','FA-BKK-007'],
  ['National Museum Bangkok (Former Front Palace / Wang Na)','FA-BKK-008'],
  ['Wat Bowonniwet Vihara','FA-BKK-009'],
  ['Wat Saket & The Golden Mount (Phu Khao Thong)','FA-BKK-010'],
  ['Wat Ratchanaddaram & Loha Prasat','FA-BKK-011'],
  ['Wat Ratchabophit Sathitmahasimaram','FA-BKK-012'],
  ['Wat Prayurawongsawat (Wat Prayoon)','FA-BKK-013'],
  ['Santa Cruz Church (Kudi Chin)','FA-BKK-014'],
  ['Saranrom Palace & Garden','FA-BKK-015'],
  ['Bang Khun Phrom Palace','FA-BKK-016'],
].map(([name,id])=>({name,id}));
const FRAME = '.atlas-shell-map iframe';

const VIEWPORTS = [
  { name: 'phone', w: 390, h: 844 },
  { name: 'tablet', w: 1024, h: 900 },
  { name: 'desktop', w: 1440, h: 900 },
];

/**
 * What each route is FOR, and the selector for the information and the action
 * a visitor came for. MSH §6 asks whether "the primary information and
 * action are visible together" — that is a claim about a page's purpose, so
 * it cannot be answered by a generic selector.
 */
const TASKS = [
  { re: /^\/$/, label: 'the 3D heritage map', info: 'iframe, .maplibregl-map', action: 'a[href], button' },
  // NOTE: only the generic site shell renders <main> — the essay, register,
  // war-room, dossier and walk shells render their own roots, so 'main'
  // selectors found nothing and the task test reported failures that were
  // the instrument's own. Roots below are real.
  // The register, essay and map shells don't render a <main> element (only
  // the generic site shell does), so 'main' selectors found nothing and the
  // task test reported a false "task not visible together". These name the
  // real roots.
  { re: /^\/heritage$/, label: 'the monument register', info: '.register-lede, .register-explorer', action: '.register-jump a, input, a[href^="/heritage/"]' },
  { re: /^\/heritage\//, label: 'one monument', info: 'h1', action: 'a[href]' },
  { re: /^\/areas\//, label: 'one quarter', info: 'h1', action: 'a[href], img' },
  { re: /^\/walks\//, label: 'one walk', info: 'h1', action: 'a[href], .maplibregl-map' },
  { re: /^\/rowhouses/, label: 'the rowhouse atlas', info: 'h1', action: 'a[href], .maplibregl-map' },
  { re: /^\/shophouses\/atlas/, label: 'the shophouse pressure map', info: '.maplibregl-map, .sh-lede h1', action: '.maplibregl-map, a[href]' },
  { re: /^\/shophouses$/, label: 'the shophouse research companion', info: '.sh-lede h1', action: '.sh-parts a' },
  { re: /^\/shophouses\/why/, label: 'the shophouse essay', info: '.sh-part-head h1, article', action: 'a[href], figure, svg' },
  { re: /^\/shophouses\/typology/, label: 'the typology library', info: 'h1', action: 'a[href], img' },
  { re: /^\/shophouses\/bible/, label: 'the reference artifacts', info: 'h1', action: 'a[href], svg, canvas' },
  { re: /^\/shophouses\/cluster\//, label: 'one documented cluster', info: 'h1', action: 'a[href], svg' },
  { re: /^\/shophouses\/fig\//, label: 'one figure', info: '.sh-part-head h1, figure', action: 'a[href]' },
  // the essay part pages carry their own header and prev/next nav. The
  // reading action is the masthead's way back to the contents (Essay →
  // /shophouses#essay and the wordmark), which sits on the first screen of
  // every page; the part-nav at the essay's end is the reader's flow, not
  // the first-screen action.
  { re: /^\/shophouses\/(read|why)/, label: 'the shophouse research companion', info: '.sh-part-head h1', action: '.sh-masthead nav a, .sh-wordmark' },
  { re: /^\/shophouses/, label: 'the shophouse research companion', info: '.sh-part-head h1, h1', action: '.sh-part-nav a, .sh-parts a, a[href]' },
  { re: /^\/atlas\//, label: 'the 3D atlas', info: '.maplibregl-map, canvas, main', action: '.maplibregl-map, button' },
  { re: /^\/warroom/, label: 'the live war room', info: 'h1', action: 'a[href], button, .maplibregl-map' },
  { re: /^\/datasets/, label: 'the dataset catalogue', info: 'h1, table', action: 'a[href]' },
  { re: /^\/about/, label: 'why the project exists', info: 'h1', action: 'a[href], img' },
  { re: /^\/case-for-bangkok/, label: 'the comparative dossier', info: 'h1', action: 'a[href], table' },
  { re: /^\/worlds/, label: 'the generated worlds', info: 'h1', action: 'a[href], img' },
  { re: /^\/flood/, label: 'the flood edition', info: 'h1', action: 'a[href], button' },
];

function taskFor(pathname) {
  for (const t of TASKS) if (t.re.test(pathname)) return t;
  return { label: 'the page', info: 'h1', action: 'a[href], button' };
}

/**
 * In-page measurement. One evaluate() call per viewport so the numbers and
 * the DOM state cannot drift apart.
 */
function mshMetrics() {
  const VW = innerWidth;
  const VH = innerHeight;
  const VA = VW * VH;
  const visible = (el) => {
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity < 0.05) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const path = (el) => {
    const bits = [];
    let n = el;
    for (let d = 0; n && d < 4 && bits.length < 4; d++, n = n.parentElement) {
      let s = n.tagName.toLowerCase();
      if (n.id) s += `#${n.id}`;
      else if (n.classList && n.classList.length) s += `.${[...n.classList].slice(0, 2).join('.')}`;
      bits.unshift(s);
    }
    return bits.join(' > ');
  };

  // ── chrome cost ─────────────────────────────────────────────────────────
  // Stacked fixed/sticky bands, plus the page's own top band. The number that
  // matters is the combined footprint, including the gaps between them.
  const chromeEls = [];
  let chromeSkipped = 0;
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.height < 2 || r.width < VW * 0.5) continue;
    // Chrome is a band, never a screen. The atlas runs a full-viewport
    // fixed control overlay over its map; measured as chrome it reported
    // "chrome takes 200% of the viewport" on a full-screen map app.
    if (r.height > VH * 0.9) { chromeSkipped++; continue; }
    // A textless fixed band carrying a map, image or canvas is the page's
    // hero, not chrome: /flood's hero map read as a 178px chrome band on
    // a phone. UI bands carry labels; content bands carry the payload.
    if (el.querySelector('img,canvas,iframe,video,[class*=map],[class*=leaflet]') && !(el.innerText || '').trim()) { chromeSkipped++; continue; }
    // A tool palette inside a map container is the map's instrument, not
    // page chrome: /flood's layer switcher is a fixed band clipped by
    // .atlas-map and counted as 178px of chrome on a phone.
    if (el.closest('.maplibregl-map, .leaflet-container, .atlas-map, [class*=deckgl]')) { chromeSkipped++; continue; }
    chromeEls.push({ el, r, cs });
  }
  // Group overlapping bands into rows so a header made of three stacked
  // elements is counted once, at its true height.
  const rows = [];
  for (const c of chromeEls.sort((a, b) => a.r.top - b.r.top || b.r.height - a.r.height)) {
    const row = rows.find((x) => c.r.top < x.bottom - 2 && c.r.bottom > x.top + 2);
    if (row) {
      row.top = Math.min(row.top, c.r.top);
      row.bottom = Math.max(row.bottom, c.r.bottom);
      row.els.push(c);
    } else {
      rows.push({ top: c.r.top, bottom: c.r.bottom, els: [c] });
    }
  }
  const topRows = rows.filter((r) => r.top < 220);
  const bottomRows = rows.filter((r) => r.bottom > VH - 90);
  const topPx = topRows.length ? Math.max(...topRows.map((r) => r.bottom)) : 0;
  const bottomPx = bottomRows.length ? Math.min(...bottomRows.map((r) => r.top)) : VH;
  const bottomH = bottomRows.length ? VH - Math.min(...bottomRows.map((r) => r.top)) : 0;
  // The non-sticky page header still costs the first screen.
  const headerEl = document.querySelector('header, [role="banner"]');
  const headerRect = headerEl && visible(headerEl) ? headerEl.getBoundingClientRect() : null;
  const pageHeaderPx = headerRect && headerRect.top < 12 ? headerRect.bottom : 0;
  const effectiveTop = Math.max(topPx, pageHeaderPx);

  // ── geometry failures ───────────────────────────────────────────────────
  // Element rects, not just documentElement.scrollWidth. The 2026-10-25 plan
  // recorded a 390px viewport whose children measured 673px wide while
  // scrollWidth reported no overflow — clipping masked the regression.
  const overflowing = [];
  const clipped = [];
  const smallTargets = [];
  const orphanGaps = [];
  const all = [...document.querySelectorAll('body *')];
  for (const el of all) {
    if (el.closest('svg') && el.tagName !== 'svg') continue;
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (r.right > VW + 1 || r.left < -1) {
      // Is an ancestor clipping it? Then the page "fits" but the content does not.
      let clippedBy = null;
      let p = el.parentElement;
      for (let d = 0; p && d < 12; d++, p = p.parentElement) {
        const pcs = getComputedStyle(p);
        if (pcs.overflowX !== 'visible' || pcs.overflow !== 'visible') { clippedBy = path(p); break; }
      }
      overflowing.push({
        sel: path(el),
        left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width),
        text: (el.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 48),
        clippedBy,
      });
    }
    // The sr-only pattern (clip: rect(0,0,0,0), 1px box) is a deliberate
    // accessibility device: a heading hidden from the screen, kept in the
    // tree. It is not a clip defect — the typology title uses it on phones
    // and read as a clipped text node for two runs.
    if (el.clientWidth <= 1 && el.clientHeight <= 1) continue;
    if (el.children.length === 0 && el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0) {
      const cs2 = cs;
      if (cs2.overflowX === 'hidden' || cs2.textOverflow === 'ellipsis' || cs2.overflow === 'hidden') {
        clipped.push({ sel: path(el), text: (el.innerText || '').trim().slice(0, 48), scrollW: el.scrollWidth, clientW: el.clientWidth });
      }
    }
    if (el.matches('a[href], button, input, select, textarea, [role="button"], [tabindex]:not([tabindex="-1"])')) {
      if (r.width < 24 || r.height < 24) {
        // WCAG 2.2 §2.5.8 excepts targets inline in a block of text, and the
        // map attribution control is a legal minimum the map owns. Record the
        // exemption so the remaining list is what a thumb actually misses.
        // Provenance lines and source notes are records; links inline in flowing
      // text are the WCAG 2.5.8 exception. A link that renders BLOCK — a
      // flex item in a column figcaption, like the war-room camera cards'
      // action links — is a control, not inline text, and takes the floor.
      const textContext = !!el.closest('p, figcaption, li, td, blockquote, small, [class*=provenance], [class*=source-note]');
      const blockified = !/^inline/.test(cs.display);
      const inline = textContext && !blockified;
        const attribution = !!el.closest('.maplibregl-ctrl-attrib, .maplibregl-ctrl-scale');
        smallTargets.push({ sel: path(el), w: Math.round(r.width), h: Math.round(r.height), inline, attribution, exempt: inline || attribution, text: (el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 32) });
      }
    }
  }

  // ── hierarchy ───────────────────────────────────────────────────────────
  const fontSizes = new Map();
  const heads = [];
  let textMass = 0;
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = tw.nextNode())) {
    const t = node.textContent.trim();
    if (!t || !node.parentElement) continue;
    if (node.parentElement.closest('script,style,noscript')) continue;
    const cs = getComputedStyle(node.parentElement);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    const fs = Math.round(parseFloat(cs.fontSize) * 2) / 2;
    fontSizes.set(fs, (fontSizes.get(fs) || 0) + t.length);
    textMass += t.length;
  }
  for (const h of document.querySelectorAll('h1,h2,h3,h4')) {
    if (!visible(h)) continue;
    const r = h.getBoundingClientRect();
    heads.push({ tag: h.tagName, size: Math.round(parseFloat(getComputedStyle(h).fontSize)), top: Math.round(r.top), text: (h.innerText || '').trim().slice(0, 40) });
  }
  const sortedSizes = [...fontSizes.entries()].sort((a, b) => b[1] - a[1]);
  const winner = sortedSizes[0]?.[0] ?? null;
  const winnerShare = textMass ? +(sortedSizes[0][1] / textMass).toFixed(2) : 0;

  // ── what is on the first screen ─────────────────────────────────────────
  const onFirstScreen = (el) => {
    const r = el.getBoundingClientRect();
    return r.top < VH && r.bottom > 0 && r.width > 0 && r.height > 0;
  };

  // ── map / data share of the first screen ────────────────────────────────
  const mapSel = '.maplibregl-map, .leaflet-container, iframe[src*="atlas"], canvas';
  let mapArea = 0;
  let mapRect = null;
  for (const el of document.querySelectorAll(mapSel)) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 120 || r.height < 80) continue;
    const a = Math.max(0, Math.min(r.right, VW) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, VH) - Math.max(r.top, 0));
    if (a > mapArea) { mapArea = a; mapRect = r; }
  }

  return {
    vw: VW, vh: VH,
    chrome: {
      topPx: Math.round(effectiveTop),
      topShare: +(effectiveTop / VH).toFixed(3),
      bottomPx: Math.round(bottomH),
      bottomShare: +(bottomH / VH).toFixed(3),
      combinedShare: +((effectiveTop + bottomH) / VH).toFixed(3),
      bands: rows.map((r) => ({ top: Math.round(r.top), height: Math.round(r.bottom - r.top), parts: r.els.length })),
      // E1: the full-viewport chrome skip is visible — a route that hid an
      // inflated full-height panel behind it would otherwise report clean.
      chromeSkipped,
    },
    geometry: {
      docOverflowX: document.documentElement.scrollWidth > VW + 2,
      overflowing: overflowing.slice(0, 12),
      // A record an ancestor already clips is contained — map tiles inside
      // their map, an image cropped inside its own overflow:hidden frame.
      // The sweep treats those as the page fitting; so does this. Only
      // records that reach the document edge count.
      overflowingCount: overflowing.filter((o) => !o.clippedBy).length,
      clipped: clipped.slice(0, 10),
      clippedCount: clipped.length,
      smallTargets: smallTargets.filter((s) => !s.exempt).slice(0, 10),
      smallTargetExemptCount: smallTargets.filter((s) => s.exempt).length,
      smallTargetCount: smallTargets.filter((s) => !s.exempt).length,
    },
    hierarchy: {
      distinctFontSizes: fontSizes.size,
      fontSizeHistogram: [...fontSizes.entries()].sort((a, b) => b[0] - a[0]).slice(0, 10).map(([s, m]) => ({ size: s, chars: m })),
      heads: heads.slice(0, 8),
      winnerSize: winner,
      winnerShare,
    },
    map: { share: +(mapArea / VA).toFixed(3), rect: mapRect ? { w: Math.round(mapRect.width), h: Math.round(mapRect.height), top: Math.round(mapRect.top) } : null },
    textChars: (document.body.innerText || '').length,
    firstScreenText: (() => {
      const tw2 = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let n2, c = 0;
      while ((n2 = tw2.nextNode())) {
        const t = n2.textContent.trim();
        if (!t || !n2.parentElement) continue;
        const r = n2.parentElement.getBoundingClientRect();
        if (r.top < VH && r.bottom > 0 && r.width > 0) c += t.length;
      }
      return c;
    })(),
  };
}

async function mapSample(page, path, state) {
  const root = path === '/' ? page.frameLocator(FRAME) : page;
  const canvas = root.locator('.atlas-map canvas.maplibregl-canvas').first();
  await canvas.waitFor({ state: 'visible', timeout: 12000 });
  state.canvas = true;
  const box = await canvas.boundingBox({timeout: 3000});
  const local = await canvas.evaluate((node) => {
    const r = node.getBoundingClientRect(), points = [];
    for (let row = 1; row < 12; row++) for (let col = 1; col < 12; col++) {
      const x = r.left + r.width * col / 12, y = r.top + r.height * row / 12;
      if (document.elementFromPoint(x, y) === node) points.push({x: x - r.left, y: y - r.top});
    }
    return points;
  });
  return { points: local.map(({x, y}) => ({x: x + box.x, y: y + box.y})), root };
}

async function openLandmark({root}, state) {
  const markers = root.locator('.bkkx-heritage-marker');
  await markers.first().waitFor({state:'attached',timeout:5000});
  const visibleNames = () => markers.evaluateAll((elements)=>elements.filter(el=>{
    const r=el.getBoundingClientRect();
    return r.width>0 && r.height>0 && el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
  }).map(el=>el.getAttribute('aria-label')));
  const fromNames = labels => LANDMARKS.find(({name})=>labels.some(label=>label?.startsWith(`Heritage site: ${name} (`)));
  let labels = await visibleNames();
  let expected = fromNames(labels);
  // On a narrow initial view a chapter marker can sit over a heritage pin.
  // Use the real zoom control to widen the view, never force a synthetic
  // click on a hidden/covered marker.
  const zoom = root.locator('.maplibregl-ctrl-zoom-out');
  for (let step=0; !expected && step<2 && await zoom.isVisible(); step++) {
    await zoom.click({timeout:4000});
    await new Promise(resolve=>setTimeout(resolve,700));
    labels = await visibleNames();
    expected = fromNames(labels);
  }
  state.reachable = labels;
  if (!expected) throw Error('No known heritage marker reachable in the map viewport');
  state.expected = expected;
  const pin = root.getByRole('button', { name: `Heritage site: ${expected.name} (`, exact:false });
  await pin.click({timeout: 7000});
  const card = root.getByRole('dialog', { name: /^Heritage Site:/ });
  await card.waitFor({state:'visible', timeout: 5000});
  const [heading, id] = await Promise.all([
    card.locator('h4').textContent({timeout: 3000}),
    card.locator('.heritage-reg-badge').textContent({timeout: 3000}),
  ]);
  state.record = { heading, id };
  state.selected = landmarkMatches(heading, id, expected);
}

async function measureRoute(browser, path, shotDir) {
  const task = taskFor(path);
  const result = { path, task: task.label, viewports: {} };
  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({
      viewport: { width: vp.w, height: vp.h },
      deviceScaleFactor: 1,
      isMobile: vp.w < 500,
      hasTouch: vp.w < 500,
      locale: 'th-TH',
      timezoneId: 'Asia/Bangkok',
      ignoreHTTPSErrors: true,
    });
    const page = await ctx.newPage();
    const rec = { viewport: `${vp.w}x${vp.h}` };
    if (REQUIRED_MAPS.has(path)) rec.map = {canvas: false, painted: false, selected: false};
    try {      const resp = await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded', timeout: 40000 });
      rec.status = resp ? resp.status() : null;
      rec.finalUrl = page.url();
      if (!resp?.ok()) throw new Error(`Navigation returned HTTP ${rec.status}`);
      await page.evaluate(() => Promise.race([document.fonts.ready, new Promise(r => setTimeout(r,1500))]));
      await page.waitForTimeout(SETTLE);
      rec.msh = await page.evaluate(mshMetrics);
      const dom = await measureDom(page);
      rec.slop = { score: dom.score ?? null, points: dom.points ?? null, hits: dom.hits ?? null };
      rec.dom = {
        boxesMeasured: dom.boxesMeasured, inflatedBoxes: dom.inflatedBoxes, statTilesStretched: dom.statTilesStretched,
        wideChips: dom.wideChips, shadows: dom.shadows, gradients: dom.gradients, glassBlur: dom.glassBlur,
        pills: dom.pills, emojiIcons: dom.emojiIcons, fontSizes: dom.fontSizes, radiusDistinct: dom.radiusDistinct,
        maxLineEm: dom.maxLineEm, textColumnShare: dom.textColumnShare, largestNonMapBoxShare: dom.largestNonMapBoxShare,
        heroShare: dom.heroShare, hOverflow: dom.hOverflow, placeholderHits: dom.placeholderHits, primaryFont: dom.primaryFont,
        stretchedTotal: dom.stretchedTotal, stretchByCause: dom.stretchByCause, stretchExamples: dom.stretchExamples,
      };
      // The waiver file exists so a named break is a decision, not a permanent
      // hit. lintUrl applied it; msh-audit must too, or the same page scores
      // differently in two instruments and the weaker one decides the ship.
      // Task visibility — the MSH question the generic metrics cannot answer.
      const taskState = await page.evaluate((t) => {
        const pick = (sel) => {
          const el = document.querySelector(sel);
          if (!el) return null;
          const r = el.getBoundingClientRect();
          const onScreen = r.top < innerHeight && r.bottom > 0 && r.width > 0 && r.height > 0;
          const text = (el.innerText || el.getAttribute('aria-label') || el.tagName).trim();
          return { found: true, onScreen, text: text.slice(0, 60), top: Math.round(r.top), h: Math.round(r.height) };
        };
        const info = pick(t.info);
        const action = pick(t.action);
        return {
          info, action,
          // A task selector that finds nothing is UNVERIFIED, not a failure:
          // the instrument stops describing the page and starts describing
          // itself. Both null → UNVERIFIED; one found → report visibly.
          selectorsFound: [!!info, !!action],
          bothVisible: !!(info && action && info.onScreen && action.onScreen),
        };
      }, task);
      rec.taskVisibility = taskState;

      let map, shot;
      if (rec.map) {
        try { map = await mapSample(page, path, rec.map); }
        catch (e) { rec.map.error = firstLine(e); }
      }
      try {
        // A canvas may be mounted before any tile is drawn. Check the actual
        // paint, with at most 7.7s of backoff. A painted map takes one sample.
        for (const backoff of map ? [0, 1200, 2500, 4000] : [0]) {
          if (backoff) {
            await page.waitForTimeout(backoff);
            map = await mapSample(page, path, rec.map);
          }
          shot = await compositorShot(ctx, page);
          if (!map) break;
          Object.assign(rec.map, mapPaintEvidence(PNG.sync.read(shot), map.points));
          if (rec.map.painted) break;
        }
        rec.pixels = pixelStats(shot);
        rec.capture = {ok: true};
      } catch (e) {
        rec.capture = {ok: false, error: firstLine(e)};
        rec.verdict = 'UNVERIFIED';
      }
      if (rec.capture.ok) {
        const lint = score({...dom, ...rec.pixels}, {});
        applyRuleWaivers(lint, BASE + path);
        rec.lint = lint;
      }
      // Pick from the captured frame before traversal can scroll a rail or
      // iframe. Record the initial geometry above, then exercise the map.
      if (map) {
        try {
          await openLandmark(map, rec.map);
          const close = map.root.getByRole('button',{name:'Close heritage details'});
          if (await close.isVisible()) await close.click({timeout:3000});
        } catch (e) { rec.map.error = firstLine(e); }
      }

      // Preservation — can you see where you are, and hit what you need to hit?
      const preservation = await page.evaluate(() => {
        const tabbables = [...document.querySelectorAll('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])')]
          .filter((el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; });
        let unnamed = 0;
        for (const el of tabbables) {
          const name = (el.innerText || '').trim() || el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('alt') || '';
          if (!name) unnamed++;
        }
        return { tabbables: tabbables.length, unnamedControls: unnamed };
      });
      if (path === '/flood') {
        preservation.accessibility = await accessibilityControls(page);
        preservation.unnamedControls = preservation.accessibility.unnamed.length;
      }
      // Real keyboard focus: tab in and read the focus ring.
      await page.evaluate(() => { document.body.focus(); window.scrollTo(0, 0); });
      const focusRing = [];
      for (let i = 0; i < 6; i++) {
        await page.keyboard.press('Tab');
        const f = await page.evaluate(() => {
          const el = document.activeElement;
          if (!el || el === document.body) return null;
          const cs = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return {
            tag: el.tagName, text: (el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 30),
            outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`,
            outlineWidth: parseFloat(cs.outlineWidth) || 0,
            boxShadow: cs.boxShadow === 'none' ? 'none' : 'yes',
            visible: r.width > 0 && r.height > 0 && r.top < innerHeight && r.bottom > 0,
          };
        });
        if (f) focusRing.push(f);
      }
      rec.preservation = {
        ...preservation,
        focusRing,
        focusVisibleCount: focusRing.filter((f) => f.outlineWidth > 0 || f.boxShadow !== 'none').length,
        focusReached: focusRing.length,
      };

      if (SHOTS && shot) {
        const slug = path.replace(/^\//, '').replace(/[^a-z0-9]+/gi, '-').slice(0, 40) || 'root';
        writeFileSync(join(shotDir, `${slug}-${vp.name}.png`), shot);
      }
      if (rec.map && (!rec.map.painted || !rec.map.selected)) {
        rec.verdict = rec.capture.ok && map ? 'FAIL' : 'UNVERIFIED';
      }
    } catch (e) {
      rec.error = firstLine(e);
      rec.verdict = 'UNVERIFIED';
    }
    await ctx.close();
    result.viewports[vp.name] = rec;
  }
  return result;
}

const firstLine = (e) => String(e.message || e).split('\n')[0].slice(0, 300);

async function fetchRoutes() {
  // Prove the surface being measured is the surface meant. On 2026-10-28 a
  // second agent's server took the same port on IPv6 and Chromium preferred
  // IPv6, so a sweep measured a different website for the last stretch of its
  // run and reported findings about someone else's dog breeds. The audit
  // refuses to measure a site it cannot identify.
  const probe = await fetch(`${BASE}/`);
  const html = await probe.text();
  if (!/BKKxC\(ulture\)|BKKxC&#x27;ulture|atlas-shell|register-wordmark/.test(html)) {
    throw new Error(
      `msh-audit: ${BASE} is not serving BKKx. Refusing to measure a site it cannot identify — ` +
        `someone else may be on this port, or the server may not be running.`,
    );
  }
  const out = [];
  try {
    const res = await fetch(`${BASE}/sitemap.xml`);
    const xml = await res.text();
    const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
    if (urls.length) {
      // The sitemap does not list every public route (the sweep carries a
      // test for that): /warroom and /flood are public and linked, and an
      // --only= that names one of them would otherwise measure nothing and
      // report a clean run.
      for (const extra of ['/warroom', '/flood']) if (!urls.includes(extra)) urls.push(extra);
      return urls;
    }
  } catch { /* the site may not expose a sitemap; fall back to the known list */ }
  return [
    '/', '/heritage', '/rowhouses', '/shophouses', '/shophouses/why', '/shophouses/typology',
    '/shophouses/atlas', '/shophouses/bible', '/shophouses/global', '/shophouses/research',
    '/shophouses/manuscript', '/shophouses/print',
    '/datasets', '/warroom', '/about', '/case-for-bangkok', '/worlds', '/flood',
    '/atlas/historic-core', '/atlas/ratchathewi',
    '/areas/rattanakosin', '/areas/talad-noi', '/areas/bang-krachao',
    '/walks/royal-axis', '/walks/bang-krachao-loop',
  ];
}

const shotDir = join(OUT, 'shots');
mkdirSync(shotDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  args: chromiumMapArgs,
});
let routes = await fetchRoutes();
if (ONLY) {
  const wanted = ONLY.split(',').map((s) => s.trim()).filter(Boolean);
  // An explicitly required URL can be missing from the sitemap precisely
  // because the release is broken. Navigate to it instead of dropping it.
  routes = [...new Set(wanted.flatMap(w=>w.endsWith('*') ? routes.filter(r=>r.startsWith(w.slice(0,-1))) : [w]))];
}
console.error(`msh-audit: ${routes.length} route(s) × ${VIEWPORTS.length} viewport(s) against ${BASE}`);
const results = [];
const CONCURRENCY = Math.max(1, Number(arg('concurrency', '3')));
// Routes are independent, so they are measured in parallel. Each route still
// gets its own browser context, its own viewport and its own screenshot.
const queue = [...routes];
async function worker() {
  for (;;) {
    const path = queue.shift();
    if (!path) return;
    const res = await measureRoute(browser, path, shotDir);
    results.push(res);
    const bad = auditBlocked([res]);
    process.stderr.write(`${bad ? 'ERROR' : 'ok  '} ${path}\n`);
    writeFileSync(join(OUT, 'msh-report.json'), JSON.stringify({ base: BASE, when: new Date().toISOString(), routes: results }, null, 2));
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
await browser.close();

writeFileSync(join(OUT, 'msh-report.json'), JSON.stringify({ base: BASE, when: new Date().toISOString(), routes: results }, null, 2));

// ── human summary ─────────────────────────────────────────────────────────
console.log(`\n${'='.repeat(78)}\nMSH AUDIT — ${BASE}\n${'='.repeat(78)}`);
for (const r of results) {
  const issues = [];
  for (const [vpName, v] of Object.entries(r.viewports)) {
    if (v.error) { issues.push(`${vpName}: UNVERIFIED (${v.error})`); continue; }
    if (v.msh.geometry.overflowingCount) issues.push(`${vpName}: ${v.msh.geometry.overflowingCount} element(s) outside the viewport`);
    if (v.msh.geometry.clippedCount) issues.push(`${vpName}: ${v.msh.geometry.clippedCount} clipped text node(s)`);
    if (v.msh.geometry.smallTargetCount) issues.push(`${vpName}: ${v.msh.geometry.smallTargetCount} target(s) under 24px`);
    if (v.msh.chrome.combinedShare > 0.25) issues.push(`${vpName}: chrome takes ${(v.msh.chrome.combinedShare * 100).toFixed(0)}% of the viewport`);
    if (v.taskVisibility && !v.taskVisibility.bothVisible) {
      const sf = v.taskVisibility.selectorsFound || [true, true];
      if (!sf.every(Boolean)) issues.push(`${vpName}: UNVERIFIED — task selectors missing: info=${sf[0]} action=${sf[1]}`);
      else issues.push(`${vpName}: task not visible together (${r.task})`);
    }
    if (!v.capture?.ok) issues.push(`${vpName}: UNVERIFIED — ${v.capture?.error || 'no viewport capture'}`);
    if (v.map && (!v.map.painted || !v.map.selected)) issues.push(`${vpName}: ${v.verdict} — map paint=${v.map.painted}; landmark selection=${v.map.selected}${v.map.error ? ': ' + v.map.error : ''}`);
    if (v.lint?.points >= 3) issues.push(`${vpName}: slop-lint ${v.lint.points} pts — ${v.lint.hits.join(', ')}`);
    if (v.preservation && v.preservation.focusReached > 0 && v.preservation.focusVisibleCount === 0) issues.push(`${vpName}: no visible focus ring`);
  }
  const head = `${r.path.padEnd(42)} ${r.task}`;
  if (!issues.length) console.log(`✔ ${head}`);
  else {
    console.log(`✘ ${head}`);
    for (const i of issues) console.log(`    · ${i}`);
  }
}
console.log(`\nreport: ${join(OUT, 'msh-report.json')}`);
if (auditBlocked(results)) process.exitCode = 1;
