# Round 2: QA

**Score: 7/10.** No critical defects, 3 major, 13 minor.

Most of round 1 is really fixed, and the plate, list, map, dock and sheet agree when all the data arrives together. The score is held down by what happens when it does not: a late official warning never reaches the plate or the open sheet, so they show a normal index beside the warning. The same fault explains the proposal that changed by itself in round 1.

## How it was tested

- Commit `07ebe39`, in a separate copy, installed and started from the README steps with no keys. Later edits in the working tree were not looked at.
- Sample data for repeatable flows, and live data in four short passes on the evening of 27 December 2026.
- Headless Chromium with software drawing. "Phone" means an emulated size.
- For the clock changes, the sample data was moved to 27 March 2027 and 24 October 2026 in a second copy.

| Check | Result |
| --- | --- |
| Install, build, `npm start` without keys | Pass. Port changed with `PORT`; the default 8787 was not used |
| Type check | Pass |
| Unit tests | Pass, 673 of 673 |
| End-to-end | Pass, 102 of 102, run file by file, each on a fresh sample server. Not run as one command |
| Lint | **Did not finish**: out of memory with the default heap inside the 3 GB cap. Not retried with a larger one |
| `check:size` | **Fails**: "Scripts loaded later" 483.4 of 420 KB (already known). The others pass |
| Lighthouse | Not run |

## State of the round 1 defects

| Round 1 | Now | Evidence |
| --- | --- | --- |
| M1 night caution in the weekly list | Fixed | Same caution in list, sheet and plate |
| M2 a link replaces home | Fixed | Home stays in Xove after a Vigo link by boat |
| M3 a second area is refused | **Partly** | See M2 below |
| M4 sea of another place under your name | Fixed | Live: chart and "now" are those off O Portiño, 3.4 m, with the proposal 30 km away |
| Minor 1, 3 and 14 | Minor 1 and 3 fixed; 14 not repeated | Back and reload keep the hour; two tabs keep each other's settings |
| Minor 2, 10, 12, 15, 16 | Still open | See the minor list and M3 |
| Minor 4 | Partly | The reason for the caution is now right; species and mode are still not named |
| Minor 5, 6, 7, 8, 9, 11, 13 | Not all checked | Low confidence now reads "≈" in the dock too (6) |

## Critical

None found.

## Major

**M1. Data that arrives late never reaches the plate, the dock or the open sheet, not even an official warning.**
- Steps (sample data, calm week): delay `/api/v1/warnings` by 12 s and answer it with the `orangeWarning` case. Open `/`. For the sheet, delay it 9 s and open `/?p=43.7224,-7.4682&s=lubina&m=shore`.
- Expected: when the warning arrives, plate, dock and sheet change to "no recomendado", as they do after a reload.
- Actual: 95 s after opening, the plate still says "Mar dentro del límite: 0,4 m · avisos oficiales sin comprobar". On the same screen, the yellow line says "aviso oficial en vigor" and the map has danger marks. The dock paints today as usable. The sheet, 19 s after opening, shows the red warning above "Índice 72, condiciones buenas". After a reload: "Hoy no recomendamos pescar desde costa" and "No recomendado".
- With a 6 s delay the plate mixes both: "Peligro ahora en esta zona" with the normal headline.
- Consequence: a contradiction about safety on the main screen. By the code, it lasts until the next full hour. The page waits 3 s and the server may take 12 s, so it can happen with a slow warning service. By the code too, a warning issued while the app is open waits for the full hour.
- **This is also why the live proposal changed.** On an empty cache, the plate answered at 5 s: "Esta semana no recomendamos pescar desde costa". Three satellite tiles failed with 504 at 25 s and arrived between 30 and 46 s. The plate did not change in 60 s. A reload with the same forecast gave "Mejor el domingo 3, 9–11 h, en Praia de Lóngara". Tides and warnings had arrived before the first answer, so the satellite data is what differed.
- Tides do the same: with the tide service down for the first 12 s, the plate said "Quizá el jueves 31, de 9 a 10 h, en Punta de Roncadoira" for the 90 s watched. After a reload: "Mejor el jueves 31, de 6 a 10 h, en Punta de Morás".
- Fix: in `apps/web/src/score/client.ts`, `rank` sets `incomplete` only for forecast tiles with an error. Count every need that failed or is still loading, and return the same flag from `point`. Let `score/store.ts` announce each new version of a piece of data, and ask again in `home/load.ts`, `sheet/usePlace.ts` and the dock when a piece they used changes. Warnings should trigger it at once. Add a browser test with the late orange warning.

**M2. Looking at a coast outside Galicia leaves part of Galicia without a forecast.**
- Steps (live, little in the cache): open Muros, then Santander (43.47, -3.76), then A Guarda (41.90, -8.89).
- Expected: Galicia never waits for the rest, as the comment in `openMeteo.ts` promises.
- Actual: Santander gave "La respuesta tarda demasiado" after 30 s. A Guarda then gave "Demasiadas peticiones. Espera 1 min". The server log says `forecastGalicia … f_83_-18: rateLimited: long queue outside Galicia`. Two minutes later the same tile took 0.4 s.
- Consequence: the queue is shared, so one visitor looking at Cantabria can take the forecast of the southern edge of Galicia from everybody for about a minute, when it is not in the cache. The message blames the user.
- Fix: in `ForecastService.#load` (`apps/server/src/services/forecast.ts`), the nodes beyond the border are forgiven only for `budgetExhausted`. Forgive `rateLimited` too, do not wait for that part, and ask for it again soon. Test it with the real limits: sample mode has none, so no current browser test can see it.

