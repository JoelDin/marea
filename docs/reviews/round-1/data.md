# Data audit, round 1

Checked on 2026-12-27, 15:50 to 17:20 UTC, on commit `c4cfac9`, with the real server in live mode, a clean install and an empty cache. Displayed values were read from the text of the detail sheet in Chromium and compared with answers requested separately from each provider.

**Score: 6/10.** The numbers travel correctly from the providers to the screen, and tides and depths are exact. Points are lost for what the app says *about* the numbers: age, height reference, which cell, which place a warning is for. No critical defect, 7 major, 8 minor.

## 1. Sea and weather: 12 points x 6 hours

Hours (UTC): 27 Dec 18, 28 Dec 03, 29 Dec 12, 30 Dec 20, 31 Dec 09, 2 Jan 15. Fifteen values each. Raw data was requested at the centre of the 1/12 degree node the app uses.

**Result: all 72 sheets match the raw answer of their node**, within the rounding on screen. Units (m/s to km/h), "from" for waves and wind, "towards" for currents, UTC to Madrid time, and cell distances are right. The point in Ría de Muros lies exactly between two nodes; the app uses the southern one (42.708, -9.042) and matches it.

Displayed / raw at 31 Dec 09:00 UTC (10:00 on screen):

| Point | Waves m | Period s | From | Wind km/h | Gust km/h | Wind from | hPa | Air °C | Sea °C | Current m/s | Towards |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Xove 43.7300,-7.4800 | 6.4 / 6.42 | 12 / 12.4 | NW / 320 | 28 / 27.8 | 46 / 46.1 | W / 280 | 1023 / 1022.6 | 10.1 / 10.1 | 14.5 / 14.5 | 0.3 / 0.27 | E / 112 |
| Off Estaca de Bares 43.8300,-7.7000 | 6.6 / 6.60 | 13 / 12.6 | NW / 319 | 27 / 26.9 | 49 / 49.3 | W / 286 | 1023 / 1022.9 | 10.5 / 10.5 | 14.5 / 14.5 | 0.1 / 0.07 | too weak / 135 |
| Ría de Viveiro 43.6950,-7.5950 | 6.5 / 6.54 | 13 / 12.55 | NW / 320 | 33 / 33.0 | 50 / 50.4 | W / 284 | 1023 / 1022.7 | 10.2 / 10.2 | 14.3 / 14.3 | 0.2 / 0.22 | SE / 117 |
| A Coruña 43.3780,-8.4200 | 4.6 / 4.64 | 13 / 13.15 | NW / 327 | 26 / 26.3 | 49 / 49.3 | NW / 300 | 1024 / 1024.2 | 10.6 / 10.6 | 14.5 / 14.5 | 0.2 / 0.18 | SE / 124 |
| Malpica 43.3400,-8.8200 | 5.4 / 5.44 | 13 / 13.0 | NW / 324 | 33 / 33.2 | 50 / 50.0 | NW / 307 | 1024 / 1024.3 | 11.4 / 11.4 | 14.6 / 14.6 | 0.1 / 0.14 | SE / 135 |
| Fisterra 42.8900,-9.3300 | 5.5 / 5.46 | 13 / 12.5 | NW / 319 | 31 / 30.7 | 47 / 47.2 | NW / 325 | 1025 / 1025.1 | 12.0 / 12.0 | 14.4 / 14.4 | 0.3 / 0.32 | S / 162 |
| Ría de Muros 42.7500,-9.0300 | 3.6 / 3.60 | 12 / 11.9 | NW / 310 | 13 / 13.1 | 30 / 29.5 | N / 339 | 1025 / 1025.4 | 9.9 / 9.9 | 14.3 / 14.3 | 0.2 / 0.18 | SE / 146 |
| Ría de Arousa 42.5500,-8.8600 | 2.2 / 2.24 | 11 / 11.45 | NW / 304 | 1 / 1.2 | 3 / 2.9 | E / 108 | 1025 / 1025.4 | 10.2 / 10.2 | 13.8 / 13.8 | 0.1 / 0.11 | SE / 153 |
| Ría de Pontevedra 42.4000,-8.7600 | 2.0 / 2.04 | 12 / 12.05 | NW / 308 | 3 / 3.1 | 14 / 14.4 | W / 291 | 1026 / 1025.6 | 10.1 / 10.1 | 14.3 / 14.3 | 0.2 / 0.16 | S / 162 |
| Ría de Vigo 42.2600,-8.7000 | 1.2 / 1.16 | 12 / 11.85 | NW / 308 | 3 / 3.1 | 14 / 14.4 | W / 291 | 1026 / 1025.6 | 8.7 / 8.7 | 14.1 / 14.1 | 0.1 / 0.11 | SW / 207 |
| A Guarda 41.9000,-8.9050 | 3.9 / 3.86 | 12 / 11.85 | NW / 318 | 9 / 9.4 | 23 / 23.4 | N / 16 | 1026 / 1025.7 | 10.1 / 10.1 | 14.2 / 14.2 | 0.3 / 0.35 | S / 172 |
| Off Camariñas 43.1500,-9.4200 | 6.4 / 6.36 | 13 / 12.75 | NW / 323 | 35 / 34.7 | 52 / 51.8 | NW / 320 | 1025 / 1025.0 | 11.5 / 11.5 | 14.7 / 14.7 | 0.3 / 0.34 | SE / 153 |

