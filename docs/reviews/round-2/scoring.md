# Review round 2: scoring model

Date: 2026-12-28. Reviewed: commit 4383927. Scope: `packages/scoring`, `safety`, `config`, `astro`, `tides`, the texts and screens that use them, and the documents about the model.

## Score: 7 / 10

The critical defect of round 1 is fixed. No hour over a safety limit was allowed in 63,176 allowed cases, and lists, windows and sheet give the same figures. Three major defects remain: the first screen can propose a spot with an index of 2, exposed rock is still proposed six days ahead with waves 3 cm under the limit, and at the opening zoom more than a third of the recommended map cells refuse the tap.

**0 critical, 3 major, 8 minor.**

How it was tested: scripts calling the real engine on a copy of the commit, with the committed ground, the 556 committed spots (400 shore, 156 boat) and the committed Xove forecast of 27 December 2026, copied to every node. "Waves x0.35" means that forecast scaled. Unless it says "no variation", nodes also differ from each other by up to 15 %. Clock: 2026-12-27T10:00Z. Hours are UTC.

## Major

### M1. The first screen proposes spots under the app's own minimum of 40

An hour needs an index of 40 to be suggested (`minimumScore`). When every spot in reach is allowed but poor, `homeAnswer` answers `flat` and names the nearest one.

| Input | Proposal | Index |
|---|---|---|
| Waves x0.35, wind x0.4, maragota, 5 km around Peirao de Ferrazo | Peirao de Ferrazo | 3 |
| Same, sargo | Peirao de Ferrazo | 24 |
| Waves x0.6, wind x0.6, calamar, 5 km around Praia de Samil | Cabo Estai | 33 |
| Waves x1 with variation, dorada, 25 km around A Area Longa (Mañón) | Praia da Concha, Cariño | 3 |
| Same waves, maragota | Praia da Concha, Cariño | 2 |

In 1,500 questions per sea state (50 starting points, 3 distances, 10 species) it happened 4, 12 and 36 times. It needs a short distance, a hard species or a week with few safe hours. With no variation and no distance limit it did not happen.

**Consequence:** the texts for this answer are "Sin una hora mejor", "Condiciones parecidas cada día" and the name of the spot. That reads as "any time is fine there". The sheet of the same spot says the opposite, "No recomendamos ninguna hora de esta semana en esta zona", and gives a wrong reason: "confianza baja" for maragota at Peirao de Ferrazo, where 136 hours are allowed and the best index is 3. With waves x0.3, 166 of 2,400 sheets (400 spots, 6 species) had allowed hours but none good enough, and the low index is never among the reasons given.

**Fix:** in `packages/scoring/src/home.ts`, answer `flat` only if `search.kind` is `flat`; otherwise answer `nothingSuitable` with a new reason, "poor conditions for this species". In `windows.ts`, put that reason first when allowed hours exist and all are under the minimum. The week list needs the same change: `apps/web/src/home/Row.tsx` says "Sin una hora mejor" for any spot without windows. Add a test with a sandy spot and maragota.

### M2. Exposed rock is proposed six days ahead with waves 3 cm under the limit

This is M3 of round 1, fixed only for enclosed water. A caution hour now needs a confidence of 45. On an open cape with a good profile, confidence is still 49 to 59 at the end of the week, so the rule never acts there.

**Input:** no variation, wind x0.5, tide table extended to cover the week, waves of 4 m for 140 hours and then 1.97 m with a period of 9 s.
**Actual:** for sargo, `go`, Punta de Morás (exposure 1), 142 hours ahead, index 90, confidence 59, "medium". The same for lubina (87) and "any" (90).
**Also:** with the real forecast x0.7, 2,388 spot-hours on exposed shore beyond 120 h are allowed with caution, 1,990 of them with 1.8 m or more. The highest is 1.99 m, 156 hours ahead.
**Expected:** no proposal. `DECISIONS.md` says that a window must not "rest on a doubtful wave seven days ahead". The error of the wave forecast at that distance was not measured here, but it is surely more than 3 cm.

The committed tide sample ends on 2 January. In tests with it, confidence falls to 38 after that point for lack of a tide, which hides this defect.

