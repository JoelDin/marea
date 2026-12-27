# Adversarial review of the architecture

2026-12-27. Reviewed: SPEC, DECISIONS, DATA_SOURCES, ARCHITECTURE, `packages/shared`, `packages/config`, `apps/web/src/contracts.ts` and the stubs.

**Verdict: freeze after fixes.** The structure, units, time, datums, container and server design hold. The scoring rule for missing inputs, the warnings type and several cross-builder contracts do not.

How it was tested: the section 5 formula was written in scratch code and run on the committed Xove and Foz fixtures (152 to 168 hours, ten species). 139 shore and 150 boat points came from the real A Mariña depth grid. Open-Meteo was queried live for 11 coastal points and 12 headlands. A MapLibre 6.23 page was run in headless Chrome. "Calm" means the real week with waves and wind multiplied by 0.35, because the real week is almost all dangerous.

## Summary

| # | Severity | Finding | Before freeze? |
|---|---|---|---|
| C1 | Critical | A missing limiting input raises the index: 3 to 79, and it is recommended | Yes |
| C2 | Critical | A known official warning stops blocking when it is 2 h old | Yes |
| C3 | Critical | `findWindows` and `homeAnswer` cannot be written with their frozen signatures | Yes |
| M1 | Major | Missing period, gust, visibility or weather code passes as safe | Yes |
| M2 | Major | Map frames and ranked spots do not carry the recommendation | Yes |
| M3 | Major | Verdicts never expire while the app stays open | Yes |
| M4 | Major | Danger is blended as a number and turns into other codes | Yes (text) |
| M5 | Major | Boat danger limit equals the boat's design limit; exposed rock has no limit of its own | Yes (values) |
| M6 | Major | "Any" is 97 at the median shore spot; 125 of 139 shore spots tie for first | Contract yes, tuning later |
| M7 | Major | Daily calls are 5,142, not 2,799, over the app's own ceiling | Yes |
| M8 | Major | Eight forecast days do not cover the 168 h promised | Yes |
| M9 | Major | Model cells: one stated fact is wrong, and borrowed values would be drawn in the wrong place | Yes |
| M10 | Major | The sheet, catch log, search and alerts lack the data or exports they need | Yes |
| M11 | Major | The method filter does not reach the map, the sheet or the worker | Yes |
| M12 | Major | The home answer needs two to three times the first-view data budget | Yes |
| M13 | Major | The security policy blocks the raster layers | Yes |
| M14 | Major | MapLibre's worker is missing from the offline files | Yes |
| M15 | Major | The regression case in 5.11 is wrong: one hour is allowed | Yes |
| M16 | Major | Mock mode shares state between scenarios and is not hermetic | Yes |
| M17 | Major | One cache quota for everything; on-demand ground tiles can evict forecasts | Can wait |
| M18 | Major | 60 fps is not proven; only the JavaScript part is | Can wait, gate for B4 |

## Critical

### C1. A missing limiting input raises the index
**Evidence.** Missing factors leave both the mean and the limiter `P`, so a bad factor disappears when its data does.

| Case (shore, sea-safe hour) | Known | Missing |
|---|---|---|
| Maragota on mud, seabed unknown | 3 | **79** |
| Sargo on mud, seabed unknown | 20 | **80** |
| Abadejo on mud, seabed unknown | 22 | **83** |
| Lubina, largest rise in the real week, waves missing | 4 | **92** |

With waves missing the index rose in 152 of 152 hours for the four species tried (mean +53 to +75). Confidence falls only by the weight: 0.80 for maragota without seabed.

**Consequence.** Missing waves are caught by safety. A missing seabed is not: the spot is ranked, above places known to be good. Seabed is `unknown` whenever the Geology service returns nothing.

**Change.** Do not fill the value in; state the doubt.
- `scoring.ts`: add `unknownLimits: readonly FactorId[]` to the scored `ScoreResult`. It lists limiting factors that are missing **and** could fall under the threshold for that species.
- `BlockReason`: add `'missingKeyInput'`. `recommend` blocks when the list is not empty.
- `ConfidenceCause` `missingInputs`: multiply by 0.5 for each entry.
- Property test: hiding an input may never turn "not allowed" into "allowed".

### C2. A known official warning stops blocking when it is 2 h old
**Evidence.** `AGE_LIMITS.warnings.hard` is 2 h. After that the report is `unavailable`, which has no field for warnings, and section 5.10 says unreadable warnings "do not block". A test type using `lastKnown` does not compile.

