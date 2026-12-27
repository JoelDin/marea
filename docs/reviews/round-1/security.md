# Review round 1: security and code quality

Date: 2026-12-27. Commit reviewed: `6322564`, in a clean clone. Pull requests 14 and 15, merged later, and uncommitted work are not covered.

## Score: 7 / 10

No way was found to run foreign code, read files outside the served folder, make the server call another host, or get a catch or photo off the device. Points are lost because one visitor can use up everyone's data for the day, because one wrong date makes a whole backup unusable, and because the safety gate exists twice with part of the copy untested.

**0 critical, 4 major, 12 minor.**

How it was tested: reading; a local server in live mode with `fetch` replaced, so no outside service was called; a local server in mock mode with headless Chromium; five deliberate faults put into the gate. "From code" marks what was read but not reproduced.

## Critical

None found.

## Major

### M1. One visitor can use up a daily allowance for everybody

`apps/server/src/upstream/http.ts:10-24` (`perDay`), `upstream/openMeteo.ts:29-35`, `http/rateLimit.ts:5-12`.

The daily ceilings belong to the whole server. The limit per address counts 1 per request, whatever it costs upstream. Galicia has a reserved share only in the forecast. Measured, staying within the 20 upstream requests a minute allowed to one address:

| Requests | Spent | Effect on other visitors until 00:00 UTC |
|---|---|---|
| 150 satellite tiles across Europe, 8 min | all 300 CoastWatch calls and all 150 of PFEG | uncached Galicia satellite tile `f_87_-15`: 503 `upstreamDown` |
| 14 forecast tiles outside Galicia | the whole share for the rest of Europe | every new European tile: 503 `budgetExhausted`. Galicia still 200 |
| 215 tide months, 11 min | all 400 MeteoGalicia calls | uncached port table for 2027-02: 503. Near dates fall back to the approximate model |

No attacker is needed. `apps/web/src/score/needs.ts:18` allows 48 forecast tiles for one view. A 390x844 phone over the Bay of Biscay asks for 16 at zoom 8 and 48 at zoom 6.6, each with a satellite tile. Tiles already cached keep working.

In the tide run, 172 of the 215 answers were 502 for months not yet published, and each cost a call.

**Fix:** reserve a share for Galicia in every source; give each address a daily allowance in weighted calls; lower the number of tiles per view outside Galicia; accept only tide months that can exist, and remember "not published" for a day.

### M2. Requests from far away make Galicia wait until it times out

`apps/server/src/upstream/openMeteo.ts:98-108` (`turn()`).

The queue of 300 weighted calls a minute is first come, first served.

**Reproduction:** one address asks for 12 European forecast tiles; another then asks for the uncached tile `f_87_-15`.
**Actual:** the Galicia request ends in 504 after 25.0 s, and so do all 12 others.
**Expected:** Galicia, the main area, goes first. Only tiles that are not cached, or are too old to serve, are affected.
**Fix:** a separate queue or priority for Galicia, a limit on queued tiles per address, and an immediate 503 with `retryAfter` when the wait cannot fit in the deadline.

### M3. One catch with a mistyped year makes the whole backup impossible to restore

`apps/web/src/log/formState.ts:123-125` and `apps/web/src/offline/transfer.ts:35-38`.

The form rejects future dates but has no lower limit. The import rejects the complete file if any date is before 1950.

**Reproduction:** save a catch dated `1926-12-27T10:00` next to a normal one, export, import. Run with the app's own `check`, `toEntry`, `exportFiles` and `readImportFile`.
**Actual:** the form gives no error, the entry is valid for storage, and the export raises no error. The import answers `importInvalid`, so none of the catches in that file can be restored.
**Expected:** anything the app saves, it can restore. The backup is the only copy outside the device.
**Fix:** use one shared date range in the form, the stored schema and the import. For existing data, import the good entries and list the rejected ones.

### M4. The safety gate is written twice, and three rules of the copy have no test that notices their loss

`packages/scoring/src/kernel.ts:188-189, 238-250`; `packages/safety/src/recommend.ts:24`.

The comment in `recommend.ts` says "The single gate. A new reason to block goes here and nowhere else". `kernel.ts` repeats the block rules by hand for the map and for the first filter of the ranking. The ranking and the time windows are confirmed afterwards with `recommend()`; the `notRecommended` flag of the map is not.

Each fault was added alone, then the `packages/scoring` and `packages/safety` tests were run:

| Fault | Tests |
|---|---|
| Kernel no longer blocks an expired forecast | **pass** |
| Kernel no longer blocks past hours | **pass** |
| Kernel no longer blocks hours beyond the horizon | **pass** |
| Kernel asks for no extra confidence in "caution" | fail, as they should |
| `recommend()` gets a rule that the kernel lacks | fail, as they should |

No disagreement was found in the present code. The risk is that a later change makes the map show as acceptable a place that the sheet blocks. The web and end-to-end tests were not run against these faults.

**Fix:** generate both from one ordered table of rules, or extend `kernel.test.ts` with expired data, past hours and hours beyond the horizon, comparing `reason` too. Correct the comment.

