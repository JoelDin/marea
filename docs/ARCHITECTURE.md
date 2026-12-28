# Architecture

Status: **frozen 2026-12-27**, after the review in `docs/reviews/architecture.md`. A change to a frozen type needs the maintainer, who tells every builder that uses it. The types in `packages/shared/src` and `apps/web/src/contracts.ts` are the contract; this file explains them. If they disagree, the types win and this file is wrong. Two files that never run, `packages/scoring/src/callers.typetest.ts` and `apps/web/src/callers.typetest.tsx`, use every contract the way its builders will; `npm run typecheck` checks them.

Terms used throughout:

- **node**: one ocean-model cell of 1/12 degree, about 9.3 x 6.7 km in Galicia.
- **ground cell**: one depth cell, 1/960 degree (level 0) or 1/240 degree (level 1).
- **score cell**: one square of the map grid being coloured.
- **frame**: the colours of all score cells for one hour.
- **index**: the 0-100 conditions index. Never called a probability.

"Measured" means run on the development laptop (Core i7-13700H, Node 22) on 2026-12-27. "Phone" figures are that number times 5, an assumption to be checked with a throttled browser.

---

## 1. Modules, dependencies and owners

### 1.1 Map

```
                        packages/shared          types, units, codecs, validators (no dependencies inside the repo)
                              ^
                        packages/config          JSON data, checked on first use
                              ^
   astro (shared only)     tides      safety      bathymetry (Node only)
        ^                    ^           ^              ^
        +-------- scoring ---+-----------+              |
                     ^                                  |
     apps/web -------+  (config, tides, astro, safety)  |
     apps/server ------ (config, tides, bathymetry) ----+
```

Arrows point to what is imported. `eslint.config.js` rejects any other import between packages. The browser never imports `bathymetry` or `geotiff`; the server never imports `scoring`. Packages do no network or disk access; anything they need is passed in.

Workspaces run from source: Node (22.19 or later) strips types itself and Vite bundles the same files, so there is no build step between packages. That requires `erasableSyntaxOnly` (no enums, no parameter properties), `.ts` in relative imports, and `with { type: 'json' }` for JSON.

### 1.2 Why each dependency is there

| Dependency | Reason |
|---|---|
| react, react-dom, vite, maplibre-gl | Baseline of the spec |
| zustand (about 1 KB) | The scrubber needs subscriptions that do not render React |
| zod, through `zod/mini` | One validator for API, config, settings and imports. Runs with `jitless`, because the default probes `new Function` and our security policy would log an error |
| idb (about 1 KB) | IndexedDB with promises |
| suncalc 2 | Sun and moon; small, typed, UTC in and out |
| geotiff | Decodes EMODnet WCS. Server and tools only |
| jsdom, fake-indexeddb, testing-library, axe, playwright | Tests only |
| lighthouse, chrome-launcher | `npm run check:lighthouse`, an acceptance condition of the spec. Never shipped. They need Node 22.19 |

Not used, on purpose: a server framework (12 GET routes with no bodies fit `node:http`), a chart library (hand-made SVG), a PWA plugin (about 40 lines in `apps/web/vite-plugins` replace it; our caching rules are custom), an i18n library, a CSS framework.