**Consequence.** A user reads a red warning valid until tomorrow, loses signal at the rocks, and 2 h later the app drops it. Waves may block anyway; thunderstorm and wind warnings may not.

**Change.** `safety.ts`: the `unavailable` variant of `zWarningsReport` gains `lastKnown: { fetchedAt, warnings } | null`. A warning applies until its own `expires`, however old the report is. The server and `DataClient` both keep the last good list. `warningsChecked` stays false.

### C3. `findWindows` and `homeAnswer` cannot be implemented as typed
**Evidence.** `findWindows(hours: HourVerdict[])` must return `none` with a `SafetyOutlook`, which needs wave heights. `HourVerdict` has none: `Property 'waveHeightM' does not exist on type 'SafetyResult'`. `homeAnswer` must return `flat` with a `level`, but `RankedSpot.window` is only `FishingWindow | null`.

**Consequence.** B3 has to change frozen types or cast. This is the main screen in a stormy week.

**Change.**
- `findWindows(hours, outlook: SafetyOutlook, limit)`; the caller already has the `SafetyInput`s for `safetyOutlook`.
- `RankedSpot.window` becomes `search: WindowSearch`.

## Major

### Safety

**M1. Missing safety inputs pass.** Only missing waves and wind have a cause. At 2.4 m, a 12 s period gives 33.9 kW/m (danger); with the period null the power rule cannot run and the level is caution, so it is allowed. The same holds for gust, visibility and weather code. *Change:* add `missingPeriod`, `missingGust` and `missingWeather` to `SAFETY_CAUSES`. Period and gust give `unknown`; visibility or weather code give at least `caution`. State that a missing neighbour hour gives `unknown`.

**M2. The gate does not reach the map or the list.** `packFlags` carries veto, safety and reach only. On 1 January abadejo is `maybeClosed`, and the map would show its full colours; the same goes for boats at night and low confidence. `RankedSpot` has neither `recommendation` nor safety, so a "now" list cannot show "caution", although 2.4 m scores 83 for lubina. *Change:* use the free bit 7 of the flags as `notRecommended`, and add `recommendation: Recommendation` to `RankedSpot`.

**M3. Verdicts have no end.** `PointForecast`, `Ranking` and `ScoreFrame` are computed once. An installed app resumed after two days can still show "go". *Change:* add `validUntil: UtcMs` to the three, the earlier of the next full hour and the first hard age limit. The store's `tick` marks them old and the screens recompute before showing an allowed state. Also add `'past'` to `BlockReason`: a shared link may carry a past hour, which the store now moves to the present without saying so.

**M4. Danger is blended as a number.** The alpha channel stores 0, 85 (out of reach), 170 (unknown) and 255 (danger) with linear filtering and hour mixing. Going from safe to danger, a mix of 0.33 reads 84, "out of reach", and 0.67 reads 171, "unknown". The same happens at every danger edge. *Change in section 2.5:* read flags with `texelFetch` from both hours, never filtered, and show the worse one. Draft and full frames have different grids, so each texture needs its own bounds; `ScoreLayer.show` should say so.

**M5. Limits.** Wave power uses the right formula: the period supplied is the energy period. Shore and boat order is consistent. Two values are hard to defend:
- Boat danger is 2.0 m, exactly the category C design limit in RD 98/2016. That leaves no margin, and many ría boats are of a lower category. Largest waves reach about 1.9 times the significant height, so 2.0 m means single waves near 3.7 m.
- Shore danger is 2.5 m everywhere, so 2.4 m with a 9 s period on exposed rock is only caution. Single waves reach about 4.5 m.

The two are close because the boat limit is high, not because the shore one is low. *Proposal, our judgement:* boat danger 1.5 m and 12 kW/m; a third `modeLimits` entry `shoreExposed` at 2.0 m and 20 kW/m for exposure over 0.6. `SafetyInput` needs `exposure`.

**Sound:** worst-of-nodes is essential and correct. At Cabo Prior the nearest cell was under 2.5 m while another of the four was over it in 51 of 168 hours (Monte Louro 36, Cabo Home 29). For that reason the sheet, which shows only the nearest cell, will often show 2.3 m beside "danger". Add `value` and `cell` to `SafetyReason` so the text can name the cell that decided.

### Scoring

**M6. "Any" saturates and spots tie.** Calm week, spots chosen by the documented method. Assumptions: one weather series, rock seabed at every shore spot, estimated headland values.

