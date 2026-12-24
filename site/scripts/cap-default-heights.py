#!/usr/bin/env python3
"""
cap-default-heights.py
----------------------
Keep a category default from contradicting the footprint it is applied to.

OpenStreetMap gives most Old Town religious buildings no height, so the
detail layer applies a default per type: 14 m for a `chapel`, 16-18 m for a
`temple`, 20 m for a `throne` hall. Applied to a hall that is right. Applied
to the 5 x 5 m pavilions around Wat Phra Kaew's ubosot it makes 14 m pillars
standing taller than the ubosot's own walls — the scale fault a reader sees
first.

THE RULE (typology, not measurement)
  A Thai hall's ridge rises about 1.25x its span (the short side of its
  footprint) above a plinth of about 2 m: Wat Phra Kaew's ubosot, ~16 m
  across, is 22 m to the ridge; a 5 m sala about 8 m. So a DEFAULT height is
  capped at max(4 m, 1.25 x span + 2 m).

  A chedi or prang is a tower, so it gets its own ratio: the category default
  (40 m) is capped at 3.5x the base width. Wat Phra Kaew's Phra Siratana
  Chedi, 14 m across, is recorded at 42 m (3.0x); the four small chedis song
  khrueang beside it are 3.3 m across and were drawn 40 m tall as well.

THE FLAT 9 M
  5,337 of the 5,987 heights labelled `osm` are exactly 9.0. The next most
  common value is 12.0, 330 times; a two-storey 6.0 occurs 77 times. That is
  a placeholder from the original extract, not a survey, and the atlas paint
  already reads 9 as "no height". They are relabelled `flat-default`, so
  Evidence mode stops counting them as heights somebody recorded. A few real
  three-storey tags are inevitably among them; the file cannot say which.
  On a free-standing structure under 30 m^2 (a spirit house, a kiosk, a bell
  post) the flat 9 m is also capped at 2x its width, floor 3 m.

WHAT IT TOUCHES
  Only category defaults on Thai religious and ceremonial buildings:
    height_source == "type-default" and building in TYPES, or
    height_source in DEFAULT_SOURCES (the curated per-type throne / viharn /
    ubosot heights, which are also a single number per category).
  and, at the tower ratio, height_source == "chedi".
  Never any other OSM-tagged height, an individually researched override, a prasat
  or a mondop, and never a shophouse — a 4 m-wide rowhouse three storeys
  tall is real.

PROVENANCE
  `height_source` is unchanged. The original default is kept in
  `type_default_height`; `height_cap` names the rule. Re-running recomputes
  from the original, so the file is a pure function of its inputs.

    python3 scripts/cap-default-heights.py           # write
    python3 scripts/cap-default-heights.py --check   # exit 1 if anything would change
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DETAIL = ROOT / "public/data/bkk-heritage-detail.geojson"
LANDMARKS = ROOT / "public/data/bkk-landmarks.geojson"

TYPES = {"temple", "chapel", "shrine", "monastery", "pavilion", "religious"}
DEFAULT_SOURCES = {"throne", "viharn", "ubosot"}
RIDGE_PER_SPAN = 1.25
PLINTH_M = 2.0
FLOOR_M = 4.0
TOWER_PER_SPAN = 3.5
RULE = "type default capped at max(4 m, 1.25 x span + 2 m): a Thai hall's ridge rises ~1.25x its span"
SMALL_AREA_M2 = 30.0
SMALL_PER_SPAN = 2.0
SMALL_FLOOR_M = 3.0
FLAT = "flat-default"
SMALL_RULE = "flat 9 m placeholder on a structure under 30 m2, capped at 2 x its width"
TOWER_RULE = "chedi default capped at 3.5 x base width"
# The atlas paint reads exactly 9 m as "no height" and substitutes the type
# default again, so a capped value must never land on 9.0.
SENTINEL = 9.0


def outer_ring(geom: dict) -> list | None:
    if geom.get("type") == "Polygon":
        return geom["coordinates"][0]
    if geom.get("type") == "MultiPolygon" and len(geom["coordinates"]) == 1:
        return geom["coordinates"][0][0]
    return None


def span_m(ring: list) -> float:
    """Short side of the footprint's minimum-area rectangle, in metres."""
    pts = ring[:-1] if ring[0] == ring[-1] else ring
    lat0 = math.fsum(p[1] for p in pts) / len(pts)
    kx, ky = math.cos(math.radians(lat0)) * 111320.0, 110540.0
    xy = [((p[0] - pts[0][0]) * kx, (p[1] - pts[0][1]) * ky) for p in pts]
    best = None
    for half_degree in range(180):
        a = math.radians(half_degree / 2)
        c, s = math.cos(a), math.sin(a)
        us = [x * c + y * s for x, y in xy]
        vs = [-x * s + y * c for x, y in xy]
        du, dv = max(us) - min(us), max(vs) - min(vs)
        if best is None or du * dv < best[0]:
            best = (du * dv, min(du, dv))
    return best[1]