Pinned versions: TypeScript 6.0 (typescript-eslint supports below 6.1; npm's latest is 7.1) and jsdom 28.1 (later ones need Node 22.22.2; this machine has 22.22.0). `eslint-plugin-jsx-a11y` does not support ESLint 10, so accessibility is checked by axe in Playwright.

### 1.3 Owners

Eight builders. **A path has exactly one owner.** Need a change elsewhere? Ask the maintainer; do not edit.

| # | Builder | Owns |
|---|---|---|
| B1 | Data adapters and cache | `apps/server/**`, `packages/tides/**`, `apps/web/src/data/**`, `packages/config/data/tide-ports.json` |
| B2 | Bathymetry pipeline | `packages/bathymetry/**`, `tools/ground/**`, `tools/spots/**`, `tools/gazetteer/**`, `data/**` (spots in three files, gazetteer, `nodes.json`, tiles) except `data/v1/species-records.json`, `packages/config/data/zones.json` |
| B3 | Scoring engine | `packages/scoring/**`, `packages/safety/**`, `packages/astro/**`, `apps/web/src/worker/**`, `apps/web/src/score/**`, `tools/records/**`, `data/v1/species-records.json`, `packages/config/data/{species,scoring,safety}.json` |
| B4 | Map and layers | `apps/web/src/map/**` (map, all layers, time scrubber, legend, search, geolocation), `apps/web/public/map/**` (style, letters, symbols) |
| B5 | Detail sheet and charts | `apps/web/src/sheet/**` (place sheet, breakdown, charts, compare, share), `packages/config/data/regulations.json` |
| B6 | Catch log and offline | `apps/web/src/log/**` (log, form, insights), `apps/web/src/offline/**` (IndexedDB, settings and favourites storage, saved areas, alerts), `apps/web/src/sw/**` |
| B7 | Shell and translations | `apps/web/src/app/**` (shell, router, store, settings, about and sources, demo banner), `apps/web/src/ui/**`, `apps/web/src/i18n/**`, `apps/web/src/styles/**`, `apps/web/src/main.tsx`, `apps/web/index.html`, `apps/web/public/**` except `public/map/`. Reviews the Galician and English of every part |
| B8 | First answer and ranking | `apps/web/src/home/**` (every `HomeAnswer` screen, no safe window, species question on first use, ranking list) |
| Maint. | Maintainer | Root files, `packages/shared/**`, `packages/config/src/**`, `apps/web/src/contracts.ts`, `apps/web/vite.config.ts`, `apps/web/vite-plugins/**`, every `package.json` and `tsconfig.json`, `e2e/**`, `docs/**`, `README.md`, `tools/{dev,check-size,check-lighthouse}.ts`, `tools/fonts/**` |

- **App shell, routing, state store, shared controls:** B7. **Config files of the toolchain:** maintainer.
- `store.ts`, `services.ts`, `ui/index.tsx` and `i18n/index.ts` already work in a plain form, and every other part exports a stub with its frozen name. So nobody is blocked by a missing import.
- A new dependency needs the maintainer, who edits `package.json`.
- **Who answers for the shared limits:**

| Limit | Runs it | Fixes it |
|---|---|---|
| `npm run check:size` | Maintainer, at the end of each wave | B7 for scripts before the first answer, styles and fonts; B4 for the map; whoever added the rest |
| `npm run check:lighthouse` (mobile, mock mode, middle of three runs: performance >= 85, accessibility >= 95) | Same | Performance B7; accessibility the owner of the screen named in the report |
| `README.md` | Maintainer writes it before wave 2 ends | Must say: `npx playwright install chromium` before the end-to-end tests; and set `TRUSTED_PROXIES` behind a proxy, or all users share one rate limit |

- `design/tokens.css` is the only source of colours, type, space and motion. `apps/web/src/styles/index.css` imports it, so a build always has the current values. It is not copied, and components use its variables only. The map reads them once per theme change with `getComputedStyle`.
- Fonts: `apps/web/public/fonts` holds two subset files (Sofia Sans 500 to 700 and Extra Condensed 700 to 850, 45 KB together) and their licence. `tools/fonts/subset.sh` rebuilds them.
- `public/theme.js` sets `data-theme` and `data-motion` before the first paint. It is a file, not an inline script, because the security policy forbids those.
- Builders send end-to-end scenarios to the maintainer as text; one owner for `e2e/` avoids collisions.

### 1.4 Two waves

At most six builders run at once. A builder goes in wave 2 when its screens are mostly somebody else's results.

| Wave | Builders | Why now |
|---|---|---|
| **1** | B1 data, B2 bathymetry, B3 scoring, B4 map, B6 log and offline, B7 shell | B1, B2 and B3 produce what everyone shows, and can test against fixtures alone. B4 must prove the frame rate first, with made-up frames; that needs nobody. B6 works on its own storage and files. B7 gives the styled controls that wave 2 builds with |
| **2** | B5 sheet, B8 first answer and ranking | Every element is a result of B3 with data of B1, in controls of B7. Against stubs they would design for numbers that never occur |

**Wave 2 starts** when these are real, not when all of wave 1 ends: B3's `scorePlace`, `findWindows`, `rankSpots`, `homeAnswer` and `createScoreClient`; B1's mock mode, forecast, tides and warnings through `DataClient`; B7's `ui/`. B2's spots are welcome but B8 can start on a handful made by hand.

Order inside wave 1:

1. **B4's first task is a gate**, before any other layer: the real style with 38 layers and `ScoreLayer` fed with made-up frames, on a phone or a visible browser window with a graphics card. Pass: p95 of 16.7 ms per frame while dragging. If it fails, tell the maintainer before going on (section 12.2).
2. B1: mock mode, then routes, then `DataClient`. B2: `nodes.json` and the two level-1 tiles around Xove, then all Galicia, then spots. B3: the factors with `combine.ts`, then the first four functions above, then the kernel. B7: `ui/` first.
3. B6 leaves alerts and "save an area" for last, because both use `ScoreClient` and `DataClient`.
4. B4 connects to real frames when B3's worker lands. Until then: plain controls, `readFileSync` on fixtures, made-up tiles.

The maintainer integrates after each wave. Each step leaves `npm run typecheck`, `lint`, `test` and `build` green.

### 1.5 Rules for everybody

- Time comes from `useApp(s => s.now)`, never `Date.now()`, except in the server clock, `tick` and `fetchedAt`.
- Outside data enters through a schema in `shared`; inside the app it is trusted.
- Functions that can fail in normal use return `Result`; they do not throw.
- Logic returns `MessageRef`, never text. Each part writes Spanish, Galician and English together in its own `messages.ts`; `i18n/messages.test.ts` fails on a missing key.
- Before showing anything as recommended, check `isCurrent(result, now)` (section 5.12).
- Build queries with `scoreQuery` and distances with `distanceOrigin` (`app/selectors.ts`), so map, sheet and lists ask the same question.
- Angles are averaged and interpolated only as vectors.
- `null` means missing. Never replace it with 0 or a default.

---

## 2. From source to pixel

### 2.1 What varies where

| Varies with | Inputs | Source |
|---|---|---|
| Ground cell, constant in time | Depth below LAT, slope, relief, seabed, shore distance and bearing, exposure, closed zones | Ground tiles |
| Node and hour | Sea temperature, current, waves, wind, pressure, cloud, rain, weather code | Forecast tiles |
| Tide port and hour | Water level, phase, rate, coefficient | Tide series |
| Node and day | Chlorophyll, fronts | Satellite JSON |
| Place and hour, computed | Sun, moon | `astro` |
| Ground cell **and** hour | Depth now; wind against the shore bearing | Combined in the kernel |

**No false detail.** Model values are interpolated only between nodes and are never sharpened by the coast. What varies finely on the map is depth, structure, seabed and shore direction, which are really known at that scale. Arrows, wave marks and temperature labels are drawn at the **real cell** (`sources[i]`), once per cell, however many nodes borrow it: off Xove two nodes use the same one, and an arrow at each would repeat a value up to 18 km from where it applies. Animated current particles start from node vectors and are hidden where `exposure < 0.35` (inner rías, harbours), where the map shows the low-resolution pattern instead. Tapping the pattern explains "modelo de 9 km".

### 2.2 Files

| File | Size of one | Contents | Real or expected weight |
|---|---|---|---|
| Forecast tile `f_y_x` | 0.5 degree, up to 6 x 6 nodes, 288 h, 20 variables, Int16 | `forecast.ts` | 415 KB in memory. About 3.3 KB per node on the wire (3.0 measured with 264 h), so at most 118 KB |
| Ground tile, level 1 | 1 degree, 240 x 240 cells of about 460 m | `ground.ts` | 8 tiles cover Galicia to 12 nm (counted). Expected 40 to 80 KB for the pair of files |
| Ground tile, level 0 | 0.25 degree, 240 x 240 cells of about 115 m | same | 43 tiles (counted). Expected 60 to 110 KB per pair |

Each ground tile is two files: `seafloor` (EMODnet only, CC BY 4.0) and `coast` (OpenStreetMap derived, ODbL). They are never merged on disk.

**Depth, contours and seabed on the map (B4).** Drawn in the browser from the same ground tiles as the index, so they always agree with it: colour by depth, contours by marching squares in a worker at 5, 10, 20, 50 and 100 m, seabed by class. EMODnet's own picture tiles are only the background beyond the 12 miles covered by ground tiles, with its credit. Order from below: score or depth, land, contours, coast, labels. One colour layer and one movement layer at a time.

### 2.3 Score grid

Score cells are squares of the Web Mercator world split `2^k` times (`scoreGridFor`). Images then need no warping.

| Zoom | k, resting | Cell on the ground | CSS px per cell | Ground level | Cells on a 390 x 844 screen |
|---|---|---|---|---|---|
| 7 | 14 | 1.8 km | 4 | 1 | 21,000 |
| 8 | 15 | 880 m | 4 | 1 | 21,000 |
| 9 | 16 | 440 m | 4 | 1 | 21,000 |
| 9.5 (opening view) | 16 | 440 m | 5.7 | 1 | 10,500 |
| 10 | 17 | 220 m | 4 | 0 | 21,000 |
| 11 | 18 | 110 m | 4 | 0 | 21,000 |
| 12 | 18 | 110 m | 8 | 0 | 5,100 |
| 13 and over | 18 | 110 m | 16 and more | 0 | under 1,400 |

- k stops at 18: a finer cell would be thinner than the depth grid. From zoom 14 the layer fades to 40 % and a note says "detalle máximo de los datos: 115 m".
- While the scrubber moves, `draft` uses k - 1. Hard limits: 8,000 cells draft, 60,000 full; k drops until they fit (a 1440 x 900 window gets 8 px cells).
- At k below 17 or where a score cell covers several ground cells, sample 2 x 2 positions inside it, use only the sea ones, and take the mean of their static log terms and the median depth. If none is sea, the cell is land.
- **Frames carry the gate.** Bit 7 of a flag is `!recommendation.allowed` for that cell and hour, computed with the same rules as `recommend`: closed season, night from a boat, a key input missing, low confidence and the rest. With "any species" the cell shows the best **allowed** species; if there is none, the best of the others with bit 7 set.

### 2.4 Computing a frame

Everything runs in the grid worker. The trick is to split the logarithm of the index into parts that change at different rates. With `ln S = N / W + ln P` (section 5):

1. **On species, data or hour change, per node:** the eight node factors (temperature, tide, current, swell, light, pressure and moon, chlorophyll and fronts, season) give `N_node`, `W_node`, `lnP_node`. Also stored: wind vector and tide height. A few hundred values per hour.
2. **On view or species change, per score cell:** the static part from structure and seabed, the four node indexes and weights, depth, shore bearing, confidence multiplier, veto. About 40 bytes per cell.
3. **Per hour, per score cell:** blend six node fields, read two small tables (depth now in 0.1 m steps; wind by speed and angle to the shore), add, one `exp`. Write score, confidence and flags.

Measured with that inner loop: 0.11 ms for 5,000 cells, **0.50 ms for 21,000**, 1.5 ms for 60,000. Expected on a phone: 2.5 ms for a full frame of one species, and 0.4 s for all 168 hours.

"Any species" runs step 3 for up to ten species, sharing the blends of wind and tide: about 25 ms per full frame and 9 ms per draft frame on a phone. It runs in the worker, so it delays detail, not motion.

`packages/scoring/src/kernel.ts` and the readable `scorePlace` must agree within 1 point. A property test runs both on random places and hours. The kernel is an optimisation of `scorePlace`, never a second definition.

### 2.5 Drawing it: what runs per frame and what per hour

The score layer is a MapLibre **custom WebGL2 layer** (`ScoreLayer`). The Canvas prototypes needed 22 to 34 ms per frame with the processor slowed 4 times, over the 16.7 ms available. The new path moves all per-frame work to the graphics card.

| When | Work | Where | Budget on a phone |
|---|---|---|---|
| **Every animation frame while dragging** | Set `mix` and the four texture units; one quad; two value reads, two flag reads and one palette read per pixel; map repaint | GPU, a few uniforms from the main thread | our JavaScript under 1 ms |
| **Every animation frame, if the layer is on** | Current particles: state in a texture, moved by a shader, at most 2,000 (none with reduced motion) | GPU | under 1 ms of JavaScript |
| **Hour boundary crossed** | Point `show(from, to)` at two textures already uploaded; update label and tide marker | main | under 2 ms |
| **A frame arrives from the worker** | Two `texSubImage2D`, 40 to 300 KB together, at most one frame per animation frame | main | under 1 ms |
| **View, species, mode or data change** | Steps 1 to 3 above | worker | first frame within 150 ms |
| **Scrubber at rest for 120 ms** | Full frames for this hour and the next, then draft hours outwards | worker | 25 ms each, not blocking |

Dragging therefore never waits for the worker: `time` is fractional, and the shader blends the two hours around it. If an hour is not ready the layer keeps the nearest one and the scrubber shows the hour of that frame.

**Two textures per frame**, because amounts may be blended and codes may not:

| Texture | Format | Content | Read with |
|---|---|---|---|
| Values | RGBA8, linear | `R = score x 2.55 x valid`, `G = confidence x 2.55 x valid`, `B = valid` | `texture()` in both hours, blended by `mix`; divide R and G by B; discard where B is under half |
| Flags | R8UI, nearest | The byte of `packFlags`, untouched | `texelFetch` in both hours, **never filtered or mixed**; the worse safety level of the two wins, and bits 6 and 7 count if either hour has them |

If flags were blended as numbers, half-way from safe to danger would read "out of reach". The byte already holds danger and out of reach together, so the shore can be hatched without hatching the whole sea.

The two hours may have different grids (one draft, one full), so **each texture keeps its own bounds** and the shader computes a position in each. `ScoreLayer.upload` stores them with the frame.

Patterns, in screen space, so colour is never the only sign: **dots** are good conditions (small 60 to 74, larger from 75), **gaps** in the tint are low confidence, **hatching** is danger. Cells with bit 7 get no dots. Where danger is on, the colours are also greyed: a stormy map must not look inviting.

Notes for B4: positions go in 0..1 Mercator coordinates through `shaderData.vertexShaderPrelude` and `projectTile`; output premultiplied alpha; rebuild textures on `webglcontextrestored`; call `map.triggerRepaint()` only while something changes; cap the pixel ratio at 2. Put the layer above `water` and below roads and labels.

Without WebGL2 there is no map at all: show `mapUnavailable`, with the home answer, ranking, sheet and tides still working.

### 2.6 Messages, cancellation, memory

`worker.ts` defines every message. Two instances of the same script run: **grid** draws the map, **spots** answers taps and rankings.

- The page fetches; workers never do. Compressed bytes are transferred to the grid worker and copied to the spots worker.
- **Cancellation:** each grid request raises `epoch`. The worker takes one hour at a time and returns to its message queue between hours (`MessageChannel`, not `setTimeout`, which waits 4 ms), so an old job stops within one hour's work. The client also drops frames of an old epoch. Points and rankings are cancelled by `id`; fetches by `AbortSignal`.
- Frame buffers are transferred, and come back through `recycle` after upload.
- Tiles that arrive late produce a second frame; the first has `partial: true`.

| Memory on a phone | Limit | Size |
|---|---|---|
| Ground tiles unpacked, 11 bytes per cell | 24 per worker, least recently used goes | 15 MB |
| Forecast tiles unpacked | 9 per worker | 3.7 MB |
| Draft frames, whole week | 168 x 8,000 x 5 bytes | 6.7 MB, on the GPU |
| Full frames | 24 | 2.5 MB |
| **Total of our own data** | | **about 47 MB with two workers** |

A 60,000-cell desktop view needs 7.2 MB for 24 full frames.

### 2.7 First load

1. HTML, one stylesheet and the shell script (without the map). The shell paints the home answer area with real layout and a skeleton: this is the largest paint.
2. In parallel: settings, `meta`, warnings, the forecast tiles within the search distance of the opening point, tides, and the three spot files. The ranking takes the ground facts of each spot from those files and needs **no ground tile**. Within 30 km of Xove that is 3 forecast tiles with 59 nodes, about 195 KB (counted, then scaled by weight per node), plus an expected 60 KB of spots.
3. The spots worker answers the home question.
4. The map module loads after that first paint, then level-1 ground tiles, then neighbouring forecast tiles.

Saved data is painted at once with its age, and replaced when newer data arrives.

**On first use** (`settings.speciesChosen` is false) the first answer comes with the species question, with "cualquiera" as one choice. It is a panel, not a wizard: map, tides and warnings already work.

**Distance** is measured from the user, or without a location from the map centre at opening (`openingPoint`). The screen names it with the nearest gazetteer place: "a 12 km de Xove". It does not change while panning.

---

## 3. Server

Plain `node:http`. It serves the API, the committed files and the built app. Suggested layout: `http/` (router, headers, rate limit, static), `cache/`, `upstream/` (one adapter per source, plus `mock.ts`), `routes/`.

### 3.1 Routes

All are GET. Paths come from `API` in `api.ts`. "Soft" is the age after which a copy is served **and** refreshed in the background; "hard" is the age after which it is no longer served as a forecast.

| Route | Answer | Cache key | Soft / hard |
|---|---|---|---|
| `/api/v1/meta` | `zMeta` | none | none |
| `/api/v1/forecast/{id}.bin` | gzipped container, `zForecastHeader` | group + tile | ocean 12 h / 72 h, waves 8 h / 48 h, weather 4 h / 36 h |
| `/api/v1/tides/port/{id}?from&days` | `zTideSeries`, port | port + month | 14 days / 400 days |
| `/api/v1/tides/model/{row}_{col}` | `zTideSeries`, model | node | 12 h / 72 h |
| `/api/v1/warnings` | `zWarningsReport` | one for Galicia | 10 min / 2 h |
| `/api/v1/satellite/{id}` | `zSatelliteTile` | tile | 24 h / 21 days |
| `/api/v1/geocode?q&lat&lon` | `zGeocodeAnswer` | normalised text + 1 degree box | 7 days / 30 days |
| `/tiles/v1/seafloor/{id}.bin`, `/tiles/v1/coast/{id}.bin` | gzipped container | file, or built tile | built ones 180 days |
| `/data/v1/*.json` | committed JSON | file | immutable per release |
| `/basemap/*` | committed map tiles, mock mode only | file | none |
| anything else | built app; unknown paths without a dot give `index.html` | file | hashed files one year, HTML `no-cache` |

The three forecast groups are cached separately and joined on each answer, so new wind does not refetch currents.

Errors use `zApiError` with 400 `badRequest`, 404 `notFound` or `outsideCoverage`, 429 `rateLimited`, 502 `upstreamInvalid`, 503 `upstreamDown` or `budgetExhausted`, 504 `timeout`. Messages from upstream are logged, never forwarded. When a forecast group fails, the tile is still sent with that group `fetchedAt: null` and its values missing; 503 only if all three fail and nothing is saved.

Every data answer carries `x-marea-age` and `x-marea-cache`, plus `ETag` and `Cache-Control: private, max-age=60`.

### 3.2 Cache behaviour

- Memory (64 MB, least recently used) in front of disk (`.cache/marea`, 500 MB). Files are written to a temporary name and renamed. A corrupt file is deleted and counts as a miss.
- **Coalescing:** one promise per key; ten requests for one tile make one upstream call. Node requests from several tiles are joined for 50 ms and sent in groups of 50 coordinates.
- **Stale while revalidate:** between soft and hard, answer now and refresh behind. Past hard, wait for upstream; if it fails, send the old copy only if under 7 days old, and the client marks it `expired`.
- **Backoff per host:** retry twice after 1 s and 4 s with random jitter for network errors, 429 and 5xx. Five failures in a row open the circuit for 60 s, doubling to 30 min. `Retry-After` always wins. Nothing else in the 4xx range is retried.
- **A bad answer never replaces a good copy.**
- **Warnings:** the last good list is kept for ever. When the service cannot be read, the answer is `unavailable` with that list in `lastKnown`. `DataClient` does the same on the device.
- **One time axis.** Groups fetched on different days start on different days. When the server joins them (B1), `start` is 00:00 UTC three days before the newest fetch; older groups are moved onto it and their last hours stay missing.

### 3.3 Open-Meteo arithmetic

Counted on the EMODnet grid at 1/240 degree: 254 nodes contain sea within 12 nautical miles of the coast. In 8.5 % of that sea, interpolation also needs a neighbour outside the group, so a tile holds those neighbours too: **311 nodes in 18 tiles**. A tile holds only these nodes, not every node with sea, which would cost about twice as much. B2 commits the list as `data/nodes.json` (`zNodeList`) from the same rule; the build fails if it is not between 260 and 320.

Cost = locations x max(1, variables / 10) x max(1, days / 14). Every request here has at most 10 variables and 12 days, so 1 call per node.

| Group | Variables | Refreshes per day | Calls per day |
|---|---|---|---|
| Ocean | 4 | 2 | 584 |
| Waves | 6 | 3 | 876 |
| Weather | 10 | 6 | 1,752 |
| Tide shift check, 2 ports, 31 days | 1 | 1 | 5 |
| **All Galicia, watched all day** | | | **3,426 (34 % of 10,000)** |

This is a ceiling: a tile nobody opens is not refreshed, and the number does not grow with users.

Rest of Europe: a new 0.5 degree tile costs at most 108 calls, a model tide series 3. The server counts weighted calls in a persistent daily ledger: 5,000 in total by default, of which at most 1,500 for places outside Galicia, so that the two together fit. At the limit it answers from the saved copy, or `budgetExhausted`.

A full first fill is 876 calls, over the provider's 600 per minute. A token bucket keeps us at 300 per minute and 2,500 per hour, so it takes about 3 minutes. The queue has priorities: the tile under the user first, then the rest of the view, then background refreshes. On an empty cache the phone's opening view needs 177 calls and a 1440 x 900 one 333 (counted), so they take under 40 s and just over a minute; the first tile goes at once.

### 3.4 Requests to Open-Meteo

- `timezone=GMT`, `wind_speed_unit=ms`, `cell_selection=sea`, `past_days=3`, `forecast_days=9`. That is 288 hours. With 8 days, a copy fetched late in the day and some hours old ran out before the 168 hours offered.
- Ocean and waves are separate requests because they are refreshed at different times. They give the same cell: today waves, the ocean group and currents alone all return 43.875 N, 16.2 km from the default point.
- `hourly_units` must equal the unit in `FORECAST_VARIABLES`, or the answer is `upstreamInvalid`.
- The answer states the real cell. If it is not the node asked for, the value is **borrowed**: allowed up to 20 km, always with its distance in `sources`, which lowers confidence. Farther than that the node has no data.
- **Cells across land.** The nearest sea cell can be in another ría: inner Vigo receives one from the ría de Pontevedra. The server walks the straight line from the cell to the node over its level-1 coast tiles and sets `acrossLand` when more than 1 km of land lies in one stretch. Tried on the depth grid: Vigo gives 10 km of land; Xove, Viveiro and Coruña 0; Foz 0.2. Confidence falls (section 5.5) and the sheet says "celda de otra ría".

### 3.5 Answers that look fine and are not

| Source | Check | Result |
|---|---|---|
| MeteoGalicia tides | Content type is JSON **and** `mareas` is an array **and** the days asked for are there | `upstreamInvalid` |
| MeteoGalicia tides | Civil times converted with `civilToUtc`; 0 results reject the row; 2 results take the one nearest 6 h 12 min from the neighbours; highs and lows alternate | as above |
| Open-Meteo Marine | All values null for a node | Node without data, cached for 7 days. Not an error |
| Open-Meteo Marine | All nodes null in a tile that had data before | `upstreamInvalid`, keep the old copy |
| EMODnet WCS | Content starts with a TIFF signature; size as asked | GEBCO |
| EMODnet Geology WFS | 0 features: ask again once for the 1 degree box around it; still 0 | `unknown` seabed |
| AEMET | Content starts with `<?xml` and has `<rss` | MeteoAlarm |
| AEMET | Channel says "No hay avisos": a real "none" | `available`, empty list |
| MeteoAlarm | Drop green, drop expired, keep one language, match the area | n/a |
| Warnings, any | Both fail, or empty without a clear statement | `unavailable`, never "none" |
| ERDDAP | Content type; share of valid cells; date in range | No value |
| Photon | `features` is an array | Open-Meteo geocoding |

Each row is a test that uses the committed error fixture.

AEMET details come in a `tar.gz` of CAP files. Read it with `zlib` and a small tar reader: at most 5 MB unpacked, 200 files, names ignored. Extract only the needed CAP tags; reject any document with `<!DOCTYPE` or `<!ENTITY`.

### 3.6 Security

- **No request can choose a host.** Upstream addresses are constants; only validated numbers and enumerated names are inserted, through `URLSearchParams`. Hosts are checked against a fixed list again just before `fetch`, `redirect: 'error'`, HTTPS only, 15 s limit (60 s for ground data), and a size limit per source read as a stream.
- **Validation:** tile ids must be in the canonical spelling (`isForecastTileId`, `isGroundTileId`) and inside Europe; `q` 2 to 80 characters; `days` 1 to 31; `from` within 400 days. Unknown query names give 400, so nobody can fill the cache with variants.
- **Rate limits per address:** 240 requests a minute for the API and 1,200 for files; 20 a minute for answers that need a new upstream call; 6 a minute for ground tiles built on demand, and 2 built at once in total. `X-Forwarded-For` is read only for `TRUSTED_PROXIES` hops.
- **Static files:** resolved inside the folder, then checked; no dot files.
- **Headers:** `Content-Security-Policy` with `default-src 'self'`; `script-src 'self'`; `worker-src 'self'`; `style-src 'self' 'unsafe-inline'` (MapLibre sets inline styles); `connect-src 'self' https://tiles.openfreemap.org https://tiles.emodnet-bathymetry.eu https://www.ign.es` (MapLibre loads picture tiles with `fetch`, so `img-src` alone is not enough); `img-src 'self' data: blob: https://tiles.openfreemap.org https://tiles.emodnet-bathymetry.eu https://www.ign.es`; `object-src 'none'`; `base-uri 'none'`; `frame-ancestors 'none'`. Also `nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy: geolocation=(self), camera=(self)`. MapLibre's worker is loaded from our own files with `setWorkerUrl`.
- **Privacy:** no cookies and no accounts. Coordinates are logged only as tile ids. No route accepts a catch. The rounded position in `geocode` is 0.1 degree.

---

### The edition without a server

`apps/edge` runs the services of `apps/server/src/services` inside the page. `npm run build:static` builds it with Vite's mode `static`; the usual build contains none of it.

- `answer.ts` answers the addresses of the API in place of `http/app.ts`. A new address goes in both.
- `services.ts` wires the same services as `createBackend`. A new service goes in both.
- `published.ts` is a `CacheStore` backed by the copies in `live/`, which `tools/publish-live.ts` makes with those same services. `hosts.ts` lists the sources that a browser may ask.
- `browser/node.ts` stands in for the few `node:` functions they use.
- `apps/web/src/app/site.ts` holds the folder of the site. Any address written from `/` goes through `sitePath`.

## 4. Domain rules

Pure functions, each with its own tests. Those marked * exist already in `shared`.

| Rule | Where | Definition |
|---|---|---|
| Instants* | `time.ts` | `UtcMs` everywhere. Civil time only at the edges, `Europe/Madrid`. `civilToUtc` returns 0, 1 or 2 instants |
| Days* | `civilDayBounds` | 23, 24 or 25 hours. Never add 24 h to get tomorrow |
| Tide height | `tideAt` | Between turns `(t0,h0)` and `(t1,h1)`: `h = (h0+h1)/2 + (h0-h1)/2 * cos(pi * (t-t0)/(t1-t0))` |
| Tide phase | `tideAt` | Slack within 20 min of a turn, else rising or falling. `cycle` runs 0 low, 0.5 high, 1 low |
| Coefficient | `tideCoefficient` | `R(i) = high - mean(lows beside it)`; `Rs = (R(i-1) + 2R(i) + R(i+1)) / 4`; `C = 100 * Rs / U(port)`, nearest 5, always "≈". Bands: under 45, 45-69, 70-94, 95 and over. Null for A Guarda and model series: show the range in metres |
| Model tide | `turnsFromModel` | Hourly level minus its 30-day mean, parabola through three points at each extreme, time plus the shift |
| Shift | `estimateShift` | Median of table minus model at A Coruña and Vigo, daily. Accepted between -15 and 60 min; otherwise 0, marked `default`. It was about 29 until the provider corrected its times on 27 December 2026 |
| Datum* | `datum.ts` | `D_LAT = -elevation`. Port: `depthNow = D_LAT + table height`. Model: `D_LAT + (level - mean) + offset`. GEBCO: subtract the offset first |
| Surge | `scoring` | `inverseBarometer` may be added to a **port** height for depth now. Never to a model series, which contains it. Not shown as tide height |
| Directions* | `angles.ts` | Wind and waves FROM, currents and shore bearing TOWARDS, as different types |
| Wind and shore* | `onshoreRatio` | Cosine between air motion and bearing to land. Over 0.71 "de mar", under -0.71 "de tierra", else "cruzado". No label beyond 5 km from land |

- **Outside Galicia** the LAT offset is unknown unless the ground tile states one. The series then has `datum: 'msl'`, the app shows depth at chart datum with that label, and the depth factor uses `D_LAT` alone.
- **One tide series per area.** In Galicia, each node and spot uses its nearest selectable port; at the border between two ports the node blend smooths the change. Elsewhere, every node of a forecast tile uses the series of the ocean node nearest the tile centre. Map and sheet follow the same rule.
- **Display:** depth now in whole metres with "aprox."; tide height one decimal; "no apto para navegar" beside every depth.

---

## 5. Scoring

### 5.1 Combination

For factor `i` with suitability `f_i` in 0..1 and weight `w_i`, over the factors **present**:

```
f'_i   = max(f_i, 0.02)
W      = sum of w_i present
G      = exp( sum( w_i * ln f'_i ) / W )                     weighted geometric mean
P      = min over limiting factors of min(1, f'_j / 0.3)     one bad factor scales everything
index  = round(100 * G * P)
```

A plain geometric mean is not enough: with weight 0.04, sargo at a lethal temperature would lose only 14 points. `P` fixes that. Limiting factors: temperature, depth, seabed, swell, light, season. Tide, current, structure, wind, pressure and moon, chlorophyll never limit, because their evidence is weak or their data coarse. Numbers live in `scoring.json`.

**Between nodes.** Around a place there are up to four nodes with bilinear weights `b_n`, renormalised over nodes that have data. Node factors are computed at each node with that node's own values, then blended as logarithms:

```
N = sum_n b_n * N_n  +  N_ground          W = sum_n b_n * W_n  +  W_ground
ln index/100 = N / W + min( sum_n b_n * lnP_n , lnP_ground )
```

`N_ground` holds structure, seabed, depth (with the blended tide height) and wind (with the blended wind vector). Map and sheet use exactly this, so they agree.

The sheet **shows** the raw values of the nearest node, with the cell distance, because those can be checked against the source. The index uses the blend. In the middle between nodes that differ, a careful reader may see a small mismatch; the help text says "valores de la celda más cercana".

### 5.2 Contributions that add up

Every term above is zero or negative, so the loss splits exactly:

```
loss_i = -(blended w_i * ln f'_i) / W        plus -ln P for the one factor that set P
pointsLost = distributePoints(100 - index, loss)     whole points, largest remainder
```

`sum(pointsLost) = 100 - index` always holds, and it is tested. The sheet reads "100 - 9 oleaje - 6 estación ... = 71". Factors with `f >= 0.8` are shown as favourable, `f <= 0.4` as harmful. If several factors tie for `P`, the first in `FACTOR_IDS` takes it. When the nodes set `P` and each is held down by a different factor, each factor takes the share of its node. **Every** limiting factor under the threshold has `limiting: true`, not only the one that set `P`.

`packages/scoring/src/combine.ts` already does all of 5.1 and 5.2, with tests.

### 5.2.1 A missing input is not good news

A factor without data leaves both the mean and `P`, so a bad one disappears: hiding a muddy seabed raised maragota from 3 to 79. The value is not invented. The doubt is stated:

- `unknownLimits` lists the limiting factors with no data, at any node in use, that could be under the threshold for that species. Seabed counts only if some class is under it.
- `recommend` then blocks with `missingKeyInput`, and confidence is halved for each.
- With "any species", allowed species go first, then complete ones, then the index (`orderSpecies`).
- Frames follow the same rule through bit 7.
- A node is dropped only when its tile has arrived and says that no real cell exists. While a tile is missing, its nodes stay with nulls.

Tested property: **hiding an input never turns "not allowed" into "allowed"**, for one species, for "any" and for safety. It does not cover the warnings service: see 5.10.

### 5.3 Factors

`trap(x; a, b, c, d)` rises from 0 at a to 1 at b, stays 1 to c and falls to 0 at d.

| Factor | Suitability | Missing when |
|---|---|---|
| temperature | `trap(T; tol0, pref0, pref1, tol1)`, times 1 to 0.85 as the 72 h fall goes from 0.5 to 1.5 °C | No SST. No trend: use 1 for that part |
| tide | Curve through low, flood, high, ebb at cycle 0, 0.25, 0.5, 0.75 (cosine between), times `0.9 + 0.1 * min(1, abs(rate) / 0.8 m/h)`. Range is information only: it repeats the moon | No series |
| current | 1 between ideal low and high; below, down to 0.7 at zero; above, falls to 0.1 at the limit | No current. Under 0.1 m/s the direction is not shown |
| depth | 1 inside the useful range; shallower: from 0.3 at 0 m to 1 at its start; deeper: falls with ln(depth) from 1 to 0.1 at min(total maximum, 3 x its end) | No depth: veto |
| structure | `0.45 + 0.55 * max(affinity * strength)`. Strength: drop-off `ramp(slope, 0.6, 2.7)`; reef `ramp(reliefNear, 1, 3)`, x 0.7 unless rock; channel `max(ramp(-reliefNear, 1.1, 2.2), ramp(-reliefWide, 2.8, 5.6))`; headland as stored, only within 1 km of land | No relief data |
| seabed | Table by class | Class unknown |
| swell | On total wave height: 0.25 at or under `min` (1 if `min` = `idealLow`), 1 across the ideal range, 0.02 at `max`. Times 0.85 under 5 s of mean period and 0.9 over 12 s | No waves |
| wind | 1 up to `idealMaxMs`, falls to 0.1 at `limitMs`; within 5 km of land times the direction multiplier, blended by `onshoreRatio` | No wind |
| light | Four values by sun altitude, blended over 10 degrees around -12 and +8. By day, cloud moves it up to 10 % of the way to the better of dawn and dusk, if that is higher | Never |
| pressureMoon | `1 - 0.15 * min(1, abs(24 h change) / 12 hPa) - 0.15 * (illumination)`; the moon part only at night | No pressure: moon part alone |
| chlorophyllFronts | Mean of the available parts: `ramp(ln chl; ln 0.2, ln 2)` and `ramp(front; 0, 0.15 °C/km)`, each from 0.6 to 1 | Neither; chlorophyll over 20 mg/m3 or older than 21 days |
| season | Monthly value, linear between mid-months | Never |

Sources and grades are in `species.json`. `structure` and `wind` were absent from the species research; their values there are our judgement, grade J.

**Records** from OBIS and GBIF appear as information in the sheet and do not enter the index.

### 5.4 Vetoes

Order in `VETO_REASONS`; the first that applies is reported, the index is 0 and nothing else is computed.

- `closedZone`: inside a polygon. `closedZoneMargin`: within `marginM` of it. 300 m by default; the largest area shortfall (Miñarzos south, 20 of 61 ha) equals a ring of about 190 m. The text says "junto a zona vedada", not that it is closed.
- `dryNow`: depth now is 0 or less. Changes with the tide.
- `tooDeep`: deeper than the species' total range.
- `tooFarOffshore`: beyond 22.2 km (12 nautical miles).
- `noOceanModel`: no node in reach has any wave or ocean data.
- A Zanqueira is closed for boats and open from the shore; it uses `closedModes`.

**Shore mode** gives full strength only within 300 m of land (or one cell, if larger). Farther out the index is still calculated but flagged `outOfReach`, drawn faint and never ranked.

### 5.5 Confidence

`confidence = 100 * product of multipliers`. Each multiplier under 0.95 yields a cause with its text, strongest first. A low band therefore always names its reason.

| Cause | Multiplier |
|---|---|
| missingInputs | `W`, the weight of the factors present, x 0.5 for each entry of `unknownLimits` |
| oceanCellFar | 1 up to 6 km from the real cell, falling to 0.4 at 25 km. Distance from the **scored point**, not from the node centre. Blended over the nodes used, worse of waves and ocean |
| cellAcrossLand | 0.6 if a node in use has `acrossLand` |
| enclosedWater | 0.6 where `exposure < 0.35` |
| smoothedSeafloor | 0.93 (north coast survey), 0.85 for GEBCO |
| approximateTide | 0.85 for a model series |
| outsideGalicia | 0.75 |
| longHorizon | 1 up to 48 h, falling to 0.6 at 168 h |
| oldForecast | 1 when fresh, 0.5 at the hard limit |
| speciesProfile | 1, 0.92 or 0.8 |

High from 70, medium from 45. Under 25 nothing is recommended. Expected off Xove now, for sea bass: 0.97 x 0.68 x 0.93 x 0.92 = 56, medium.

### 5.6 Sentence

`Explanation` is data. `pros` are up to two factors with `f >= 0.8`, by weight; `cons` up to two with the most `pointsLost` among those at `f <= 0.6`. Keys: `explain.pro.<factor>` is a noun phrase, `explain.con.<factor>.<variant>` a full clause (`high`, `low`, `rough`, `calm`...), so grammar never has to be assembled. Template `explain.sentence.prosCons.other` in Spanish: "{pros} favorecen {species}, pero {cons}." `.one` and `.other` follow the number of pros. `{species}` uses `species.<id>.object` ("a la lubina"). Each language orders its own template.

### 5.7 "Any species"

Per cell and hour, the best index among species that are not in a closed season (or possible one), with that species always named. It is a maximum, not a mean: the question is "is there something worth fishing for here?". The method filter (`ScoreQuery.methods`) narrows the list first, the same on the map, the sheet and the ranking. The page says that a maximum over ten is naturally higher than the index of one species.

### 5.8 Windows

Input: consecutive hours with result and recommendation. Hour `t` covers `[t, t+1h)`.

1. An hour counts only if `recommendation.allowed` and index >= 40.
2. Try every run of 1 to 4 such hours. Reject it if its lowest hour is more than 12 points under its highest.
3. Value = mean index + 0.75 per hour beyond the first.
4. Take the best, drop runs that touch it or start within 2 h of it, repeat up to the limit. Ties go to the earlier one.
5. If on every day with usable hours the best is less than 6 points over that day's median, answer `flat`: "sin una hora claramente mejor". Never when fewer than 90 % of the hours asked about are allowed.
6. No usable hour: `none` with the `SafetyOutlook` the caller passes in. When hours are allowed but all under 40, the first reason is `poorConditions`.

Boats also need the sun up (Orden 17/09/2009, art. 13).

### 5.9 Ranking

Score the spots with the same kernel, treating each spot as a cell: 150 spots x 168 h x 10 species is 252,000 cells, about 12 frames of a phone view. Only the 20 best get the full result.

Sort by index. The first starts group 1; every spot within 3 points **of the group's best** joins it; the next one starts a new group. Comparing with the best, not the neighbour, avoids endless chains. In a group: nearer first, then higher confidence, then id. `groupSizes` counts all the spots of each group, also those not listed, so the screen can be honest: "125 sitios equivalentes; este es el más cercano". With one weather cell for many spots, large groups are normal. The ramps are tuned after the freeze with the real spots. Skip a spot within 1 km of one already listed with the same species.

### 5.10 Safety is separate and wins

`@marea/safety` does not know the index. Flow: `assessSafety` for each node used, take the worst; then `recommend` joins safety, season, veto, light, confidence, age and horizon into one `Recommendation`. **Every** list, window, label, alert, comparison, favourite and shared link reads `recommendation.allowed`; none decides alone.

| Our own cautious limits | Shore: caution / danger | Exposed shore: caution / danger | Boat: caution / danger |
|---|---|---|---|
| Wave height | 1.5 / 2.5 m | 1.2 / 2.0 m | 0.9 / 1.5 m |
| Wave power, `0.49 * Hs^2 * mean period` | 12 / 28 kW/m | 9 / 20 kW/m | 5 / 12 kW/m |
| Mean wind | 39 / 62 km/h | same | 29 / 39 km/h |
| Gusts | 50 / 75 km/h | same | 39 / 50 km/h |
| Visibility | 500 / 100 m | same | 2,000 / 1,000 m |
| Thunder in the forecast (95, 96, 97, 99) | danger | danger | danger |
| CAPE over 800 J/kg with rain | caution | caution | caution |

- Always labelled "límite propio de la app, prudente y no oficial". For boats, 2 m and force 6 are the design limits of category C in RD 98/2016, and single waves reach almost twice the significant height, so we stop at 1.5 m. For the shore no official figure exists. Caution starts at 60 % of the dangerous height in the three columns.
- **Exposed** means `exposure` over 0.35 (`exposedAbove` in `safety.json`), or unknown.
- **Days ahead**, a wave over 90 % of its limit after 48 h, or 80 % after 120 h, counts as unknown (`farAhead`). It is not recommended.
- **Sheltered** shore, `exposure` up to 0.1: the open-sea wave blocks when over the limit, but is left out of the index.
- An hour takes the worst of itself and one hour on each side.
- An official coastal, wind or thunderstorm warning of any level is danger. Other types: yellow is caution, orange and red are danger. Applied from onset to expiry, **however old the copy is**: losing signal must not clear a red warning.
- Missing waves, period, wind, gust, visibility or weather code, in the hour or in a neighbour, is `unknown`: not recommended, "no podemos comprobar la seguridad". So is a neighbour hour that is not in the forecast. Caution would not be enough: a hidden thunderstorm code would go from danger to allowed. The committed forecast has no gaps in these variables. Missing CAPE or rain is caution.
- Each reason carries the number, limit, hour and cell that decided (`decidedBy`). The sheet shows the nearest cell, but the worst of four decides, so the text names it: "2,7 m en la celda a 14 km".
- Warnings that could not be read do not block, but the notice "avisos oficiales no disponibles" with the AEMET link stays beside the level.
- Wave height is never reduced for shelter. In rías this is usually pessimistic, and the text says so. Not always: a cell from another ría can be calmer than the real sea, which is why such cells are flagged.
- Safety is computed from wave, wind and weather data only, so no species or index setting can change it. `assessSafety`, `worstOfNodes`, `warningsAt` and `recommend` are written and tested.

### 5.11 No safe window: a main screen

In the forecast fetched on 2026-12-27 for Xove, with waves of 2.3 to 5.7 m, by the limits above:

| Mode | Hours of the 168 that may be recommended |
|---|---|
| Boat | none |
| Shore, exposed | none |
| Shore, not exposed | one, with caution: 3 January at 09 UTC (2.38 m). At 08 the sea is similar, but the hour before is over the limit |

A regression test in `packages/safety` keeps this exact case. The first screen must be complete when nothing may be recommended. `HomeAnswer.kind = 'noSafeWindow'` carries a `SafetyOutlook`, and B8 builds, at the same level of care as the normal one:

1. A plain headline: "Esta semana no recomendamos pescar desde costa", with cause and number ("olas de hasta 5,7 m; nuestro límite es 2,5 m").
2. The week's wave height against the limit line, from the hours of `ScoreClient.point` at `outlookAt`, with the calmest hour marked and labelled as **still over the limit** when it is.
3. When it may change: `firstUsable`, or "no en los próximos 7 días". `trend` adds "mar bajando" or "mar subiendo".
4. What remains useful: tides, sun, the map in its warning style, past catches, and an alert for favourites when the limit is met.
5. No link to boat mode: it would read as a way round the warning. The species control already changes mode.
6. "Zonas menos expuestas al oleaje" (`lessExposed`): ports and inlets by distance, with their exposure. **This row is information about the shape of the coast, never a suggestion to go.** Its first line is always "Esto no es una recomendación. Solo mira la forma de la costa frente al oleaje del {rumbo}; no sabemos cómo rompe allí." It has no index, rank, colour or hour, and the type has no field for them. Places of unknown exposure are left out; the whole row disappears by boat and while an official coastal warning applies.

It never shows a "least bad" spot, a green tone, or the index in large type. A tapped place still shows its index, below the warning and marked "no recomendado".

`nothingSuitable` (safe, but closed season, night by boat or low confidence), `flat` and `noSpots` have their own designs too. Any other list with everything excluded uses `excluded` to say why: "12 no recomendados por oleaje". A listed spot may still be `caution`, and its row says so.

### 5.12 Verdicts expire

`PointAnswer`, `Ranking` and `ScoreFrame` have `validUntil`: the next full hour, or the moment the first forecast group in use reaches its hard age (`validUntil()` in `state.ts`). An installed app that wakes after two days must not say "go".

- The shell calls `tick` each minute and at once when the page becomes visible.
- Any screen checks `isCurrent(result, now)` before showing something as allowed. If not, it shows it as old and asks again. `ScoreClient.watchGrid` sends new frames by itself.
- A shared link may ask for an hour that is over. The store keeps it in `linkTime`, shows the nearest hour offered, and `linkNotice` says so: "esa hora ya pasó". An hour that has ended is blocked with `past`.

---

## 6. Ranked spots

Made once by `tools/spots`. Nothing is typed by hand. Three files, because their licences differ:

| File | Schema | Content |
|---|---|---|
| `data/v1/spots.json` | `zSpotsConfig` | Names, positions, access notes |
| `data/v1/spots-seafloor.json` | `zSpotsSeafloor` | Depth, slope, relief, seabed. EMODnet, CC BY 4.0 |
| `data/v1/spots-coast.json` | `zSpotsCoast` | Shore distance and bearing, exposure, headland, zones. OpenStreetMap, ODbL |

`joinSpots` puts them together in memory only. A spot missing from either ground file is left out. The build recomputes both files from the tiles and fails if they differ from the committed ones. Structure strength comes from `structureStrength` in `@marea/scoring`; until B3 writes it, B2 uses the formulas of section 5.3.

**Names.** `tools/gazetteer` extends the committed north-coast sample to all Galicia from the same IGN service (CC BY 4.0).

**Shore spots**
1. Take beaches, capes, inlets, islands reachable by land and ports within 500 m of the coast.
2. For each, take sea cells within 300 m of land and 600 m of the name (beaches 1 km). Choose the one with the greatest structure strength averaged over species; ties to the nearest.
3. Drop closed zones and their margin, cells with exposure under 0.1, and points farther than 8 km from any town or village.
4. Keep one per kilometre: capes first, then beaches, ports, inlets.

**Boat spots**
1. Local maxima of reef, drop-off or channel strength of at least 0.6 between 0.3 and 22 km from land and 5 to 100 m deep.
2. Strongest first, 1.5 km apart, at most 12 in any 0.25 degree box.
3. Name from the feature and the nearest cape, island or port: "Relieve a 2,1 km al NO de Cabo Ortegal". The word is "relieve", not "bajo": the smoothed survey does not prove a reef.

**Count:** about 200 to 300 shore and 100 to 200 boat spots. Fewer good ones are better than filler. The build fails outside 150 to 600, or if two spots share a label; `near` tells equal names apart ("Praia de Esteiro, Xove").

**Access.** No access data was found, so every shore spot says "acceso no comprobado". Added automatically: ports, "consulta el plano oficial" with link; within 1 km of a reserve, "zona protegida cerca"; beaches, the 100 m rule from bathers; capes with exposure over 0.6, "roca expuesta". Never "se puede pescar aquí".

Outside Galicia there are no ranked spots. The app offers the tapped point and favourites, and says why.

---

## 7. Configuration

In `packages/config/data`, checked by schemas in `shared` on first use; a mistake stops the app with the exact path (`species.3.weights: must add up to 1`).

| File | Schema | Content now |
|---|---|---|
| `species.json` | `zSpeciesConfig` | Ten profiles with value, grade, source and note |
| `scoring.json` | `zScoringConfig` | Floor, limiter, confidence, windows, ranking |
| `safety.json` | `zSafetyConfig` | Our limits for shore, exposed shore and boat. `basis` must be `appPrecaution` |
| `regulations.json` | `zRegulationsConfig` | 23 rules with source, date checked and validity |
| `tide-ports.json` | `zTidePortsConfig` | 15 ports. Mean level is official for five, otherwise from the December 2026 tables |
| `zones.json` | `zZonesConfig` | 6 closed zones and A Zanqueira |

- **A rule past its end is not dropped.** `regulationStatus` gives `unconfirmed`; the app shows it with "sin confirmar para esta fecha" and the official link. An ended closure in its usual dates gives `maybeClosed`, which blocks recommendation. From 2027-01-01 this applies to pollack.
- Fourteen days before a rule ends, the sheet says so.
- Changing any score number raises `version` in `scoring.json` or `species.json`; catch snapshots store it.

---

## 8. Offline and storage

| Store | Content | Limit |
|---|---|---|
| Cache Storage `app-<build>` | HTML, scripts (also MapLibre's `.mjs` worker), styles, fonts, icons. Installed as a whole; older builds deleted on activation | about 2 MB |
| Cache Storage `ground-v1` | Seafloor and coast tiles, spots, gazetteer | 60 MB, oldest first |
| Cache Storage `basemap-v1` | OpenFreeMap tiles of areas saved by the user, plus style, fonts and sprite | 50 MB and 3,000 tiles **per area**, 3 areas |
| IndexedDB `marea`: `forecast`, `tides`, `warnings`, `satellite` | Last answer per key with `fetchedAt` | Pruned after 10 days |
| IndexedDB: `catches`, `photos`, `favourites`, `areas` | User data. Never pruned | Browser quota; `navigator.storage.persist()` after the first catch |
| localStorage | Settings, read before the first paint | under 2 KB |

**Service worker.** App files: cache first. Navigation: cached HTML. `/tiles` and `/data`: cache, then network. `/api`: **not touched**; `DataClient` keeps forecasts in IndexedDB with their age, so there is one owner of freshness. Basemap: network, with saved areas as fallback. A new version waits until the user accepts it, or until all windows close.

**Age.** `freshnessOf` gives `fresh`, `stale` or `expired` with the limits in `AGE_LIMITS`. The age is always visible: "hace 3 h", and offline "sin conexión · datos de hace 3 h". Expired data shows as history: no recommendations, safety `unknown`. Tide tables stay valid for months, so tides keep working.

**Saving an area** stores its basemap, its ground tiles at both levels, the forecast tiles of that moment and 60 days of tides. Basemap and ground stay until removed. The forecast ages like any other and is renewed only by using the app online; the list shows its age.

**Catch log.** "Sin captura" is an entry like any other (`outcome: 'blank'`), and only the time is required. Insights start at 10 entries (`MIN_ENTRIES_FOR_INSIGHTS`). An entry written later takes its conditions from `ScoreClient.snapshotAt`, up to 72 h back; if that hour is no longer saved, `conditions` is null and is never filled in afterwards.

**OpenFreeMap.** Only on a button press, for a chosen area; tiles counted first and refused over 3,000 or 50 MB; 4 parallel requests; the dated path read from the TileJSON at the start; **an answer of 0 bytes is a failure**. Ordinary browsing fills only the browser's own cache: automatic collection is against their terms.

**Failures.** `storageFull` keeps the form open and offers to export. If IndexedDB is blocked, the app works without saving and says so.

**Export and import.** One JSON file (`zCatchExport`), photos in base64. Checked whole before writing, written in one transaction. Photos are re-encoded on the device (1600 px, WebP or JPEG), which removes their position. Text is always rendered as text, never as HTML.

---

## 9. States are types

| Situation | Type | Example |
|---|---|---|
| Any loaded thing | `Loadable<T>` | idle, loading, empty, error, ready |
| Old data | `ready` with `freshness.level` | Old data stays on screen while refreshing (`refreshing`) or after a failure (`refreshError`) |
| Failure | `AppError` with a fixed code | `error.<code>.title` and `.body` |
| Nothing to show | `EmptyReason` | `empty.noSafeSpots.title` |
| Low confidence | `Confidence.causes` | "modelo a 17 km", "previsión a 6 días" |
| No index | `ScoreResult.kind = 'vetoed'` | `VetoReason` |
| Not recommended | `Recommendation.blocked` | `BlockReason`, danger first |
| Nothing safe | `HomeAnswer`, `WindowSearch` | section 5.11 |
| Warnings unknown | `WarningsReport.status = 'unavailable'`, with `lastKnown` | "avisos no disponibles" |

Lint requires every `switch` over these to be complete, so a new state breaks the build until each screen handles it. `LoadableView` draws the common ones the same way everywhere.

Priority when several apply on one screen: danger, then expired or unknown safety, then offline, then stale, then low confidence. One banner at a time; the others go in the sheet.

---

## 10. Anywhere in Europe

1. The tap must be inside `EUROPE_BOUNDS`; otherwise `outsideCoverage`.
2. Forecast tile: same route, budget of section 3.3.
3. Ground tile: the server builds it with `buildGroundTiles`: EMODnet WCS for the tile plus 0.25 degree of margin (needed for shore distance), Geology WFS, Overpass. Expected 2 to 5 s; the sheet shows weather and sea first and depth when ready. Saved for 180 days. Inside Galicia nothing is ever built on demand: a missing file means nothing to score there.
4. If Overpass fails: coast from the sign of the depth. If WCS fails: GEBCO, only where an offset is known. If the seabed fails: `unknown`.
5. Tides from the model, "aproximado, ±30 min o más", no coefficient, confidence x 0.85.
6. No regulations or zones: "no conocemos las normas de esta zona". Never "no restrictions".
7. AEMET warnings here cover Galicia only: elsewhere `unavailable`, reason `notCovered`.
8. Species profiles were written for Galicia, hence the 0.75.

The map draws the index outside Galicia only from zoom 9, so a view of Europe cannot start hundreds of requests.

---

## 11. Tests

| Level | What |
|---|---|
| Unit, `*.test.ts` beside the code | Pure functions. Runs in the America/New_York zone on purpose, so nothing can depend on a machine in Spain |
| Fixtures | Adapters read the committed answers in `fixtures/`, including every error file |
| Properties | `scorePlace` against the kernel; points add up; worse safety never improves a recommendation; hiding an input never turns "not allowed" into "allowed", nor raises confidence; land and closed zones are always 0; moving only the moon changes at most 5 points |
| Tides | Three ports against the tables within 5 min; both clock changes; months with three-tide days |
| Components | jsdom with fake `Services` |
| End to end | Playwright at 390 x 844, 768 x 1024 and 1440 x 900 against `mock` mode |
| Accessibility | axe on each screen, state and theme |

**Mock mode** (`MAREA_MODE=mock`): the same server and adapters, but `fetch` is replaced by a table from address to fixture, and `now` is fixed at 2026-12-27T10:00Z. No request leaves the machine; an address without a fixture fails the test. The header `x-marea-scenario` picks a case and is ignored in other modes: `normal`, `calm`, `storm`, `upstreamDown`, `html200`, `allNull`, `slow`, `warningsDown`, `orangeWarning`, `budget`, `staleDay`. `normal` is the real week: nothing by boat or from exposed shore, and one hour with caution elsewhere (section 5.11). `storm` scales it up so that no hour is left in any mode; `calm` scales waves and wind down so the recommending screens can be tested. All matter equally.

- **Each scenario has its own cache, circuit breakers and call ledger.** Playwright runs three projects in parallel against one server; with shared state, `upstreamDown` would leak into `normal`.
- **The header goes only to our own origin**, added by route in the tests and not as a header on every request, which would trigger cross-origin checks elsewhere.
- **The base map is local too.** `Meta.basemapTiles` points to `/basemap/tiles.json`, served by B1 from the committed samples in `fixtures/basemap`; a tile that is not there answers 204. The style, letters and symbols are our own files in `public/map` in every mode.

**Demo mode** (`MAREA_MODE=demo`): the same samples and frozen clock for people without a connection. Everything carries `origin: 'sample'`, a banner "DATOS DE EJEMPLO, 27 dic 2026" (B7) stays on every screen and in shared text, and catches saved there are marked. Demo has no failure scenarios; mock is refused in production.

The fixtures cover Xove, Foz, A Coruña and Vigo only. Mock mode serves the Xove series for every node of its tile, as sample data.

---

## 12. Budgets and risks

### 12.1 Performance, tied to Lighthouse mobile >= 85 and accessibility >= 95

| Item | Budget | Note |
|---|---|---|
| Scripts before the first answer | 130 KB gzipped | React and its DOM package already take 68 KB |
| Scripts loaded later, all together | 420 KB, plus 160 KB for MapLibre's worker | maplibre-gl 6.23 is 271 KB, its worker 144 KB (measured) |
| Styles | 20 KB | |
| Fonts | 2 files, 60 KB, `font-display: swap` | 45 KB now |
| Largest contentful paint | 2.5 s | The home answer, never the map |
| Total blocking time | 200 ms | Parsing and scoring in workers |
| Layout shift | under 0.05 | Sheet and scrubber have fixed places |
| Data for the first view | 500 KB | 1 forecast tile first, then 3 to 5 more |
| Scrubbing | 60 fps, our JavaScript under 4 ms per frame | Checked with 4x slowdown |
| Tap to sheet with saved data | 300 ms | |
| Offline start | 3 s | |

`npm run check:size` and `npm run check:lighthouse` check them after a build. The bare shell scores 100 and 100 today.

### 12.2 Risks

| Risk | Mitigation |
|---|---|
| MapLibre redraws the whole map on each scrub frame, and that alone may pass 16 ms on a phone | **Not proven yet.** The review measured under 1 ms of our JavaScript and 3.6 ms of MapLibre's with 38 layers, but without a graphics card. B4's first task is a gate (section 1.4). Plan for the 38-layer style. If it fails: pixel ratio 1.5 while dragging, labels hidden while dragging |
| The nearest wave cell is 8 to 17 km off the coast; local swell can be very different | Distance in confidence and on screen; safety never reduced; text asks the user to look at the sea |
| Weights and curves are judgement, not calibrated | "Índice de condiciones", grades visible, config files, data kept for later calibration |
| Users find the limits too strict in winter | A useful no-window screen; limits explained. They are not adjustable in the app |
| The model tide shift is fixed upstream one day | Checked daily against two ports |
| Open-Meteo blocks a shared address | Ledger, bucket, 72 h of saved data |
| MeteoGalicia tide zero is not exactly LAT | About 0.1 m; depth in whole metres, "aprox." |
| Regulations change on 1 January | `unconfirmed`, dated links, release check |
| OpenFreeMap is down | Style accepts another tile source; the app works on a plain coast drawn from our own coast tiles |
| The cache fills with places outside Galicia and pushes out our own copies | After the freeze (B1): a quota per kind, Galicia never evicted by other areas, a limit on the number of files, and daily ledgers for Overpass, EMODnet and Photon |
| Eight builders drift apart | Frozen types, compiled callers, stubs, import rules in lint, one owner per path |

### 12.3 Still uncertain

1. Is 5 x laptop time right for a mid-range phone? B4's gate and B3's kernel should measure it.
2. Are 300 m margins right for the Miñarzos strips that exist only in words?