| | Lubina | Sargo | Any |
|---|---|---|---|
| Shore: median size of first tie group, of 139 | 131 | 123 | 125 |
| Shore: best minus 20th | 1 | 1 | 0 |
| Boat: median size of first tie group, of 150 | 15 | 1 | 15 |

Best "any" value of the week per shore spot: median 97, and every spot reaches 80. Over the week "any" ranges only from 88 to 97 on rock. Within a day, lubina's best hour beats the median by 1 to 6 points.

*Why:* spots are picked for the greatest structure strength, so structure saturates; nearby spots share the same weather cells; and "any", the default, takes a maximum of ten.

*Consequence:* "best spots now" is really "nearest spots". That is acceptable only if the screen says it.

*Change before freeze:* add `groupSizes: readonly number[]` to `Ranking` and `equivalentSpots: number` to the `go` answer, so the text can say "125 sitios equivalentes; este es el más cercano". *Later, in config:* set the structure ramps from percentiles of the real spots, and ask for a species on first use instead of opening on "any".

**Contributions** always add up (6,480 cases, 0 errors). Two smaller points are in the minor list.

**Extremes that behave:** ideal conditions give 96 to 99; a limiting factor at zero gives 3 to 6; waves of 3 m give 4; land and dry cells give 0.

### Data and load

**M7. Call arithmetic.** The 254 nodes are those within 12 nautical miles, but `zForecastHeader` says a tile holds every node with sea. On a coarse EMODnet grid I count 238 nodes within 12 miles in the same 17 tiles, and **467 sea nodes in those tiles**.

| | Within 12 miles | As typed |
|---|---|---|
| Calls per day | 2,623 | **5,142** (ceiling 5,000) |
| First fill of Galicia | 714 calls, 2.4 min | 1,401 calls, 4.7 min |

Opening views on an empty cache: 6 tiles and 381 calls on a phone (1.3 min at 300 a minute), 12 tiles and 822 calls at 1440x900 (2.7 min). More users do not increase this. *Change:* define tile nodes as those within 12 miles plus one ring for interpolation, commit the list (B2), and add a priority to the bucket: the tile under the user first.

**M8. The horizon runs short.** `forecast_days=8` ends at 23:00 UTC on day 7. A copy fetched at 20Z and 11 h old covers 161 of 168 hours; fetched at 14Z and 23 h old, 155. The missing hours become "unknown safety". *Change:* `forecast_days=9` and `FORECAST_AHEAD_HOURS = 216`. That is 12 days in total, still one call per node, and the fixture has values to day 9. Groups fetched on different days must also be aligned to one `start`; say who does it.

**M9. Model cells and sheltered water.**
- Section 3.4 and DECISIONS say currents asked alone come from 43.79 N, about 8 km out. Live today, waves, the ocean group and currents alone **all** return 43.875 N, 16.2 km from the default point. Two committed fixtures agree. Keep separate requests for their different refresh times, but correct the reason.
- Off Xove the upper and lower nodes borrow the same cell (9.3 and 18.5 km away), so there is no north-south interpolation. "One arrow per node" would draw one value twice, up to 18 km from where it applies. *Change:* draw at `sources[i]`, once per real cell.
- With those distances `oceanCellFar` is 0.68, not 0.8, so confidence off Xove is 57, not 66.
- `NodeSource.km` is measured from the node centre, not from the place: Viveiro is 21.8 km from its cell, while the node says 18.5. State that `QualityInput.oceanDistanceKm` is measured from the scored point.
- Inner Vigo receives a cell in the ría de **Pontevedra** (42.375, -8.708), 10.5 km away across land. Its waves were 1.08 m while the open coast had about 2.9 m. So "in rías this is pessimistic" is not always true. Confidence there is about 30, which is honest. *Change:* flag sources whose straight line to the node crosses land, lower confidence, and say "celda de otra ría". This answers open question 1: confidence does not cover it today.

**M12. First-view data.** Ranking within 30 km of Xove needs 8 level-0 ground pairs (480 to 880 KB) and 4 forecast tiles (up to 428 KB), against a 500 KB budget for a screen that is also the largest paint. *Change:* store each spot's `GroundInput` at build time, in two files to keep the licences apart, so ranking needs no ground tiles. Also define what `maxDistanceKm` is measured from when `userLocation` is null.

**M17. Cache growth.** Disk is capped at 500 MB, but valid ids allow 1.4 GB of forecast tiles and 4.5 GB of level-0 ground tiles. One address at 6 ground tiles a minute writes about 0.7 GB a day and evicts the Galician copies kept for outages. Tiny geocode entries have no count limit, and Overpass and Photon have no global daily ceiling. *Change:* separate quotas per kind, Galicia never evicted by other areas, a file-count limit, and daily ledgers for Overpass, EMODnet and Photon.

