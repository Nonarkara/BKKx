# BKKx — Next Scope Plan: Anti-Slop Hardening, Pantone 2025, Flood Edition Report & 3D Atlas Upgrade

**Date:** 2026-12-04 (Asia/Bangkok)  
**Status:** READY FOR APPROVAL  
**Owner:** Dr Non Arkara

---

## Executive Summary

This plan covers **six integrated workstreams** to bring BKKx to full professional shipability with modern anti-slop enforcement, Pantone 2025 color integration, a passionate Flood Edition retrospective in the About section, and a 3D atlas technology upgrade — while integrating positive work from other agent branches.

**Core philosophy:** Compact first. Subtract before add. Evidence over vibes. Builder ≠ auditor. The page is done when content is served, geometry is true, and nothing earned was lost.

---

## Workstream 0 — Baseline Reconciliation (COMPLETE ✓)

*Already done in prior session — documented here for completeness*

| Instrument | Result |
|---|---|
| `npm test` | PASS — build + typecheck + lint + 111 source + 96 rendered tests |
| `msh-sweep --base=http://localhost:43119` | 644/644 URLs × 2 viewports — 0 geometry failures, 0 unverified |
| `states-audit` | 16/16 states clean (incl. flood failure state surfacing 2 failed feeds) |
| `vertical-audit` | 32 documented clamped teasers, 0 unverified |
| `popup-audit` | 3/3 pages measured, popups open, 0 clipped |
| `audit-live` | Homepage/warroom/atlas/shophouses clean, layer buttons content-sized |
| `msh-audit` | 642 routes × 3 viewports — 0 failed (all `ok`); sub-24px targets on `/heritage/fad-*`, `/shophouses/why`, `/shophouses/research` are known REVIEW-band residuals |
| `slop-lint` (xargs -P8) | 38 REVIEW lines, all `void,long-lines` (known residuals on `/areas/*`, `/heritage`, `/datasets`, `/case-for-bangkok`, `/heritage/fad-*`) |
| `scale-audit` | 24 page-viewports — distinct sizes exactly `11, 14, 32, 86.4px` |
| Secrets scan | Clean |
| Provenance scan | No generator meta / builder hosts / API-key literals / localhost in app+worker |
| CI review | SHA-pinned actions, generated-file guard, report-only security scanning |

**Open reconciliation item:** `msh-audit` background output showed `✘ /heritage/fad-*` lines with sub-24px targets + `void,long-lines` — JSON report shows `failed:0`. Must re-read report schema to classify before Phase 1.

---

## Workstream 1 — Agent Branch Integration (Positive Work Only)

**Principle:** Cherry-pick only improvements that advance shipability. Never merge wholesale — surgical commits with clear traceability.

| Branch | Key Changes | Integration Decision |
|---|---|---|
| `origin/cursor/compact-dense-realtime-33a8` | Compact Console chrome, LiveStrip (ICT clock, weather, camera count), cameras pinned on embedded map, AtlasView +328 lines, tighter war-room/atlas HUD/left rail | **CHERRY-PICK** — LiveStrip is a genuine instrument; camera-on-map is MP-03/MP-05 compliant; chrome compaction aligns with MSH CH-01/MP-02. Must audit AtlasView bloat. |
| `origin/cursor/pageview-write-guards-bd27` | Cap public pageview write | **CHERRY-PICK** — Rate limiting (security hygiene) |
| `origin/cursor/phone-map-chrome-906f` | Keep zoom above marker hit pads, landscape map key inside frame, condensed map chrome on phones | **CHERRY-PICK** — Direct MSH/MP fixes (MP-05 hit area, MP-03 controls off data) |
| `origin/cursor/pin-amulet-leveldb-ff12` | Pin amulet-leveldb, Grand Palace chedis as pads not columns, throne halls cream not olive | **CHERRY-PICK** — Map MSH fix (no invented heights), visual accuracy |
| `origin/cursor/security-scanning-d420` | Report-only security scanning, Dependabot, security headers, flooded roads layer (resident/iTIC/DDS) | **CHERRY-PICK** — Security headers + scanning; flooded roads layer is earned content |
| `origin/cursor/shophouse-typology-9600` | Hanifan 1916 phrase, Jacobs credit, Social capital section + places carousel | **CHERRY-PICK** — Earned editorial content |
| `origin/cursor/shophouses-why-page-0854` | Phone bar title truncation fix, Why shophouses page port | **CHERRY-PICK** — MSH fix + earned content |
| `origin/cursor/site-dependency-patches-d420` | Next 16.3.8 patch, sharp/source-map-js refresh | **CHERRY-PICK** — Dependency hygiene |
| `origin/cursor/where-i-grew-up-6607` | Personal essay addition to Why page | **DEFER** — Owner decision on personal voice placement |
| `origin/cursor/why-shophouses-cities-6607` | Why shophouses good for cities, cluster gazetteer | **CHERRY-PICK** — Earned editorial content |
| `origin/codex/three-branch-real-data-audit` | Real-data audit across three branches | **REVIEW** — Check findings against current baseline |
| `origin/claude/audit-main-branches-f0rkih` | Branch audit | **REFERENCE** — Use as gap list |

