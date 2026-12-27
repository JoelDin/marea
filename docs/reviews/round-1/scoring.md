# Review round 1: scoring auditor

Date: 2026-12-27. Scope: `packages/scoring`, `packages/safety`, `packages/astro`, `packages/config/data`, `apps/web/src/score`.

## Score: 4 / 10

The arithmetic is sound: map, point, ranking and windows agree, closed zones hold, and one bad factor cannot be hidden. The failure is in safety. The "exposed rock" limits exist but almost never apply, so with today's forecast the app proposes open Atlantic rock in 2.4 m of sea. I would not trust it with a relative on the rocks until C1 is fixed.

**1 critical, 6 major, 6 minor.**

How it was tested: scripts calling the real engine, with the committed ground tiles, the 489 committed spots and the committed forecast of 27 December 2026 for Xove, copied to every model node. "Waves x0.35" means that forecast scaled; in those runs waves, wind and currents also vary by up to 15 % between nodes, except in M5. "Today's forecast unchanged" has no scaling and no variation. "Set" means the values were fixed by hand. Clock: 2026-12-27T10:00Z. All hours are UTC.

## Critical

### C1. The limits for exposed rock apply to 3 of 333 shore spots

`exposure` is the share of 16 directions with 10 km of open water. On a straight ocean coast half of the circle is land, so it cannot pass about 0.5. The strict limits need more than 0.6. They therefore apply only to `porto-do-curro-carnota`, `punta-longa-ferrol` and `xan-monteiro-fisterra`.

| Spot | Exposure | Limits used |
|---|---|---|
| Punta da Estaca de Bares | 0.439 | sheltered, 2.5 m |
| Cabo Ortegal | 0.376 | sheltered, 2.5 m |
| Illa Vilán de Fóra | 0.439 | sheltered, 2.5 m |
| Cabo Silleiro | 0.561 | sheltered, 2.5 m |
| Praia de Carnota | 0.188 | sheltered, 2.5 m |

**Input 1:** Punta da Estaca de Bares, sargo, shore; set waves 2.4 m, mean period 9 s, from 315°, wind 4 m/s.
**Actual:** index 77, `allowed: true`, level `caution` (2.4 m, 25.4 kW/m), with recommended windows. At 1.9 m and 12 s: index 89, allowed.
**Expected:** `danger`. The exposed limits are 2.0 m and 20 kW/m.

**Input 2:** today's forecast unchanged, best of the week from Xove, any species.
**Actual:** `go`, As Salseiras (exposure 0.314), 3 January 09:00 to 10:00, index 79, waves 2.44 m, 23.6 kW/m. Estaca de Bares, Cabo Ortegal and Vilán are allowed at that same hour. With exposure forced to 1, they have no allowed hour all week.
**Expected:** `noSafeWindow`, as section 5.11 of `ARCHITECTURE.md` says for exposed shore.

The same number causes two more wrong statements:

- Under 0.35 the app says "sheltered water" and multiplies confidence by 0.6. That covers 232 of 333 shore spots, including Praia de Carnota and Praia do Rostro, which face the open ocean.
- In a storm (waves x1.4) from Carnota, "Zonas menos expuestas al oleaje" lists Praia de Carnota first, then Punta do Cancelo, Praia Portoancho, Caldebarcos and Quilmas.

**Where:** `packages/bathymetry/src/shore.ts:140` (`exposure`), `packages/config/data/safety.json:70` (`exposedAbove`), `packages/safety/src/assess.ts:27`, `packages/scoring/src/cells.ts:128`, `packages/scoring/src/confidence.ts:38` (`enclosedWater`), `packages/scoring/src/home.ts:18` (`lessExposed`).
**Fix:** measure exposure to the ocean sector (about SW through N to NE), with a longer range, instead of the full circle. Until then, use the strict limits for all shore spots except those proved to be inside a ría. Add a regression test with named places: Bares, Ortegal, Vilán, Silleiro and Carnota must be exposed; inner Vigo and Arousa must not. The present tests pass because they set exposure by hand.

## Major

### M1. Wave direction changes neither the index nor safety

**Input:** Punta da Estaca de Bares, sargo, set waves 2.4 m and 9 s, from 315° and then from 135°. Also Punta Borreiro (inner Arousa, exposure 0.188), lubina, set 1.2 m and 9 s from 0°, 90°, 180° and 270°.
**Actual:** identical answers. Bares gives 77 both times. Punta Borreiro gives 73 all four times and says that the swell favours sea bass, although 13 of the 16 directions meet land within 10 km.
**Expected:** swell running straight onto the rock is judged more severely than swell from behind land, and enclosed water does not claim ocean whitewater as a reason in favour.
**Where:** `waveFrom` is read in `packages/scoring/src/sea.ts` and never used by `swellFactor` (`factors.ts`) or `judgeHour` (`assess.ts`). The storm screen says it looks at the coast "frente al oleaje del {rumbo}" (`apps/web/src/home/messages-later.ts:150`), but `lessExposed` does not use the direction.
**Fix:** store open water per direction and use it with `waveFrom`. Only raise severity for facing swell; do not relax a limit for shelter. In enclosed water, leave swell out of the reasons in favour. Correct the sentence until this is done.

