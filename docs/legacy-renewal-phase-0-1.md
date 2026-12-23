# Bangkok legacy renewal · phases 0–1

12–13 December 2026 (Bangkok) · Scoped to the [approved Astra plan](astra-legacy-renewal-plan-2026-12-12.md). No new forecast model, geometry rebuild, new infrastructure, or modifications to FloodDash.

## Phase 0: ownership and rollback

| Public surface | Release owner and boundary | Deploy / reverse |
|---|---|---|
| [Atlas viewer](https://atlas.nonarkara.org/) and operational APIs | `bkk-3d-atlas` request Worker (`wrangler.toml`), assets and R2 tiles; `CIVIC_DB` for persisted feeds. Production checkpoint: `bkk-atlas-20261204-1796391027-65aa0c7`; `main` is its stamp commit `e0b6d1a`. | `scripts/deploy-live.sh`; capture the request Worker version, test and roll back independently of unrelated services. |
| Atlas refresh and location evidence | Cron’s separate config owns refresh into the shared D1. `/api/location/*` is a separately routed Worker, not the homepage application. | For a coupled release restore cron before request. Capture each prior version separately; do not touch location unless its own change regressed. See [Atlas release gates](https://github.com/Nonarkara/bkk-3d-atlas/blob/e0b6d1a/docs/release-gates-2026-11-25.md). |
| [BKKx](https://bkk.nonarkara.org/) · heritage, walks, flood, war room, datasets, worlds | `BKKx/site` Vinext Worker and immutable/static assets. Its own pageview D1/caps are unrelated to Atlas’s D1. `edge-proxy/` owns the BKKx domain; `shophouse-proxy/` owns the [shophouse domain](https://shophouses.nonarkara.org/). Both proxy the site Worker. Production checkpoint `bkkx-20261204-bbec728`; `main` before this change `1ade459` was ledger-only. | `bash site/scripts/deploy.sh` from the approved release commit. Check public build header on both hosts plus direct origin. Save the previous Worker version; revert only the site Worker and reconcile Git if necessary. Do not redeploy domain proxies for this fix. |
| BKKx `/api/flood/*` | `evidence` reads FloodDash traffic; `bulletin` reads its DDS briefing; `roads` and certain water APIs read Atlas. The paths are not interchangeable. | Only `/api/flood/bulletin` behavior changes here. Smoke check the public route and open its disclosure, separately from checking Atlas and FloodDash uptime. |

Both local baselines matched GitHub main; no stash entries or tracked WIP were seen. The untracked Astra plan was this task’s own artifact. Older worktree registrations were left intact, including the two prunable BKKx paths and Atlas’s location-evidence checkout. The last eight merged PRs per repo and open PRs were enumerated. Recent dependency batches were explicitly separated from this behavioral change. Atlas #30 and BKKx #36 were failing; #31 and #35 respectively had green checks but are not part of the fix. No branch pruning, unrelated dependency merges, or reversal of the earlier heritage, camera, or typography changes.

Patch-equivalence disposition for the touched paths:

- **Superseded:** BKKx `origin/cursor/pageview-write-guards-bd27` carries an old version of the flood surface; main already has the pageview cap. The old MapLibre security WIP has a one-line flood-renderer change bundled with a knowingly broken upgrade; leave the branch alone and keep the newer pin on main.
- **Separate:** the older BKKx npm branch `2127fa1` carries its base tree’s flood files along with dependency changes. No dependency or map-runtime updates are needed for this fix.
- **Investigate separately:** Atlas `origin/claude/flood-strip-dense` (`a4467dd`) has unique trend, retreating-band, Himawari and layout work. It is not a safe merge for a bulletin pass. Keep the ref; validate its trend inputs, uncertainty, independent image-source behavior and phone geometry before adopting any part.

## Phase 1: one evidence path

`/api/dds/briefing` → BKKx `/api/flood/bulletin` → `parseProxiedBulletin` → **Roads DDS reported flooded** on `/flood`. The adjacent canal observations are still separate evidence in metres relative to mean sea level, not street depth. The [BMA DDS station table](https://weather.bangkok.go.th/water) publishes observation times and station status separately from level.

- Verified baseline: the DDS source returned a last-good road extract (`roads.stale: true`, six retained rows and a road parse warning). The live BKKx relay retained the rows but omitted the road copy’s own age and status. A fresh wrapper fetch did not resolve the source warning.
- Falsifier: before the fix, the synthetic fresh-canal/stale-roads fixture returned aggregate `stale: false`; the missing-road fixture had no separate state. Both original failures were reproduced before editing.
- After the fix: the road copy time comes from `roads.fetchedAt`, never the response wrapper. A previous/incomplete set retains available dated records; an unavailable extract is not a zero. An intact empty extract is reported as zero **records in that bulletin**, never as dry streets. Canal status is kept separate. Total HTTP/parse failure returns a 503 with no observation data and `no-store`; the browser can keep a prior copy and label it as such.
- No polling frequency, cache policy for successful responses, added network request, map geometry, animation, data source, or closure/passability rules changed. No new colors, layout rules, or navigation. The existing column grid gives the first glance to the map; the road qualification sits beside the records it describes, not in a separate panel.

### Deferred

Broader cross-dataset QA (including the Atlas forecast, all D1 read/cache retry behavior, and a partial DDS failure where the required canal bulletin itself is absent), physical phone verification, 3D, and wider MSH remain outside this slice. A green bulletin regression is not a hydrology, flood forecast, or routing certification.