**Against the provider's answer for the point itself** (not the node) the match is worse: wind differs on 41 of 72 sheets (up to 12 km/h), gusts on 40 (up to 12.6), air on 58 (up to 1.9 °C), waves on 12 (up to 1.1 m: 6 in Ría de Vigo, 6 at the Muros tie). See M1 and M2.

**Chlorophyll** (one node, Xove): server 0.91 mg/m³ dated 13 Dec; recomputed from the NOAA weekly file 0.91, 13 Dec. The sheet shows 1.5, a blend of the surrounding nodes.

## 2. Tides

| Port | 26 Dec to 5 Jan | 25 to 31 Mar 2027 | Largest difference |
|---|---|---|---|
| A Coruña | 42 of 42 identical | 26 of 26 | 0 min, 0.0 m |
| Vigo | 42 of 42 | 26 of 26 | 0 min, 0.0 m |
| Foz | 42 of 42 | 26 of 26 | 0 min, 0.0 m |
| A Guarda | 42 of 42 | 26 of 26 | 0 min, 0.0 m |
| Ferrol | 42 of 42 | 26 of 26 | 0 min, 0.0 m |

- These counts are for the app's own server answer, converted to Madrid time. The table on screen was also read for A Coruña, Vigo, Foz and A Guarda in December and agrees. March is beyond the seven days the screen offers, so it was checked in the server answer only.
- Clock change of 28 March 2027 is right: A Coruña 01:34 (CET) then 08:45 (CEST).
- Between ports: Malpica uses Ría de Corme and says so. Inner Arousa (42.55, -8.86) uses Ribeira.
- With MeteoGalicia made to fail, the approximate tide at Foz on 28 Dec was 4 to 6 min and at most 0.2 m from the table. Good, but see M4.

## 3. Depth and seabed

App value is metres below chart datum in the committed tile; EMODnet is its public depth service at the same coordinate.

| Point | App | EMODnet | Seabed, app | EMODnet Geology |
|---|---|---|---|---|
| Xove | 23.4 | 23.4 | rock | rock |
| Off Estaca de Bares | 115.4 | 115.4 | sand | sand |
| Ría de Viveiro | 11.4 | 11.4 | muddy sand | muddy sand |
| A Coruña | 19.2 | 19.2 | rock | rock |
| Malpica | 30.4 | 30.4 | rock | rock |
| Fisterra | 84.6 | 84.6 | rock | rock |
| Ría de Muros | 37.1 | 36.9 | mud | mud |
| Ría de Arousa | 7.8 | 7.8 | mud | mud |
| Ría de Vigo | 9.6 | 9.6 | rock | rock |
| A Guarda | 41.6 | 42.4 (41.8 to 43.1) | rock | rock |
| Off Camariñas | 159.4 | 159.4 | muddy sand | muddy sand |

The Pontevedra coordinate is on land, so it is left out. "Depth at this hour" adds the port tide correctly (Xove 23.4 + 3.9 = 27 m). The datum is not stated on the sheet (M4, m1).

## 4. Warnings and rules

