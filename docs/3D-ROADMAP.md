# From boxes to buildings: the 3D roadmap

Updated 2026-12-30.

## Where we are

Stage 1 is done. From zoom 15 the Old Town's 704 important buildings are
meshes, built in the browser from their OpenStreetMap footprint, the atlas's
own height and the documented type (`heritage-forms.ts` decides which form,
`heritage-geometry.ts` builds it, `heritage-forms-layer.ts` draws it with
three.js). They have pitched overlapping roof laps, ridges that step down,
redented prangs and chedis, colonnades and tiered spires. There is no survey
in them: every form says how sure its type is and, where a published
description was followed, which one.

Known limits:

- Proportions are typological. Nothing here is measured.
- Heights are mostly defaults. Of 10,677 extruded buildings, 650 carry a
  height somebody recorded in OpenStreetMap and 9,645 are inferred.
- 3,443 shophouses are drawn from their footprint, storeys and the documented
  period of their cluster (`shophouse-geometry.ts`): tiled gables before 1936,
  flat slabs after, and no era claimed where none is recorded. They are the
  2,433 screened candidates, still unverified, plus footprints OpenStreetMap
  tags as terrace, commercial or retail. No facade was surveyed.
- About 5,300 footprints tagged only `building=yes`, and the houses, are still
  boxes. Nothing in the data says what they are.
- One of Wat Pho's four groups-of-five has no base in the data, so its
  chedis stand on the ground.
- หอพระมณเฑียรธรรม is drawn as a mondop by an earlier ruling, but its long
  575 m2 footprint suggests a hall. Worth a check on site.

## What real 3D exists, and on what terms

| Source | What it is | Terms | Status |
| --- | --- | --- | --- |
| Google Photorealistic 3D Tiles | Streamed photogrammetry mesh of whole cities, the closest thing to "the real Grand Palace in 3D" | API key with per-request billing. Stream and display only: no caching, pre-fetching, export or extraction ([policy](https://developers.google.com/maps/documentation/tile/policies)) | Bangkok coverage not confirmed (Google is unreachable from this sandbox). Check the Grand Palace in Google Earth's 3D view. |
| CyArk, Wat Arun | 347 terrestrial laser scans, 16,543 photos, about 37 M-polygon textured model, made with the Fine Arts Department ([CyArk](https://www.cyark.org/whatwedo/documentation), [tour](https://tapestry.cyark.org/content/watarun)) | CyArk data is shared via Open Heritage 3D, typically CC BY-NC 4.0, on application ([CyArk](https://cyark.org/about/our-journey-to-an-open-archive)) | Not confirmed that the Wat Arun dataset is in the public catalogue; needs an application |
| Sketchfab | Statue scans at Wat Phra Kaew and Wat Arun (e.g. [VR Siam](https://sketchfab.com/saenpich)); paid yaksha models | Per-model CC or paid | No CC model of any Grand Palace building, Wat Arun or Wat Pho found |
| GISTDA / BMA LOD2 CityGML | — | — | None found |
| OpenStreetMap Simple 3D Buildings | `building:part` + `roof:shape` tags ([wiki](https://wiki.openstreetmap.org/wiki/Simple_3D_buildings)) | ODbL; we can contribute | Our extract carries no parts for the palace |
| Our own capture | Ground photogrammetry, phone LiDAR, the Fine Arts Department's measured drawings | Ours, with site permission; drone flight over the royal compound is restricted | Needs access |

There is no free, downloadable, open-licence model of the Grand Palace.
The real meshes that exist are Google's (view-only, paid) and CyArk's (Wat
Arun only, non-commercial, by application).

## Next

1. **Photo-mesh mode (optional).** Stream Google Photorealistic 3D Tiles
   under the atlas, with attribution. Needs an API key and a billing
   decision. It adds realism but gives us no data.
2. **Wat Arun, measured.** Apply for CyArk's scan, decimate it to about
   1-3 M triangles, and replace the generated prang. Needs a named applicant
   and acceptance of non-commercial terms.
3. **Heroes from drawings.** About ten buildings modelled from Fine Arts
   Department measured drawings, or from scans under a partnership.
4. **Verify the shophouses.** Walk the 32 clusters and record storeys, roof
   and frontage per building, so the drawn type becomes a recorded one.
5. **Give back.** Contribute `building:part` and `roof:shape` for the Old
   Town to OpenStreetMap.