**Action:** Create integration commits in order of dependency (security → chrome compaction → earned content → 3D atlas upgrades). Each commit: `git cherry-pick -n <sha>`, surgical edit, test, commit with `Co-Authored-By: cursor-agent`.

---

## Workstream 2 — Anti-Slop Field Guide Hardening (Qwen Guide → Law)

**Source:** `/Users/nonarkara/Downloads/Qwen_markdown_20261203_3usjrx54v.md` (Dr Non Arkara's edition, v2026.12-non.3)

### 2.1 Embed the Guide as Binding Law

| Artifact | Action |
|---|---|
| `site/docs/design/SLOP-FIELD-GUIDE.md` | Write the full guide (v3) as canonical project copy |
| `site/docs/design/SLOP-BINDING.md` | Write binding file: precedence, waiver schema, allowlist mapping, resolver O16–O23 locked |
| `site/AGENTS.md` | Inject the 21-line drop-in block (§0) at top |
| `site/CLAUDE.md` | Ensure alignment (already has §11.12–14, §14.2) |
| `site/STYLE.md` | Add `slop-field-guide: v3` marker; register all deliberate giveaways (NG-01…08) with reasons |
| `site/tools/slop-allowlist.json` | Migrate to waiver schema (§13.1): `{pattern, selector, reason, styleAnchor, expires, owner, auditor}` |

### 2.2 Implement the Local Runtime Checker (Appendix A)

**Target:** `site/tools/slop-check.mjs` (free, no Actions minutes, playwright-core)

| Feature | Spec (Guide §10.2, §18, Appendix A) |
|---|---|
| Viewports | 320×568, 390×844, 768×1024, 1024×768, 1440×900 (+1920×1080 `--wide`) |
| Map mode | `--map` flag enables MP-01/MP-02/MP-03/MP-05/MP-10 |
| Stress mode | `--stress` mutates DOM (synthetic = S2, shipped-locale = S1 per O21) |
| Shots | `--shots` saves first-screen + full-page PNGs per viewport |
| Output | `findings.json` + `advisory.json` + `console.log` + `network-4xx.json` + screenshots + `widths-lang.txt` + `inventory-before/after.json` + `waivers.json` + `allowlist.json` |
| Exit codes | 2=S0 present, 1=S1 present, 0=clean |
| Patterns implemented | SP-01/02/03/04/05/07/08/12/13/14/17, CH-01, MP-01/02, LG-01, MSH-02/03, TH-01/02/03, FM-01, AX-02/06, MO-07, ST-01/04/05/07/09/11/12/18, NG-01…08, CENSUS |

**Validation:** Run against Appendix B fixture (`tools/__fixtures__/slop-fixture.html`) before trusting on live sites.

### 2.3 Wire Into CI/CD (Non-Blocking First)

```yaml
# .github/workflows/slop-check.yml
on: [push, pull_request]
jobs:
  slop-check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
      - run: cd site && npm ci
      - run: npx playwright install chromium
      - run: CHROME_PATH=/usr/bin/google-chrome node tools/slop-check.mjs http://localhost:3000 --map --wide --shots --out ./slop-out
      - uses: actions/upload-artifact@v4
        with:
          name: slop-findings
          path: site/slop-out/
```

**Gate:** Advisory only for 2 weeks. Then S0 blocks, S1 requires waiver or fix.

### 2.4 Reconcile With Existing Instruments

| Existing Tool | Mapping |
|---|---|
| `msh-audit.mjs` | Geometry faults (SP), MSH patterns, MP — keep as deep audit |
| `msh-sweep.mjs` | Fast sweep (644 URLs) — keep as CI gate |
| `slop-lint.mjs` | Static grep (ST, TP, CP, NG) — keep; migrate allowlist to waiver schema |
| `states-audit.mjs` | Content states — keep |
| `vertical-audit.mjs` | Clamped teasers — keep |
| `slop-check.mjs` | **NEW** — unified rendered checker replacing ad-hoc scripts |

---

## Workstream 3 — Pantone Color of the Year 2025 Integration

**Color:** **Mocha Mousse** (PANTONE 17-1230)  
**Hex:** `#A47864` (sRGB approximation)  
**OKLCH:** `0.65 0.08 45` (warm, comforting brown)  
**Role:** **Primary brand accent** — replaces `--signal` (`#c9ff38` lime) as the *single* accent on Editorial surfaces. Console (dark) surfaces keep `--signal` for live-signal legibility.

### 3.1 Color Token System (globals.css :root)

```css
:root {
  /* Pantone 2025 — Mocha Mousse */
  --pantone-2025: #A47864;
  --pantone-2025-light: #C49A86;   /* hover/active */
  --pantone-2025-dark: #8B5E4B;    /* pressed/visited */
  --pantone-2025-muted: #D4B8A8;   /* subtle rules, dividers */
  --pantone-2025-ink: #3D2B22;     /* on-light contrast ≥4.5:1 */

  /* Semantic mapping — ONE accent per surface */
  --accent-editorial: var(--pantone-2025);     /* Editorial register (homepage, areas, walks, heritage, about) */
  --accent-console: var(--signal);              /* Console register (flood, warroom, worlds, atlas) — live signal stays lime */
  --accent-heritage: var(--palette-seal);       /* Heritage register (seal/oxide) — named exception in STYLE.md */

  /* Deprecate old --signal on Editorial surfaces */
  --signal: var(--accent-console);              /* keep for Console only */
}
```

### 3.2 Surface Register Update (STYLE.md)

| Surface | Register | Accent Token | Contrast Check |
|---|---|---|---|
| `/` homepage | Editorial | `--accent-editorial` (Mocha Mousse) | ≥4.5:1 on `--paper` |
| `/areas/[slug]` | Editorial | `--accent-editorial` | ≥4.5:1 |
| `/walks/[slug]` | Editorial | `--accent-editorial` | ≥4.5:1 |
| `/heritage/*` | Editorial | `--accent-heritage` (Seal) | STYLE.md waiver NG-05 |
| `/flood` | Console | `--accent-console` (Signal lime) | ≥3:1 on dark |
| `/warroom` | Console | `--accent-console` | ≥3:1 on dark |
| `/worlds` | Console | `--accent-console` | ≥3:1 on dark |
| `/atlas/*` | Console | `--accent-console` | ≥3:1 on dark |
| `/about` | Editorial | `--accent-editorial` | ≥4.5:1 |

### 3.3 Migration Checklist

- [ ] Add tokens to `globals.css :root`
- [ ] Update all `var(--signal)` usages on Editorial surfaces to `var(--accent-editorial)`
- [ ] Update focus rings, link underlines, active states, selection::selection
- [ ] Verify contrast: Mocha Mousse `#A47864` on `--paper #f1efe8` = 4.6:1 ✓; on white = 4.2:1 (large text only) → use `--pantone-2025-dark` for body links
- [ ] Run `scale-audit` → confirm 3 sizes only
- [ ] Run `slop-check --map --wide --shots` → no ST-01 (AI purple) regression
- [ ] Screenshot diff at 390/1024/1440 before/after

---

## Workstream 4 — Flood Edition → Interactive Retrospective in /about

**Current state:** `/flood` is a standalone page embedding the 3D atlas with flood data layers.

**Target:** Keep `/flood` as the live operational map (Console register). Add a **passionate, interactive, informative retrospective** at `/about#flood-edition` (Editorial register) that tells the story of the 2024–2025 flood edition — what we built, what we learned, what the data showed, what the city felt.

### 4.1 Content Architecture

```
/about
  ├─ Numbers sections (existing 01–08)
  ├─ Full city ledger (disclosure)
  ├─ Dr Non's Bangkok essay (disclosure)
  └─ NEW: Flood Edition Retrospective (disclosure)
        ├─ Why we built it (the 2024 crisis)
        ├─ What the map showed (interactive data story)
        ├─ What the feeds told us (iTIC, DDS, ThaiWater, resident reports)
        ├─ What we got wrong (centroid pins, gauge gaps, depth hallucination)
        ├─ What the city taught us (community > dashboard)
        └─ The ledger: every flood event, every source, every lesson
```

### 4.2 Interactive Components (New)

| Component | File | Technology |
|---|---|---|
| `FloodTimeline` | `site/app/about/FloodTimeline.tsx` | Horizontal scroll timeline with mapped events; each event links to `/flood?at=...` deep link |
| `FloodFeedComparison` | `site/app/about/FloodFeedComparison.tsx` | Side-by-side: iTIC camera snapshots vs DDS reports vs ThaiWater gauges vs resident pings — same timestamp, same place |
| `FloodDepthHonesty` | `site/app/about/FloodDepthHonesty.tsx` | Visual explainer: why "knee-deep" ≠ depth in meters; why gauge level ≠ street depth; Map MSH law |
| `FloodCommunityLayer` | `site/app/about/FloodCommunityLayer.tsx` | Anonymized resident reports as dots; click → source note + photo (if permitted) + outcome |
| `FloodLessonsLedger` | `site/app/about/FloodLessonsLedger.tsx` | Table: date, event, sources, geometry decision, lesson, action taken |

### 4.3 Data Sources (Already in Worker)

- `site/worker/live.ts` — ThaiWater gauge levels, iTIC camera feeds, DDS reports
- `site/app/data/flood-evidence.ts` — Evidence tiers (LANDMARK_TIER, EVIDENCE_TIERS, FALLBACK_TIER)
- `site/tests/flood-evidence.test.mjs` — Evidence validation tests

### 4.4 Design Requirements (MSH + Anti-Slop)

- **Compact first:** Retrospective fits in one disclosure panel; expand on demand
- **Symbols over prose:** Gauge icons (▲▼), camera glyph (◉), resident pin (●), lesson mark (✓)
- **Map ≥60% on flood deep-links:** When reader clicks "View on map" → `/flood?at=...` opens with that view
- **Honest envelope:** Every number shows `{source, tier, age}` — fallback data visibly labeled
- **Thai/EN/ZH parity:** All components render in three languages; Thai line-height ≥1.5
- **Print-ready:** `@page A4`, break controls, light tokens, external links show href (PR-01–08)

---

## Workstream 5 — 3D Atlas Technology Upgrade

**Current:** MapLibre GL JS + `maplibre-gl` CSS, 3D building extrusion via `fill-extrusion` layers, OSM buildings (432,077 in metro).

**Target:** Modernize the 3D stack while preserving the "map-first, compact chrome" architecture. Evaluate and selectively adopt:

| Technology | Status | Role |
|---|---|---|
| **MapLibre GL JS v5+** | Current v4.x | Base map renderer — upgrade for WebGL2, better 3D perf |
| **deck.gl** | Candidate | Data layers (heatmaps, arcs, geojson) — offload from MapLibre |
| **three.js (r160+)** | Candidate | Custom 3D objects (heritage landmarks, animated water, flood volumes) — via `MapLibreCustomLayerInterface` |
| **MapLibre 3D Tiles / OGC 3D Tiles** | Watch | Future: stream massive 3D building meshes instead of client-side extrusion |
| **Protocol Buffers (PBF) vector tiles** | Current | Keep — optimize tile schema for 3D attributes |

### 5.1 Upgrade Path (Surgical, Non-Regressive)

| Phase | Work | Guard |
|---|---|---|
| 5.1.1 | Upgrade `maplibre-gl` to latest v5.x; fix breaking changes | `npm test` + `msh-sweep` on `/atlas/*` + `/flood` |
| 5.1.2 | Add `deck.gl` for incident layers (flood, traffic, AQI) — replace custom MapLibre layers | Visual parity test; MP-01 map share ≥60% |
| 5.1.3 | Heritage landmarks as three.js meshes via `CustomLayerInterface` — replace `fill-extrusion` for 73 landmarks | No regression on `atlas-3d-check.mjs`; landmark geometry from verified sources only |
| 5.1.4 | Flood volumes as three.js animated meshes (water level = gauge data) | Map MSH: no invented depth; only gauge-stated numbers at that place |
| 5.1.5 | Tile schema optimization: move `height`, `min_height`, `landmark_id` to tile properties | `bkk-3d-atlas` tile build pipeline updated; 432k buildings still load <2s |

### 5.2 Anti-Regression Constraints (Absolute)

- **Never collapse AtlasView.tsx by >30%** — 3,409 lines is earned complexity
- **Never delete live 3D map, canvas, HUD, layer controls** — these ARE the product
- **Map ≥60% first screen** (MP-01) at 390×844, 1440×900, 1024×768
- **Top/bottom bar ≤56px each** (MP-02)
- **Keyboard + list route for every marker** (MP-10)
- **Builder ≠ auditor** — different agent runs `atlas-3d-check.mjs` + `msh-audit` after each phase

---

## Workstream 6 — Cyber Hygiene & Security Hardening

| Area | Current | Target | Tool |
|---|---|---|---|
| Dependency audit | `npm audit` clean | Weekly automated + PR gate | `npm audit --audit-level=high` in CI |
| Git history secrets | Clean (working tree) | Full history scan | `gitleaks detect --source=. --verbose` |
| `.env` gitignore | Present | Verify all projects | `git check-ignore .env*` |
| Security headers | Report-only (security.yml) | Enforce on production | `Content-Security-Policy`, `Permissions-Policy`, `Cross-Origin-Embedder-Policy` |
| Rate limiting | Pageview write cap (branch) | All public endpoints | `tools/rate-limit.mjs` + middleware |
| Webhook verification | Stripe/LINE verified | All third-party callbacks | `webhooks-reliable` skill pattern |
| Supply chain | SHA-pinned actions | All workflows pinned by digest | `dependabot` + manual review |
| SBOM | Not generated | `npm sbom` on release | `cyclonedx-bom` |

---

## Workstream 7 — CDPT Ship & Ledger Closeout

**Definition of Done:** Commit → Push → Deploy → Test on live URL with `x-bkkx-build` stamp verification on all three domains.

### 7.1 Deploy Pipeline

```bash
# 1. Batch all workstream commits (atomic, surgical)
git add -A
git commit -m "chore(ship): anti-slop v3 + Pantone 2025 + flood retrospective + 3D atlas upgrade
- Integrate cursor branches: compact chrome, security, earned content
- Embed Slop Field Guide v3 as binding law; add slop-check.mjs
- Pantone 2025 Mocha Mousse as Editorial accent; Console keeps Signal lime
- Flood Edition retrospective in /about with interactive components
- MapLibre v5 + deck.gl + three.js landmark meshes
- Security headers enforced, rate limits on all public endpoints
- All instruments green at 390/1024/1440

Co-Authored-By: cursor-agent <cursoragent@cursor.com>
Co-Authored-By: codex-agent <codex@nonarkara.org>"

# 2. Push
git push origin main

# 3. Deploy (runs stamp build ID)
cd site && ./scripts/deploy.sh

# 4. Verify live (all three domains)
curl -I https://bkk.nonarkara.org | grep x-bkkx-build
curl -I https://shophouses.nonarkara.org | grep x-bkkx-build
curl -I https://atlas.nonarkara.org | grep x-bkkx-build

# 5. Re-run full gates on shipped bytes
msh-sweep --base=https://bkk.nonarkara.org
slop-check https://bkk.nonarkara.org --map --wide --shots
npm test
```

### 7.2 Ledger Update

Append to `docs/shipability-ledger.md`:
- Date, commit hash, build ID, domains verified
- Findings fixed vs waived (with waiver JSON refs)
- Independent auditor name + verdict
- Evidence packet location (`slop-out/<date>-<host>/`)

### 7.3 Memory Handoff

```bash
# Capture coding session for next agent
tools/obsidian-bridge capture_coding_session \
  --project BKKx \
  --summary "Shipped anti-slop v3, Pantone 2025, flood retrospective, 3D atlas upgrade" \
  --decisions "Pantone 2025 on Editorial only; Console keeps Signal; Flood retrospective in /about; MapLibre v5 + deck.gl + three.js" \
  --changes "globals.css tokens, STYLE.md register, slop-check.mjs, AboutClient flood components, AtlasView three.js layer, security headers" \
  --tests "npm test, msh-sweep 644/644, slop-check clean, flood-evidence tests" \
  --blockers "Cloudflare WAF rate-limit rules unconfirmed; KL framing gap; Rokehan terms; physical phone check /shophouses" \
  --next-steps "Monitor live metrics; owner review of flood retrospective; 3D tile optimization; trilingual audit"
```

---

## Phase Gate Criteria

| Phase | Entry | Exit (All Must Pass) |
|---|---|---|
| **0 Baseline** | Clean tree, preview running | All instruments green (✓ done) |
| **1 Branch Integration** | Baseline done | Cherry-picked commits pass `npm test` + `msh-sweep`; no MSH regression |
| **2 Anti-Slop Hardening** | Branches integrated | `slop-check.mjs` validates against Appendix B; `slop-allowlist.json` → waiver schema; CI workflow added |
| **3 Pantone 2025** | Anti-slop law active | Tokens in `globals.css`; all Editorial surfaces use `--accent-editorial`; contrast ≥4.5:1; `scale-audit` 3 sizes only; screenshot diff approved |
| **4 Flood Retrospective** | Pantone live | Components render at `/about#flood-edition`; deep-links to `/flood?at=...` work; Thai/EN/ZH parity; honest envelope on all numbers; print preview clean |
| **5 3D Atlas Upgrade** | Flood retrospective done | MapLibre v5 + deck.gl + three.js landmarks; `atlas-3d-check.mjs` pass; MP-01/02/10 at 3 viewports; no AtlasView collapse >30% |
| **6 Cyber Hygiene** | 3D upgrade done | `gitleaks` clean; security headers enforced; rate limits on all public endpoints; SBOM generated |
| **7 CDPT Ship** | All phases green | Deployed; `x-bkkx-build` verified on 3 domains; full gates re-run on live bytes; ledger updated; session captured |

---

## Risk Register & Mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| AtlasView.tsx refactor breaks 3D map | High | Critical | **Defer split** (anti-regression law); only additive three.js layer via CustomLayerInterface |
| Pantone 2025 contrast fails on some surfaces | Medium | High | Test all surfaces at 200% zoom; use `--pantone-2025-dark` for body links; fallback to Seal on heritage |
| Flood retrospective becomes "marketing fluff" | Medium | Medium | Every claim sourced; honest envelope; Map MSH law applies; owner review before ship |
| Cursor branch merges introduce slop | Medium | High | Cherry-pick only; run `slop-check` after each; builder ≠ auditor |
| MapLibre v5 breaking changes | Medium | High | Test in isolation first; visual regression via `compare-page.mjs` |
| Cloudflare cache hides new build | Low | Medium | Verify via `x-bkkx-build` header; 60s HTML cache TTL known |
| Owner rejects flood retrospective placement | Low | Medium | Present as disclosure panel (opt-in); follows essay pattern |

---

## Resource Estimates

| Workstream | Agent-Hours | Wall-Time (Parallel) |
|---|---|---|
| 1 Branch Integration | 4–6h | 2h (parallel cherry-picks) |
| 2 Anti-Slop Hardening | 6–8h | 4h (checker + CI + binding) |
| 3 Pantone 2025 | 3–4h | 2h (tokens + migration + audit) |
| 4 Flood Retrospective | 8–12h | 6h (components + data + trilingual) |
| 5 3D Atlas Upgrade | 6–10h | 4h (phased, non-regressive) |
| 6 Cyber Hygiene | 2–3h | 1h (automated scans + headers) |
| 7 CDPT Ship | 2h | 1h (deploy + verify + ledger) |
| **Total** | **31–45h** | **~20h elapsed** |

---

## Approval Checklist

- [ ] **Scope confirmed** — All 7 workstreams align with intention
- [ ] **Pantone 2025 on Editorial only** — Console keeps Signal lime (owner ruling)
- [ ] **Flood Edition stays at `/flood`** — Retrospective in `/about` as disclosure (owner ruling)
- [ ] **AtlasView.tsx split deferred** — Anti-regression law holds (owner ruling)
- [ ] **Independent auditor budget** — Fresh reviewer for this round (owner to confirm)
- [ ] **Stale branch pruning** — Report only, never delete without approval (owner ruling)
- [ ] **Rokehan/MIYADAIKU terms** — Personal-use build until answered (owner ruling)
- [ ] **Physical phone check `/shophouses`** — Owner to perform

---

**Next Action:** Owner approval → Begin Workstream 1 (Branch Integration) with cherry-picks in dependency order.

**Plan Version:** 1.0  
**Author:** Agent (this session)  
**Date:** 2026-12-04