- **AEMET:** its feed says "No hay avisos para Galicia" (issued 26 Dec 22:50 UTC). The app's server also lists none.
- **Rules checked in the cited text, all correct:** sizes of gilthead bream 19, white sea bream 22, ballan wrasse 20, mackerel 20, horse mackerel 15, conger 58, squid 10 (mantle), octopus 1 kg, pollack 30 (Galicia) and 42 (EU); sea bass 42; pollack 2 per day and closed 1 Jan to 30 Apr; octopus 2 per day and closed 1 May 23:59 to 1 Jul 05:00; 5 kg per day; boats only from sunrise to sunset; declaration within 24 h.
- **Closed zones:** the five corners of the Esteiro reserve match the 2024-2026 plan. Recreational fishing is incompatible with national parks in Ley 30/2014, as cited. The Cedeira plan has two more bans that are missing (M7).

## 5. Defects

No critical defect was found.

### Major

**M1. Air temperature is corrected to the height of a hill.**
Open-Meteo adjusts temperature to the ground height at the coordinate sent. The app sends the centre of the node, often inland, and no `elevation`.
- Ría de Vigo: the node centre is 219 m high. The sheet shows 12.1 °C at 27 Dec 18:00 UTC; the same request at 0 m gives 13.6, and the point itself 13.8. It is 1.4 to 1.9 °C low at all six hours.
- Of 311 Galician nodes, 30 are above 100 m and 7 above 300 m; the highest is 491 m, about 3 °C.
- Where: `apps/server/src/upstream/openMeteo.ts:322-332`.
- Fix: send `elevation=0` for every weather coordinate, and test that it is there.

**M2. "Nearest model point" is not the nearest, and the sheet can contradict itself.**
The sheet says "Valores del punto del modelo más cercano", but the values come from the cell nearest to the *node centre*.
- Ría de Vigo: the readings show waves of 1.2 m at 31 Dec 09:00 UTC from a cell 13 km away in another ría (labelled as across land). The provider's cell for that point is 8.3 km away and gives 2.3 m. The danger notice of the same sheet says 2.4 m from the model "a 8,3 km".
- Off Estaca de Bares: wind from a cell 8 km away when there is one at 2.2 km. At 31 Dec 09:00 UTC it shows 27 km/h with gusts of 49; the nearer cell gives 39 and 62.
- Safety is not affected in Vigo, because it takes the worst surrounding node.
- Where: `packages/scoring/src/sea.ts:365` (`nearestPerGroup`, by node weight), `apps/web/src/sheet/messages.ts:160`.
- Fix: choose among surrounding nodes by real distance to the cell, preferring one not across land. Consider requesting weather on a finer grid. Change the sentence if neither is done.

**M3. "Previsión de hace 1 min" is the age of the download, not of the forecast.**
At 16:00 UTC the provider's status files gave a run of 27 Dec 00:00 UTC for waves, currents and sea temperature: 16 hours old. The app said "hace 1 min" for all of them. Currents and temperature update once a day, so the run can be well over a day old and still read as minutes. The freshness limits use the same clock.
- Where: `apps/server/src/cache/revalidate.ts:92`, `apps/web/src/offline/messages.ts:10`, `apps/web/src/sheet/Parts.tsx:671`.
- Fix: read `last_run_initialisation_time` from the provider's `meta.json` and show it; until then write "descargada hace {age}".

**M4. When the MeteoGalicia table fails, the sheet gives the wrong height reference and a false reason.**
With MeteoGalicia answering 503, the Xove sheet lists 0.6, 4.0, 0.5 and 3.6 m, which are above chart datum, and says "Las alturas son sobre el nivel medio del mar" (about 2.3 m of difference). It also says there is no port table for the area, when there is one.
Where heights really are above mean sea level (Porto, 41.15, -8.75), the row "Profundidad a esta hora" adds no tide and does not say so; the tide there moves about 3 m.
- Where: `apps/web/src/sheet/Parts.tsx:294` (looks at the port, not at `series.datum`), `messages.ts:103`, `messages.ts:126`, `model.ts:103`.
- Fix: choose the text by `series.datum`, separate "no table here" from "table not available now", and title the row "Profundidad con marea cero" when no tide is added.

**M5. The official warning note can be about another place and another time.**
Tested with a made-up AEMET file, served locally, with an orange coastal warning for A Mariña starting 20 hours later:
- The note says "Aviso oficial **en vigor** hasta el 28/12/2026, 23:07" although it has not begun, and gives no start time.
- After moving from Xove to Ría de Vigo in the same session, the Vigo sheet still carries it, without naming the area.
- By the same code, a warning for Vigo would not appear in that note. The hour-by-hour check in the sheet does use the right place.
- Where: `apps/web/src/offline/useConnection.ts:34` (uses `openingPoint`), `apps/web/src/offline/status.ts:76`, `messages.ts:18`.
- Fix: use the point of the open sheet; show start, end and area; say "en vigor" only after the start.

