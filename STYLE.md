# STYLE.md: deliberate choices. Do not strip.

Owner: Dr Non Arkara. Last checked: 2026-12-04.

Everything here was chosen on purpose. Agents and reviewers read this before any design review, never remove or "fix" what it lists, and ask the owner if a choice seems to cause a real problem (contrast, legibility, a broken layout). This file beats every generic rule, including Non-Slop's.

## Type
- Display: Jost (Latin) + Prompt (Thai non-looped) — editorial voice, geometric humanism
- Body: Jost + Prompt — readable at 14px, tabular figures for numbers
- Mono: IBM Plex Mono — evidence tallies, coordinates, source lines
- Chinese: Noto Sans SC — fallback for CJK, used only on typology page

## Colour
- Ground: #f1efe8 (warm paper) — Editorial register surfaces
- Ink: #11120f — primary text, rules
- Signal: #c9ff38 (lime) — live signal, active state, Console register ONLY
- Seal: #8b5e4b (Pantone 2025 Mocha Mousse, text-safe dark; #a47864 for fills) — the one Editorial key colour, replaced oxide #8c2f23 by owner ruling 2026-12-05
- Quiet: rgba(17,18,15,0.62) — secondary text, source lines
- Console ground: #0f1110 (near-black) — /atlas/*, /flood, /warroom, /worlds

## Devices
- Em dashes and semicolons in prose: the author's voice.
- Ornament ❦ between essay sections on /about.
- Emoji never as UI icons. Symbols: ▶ ◉ ✕ ▲▼ ✓ — these are marks, not emoji.
- Handwriting credited: "Dr Non's own handwriting" — never a font.

## Layout
- Column grid (named) on all Editorial surfaces; map-first Console surfaces
- Map ≥60% first screen on map products; top/bottom bars ≤56px each
- Boxes fit content; padding ≈ 0.5–1.5× line-height
- Compact first; scroll only for interesting detail
- Symbols over prose when unambiguous
- Logos never boxed; sit directly on page surface
- Something must win: ≥1.5–2× type contrast, no equal card grids
- Subtract before add: ≤15 cards, ≤3 shadows, one radius system, ≤5 pills

## Voice
- EN: Editorial / Console (per surface)
- TH: Editorial / Console — non-looped only (Prompt/Kanit), line-height ≥1.5
- ZH: Console — Noto Sans SC, line-height 1.6–1.8, no italics/tracking

## Protected voice
- phrase "the city that never got the plaque": opening of Dr Non's Bangkok essay
- phrase "Bangkok is not one old town": opening of Case for Bangkok
- phrase "counted corpus at build time; live panels poll and name their own failures": war room ethos
- marker "Dr Non's own handwriting": appears in credits, never a font

## Allow
- rule cream-terracotta: warm paper #f1efe8 and Mocha Mousse seal #8b5e4b are the house colours
- rule glass: backdrop-filter on atlas header is deliberate glass chrome for Console register
- rule shadow-everything: elevation shadows on map controls, not decoration — ≤3 distinct shadows
- rule eyebrow-caps: register eyebrows are the micro-typography system (11px, tracked, uppercase)
- rule accent-border-card: 3px signal-yellow left rule on active quarter chip — one signature treatment
- rule lang-th: Thai blocks on area/quarter pages carry lang="th" in HTML; JSX template sometimes omits — protected by build check
- font "Jost": display + body face, chosen for geometric humanism
- font "Prompt": Thai non-looped, house face
- font "IBM Plex Mono": evidence, coordinates, source lines
- colour #c9ff38: signal lime — live signal only, Console surfaces only
- colour #f1efe8: warm paper ground — Editorial surfaces