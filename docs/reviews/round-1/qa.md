# Round 1: QA

**Score: 7/10.** No critical defects, 4 major, 16 minor.

Nearly everything in the specification exists and works, and it is honest when a source fails. The score is held down by four faults in what people rely on most: the caution shown in lists, whose sea is being described, where "home" is, and moving to a second area.

## How it was tested

- A copy of the working tree of 27 December 2026, installed and built from the README steps, with no keys. The place files under `data/v1` changed in the main tree afterwards; the code did not.
- Mostly sample data (frozen clock, scenarios for failures). Live data in a few short passes on the same evening.
- Headless Chromium with software drawing, nine sizes from 320x568 to 1440x900. "Phone" below means an emulated size.

| Check | Result |
| --- | --- |
| Install, build, start without keys | Pass. The two halves of `npm start` were run separately, not the command itself |
| Type check | Pass |
| Unit tests | Pass, 667 of 667 |
| Lint | Pass with a 2.2 GB heap. Runs out of memory with the 1.66 GB heap Node picks inside the 3 GB cap |
| End-to-end | 90 of 100 in the full run. The 10 failures were console 503s caused by my earlier tests using up the shared sample server's allowance; re-run on a fresh server, those files passed (21 of 21). **There was no single clean run of 100** |
| `check:size` | **Fails**: "Scripts loaded later" 486.5 of 420 KB (already known). The others pass |
| Lighthouse | Not run |

## Must-have matrix

| Must-have | Result | Evidence |
| --- | --- | --- |
| Answer on opening | Works, see M2, M4 | Live, empty cache: 4.9 s |
| Land or boat | Works | Selector changes address, answer, sheet, map and marks, also with a detail open |
| Harbours and place types | Works | Marks from land; harbours by boat too |
| Score, confidence, reasons | Works, see minor 6 | Sheet and map mark agree at 5 hours in both modes; 12 factors listed |
| Tide | Works | Live against the MeteoGalicia table for 29 December: Vilagarcía, Ría de Corme and A Coruña, 12 of 12 tides identical in time and height |
| Depth, temperature, current, waves, wind, sun, moon | Works, see minor 8 | All in the sheet |
| Best windows, now and week lists | **Partly**, see M1 | Both lists and comparison work |
| Safety limits | **Partly**, see M1, M4 | Live rough week: shore and boat both refused, with reasons |
| Closed seasons and rules | Works | Year change tested: the 2027 pollack rule shows as unconfirmed and blocks |
| Map layers | Works | All 9 switch, draw and persist |
| Time scrubber | Works | Keyboard and drag, 0 to 167 h |
| Search, geolocation | Works | "San Ciprián" and "Playa de las Catedrales" still give no local result |
| Favourites and alerts | Works, see minor 4 | Alert fired on a change of index; the favourites list shows no index |
| Catch log | Works | Validation, bad photo, damaged or repeated imports, full or denied storage: nothing lost |
| Offline and updates | Works, see M2 | Age of data shown, recovers; an update keeps an open form |
| Links | Works, see M2, minor 7 | Old, future, malformed and out-of-area links open safely |
| Source failures | Works, see minor 8 | Seven sources failed one by one, each stated |
| Three languages | Works, see minor 13 | About 720 texts per language, none untranslated |
| Outside Galicia | **Partly**, see minor 10, 14 | Santander works live. Madrid was still loading after 25 s |

## Critical

None found.

## Major

**M1. The weekly list drops the night caution.**
- Steps: calm sample data, sea bass, from land, open `/zonas/semana`.
- Expected: a window that includes dark hours carries the caution its sheet gives.
- Actual: Punta da Estaca de Bares, Thursday 31, 6–10 h, index 88, has no caution. Punta de Morás, O Cabo de Bares and Punta da Insua are the same. Other places at the same hours do show "Con precaución: de noche no verás venir la ola", and the sheet of Estaca marks 6–10 h "Precaución".
- Suspected: `apps/web/src/home/Row.tsx` reads the safety of the peak hour (09:00, daylight) instead of the window's.

**M2. Opening a link or a far place replaces your home for good.**
- Steps: with Xove as saved place, open `/?p=42.2484,-8.7859&s=pulpo&m=boat`, then `/`.
- Expected: home stays in Xove, as species and mode do.
- Actual: home recommends in Vigo. After a Cádiz link it says "Ninguna zona a menos de 30 km". Offline it says no forecast is saved, although Xove's is.
- Suspected: `map/engine/engine.ts` writes `lastPoint` on every map move; `app/persist.ts` says a link must not replace the user's choices.