**M3. The usual Spanish names of well-known places do not find them.**
- Steps: search "Finisterre", "Sangenjo", "Islas Cíes", "Playa de las Catedrales", "San Ciprián", "Riveira".
- Expected: Fisterra, Sanxenxo, Cíes, Praia das Catedrais, San Cibrao and Ribeira first.
- Actual: no local result for any of them; nor for "Vivero", "La Guardia" or "Puerto del Barquero". Live, the online results came first with a place in O Grove, a street in Madrid, a street in Ponferrada, another in Madrid, a village in Zamora and a hamlet in Betanzos. Only "Sangenjo" had the right town in second place.
- Consequence: search is a must-have, Spanish is the default language, and offline these names give "Nada con ese nombre".
- Fix: add the Spanish names as `alt` in the gazetteer (`tools/spots`), or a short table of equivalents in `apps/web/src/map/search/match.ts`. Do not require words that only say the kind of place, such as "Islas" or "Playa". Put results on the Galician coast before streets and inland places in `onlineHits`.

## Minor

1. **The sheet promises to retry and does not.** With the provider down it says "Volveremos a intentarlo solos". 95 s after the service came back it still showed the error, while the map already had marks. The button works. Same after restarting the server. (`sheet/usePlace.ts`; `home/load.ts` does retry)
2. After pressing "Reintentar", the sheet shows index 69 under the line "No hay previsión en este momento". Still there 12 s later; by the code, until the next full hour. (`offline/useConnection.ts`)
3. When the server or the provider fails, the sheet says "No hay datos de marea para esta zona", which is untrue. (`sheet/PlaceSheet.tsx`, `useTideAlone` drops the error)
4. With the location permission refused, the legend, the zoom buttons and the map credit are drawn over the notice and hide its button. 390x844. (`styles/shell.css`, `map/map.css`)
5. The short plate, used on a phone held sideways and above an open sheet, drops "con precaución" and the confidence: "6–10 h, Mejor el jue 31, Punta de Morás". The hidden heading keeps them. (`styles/shell.css:294`; leave the caution icon)
6. The same window has two figures: 87 in the list and the plate, 85 in "Mejores momentos" of the sheet and in the alert. One is the peak and the other the mean, and nothing says so. The alert threshold uses the mean. (`packages/scoring/src/windows.ts:143`, `offline/alerts.ts`)
7. The alert does not say for which species or mode it is. Changing to boat replaced it with another for the same place. (`offline/AlertsHost.tsx`)
8. Back does not close the search or the catch form: it leaves the screen beneath, or the app when nothing is behind. (`app/router.ts`, `ui/dialog.tsx`)
9. On the night of the October change the dock shows "02:00" twice, with nothing to tell them apart, and "1–4 h" lasts four hours. (`i18n/format.ts`)
10. Inland points are still titled "Punto en el mar", and with the location in Madrid the dock gives tides.
11. At 320 px the map credit covers the "Mapa sencillo" note. With a sheet open at 390 px, the label of the proposed spot is drawn over that note.
12. Live, a satellite or tide source that fails leaves red errors in the console (504 and 429), against "no console errors" of section 9.
13. `npm run lint`, as the README gives it, runs out of memory in a 3 GB limit.

## Verified as good

Run, unless it says otherwise:

- **Consistency.** 64 combinations of place and hour, in calm, rough and orange-warning weeks, shore and boat: level of safety and index were the same in sheet, dock and map mark in all 64. In the rough and warning weeks most hours are dangerous, so those check the refusal more than the index.
- **Lists.** The rows opened from "now" and "week" gave the index, hour and caution of their sheet.
- **Tides.** Server answers for Ría de Foz, Muros and A Guarda, 29 and 30 December, against the MeteoGalicia service: 24 of 24 turns identical in time and height. The sheet of Foz showed the four of the 29th correctly.
- **Live data without keys.** First answer in 5 s on an empty cache. Shore and boat refused for the rough sea, with the figure and our limit.
- **Clock changes.** March skips from 01:00 to 03:00 and October repeats 02:00. Links, days, windows and tides stay right, also with the device in New York.
- **Filters.** Eight species or "any" across shore and boat, spinning, and 5 km: the lists respect them.
- **Links.** Old, future, malformed, unknown species, inland and distant ones open safely.
- **Failures.** Provider down, broken answers, empty values, slow network, daily limit, server stopped: nothing is recommended, and the cause is said.
- **Offline, expired data, saved areas, catch log with photo, export, erase and import, photo metadata, languages and accessibility rules:** by the project's own browser tests, which passed. Not repeated by hand.
- **Layouts.** Seven screens at 390x844 and 320x568 in Spanish light and English night, at 390x844 and 844x390 in Galician dark, and at 768x1024 and 1440x900 in English light. No text outside the screen was detected and no untranslated text was seen. I looked at a sample of the images, not all.

## Not tested

Real phones and their Back gesture; Firefox and Safari; installing over HTTPS; Lighthouse; frame rate; aerial photo; an official warning really in force; a page left open through a full hour; Santander with a full answer; several visitors at once; storage cleared by the browser; lint with a larger heap.

Read in the code and not run: how long M1 lasts beyond the 95 s watched, and the effect of a warning issued with the app already open.