**M6. Chlorophyll is shown without date or source.**
Xove shows "1,5 mg/m³" under "Clorofila y frentes". The data is from 13 Dec, 14 days old, and up to 21 days is accepted. The sheet does not give the date, and its source list has no satellite row. The project's own research says to always show the date.
- Where: `packages/scoring/src/explain.ts:105`, `apps/web/src/score/messages.ts:91-93`, `apps/web/src/sheet/Parts.tsx:671`.
- Fix: carry `chlorophyllDate` and `frontDate` to the sheet and add a source row with date and credit.

**M7. Known bans in the Cedeira reserve are missing.**
The official plan cited by the app (section 5.7, exceptions 4 and 5) bans boat fishing from the north limit of ZEP I to Vilarrube beach, including the Esteiro and Pantín inlets, and bans rod fishing there for two hours either side of low tide. `docs/research/regulations.md` section 5.2 lists both. In the app, about 14 water cells of the Pantín inlet (for example 43.6378, -8.0826) have no zone, and that sheet mentions no ban or reserve. On a calm day nothing would stop a boat recommendation there.
- Where: `packages/config/data/zones.json`, `packages/config/data/regulations.json`.
- Fix: add the boat ban as a zone with `closedModes: ["boat"]`, and a text rule for the low-tide ban.

### Minor

- **m1. No tide zero on the sheet.** Port heights and depth do not say they refer to chart datum. Add one line beside the tide source. `apps/web/src/sheet/messages.ts:101`.
- **m2. No link to Open-Meteo where its data is shown.** Its licence page asks for a link next to the displayed data. The sheet only names it; links are in the map credits and in About. `apps/web/src/sheet/Parts.tsx:698`.
- **m3. Weather models are not credited.** About credits Copernicus for the sea models but no source for the weather models behind `best_match`. `apps/web/src/app/About.tsx:9`.
- **m4. A failed service reads as "Sin dato cerca".** With the ocean request failing, the source row blames distance. `apps/web/src/sheet/Parts.tsx:701`.
- **m5. Warnings have a horizon that is not mentioned.** The AEMET file covered up to 29 Dec 23:59, and the app offers seven days. Later days are treated as checked. `apps/server/src/services/warnings.ts`.
- **m6. AEMET's issue time is not kept.** A feed up to 48 h old is accepted and dated with the download time. `apps/server/src/upstream/warningSources.ts:27`.
- **m7. Boat catch limit is incomplete.** The cited order also sets 16 kg per boat with more than three licence holders (art. 12.4). `packages/config/data/regulations.json`.
- **m8. Currents may be about 30 minutes early.** The project's research suspects the half-hour shift it corrects in the tide also affects currents. It is unconfirmed and not mentioned to the user.

## 6. What is right

- Values, units, directions and hours are carried without error in 72 of 72 sheets.
- Tides are identical to the official table, including the clock change.
- Depth and seabed match EMODnet.
- Missing data stays missing. With the ocean request failing, current and temperature say "Sin dato", waves and wind stay, and the factors are counted as missing.
- With both warning services returning a web page with status 200, the sheet says "No se han podido comprobar los avisos oficiales". It never says "no warnings".
- The approximate tide is labelled as such, and a cell across land is labelled.
- About credits every data provider found in the server's list of sources. Weak currents get no direction.

## 7. Not checked, or only in part

- **Warnings with a real alert:** there was none today. M5 uses a made-up file.
- **Exact edges** of ZEP I, ZEP II, Os Miñarzos and the national park. The two extra Miñarzos strips are known to be undrawn (`fixtures/zones/README.md`).
- **MeteoGalicia and AEMET reuse terms:** their legal pages were fetched but no usable clause was read, so whether the terms are met is not confirmed.
- **Weather model run times** for the exact model behind each value, and accuracy against buoys or stations.
- **Copies older than their limits:** read in the code, not run.
- **Slow first load:** with an empty cache, the first sheets at A Coruña and Fisterra took over 30 s while Open-Meteo answered 429 or not at all. This audit's own requests may have contributed. A slow satellite service alone did not cause it (3.3 s).
- **Galician and English texts** were not compared on screen.
