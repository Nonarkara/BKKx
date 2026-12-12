# BKKx rendered release checks · 13 December 2026 (Bangkok)

Approved scope: make the existing map gate prove paint and selection; verify the DDS disclosure in-browser. Preview only. Application build under test: `bkkx-20261212-a3ca27d`. This change does not alter the app's map, data, 3D assets, typography, column grid, or flood copy.

## Run on the compiled local Worker

Use the tooling's existing lockfile (`npm ci --prefix tools`). Start the production-format BKKx build locally, not with remote bindings. Set `CHROME` to an existing Chromium executable if Playwright's browser is not installed.

```sh
node tools/msh-audit.mjs --base=http://127.0.0.1:43172 \
  --only=/,/atlas/historic-core,/flood --shots --concurrency=1 --out=/tmp/bkkx-release-map
node tools/dds-browser-check.mjs http://127.0.0.1:43172 /tmp/bkkx-release-dds
```

The first command writes dimensions even if the screenshot fails, separates canvas coverage from pixel evidence and marker selection, and exits nonzero if a required case fails or cannot be measured. Keep studio layout findings separate from this failure status: the instrument also prints advisory geometry findings. For the two map routes it samples unoccluded canvas pixels from a real viewport screenshot, then clicks a reachable landmark and checks the heading and BKKx display identifier against a fixed canary list. The first screenshot is the layout baseline, not controlled by the subsequent selection. A positive result proves a painted, usable map and matching marker record at the tested viewpoints; it does not prove the accuracy of a 3D mesh or every map layer.

The second command checks the browser on an explicit loopback origin. It supplies deterministic bulletin responses, never writes to a public service, and checks each transition in both Thai and English at 390 and 1440 px. It screenshots the older-copy case, confirms a previous 0 cm record retains its source timestamp after a 503, and distinguishes a valid empty bulletin from unavailable road evidence. Each expected response is observed before testing the resulting reader-facing state. Never read either empty state as an all-clear.

## Evidence

- A fixture server deliberately supplied HTTP 200 for each case. The blank-canvas variant opened the correct record but exited 1 because nothing geographically useful painted. The wrong-record variant painted but exited 1 because it opened the wrong identifier. The control painted and selected the right record and exited 0. Each was tested at 390/1024/1440.
- DDS browser check: 12 transitions passed (3 states × 2 languages × 2 viewports). Independent review repeated the keyboard journey in Thai at 390 and English at 1440, with no horizontal overflow.
- Real-data AX check: the old selector heuristic flagged 143 candidates. Chromium reported zero unnamed controls among 56 exposed controls with rain disclosure closed and 192 with it open. Of the 143 heuristic candidates, 136 were in the closed disclosure. This is a control-name check of the observed states, not a general accessibility certification.
- No changes to production routing, WAF, FloodDash, Atlas, or 3D data. Safari and physical-phone operation are not verified by these Chromium checks.