**Fix:** lower the danger limits with the horizon in `packages/safety/src/assess.ts`, for wave height and power, for example by 10 % after 48 h and 20 % after 120 h, with the figures in `safety.json`. The kernel caches safety per node and hour, so the horizon must come from the same clock. Test it on a spot of exposure 1 with a complete tide table.

### M3. At the opening zoom, 38 % of the recommended shore cells refuse the tap

The app opens at zoom 9.5 (`packages/shared/src/settings.ts:52`). There a score cell is about 440 m wide and is painted with one sample chosen because it is within casting range. A tap is judged at the exact point.

**Input:** waves x0.35, wind x0.4, lubina, shore, phone view of 390x844 centred on Xove. Every recommended cell was tapped at its centre.

| Zoom | Recommended cells | Tap agrees | "Out of reach" | "Dry now" |
|---|---|---|---|---|
| 8 | 220 | 126 | 54 | 40 |
| 9.5 (opening) | 275 | 171 | 59 | 45 |
| 10 | 501 | 432 | 64 | 5 |
| 11 | 635 | 634 | 1 | 0 |

By boat at the opening zoom, 68 of 3,187 cells refuse. In a sample over four areas at zoom 7 to 9, the boat index of a cell and of its tap differed by up to 54 points (75 on the map, 21 in the sheet).

**Consequence:** the error is on the safe side, but the first thing a user does is tap a coloured cell, and one in three says no. Round 1 (m6) measured far fewer differences and called this minor; the taps here are at cell centres, in the opening view.
**Fix:** in shore mode, when a tap falls out of reach or on ground that is dry, move it to the nearest water within casting range inside the same score cell, and say so with the existing "moved" note. `groundNear` in `packages/scoring/src/answers.ts` already does this for land. By boat, use the fine ground for zoom 9 and over.

## Minor

- **m1. Squid at an overcast noon still passes the minimum.** Round 1 M5 is only partly fixed. At 12:00 with 100 % cloud (waves x0.35, wind x0.3), calamar is allowed at 40 or more on 395 of 400 shore spots; at 60 % cloud, on none. Porto de Lago gives 26, 35 and 43 for 0, 50 and 100 % cloud. Conger is right now: 15, 22 and 30. In `packages/scoring/src/factors.ts`, `lightFactor` lets cloud climb halfway to the limiter; a quarter would be enough.
- **m2. The best windows are not in the order of their figures.** In 421 of 585 sheets a later row has a higher index than the one above it, and in 160 the first row is at least 3 points under another. The first one is chosen for being sooner, which is sensible, but the title is "Mejores ratos de la semana aquí". Sort by date, or mark the first as "la más próxima" (`apps/web/src/sheet/Parts.tsx`).
- **m3. Little contrast for sea bass.** Round 1 m4 remains. In a calm December week, 90 % of all shore hours are between 71 and 83. At Punta de Morás the best hour of the week is 89 (dusk, rising tide) and the worst 72 (afternoon, falling tide). The index hardly says when not to go. Deepen the day value or the tide curve in `species.json`, or show the figure against the week of the spot.
- **m4. Large ties for pelagic species.** The first group of the week has 365 of 400 spots for caballa in December and 324 for jurel in October. The proposal does say how many are equivalent. The lists should say that the order is then only distance.
- **m5. Steep hourly steps at nightfall.** The light blend now covers 10 degrees, but the sun crosses them in about an hour. Maragota still changes by up to 65 points between two hours, and 3,180 of 66,800 December steps are of 35 or more. The direction is right, and no window tested ended in an hour that falls under 40 by its middle.
- **m6. `docs/ARCHITECTURE.md` describes an older model.** Section 5.10 says exposed means over 0.6; the code uses 0.35. Sections 5.1 and 5.2.1 say a missing factor leaves the mean; it now counts at its worst. Section 5.3 says a missing temperature trend counts as 1 (it is 0.85), and gives the old ramps for structure. Section 5.8 lacks the three-point rule for sooner windows and the 90 % rule for flat days.
- **m7. The weights in the research differ from those in use.** Section 5 of `docs/research/species.md` gives lubina 0.08 for temperature and 0.07 for season; `species.json` has 0.035 and 0.16. The note in `species.json` still says that season lost weight. `DECISIONS.md` says tide curves "stay shallow", but sargo goes from 0.5 to 1. All are labelled as judgement, so this is about consistency, not honesty.
- **m8. 31 of the 99 spots with the 2.5 m limit have a gap open to the swell from W to N.** Punta da Trabe (Arteixo) sees open sea from 259° to 304° and Porto de Camelle from 326° to 34°, both with exposure 0.251. The rule counts degrees, not where they point. Their lower confidence blocks many hours, not all. Consider the strict limits when the gap faces W to N (`packages/bathymetry/src/shore.ts`).