def area_m2(ring: list) -> float:
    pts = ring[:-1] if ring[0] == ring[-1] else ring
    kx, ky = math.cos(math.radians(pts[0][1])) * 111320.0, 110540.0
    xy = [((p[0] - pts[0][0]) * kx, (p[1] - pts[0][1]) * ky) for p in pts]
    return abs(math.fsum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(xy, xy[1:] + xy[:1]))) / 2


def detail_height(p: dict) -> float:
    for k in ("render_height", "height"):
        if p.get(k) is not None:
            return float(p[k])
    return SENTINEL


def dumps(obj, nl: bool) -> bytes:
    return (json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + ("\n" if nl else "")).encode()


def rule_for(p: dict) -> str:
    return {"chedi": TOWER_RULE, FLAT: SMALL_RULE}.get(p.get("height_source"), RULE)


def eligible(p: dict) -> bool:
    src = p.get("height_source")
    kind = p.get("building") or p.get("building_type")
    return (src == "type-default" and kind in TYPES) or src in DEFAULT_SOURCES or src in ("chedi", FLAT)


def cap_for(f: dict) -> float | None:
    ring = outer_ring(f.get("geometry") or {})
    if not ring or len(ring) < 4:
        return None
    span = span_m(ring)
    if span <= 0:
        return None
    if f["properties"].get("height_source") == FLAT:
        return max(SMALL_FLOOR_M, SMALL_PER_SPAN * span) if area_m2(ring) < SMALL_AREA_M2 else None
    if f["properties"].get("height_source") == "chedi":
        return max(FLOOR_M, TOWER_PER_SPAN * span)
    return max(FLOOR_M, RIDGE_PER_SPAN * span + PLINTH_M)


def apply(f: dict) -> str:
    """'capped' | 'restored' | 'unchanged'."""
    p = f["properties"]
    if not eligible(p):
        return "unchanged"
    original = p.get("type_default_height")
    if original is None:
        original = detail_height(p)
    cap = cap_for(f)
    if cap is not None:
        cap = round(cap, 1)
    if cap is None or original <= cap:
        if "type_default_height" in p:
            p["height"] = p["render_height"] = original
            for k in ("type_default_height", "height_cap"):
                p.pop(k, None)
            return "restored"
        return "unchanged"
    h = cap
    if h == SENTINEL:
        h = SENTINEL - 0.1
    if p.get("height") == h and p.get("render_height") == h and p.get("type_default_height") == original:
        return "unchanged"
    p["type_default_height"] = original
    p["height"] = p["render_height"] = h
    p["height_cap"] = rule_for(p)
    return "capped"


def run(write: bool) -> dict:
    raw = DETAIL.read_bytes()
    detail = json.loads(raw)
    if dumps(detail, raw.endswith(b"\n")) != raw:
        raise SystemExit(f"{DETAIL.name}: cannot reproduce byte for byte; not rewriting it.")
    tally = {"capped": 0, "restored": 0, "unchanged": 0}
    flat = 0
    for f in detail["features"]:
        p = f["properties"]
        if p.get("height_source") == "osm" and detail_height(p) == SENTINEL:
            p["height_source"] = FLAT
        flat += p.get("height_source") == FLAT
        tally[apply(f)] += 1
    capped_total = sum(1 for f in detail["features"] if "height_cap" in f["properties"])
    out = dumps(detail, raw.endswith(b"\n"))

    # The curated landmark layer repeats some of these buildings under the
    # same id. Where its height is the same category default the detail
    # record started from, it is the same unmeasured number and takes the
    # same cap; a landmark with its own researched height is left alone.
    capped = {f["properties"]["id"]: f["properties"] for f in detail["features"]
              if "height_cap" in f["properties"]}
    lraw = LANDMARKS.read_bytes()
    lobj = json.loads(lraw)
    if dumps(lobj, lraw.endswith(b"\n")) != lraw:
        raise SystemExit(f"{LANDMARKS.name}: cannot reproduce byte for byte; not rewriting it.")
    twins = 0
    for f in lobj["features"]:
        p = f["properties"]
        d = capped.get(p.get("id"))
        original = p.get("type_default_height", p.get("height"))
        if d and original == d["type_default_height"]:
            twins += 1
            if p.get("height") != d["height"] or p.get("height_cap") != d["height_cap"]:
                p["type_default_height"], p["height"], p["height_cap"] = original, d["height"], d["height_cap"]
        elif "type_default_height" in p:
            p["height"] = p.pop("type_default_height")
            p.pop("height_cap", None)
    lout = dumps(lobj, lraw.endswith(b"\n"))

    stale = out != raw or lout != lraw
    if write and out != raw:
        DETAIL.write_bytes(out)
    if write and lout != lraw:
        LANDMARKS.write_bytes(lout)
    return {"changedNow": tally["capped"] + tally["restored"], "cappedTotal": capped_total,
            "landmarkTwins": twins, "flat": flat, "stale": stale}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    r = run(write=not a.check)
    print(f"cap-default-heights: {r['cappedTotal']} category defaults capped to their footprint "
          f"+ {r['landmarkTwins']} landmark twins · {r['flat']} flat 9 m placeholders labelled as such  ({r['changedNow']} detail records changed this run)")
    if a.check and r["stale"]:
        print("detail heights are stale — run scripts/cap-default-heights.py")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