### M2. A recommended window may end exactly when a red warning starts

**Input:** `as-salseiras-xove`, sargo, waves x0.35, wind x0.3. Best window 3 January 07:00 to 10:00, index 94. Add a red coastal warning from 3 January 10:00.
**Actual:** the same window stays first, index 94, level `ok`, no reason shown.
**Expected:** the hour beside an official warning is not recommended. Waves, wind and storms already take the worst of one hour on each side; official warnings do not.
**Where:** `packages/safety/src/assess.ts:179` and the same filter in `packages/scoring/src/kernel.ts:152`, both `onset < t + HOUR && t < expires`.
**Fix:** widen both by `neighbourHours`, from one shared function, and test it.

### M3. A 2.44 m sea seven days ahead passes a 2.5 m limit

**Input:** today's forecast unchanged, best of the week, from Xove or Carnota.
**Actual:** the headline proposal is one hour, 167 hours ahead, 6 cm under the limit, with confidence 26 or 25 (the minimum is 25). The hour before it is dangerous.
**Expected:** no proposal. Forecast error at seven days is surely larger than 6 cm; no error figure was measured here.
**Where:** `packages/safety/src/assess.ts` (limits ignore the horizon), `packages/config/data/scoring.json` (`minimumToRecommend`).
**Fix:** tighten the danger limits with the horizon, for example by 10 % after 48 h and 20 % after 120 h, or do not lead with a `caution` window of low confidence. Fixing C1 removes this case for exposed rock only.

### M4. Missing data raises the index and the hour stays recommended

The rule is that a missing input never raises the index. Only the limiting factors are protected. In 58,866 random cases over the real spots, hiding one input gave:

| Hidden input | Cases raised and still allowed | Largest rise | Cases that crossed 40 |
|---|---|---|---|
| Tide | 6,970 | +32 | 53 |
| Relief | 25,132 | +12 | 84 |
| Temperature trend | 8,181 | +13 | 118 |
| Current | 11,429 | +8 | 82 |
| Tide, current, relief and the other secondary inputs together | 16,052 | +33 | 86 |

Wind and period also rise (+24 and +13) in that test, but the safety check blocks them in the app.

**Input through the whole engine:** `dropoff-punta-do-principe-13-sw`, boat, maragota, 30 December 09:00, waves x0.4, tide table ending after 24 h.
**Actual:** 62 becomes 80, allowed, confidence 82 ("high"). The confidence reasons do not name the missing tide, because the series still counts as `port`.
**Expected:** 62 or less, and "tide data is missing" among the reasons.

The missing temperature trend is worse in one way: it counts as "not cooling", and confidence does not change at all (`praia-de-bares-o-vicedo`, abadejo: 64 becomes 77, confidence 56 both times).

**Where:** in `packages/scoring/src`: `combine.ts:55` and `kernel.ts:97` (a null factor leaves the mean), `factors.ts:51` (`cooling`), `confidence.ts:46` (`approximateTide` is decided per place, not per hour).
**Fix:** when a factor is missing, cap the index at the value it would have with that factor at a cautious level, and mark it as a cap. Judge the tide source per hour. Count a missing trend as a missing input.

### M5. An overcast midday turns night species into good daytime targets

**Input:** 27 December 12:00, sun at 23°, waves x0.35, wind x0.3, only cloud cover changed.

| Species and spot | Clear | 50 % cloud | Overcast |
|---|---|---|---|
| Calamar, `porto-de-lago-xove` | 24 | 60 | 69 |
| Congrio, `punta-de-moras-xove` | 15 | 46 | 67 |

**Expected:** well below the minimum for a window (40) at midday. `species.md` calls conger nocturnal and "absent in daytime in shallow water", and puts the best squid fishing around sunset. It names a "bright day" as bad for squid, so some effect of cloud is fair, but nothing there supports this size. Shore anglers here fish squid at dusk and night. An overcast week therefore recommends noon squid from the shore.
**Where:** `packages/scoring/src/factors.ts:30` (`cloudShare` 0.4) and `:231`. Cloud lifts the light factor over the 0.3 limiter, so the whole penalty disappears.
**Fix:** cut the share to about 0.1, and never let cloud lift a daytime value over the limiter when the species is under it on a clear day.

### M6. The explanation denies the structure that the breakdown names