## The new figure of a window (best hour instead of mean)

It is safe. The search prefers a single hour when the peak stands out, so the figure is at most 2.25 points over the mean of its hours. That was the largest difference in 585 sheets.

- **Selection and ties:** unchanged. Runs are still chosen by their mean plus the bonus, and spots were already ranked by the best hour. The disorder of m2 existed with the mean too (419 sheets against 421).
- **Alerts:** one may now appear up to about 2 points earlier. "Llega a 80" is true of the best hour, and tapping a window opens that hour.
- **Agreement:** in 48 rankings compared with the sheet of every listed spot, score, species, confidence and windows were identical.

## State of the round 1 defects

| Round 1 | State |
|---|---|
| C1 exposed limits | Fixed. Bares, Ortegal, Vilán, Silleiro and Carnota are exposed; 262 of 400 shore spots use the strict limits |
| M1 wave direction | Accepted by a logged decision: it never relaxes a limit. Enclosed water no longer praises the swell. See m8 |
| M2 window beside a warning | Fixed: a warning from hour 20 to 30 blocks hours 19 to 30 |
| M3 waves just under the limit, far ahead | **Not fixed on exposed shore.** See M2 above |
| M4 missing data raises the index | Fixed. Of the 11 inputs hidden, only wind raised an index without blocking it: 9 cases of 3,463, by 1 point |
| M5 overcast noon | Fixed for conger, partly for squid. See m1 |
| M6 structure in the explanation | Fixed: both use the same grade (read in the code) |
| m1 sooner hour in a tie | Fixed |
| m2, m3, m4 | Remain. See m5, m4 and m3 above |
| m5 night on the rocks | Fixed: no exposed night hour was allowed without caution |
| m6 far zoom | Remains, and is larger than reported. See M3 above |

## Verified by running

- **Safety gates:** 373,632 spot-hours in four sea states, judged again from the raw values of every node and of the hours beside. Of 63,176 allowed, none broke a limit. Highest waves allowed: 1.99 m exposed, 2.47 m enclosed, 1.48 m by boat. Highest power: 19.99, 27.99 and 11.99 kW/m.
- **Warnings:** yellow coastal and thunderstorm warnings and orange rain block; yellow rain does not. They apply from a 40-hour-old copy with the service down.
- **Old data:** proposals at 36 h, none at 37 h. Confidence falls from 84 to 43 on the way.
- **Horizon:** past hours and hour 168 are blocked.
- **Clock changes:** March and October 2027 give days of 23 and 25 hours, with normal windows and rankings.
- **Continuity:** no steps in temperature, depth, swell, period, wind, current, light or season for any species. The only step is 0.15 in the pressure factor when pressure is missing, which weighs 0.035 at most.
- **Points lost** add up to 100 minus the index in 38,385 cases, and no reason in favour contradicted its factor.
- **Untouched forecast, no variation:** no window for any species, as documented.
- **Existing tests** of the five packages: 132 of 132 pass. None covers the three major defects.

## Only read

- Honesty of the claims: the help says that no catch data has calibrated the index and that it is not a probability. The research grades each value and admits that there is no study of tide phase for these species, and weak evidence for pressure and moon. The cited papers were not opened.
- The screen texts quoted here come from the message files, not from a browser.

## Not tested

- Live data. No server was running and no outside request was made, so real differences between model cells were not seen.
- Real forecasts of other seasons: March, July and October were scaled copies of the December week.
- The legal limits of the octopus zones, and access on foot to the spots.