## Minor

1. **Map tiles reveal the approximate position, and the privacy text does not say so** (from code). `README.md:73`, `apps/web/src/map/controls/locate.ts:14`. Centring the map on the user requests nearby tiles from OpenFreeMap and, with the aerial photo, from www.ign.es. They receive the IP address and the area. No exact coordinate is sent. Fix: say it in the README and in About.
2. **Search text in the server log.** `apps/server/src/cache/revalidate.ts:100`. With the geocoder down, the log holds `geocode/casa de maruxa, xove|43.5|-7.5: upstreamDown`: what was typed and the square degree. Fix: log only the kind for `geocode`.
3. **The CSP allows a host that is not used.** `apps/server/src/http/respond.ts:8`. `tiles.emodnet-bathymetry.eu` appears nowhere else in the source. `camera=(self)` is also allowed, with no `getUserMedia` or `capture` in the web code. Fix: remove both and add `form-action 'self'`.
4. **The 204 answer has no security headers.** `apps/server/src/http/app.ts:183-189`. Reproduce with `GET /tiles/v1/coast/0_188_690.bin`. Low impact, as it has no body. Fix: use the common header function.
5. **XML reading takes quadratic time.** `apps/server/src/upstream/warningSources.ts:34-35`. Unclosed `<area>` tags: 50 KB 42 ms, 100 KB 168 ms, 200 KB 677 ms, 400 KB 2.7 s. The limit is 5 MB, which would stop the server for minutes. It needs a broken or hostile AEMET answer. Fix: search with `indexOf`, or limit each document to about 200 KB.
6. **Large imports use too much memory.** `apps/web/src/offline/transfer.ts:86-94`, `packages/shared/src/catchlog.ts:37`. In Node, a 40 MB file peaks at 472 MB and a 189 MB file, inside the limit, at 1.2 GB and 4.6 s. In the app this runs on the main thread. Fix: a limit near 50 MB, and a worker.
7. **Image dimensions are not checked.** `apps/web/src/offline/photoBytes.ts:85-109`. A 109 KB PNG declaring 30000x30000 pixels passes `stripMetadata`. The Chromium page did not crash in a short test, but it was not confirmed that the picture was decoded. Fix: reject more than about 50 megapixels.
8. **A clock corrected backwards keeps old data "fresh"** (from code). `apps/server/src/cache/revalidate.ts:51-52`. A copy dated in the future has a negative age and is served as a hit until the clock catches up. Fix: treat a negative age beyond a few minutes as expired.
9. **Small listener leak** (from code). `apps/web/src/data/aged.ts`: `load()` never removes its `abort` listener. Fix: `{ once: true }` and remove it at the end.
10. **Source maps are public.** `apps/web/vite.config.ts`, `sourcemap: true`; the server answers 200 for them. No secret is in them. Decide it on purpose, or use `hidden`.
11. **Dead code.** `packages/shared/src/notImplemented.ts`; the exports `peakOf`, `readWind`, `NO_DEPTH_VETO` and several unused types in `contracts.ts` and `app/layers.ts`. `METEOSIX_API_KEY` is read and does nothing.
12. **Few end-to-end tests in this commit.** Two tests, in `e2e/shell.spec.ts`. Catch log, import, offline use and failures are not covered there. More are being written and were not reviewed.

## What is right

- **Outside calls:** fixed list of hosts, redirects refused, limits of time and size, archive limits, DOCTYPE refused.
- **Input:** strict identifiers and query names. Encoded and plain path traversal, `%00`, `/.env` and `//host/` all gave 400 or 404 with only a code. Upstream messages are never forwarded.
- **Exposure:** listens on 127.0.0.1 by default; trusted proxies are explicit; IPv6 is grouped by /64.
- **Cache:** checksums, atomic writes and a quota per kind.
- **Foreign text:** a backup with `<img onerror>` and `<script>` in species, place and notes was imported and opened in Chromium. It stayed text and nothing ran. There is no `innerHTML` or `eval`.
- **Privacy:** with that catch, at an exact position, stored and opened, none of the 208 requests recorded carried its coordinates or notes. Photo metadata is cut out on import.
- **Warnings:** a failure is never shown as "no warnings".
- **Service worker** (from code, except registration): the new version is stored completely or not at all, and is used only when the user accepts. IndexedDB migrations are transactional, and an import is all or nothing.
- **Dependencies:** `npm audit` reports 0 vulnerabilities. Production licences are permissive; `suncalc` declares none in its metadata but includes a licence file.
- **Commands:** in the clean clone, clean install, type check, lint, 641 unit tests and production build all pass. No CSP error appeared in the browser console.

## Not checked

- The README start in live mode against the real services. The build and the server were run separately, in mock mode.
- The end-to-end suite, `check:size` and Lighthouse.
- A service worker update between two real versions, and a migration from an old database in a browser.
- Tile requests after pressing "my position": in the browser test the map stayed at a far zoom with outside hosts blocked, so minor 1 rests on the code.
- Safari, Firefox, a real phone, and a real reverse proxy.