**M3. On a cold server, a second area within a minute is refused.**
- Steps: live, empty cache, one visitor: open home, then about 18 s later a link to Arousa.
- Expected: it loads, or waits and says so.
- Actual: 429 on four forecast tiles and the tide port, "Demasiadas peticiones. Espera 38 s". The next two areas were refused too, with "No hay datos de marea para esta zona", which is untrue. After waiting they load. Through the in-app search, with a partly warm cache, nothing was refused but loading took over 9 s.
- Suspected: `apps/server/src/http/rateLimit.ts` (`upstream: 20` per minute).

**M4. Home describes the sea of another place under your place's name.**
- Steps: live, rough week, home at the default point, with the best window at Praia de Lóngara, 30 km away.
- Expected: "now" and the chart titled "Olas frente a O Portiño" describe the sea off O Portiño.
- Actual: they show the sea at Lóngara: 2.9 m now and 5.7 m at worst. When no place was proposed, 24 minutes earlier and from the same downloaded forecast, the chart with the same title gave 6.5 m. In the forecast files, the cells beside Lóngara give 2.92 and 5.70 m; those off the default point, 3.3 to 3.7 m now and 6.0 to 7.1 m at worst. The danger is understated by about 0.8 m.
- Suspected: `seaPoint` in `home/load.ts` takes the proposed spot; `SeaChart` in `home/Sea.tsx` takes its title from `useReferenceName`.

## Minor

1. Back to a screen with a chosen hour drops `t` from the address, so a reload jumps to now. Back to a place opened "now" keeps the later hour. (`app/router.ts`)
2. Back with the catch form open changes the screen beneath it and leaves the form open. No data is lost.
3. Two tabs overwrite each other's settings: a species change in one undid the theme and mode set in the other. (`app/persist.ts`)
4. An alert says the sea is near the limit when the only reason is the night (waves 0.8 m, limit 2.0 m). It also follows the current mode and species without naming them. (`offline/AlertsHost.tsx`, `offline/messages.ts`)
5. About says missing data "se quita del cálculo"; the sheet says it "cuenta como desfavorable", which matches `DECISIONS.md`. (`app/messages-later.ts`, `app.about.method.missing`)
6. At low confidence the dock and screen reader give an exact value where the sheet rounds: 83 against ≈85, 77 against ≈75. (`map/dock/words.ts`)
7. The notice for a link with another date omits month and year: a 1 January 2020 link "pedía el miércoles 1".
8. If the depth tiles fail, the sheet says "Profundidad desconocida" with no retry, and had not recovered 52 s after the service returned.
9. "La señal parece floja" blames the connection while the server is queueing (live, three times). (`ui/status.tsx`)
10. Inland points are titled "Punto en el mar". For Madrid, sample data also gives tide, waves and sea temperature.
11. At 390x844 the "Zona guardada" message covers the land or boat selector, and an alert covers "Más opciones" until dismissed.
12. At 320 px the attribution overprints the "Mapa sencillo" note, and the compact answer cuts names.
13. Galician: "casi dos meses" should be "case dous meses". (`offline/messages.ts:77`)
14. One desktop visitor zooming out along the coast (8 stops, 46 s) used the whole daily allowance outside Galicia: 50 tiles refused with 503, for everyone, until midnight UTC. (`upstream/openMeteo.ts`)
15. Lint needs more than about 1.7 GB of heap.
16. Two local names that people would type give no result (see the matrix). Reported earlier, still open.

## Verified and suspected

The behaviour of every defect above was seen running. File names are from reading the code; no fix was tried. The cause of M4 was also checked against the forecast values.

Suspected or unexplained:
- **The live answer changed with the same forecast.** At 22:19, on an empty cache, home said "Esta semana no recomendamos"; at 22:43 it proposed Sunday 3, 9–11 h. Data arriving after the first answer is one possible cause; not investigated.
- With the background map unreachable, the wave layer drew no arrows in sample mode, though it does live. My tests block outside addresses, fonts included, so this may not happen to users; worth checking offline.
- In sample mode, if `/api/v1/meta` fails, the sample-data banner disappears.
- Whether "Demasiadas peticiones" retries by itself.

## Not tested

Real phones and their back gestures; Firefox and Safari; installing over HTTPS; Lighthouse; frame rate; clock change in the browser (only its unit tests and the form); aerial photo; official warnings in force; an alert at a real change of hour; browser eviction of storage; several visitors at once. Photo metadata removal and saved areas rely on the end-to-end tests.
