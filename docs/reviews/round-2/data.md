# Review round 2: data

Date: 2026-12-28, 00:44 to 01:10 UTC. Reviewed: commit 4786639, real server in live mode with no keys and an empty cache. Scope: every value shown against its source, ground data, rules, credits.

## Score: 7 / 10

The app carries values without error: 34,560 of 34,560 served values equal the raw answer, and tides are identical to the official table at eight more ports. All seven major defects of round 1 were addressed. But on 27 December the provider of the sea model corrected two faults that the app compensates for or relies on, and the app does not follow. Approximate tides are now about half an hour late, and the cell shown is often not the nearest.

**0 critical, 2 major, 6 minor.**

## Major

### M1. Approximate tides are about 30 minutes late, because a correct measurement is thrown away

Open-Meteo labelled its hourly sea levels half an hour early. The app measures that shift every day at A Coruña and Vigo and adds it. The provider merged a fix on 27 December ([#2516](https://github.com/open-meteo/open-meteo/pull/2516)), and its answers already have it.

**Input:** the live server's own measurement on 28 December: -1.35 and -2.14 minutes, so no correction is needed.
**Actual:** `chooseShift` accepts only 0 to 60. It rejects both and uses the default of +29. The series served for node 493_-105 says `"shiftMinutes":29,"shiftSource":"default"`. Even +0.4 and -0.3 give +29.
**Expected:** about -2, or 0.

Turns of the next nine days with the shift the app uses, against the MeteoGalicia tables:

| Port | Median, min late | Range |
|---|---|---|
| A Coruña | 32 | 28 to 38 |
| Vigo | 32 | 28 to 39 |
| Ría de Foz | 36 | 29 to 47 |
| A Guarda | 31 | 26 to 42 |
| Ferrol, outer port | 32 | 27 to 38 |
| Ría de Camariñas | 33 | 26 to 39 |

With no shift the median error is 2 to 7 minutes.

**Consequence:** every tide outside Galicia (seen on screen off Porto) and the Galician fallback when MeteoGalicia fails. The tide phase in the index is wrong too. The normal Galician tables are not affected. The app does warn that tides outside Galicia may fail by 30 minutes, but this error is systematic and the server has the figure that removes it.
**Fix:** in `packages/tides/src/model.ts`, accept a band around zero, for example -15 to 60, and make the default 0. Discard the saved `tide-shift` once. Add a test with the two values above, and correct `docs/research/marine-apis.md`, `docs/ARCHITECTURE.md` and `docs/DATA_SOURCES.md`.

### M2. The sea model's grid moved half a cell, and the app still asks between cells

The app's nodes are centred on (n + 0.5) / 12 degrees, as the provider reported on 27 December. That was a fault of the provider ([#2494](https://github.com/open-meteo/open-meteo/issues/2494)). Since the fix ([#2495](https://github.com/open-meteo/open-meteo/pull/2495)) cells are on n / 12. Each node now lies between four cells and gets any one of them.

- In the 12 forecast tiles read, all 286 nodes with waves take them from a cell over 5 km away. Together they use only 108 different cells. In `data/v1/nodes.json` the 307 recorded cells are all on the old grid.
- The four offsets of half a cell all occur, so neighbouring nodes are not displaced the same way. The map and the index still place each value at the node centre.
- In a sample of 112 of the 559 spots, the wave cell shown is farther than the provider's own cell for the point at 20, and the current cell at 30. Waves differ by over 0.3 m at some hour of the week at 18.

| Spot | Cell shown | Provider's cell | Largest wave difference |
|---|---|---|---|
| Punta do Corvo Correiro, Ribeira | 5.9 km | 5.3 km | 1.80 m |
| Covasa, Ribeira | 8.7 km | 3.0 km | 0.96 m |
| Con de Lapegar, boat | 6.4 km | 1.4 km | 0.96 m |
| Praia da Mouta, Cambados | 8.7 km | 1.5 km | 0.68 m |

At 43.165, -9.225 the sheet takes current and temperature from 8.8 km; the provider has a cell at 2.0 km.

**Consequence:** the sheet says "Valores del punto del modelo más cercano", which is often false. This is M2 of round 1 again, by a new cause. Safety held in the sample: it takes the worst surrounding node, and in 18,816 spot-hours the provider's own cell never exceeded a danger limit that the app's worst node was under.
**Fix:** centre the nodes on n / 12 in `packages/shared/src/geo.ts` (`nodeAt`, `nodeCentre`, `surroundingNodes`, tile bounds) and in `tools/ground/nodes.ts` (`tidy`), then rebuild `nodes.json` and change the cache key. Log a warning when most cells come back over 5 km from their node, so that the next change is noticed.

## Minor

- **m1. Weather can still come from a farther cell.** At A Guarda (41.90, -8.905) it comes from 4.7 km away, and the provider has a cell at 1.7 km. Over the 12 days, wind differs by up to 3.8 m/s and air by up to 3.7 °C. `packages/shared/src/geo.ts` uses the sea grid for weather too.
- **m2. "Las olas bajan en las próximas 48 horas" on a sheet where they double.** The sheet off Burela for 30 December 19:00 says it. The sentence counts from now (true: 3.1 to 2.3 m), but the sheet is titled with the chosen hour, and in the 12 hours after it waves go from 3.0 to 5.6 m. Count from the hour shown, or name the days. `apps/web/src/sheet/Parts.tsx:135`.
- **m3. Two figures for the moon on one sheet.** A Guarda, 31 December 07:00: "luna al 45 %" in the factors, "iluminada al 43 %" below. The first is for the hour; the second matches midday.
- **m4. AEMET's issue time is still not kept** (round 1 m6). A feed up to 48 h old is accepted and dated with the download time. `apps/server/src/upstream/warningSources.ts`.
- **m5. Requests that cannot succeed.** Off Porto the page asks for the tide of node 501_-111 and gets a 404, which the browser writes to the console. Several tiles outside Galicia also got 429 while the queue was long, and the first sheet had no tide. This audit's own requests contributed to the queue.
- **m6. Weather models are not credited** (round 1 m3). "Acerca de" names Open-Meteo and Copernicus, but not the services behind the weather values. `apps/web/src/app/About.tsx`.

## State of the round 1 defects

| Round 1 | State |
|---|---|
| M1 air temperature at hill height | Fixed: `elevation=0` is sent and the answers report 0 |
| M2 nearest model point | The rule was fixed, but the result is wrong again. See M2 above |
| M3 age of the forecast | Fixed: "descargada hace", with a note that the run may be a day older |
| M4 tide datum and reason | Fixed where seen: off Porto the sheet says mean sea level and "Profundidad con marea cero". A MeteoGalicia failure was not repeated |
| M5 warning place and time | Fixed, seen with a real warning: area, start and end are given |
| M6 chlorophyll date | Fixed: date and source are in the list |
| M7 Cedeira | Fixed: 43.6378, -8.0826 is inside a zone closed to rod and boat |
| m1, m2, m4, m5, m7 | Fixed |
| m3, m6 | Remain. See m6 and m4 above |
| m8 currents 30 minutes early | Closed by the provider's fix |

## Verified by running

- **Forecast:** all 20 variables, 288 hours, 6 points (Burela, Cabo Vilán, Ría de Vigo, A Guarda, Ría de Arousa, Porto) against raw answers for the same nodes. No difference beyond rounding, no null turned into a number.
- **Tides:** Vilagarcía, Corcubión, Camariñas, Corme, Ribeira, Muros, Pontevedra and Marín, 27 December to 8 January. 50 of 50 turns identical at each, converted from Madrid time separately.
- **Warnings:** AEMET's two yellow coastal warnings for 30 December (A Mariña and north-west A Coruña) match the CAP files in level, area, start and end.
- **Satellite:** no chlorophyll at the first eight Xove nodes. The weekly NOAA file is empty there (cloud), so the null is right.
- **Depth:** ten spots against EMODnet, all equal after rounding.
- **Spots:** 559 with unique ids, the same in the three files. Every name matches the gazetteer within 1 km, every shore spot is within 300 m of land, all are in the sea and outside closed zones, and each has its nearest tide port.
- **Closed ports:** the 18 marked "NON PERMITIDO" in the official list are the 17 in the file plus A Pasaxe, as documented. No proposed spot is named after A Pasaxe.
- **Rules, read in the official texts:** the eight Galician sizes sampled (gilthead bream, sea breams, wrasse, mackerel, horse mackerel, conger, pollack, squid) and octopus 1 kg; sea bass 42 cm; pollack 42 cm, two a day, closed 1 January to 30 April; 5 kg a day, 16 kg per boat, two octopus; declaration within 24 h.
- **Species:** the ten WoRMS identifiers give the ten scientific names. Values from judgement are graded as such.
- **Demo mode:** the page shows "Datos de ejemplo, 27 dic 2026. No valen para hoy."
- **Unit tests** of tides, config, shared and server: 188 of 188 pass. One of them fixes the +29 default.

## Not tested

- A failure of MeteoGalicia on screen. The delays in M1 come from the app's own functions with live sea levels.
- MeteoAlarm as the source of warnings, and orange or red warnings.
- Danger limits against the provider's cell at all 559 spots: only 112 were sampled.
- The clock changes. March 2027 was checked in round 1; the code was only read this time.
- The tide coefficient against an official one, and accuracy against buoys or tide gauges.
- Species ranges against the cited papers, exact edges of closed zones, and positions of harbours against official plans.
- Whether MeteoGalicia's reuse terms cover the tide service: still unverified in `docs/DATA_SOURCES.md`.
- Galician and English texts, and whether the 2027 EU fishing rules are already published.