### Contracts between builders

**M10. Missing data and exports.**

| Needed by | Missing | Change |
|---|---|---|
| B5 sheet, B6 snapshot | `HourInput` has no current direction, pressure, gust, swell, air temperature, rain or visibility | `PointHour.shown: ShownValues`, with those fields |
| B5 sheet | Depth, seabed, zone and data source of the place; `ModelProvenance` is used nowhere | `PointForecast.ground: GroundInput` and `provenance: Record<ForecastGroup, ModelProvenance \| null>` |
| B6 form opened from the log | Nobody builds a `ConditionsSnapshot` | `snapshotOf(hour, forecast)` exported by `score/` (B3) |
| B4 search, B5 records | No client method for the gazetteer or species records | Add both to `DataClient`; move `spots` there |
| B7 shell | Alerts have no export to mount | `AlertsHost` in `offline/index.ts` |
| B2 spots | Structure strength belongs to B3 | Export `structureStrength` from `@marea/scoring` |
| B4 depth, contours, seabed | Source and method are not described | One paragraph: contours from ground tiles, EMODnet picture as background |

**M11. Methods.** `ScoreClient.rank` takes `methods`, but `ScoreQuery` and `WorkerRequest` do not. In "any" mode the list would obey the filter while the map and sheet ignore it. *Change:* move `methods` into `ScoreQuery`.

**M13. Security policy.** Tested with the documented header: MapLibre loads raster tiles with `fetch`, and all EMODnet tiles were refused under `connect-src`. *Change:* add `https://tiles.emodnet-bathymetry.eu` and `https://www.ign.es` to `connect-src`.

**M14. Offline map.** Building with `setWorkerUrl` emits `assets/maplibre-gl-worker-<hash>.mjs`. `PRECACHE` accepts `.js` but not `.mjs`, so the map would fail offline. The shell server has no type for `.mjs` either. *Change:* add `mjs`, and `png` for icons, in `service-worker.ts` and the server.

**M15. Wrong regression case.** Section 5.11 says 08 and 09 UTC on 3 January are both blocked. With the documented rule 08 is blocked, but **09 is allowed**: 2.38 m, and hours 08 and 10 are both caution. The test "no hour may be recommended from the shore" would fail. *Change:* correct the text and expect one caution hour, or lower the limits as in M5. By boat all 168 hours are dangerous.

**M16. Mock mode.** Scenarios come from a request header, but cache, circuit breaker and ledger belong to the process, and Playwright runs three projects in parallel. `upstreamDown` would leak into `normal`. The browser also loads the basemap from the internet, and a header added to every request would trigger cross-origin checks there. *Change:* keep state per scenario, send the header only to our own origin, and serve the committed style and tiles in mock mode.

### Rendering

**M18. Measured in headless Chrome, 390x844 at 2x, 4x CPU slowdown.** Real OpenFreeMap style, custom layer with 168 textures of 8,000 cells, one upload per frame, 720 frames per row.

| Style | Frame, median / p95 | MapLibre JavaScript, median / p95 | Our JavaScript, median / p95 |
|---|---|---|---|
| 111 layers with labels | 133 / 217 ms | 7.2 / 10.4 ms | 0.10 / 0.70 ms |
| 111 layers, without our layer | 117 / 167 ms | 7.4 / 10.8 ms | n/a |
| 38 layers, no labels | 117 / 183 ms | 3.6 / 5.9 ms | 0.10 / 0.80 ms |
| Background and our layer only | 83 / 100 ms | 2.0 / 3.1 ms | 0.10 / 0.80 ms |

**Read this with care.** Headless Chrome had no hardware graphics here and drew in software. The full style took 133 ms with and without CPU slowdown, so these frame times measure the software renderer, not the plan and not a phone. The 6x runs did not complete.

What is shown: the shader works inside MapLibre, our JavaScript is far under 1 ms at the median, and map repaint fits in 16.7 ms on the main thread. What is not shown: 60 fps. *Change:* B4's first task is this same test on a real phone or a visible browser window with a graphics card, with a pass mark, before building other layers. Plan for the 38-layer style, which halves the JavaScript.

**Memory on paper is right:** 15.2 MB of ground tiles and 3.4 MB of forecast per worker, 5.4 MB draft and 2 MB full frames, about 45 MB in total.

## Minor