**Input:** `a-barreira-malpica-de-bergantinos`, lubina, slope 3.35°.
**Actual:** the breakdown says "Veril" (drop-off) and the sentence says "el fondo tiene poco relieve útil".
**Frequency:** 45,727 of 135,408 scored results (34 %) over a week, one spot in six, all species.
**Expected:** one story.
**Where:** `mainStructure` in `packages/scoring/src/explain.ts:38` uses `structureStrength` (full at 2.7°), while the index uses `structureGrade` (full at 7°).
**Fix:** choose the name from `structureGrade`, and say "relieve suave" for a slight one.

## Minor

- **m1. The best hour of the week ignores confidence.** Waves x0.35, wind x0.35, sargo from Xove: the proposal is `as-salseiras-xove`, 3 January 08:00, index 95, confidence 26. With wind x0.3, that spot has windows of 94 on 3 January and 92 on 28 December, a tie by the app's own three-point rule. `packages/scoring/src/answers.ts:321` (`bestHour`) and the sort in `windows.ts`. Prefer the earlier hour, or the higher confidence, inside `tiePoints`.
- **m2. One-hour cliffs at dusk.** Maragota at `punta-do-cabo-muros` drops from 86 to 20 between 18:00 and 19:00 on 28 December. In that week 638 hourly steps were of 35 points or more. The direction is right; a 4° blend lasts under half an hour. Use about 10°.
- **m3. Ranking groups are very large.** Caballa from the shore: 311 of 333 spots tie; jurel 284. The count is shown honestly, but the order is then just distance. Say so in the list for pelagic species.
- **m4. Little contrast for sea bass.** In a calm December week, shore lubina has a tenth percentile of 75 and a ninetieth of 86. An angler would expect a wider gap between a flat bright noon and a rising tide at dawn.
- **m5. Night on the rocks adds no caution.** Conger scores 94 at 03:00 on Punta de Morás and nothing in the safety result mentions darkness. `SafetyInput` has no light. Add a caution for exposed shore at night.
- **m6. Far zoom differs from the tap.** Of 1,049 allowed cells compared with a tap at the same point, 19 differed by more than one point (at most 8) or in the verdict. The three examples kept were all at zoom 9, which uses the coarse ground; one said "out of reach" after the tap. At zoom 11 and 13 no cell sat on land of the fine map in the area checked.

## Plausibility by season

Best of the week, waves x0.35 in December and x0.25 otherwise, with sea temperature set to 18.2 °C in July and 16.5 °C in October. These are scaled copies of one December week, so they test the profiles and not real summers.

| Species | December | July | October | Judgement |
|---|---|---|---|---|
| Lubina, shore | 94 | 95 | 95 | Dusk and dawn, right. Season hardly shows |
| Dorada, shore | 71 | 94 | 93 | Right |
| Sargo, shore | 95 | 95 | 95 | Winter is right; July looks generous |
| Caballa, shore | 64 | 79 | 79 | Right order. Its cited peak, March to May, was not run |
| Jurel, shore | 84 | 90 | 95 | Right order |
| Calamar, shore | 92 | 89 | 95 | Autumn first is right. July looks too high |
| Congrio, shore | 94 | 95 | 96 | Night, right, apart from M5 |

Compared by script with `species-draft.json`, the machine-readable twin of `species.md`: 87 values and grades are equal. The differences are all graded J: the weights of the ten species, the light curves of lubina, sargo and maragota (the notes of both explain them as "version 2"), and the seabed tables, whose classes were redefined. The original papers were not reopened.

## Checked and right

- **Agreement:** 4,564 comparisons between the map kernel and the full verdict, over the real spots, two modes and four species choices: same index, same verdict, same species in all.
- **Closed zones:** 4,118 sampled cells inside closures, none allowed. No allowed cell was out of casting range.
- **Old forecasts:** allowed at 35 h with confidence 26, blocked at 37 h and later.
- **Hidden inputs never raise confidence** and never turned a blocked case into an allowed one in the random sweep.
- **Missing temperature, waves or a decisive seabed** block the recommendation, as designed.
- **Saturation:** no index of 100 in 135,408 results.
- **Closed seasons:** read, not swept. Pollack from 1 January and octopus from May are handled as "perhaps closed".
- **Existing tests** for scoring, safety, astro and config: 96 of 96 pass. None of them covers the defects above.

## Not checked

- Live data. The committed forecast is from today, so no outside request was made.
- Real differences between model cells: one forecast was used for all nodes.
- Real summer and autumn forecasts, and months other than July, October and December.
- The octopus ban inside the "Annex III" lines of the rías. The research file says their coordinates were not collected, so the app may recommend octopus where it is banned. The app shows only a general note about yearly rules. This needs the official lines or a clear warning.
- Texts on screen in a browser.