- **Second bad factor hidden.** In 1,139 of 6,480 cases two or more limiting factors were under 0.3, but only one is marked `limiting`. Make the flag true for each of them.
- **Blended limiter has two owners.** Nodes can be limited by different factors. Split the `ln P` loss by node weight instead of naming one factor.
- **Translations are sequential.** B7 writes Galician and English for everybody after they finish. Let each `messages.ts` export the three languages, with B7 reviewing.
- **Dev server.** The Vite proxy lacks `/data`, so `/data/v1/spots.json` returns the HTML page.
- **Seven builders, but SPEC section 8 allows six in parallel.** Start B6 after the first one ends. B7 is overloaded; give the home answer and ranking their own folder and owner.
- **Reverse proxy.** With `TRUSTED_PROXIES=0` behind a proxy, all users share one rate limit. Put it in the README.
- **Tide zero, current timing and closed-zone margins** are uncertain, but already declared.

## What each builder would have to ask

| Builder | Question |
|---|---|
| B1 | Which nodes belong in a tile? Who aligns groups with different start days? |
| B2 | What is the structure strength formula? Where does the node list go? |
| B3 | Where do wave heights come from in `findWindows`? What if a limiting factor is missing? |
| B4 | How are depth, contours and seabed drawn? Where is the gazetteer? Draft and full in one blend? |
| B5 | Where are gust, pressure, current direction, depth and cell distance? |
| B6 | Who builds the snapshot? Who mounts alerts? Does saving an area include forecast, tides and ground? |
| B7 | How do I show caution in the list? What is "30 km" measured from without a location? |

No type forces `any`, and no path has two owners.

## Requirements coverage

| Requirement | Owner | Contract |
|---|---|---|
| Heatmap and layer toggles | B4 | Partial: M2, M4, M10 |
| Time scrubber | B4 | Yes; speed unproven (M18) |
| Best spots, best time, filters | B3, B7 | Partial: C3, M2, M11 |
| Detail sheet | B5 | Partial: M10 |
| Search, geolocation, favourites | B4, B6 | Partial: gazetteer missing |
| Catch log, export, import | B6 | Yes, except the snapshot |
| Offline with visible age | B6, B1 | Partial: M14, C2 |
| Three languages | B7 | Yes; see minor list |
| Compare, share link | B5 | Yes |
| Alerts | B6 | **No export** |
| Personal insights | B6 | Inside the log; no minimum number of entries defined |
| Offline region download | B6 | Basemap only; `OfflineAreas` does not mention forecast, tides or ground |
| Demo mode | B1 | Yes; nobody is named for the banner (B7) |
| Tide match at 3 ports | B1 | Yes |
| **Lighthouse** | **Nobody** | No dependency, script or named owner |
| **README** | Orchestrator | File does not exist yet |
| **Bundle size limits** | **Nobody named** | No script |

*Change:* the orchestrator adds `npm run check:size` and `npm run check:lighthouse`, and names an owner for each row in bold.

## Clean clone

In a copy without `node_modules`, SPEC or CLAUDE files, `npm ci`, type check, lint, 72 tests and build all passed, and the server started. Nothing beyond npm packages was downloaded; the npm cache on this machine was warm. Still missing: `README.md` and all of `data/`. Neither is ignored by git. End-to-end tests will need a browser download, which the README must say.

## Sound, no change needed

- **Depth now.** At 43.7547, -7.4802 on 27 December at 10:00 UTC: 69.8 m below LAT plus 1.10 m from the Foz table gives 70.9 m. The independent model route, with the 29 min shift, gives 1.09 m. LAT, mean sea level and GEBCO signs are right.
- **Clock changes.** All 24 tides around both changes convert to one instant each, 356 to 391 min apart; the days last 25 and 23 h.
- **Directions.** Wind from, current towards and shore bearing give the right onshore sign.
- **Path traversal.** Seven hostile paths against the shell server returned 404. Tile ids accept only the canonical spelling.
- **Request forgery and cache poisoning.** The design leaves no way to choose a host, and bad answers never replace good ones.
- **Outage.** Weather expires at 36 h, safety becomes unknown and recommendations stop.

## Order of work before the freeze

1. Types: C1, C2, C3, M1, M2, M3, M8, M10, M11.
2. Config and text: M4, M5, M7, M9, M12, M15.
3. Tooling: M13, M14, M16, the `/data` proxy, size and Lighthouse scripts.
4. Compile a small caller for each contract. That would have caught C3 and M10.

After the freeze: M17, M18 as B4's first gate, the tuning in M6 and the other minor items.
