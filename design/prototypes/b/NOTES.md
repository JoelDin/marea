# Direction B: Instrumento de puente

## Concept

One clock drives three linked readings of the tide.

- **Mira (tide staff).** A painted harbour gauge runs down the left edge of the map, 0 to 4.7 m. Water fills it to the current level. A flag gives height and direction. Ticks show the times of the turns before and after.
- **Regla (time rule).** The hand is fixed and the seven-day rule slides under it, like a slide rule. It carries the tide curve, night shading, an index strip, and brackets on each day's best window. Dangerous hours are hatched.
- **Placa (answer plate).** Safety, when, where, confidence and reason, always on top. In danger the whole plate changes to the warning.

The score is drawn as **engraved lines that thicken with the index**, over a light tint. It reads without colour, so it works in red mode. Broken lines and hollow numerals mean low confidence.

## Palette

Tokens are in `style.css`. Ratios are computed from the hex values.

| Pair | Light | Dark | Red |
|---|---|---|---|
| Text on face | 18.4 | 17.9 | 5.9 |
| Secondary text on face | 8.1 | 9.5 | 5.1 |
| Text on water | 8.2 | 5.0 | 4.7 |
| Map label on land | 11.1 | 11.0 | 5.5 |
| Danger plate text | 7.6 | 6.1 | 5.9 |
| Hand on face (graphic) | 4.5 | 6.8 | 6.3 |
| "Ahora" text on face | 6.3 | 8.4 | 6.3 |
| Coastline on sea (graphic) | 16.4 | 7.0 | 3.3 |
| Depth contour on sea (graphic) | 4.6 | 4.1 | 3.1 |
| Control outline or tick (graphic) | 4.3 | 4.9 | 3.1 |

- Water fill in red mode is only 1.4 against black. The curve and the level edge carry it, at 5.9.
- Map text has a halo in the map colour. Contrast over the score lines was judged by eye, not measured.
- **Score ramp:** interpolated in OKLCH with lightness changing in one direction. Light: pale lime to deep green (L 0.88 to 0.34). Dark: deep teal to lume (0.34 to 0.95). Red: dark to mid red, capped to limit glare; this one is interpolated in RGB, so it is not strictly uniform.
- One accent, orange, is kept for the hand, "ahora" and the selected place.

## Type

Sofia Sans in three widths. Extra Condensed 800-850 for readings, Condensed 600-750 for labels, normal width for sentences.
Sizes in px: 84 index, 58 (70-72 wide) window, 46 header index, 40-46 clock, 29 readings, 25 list times, 20 headings, 17 lead sentence, 15-16 text, 14 smallest (map, scales, ticks).

## Spacing and shape

Built on 4 px, side margins 14 px on a phone and 20 px above. Square plates split by 2 px rules, 1 px inside a section. No shadows or cards. Buttons are 48 px circles; every control is at least 44 px except one link inside a sentence.

## Motion

| What | How |
|---|---|
| Jump to a time | 260-700 ms; the water, map and values pass through the hours between |
| Drag on the rule | Follows the finger, short inertia, snaps to turns of the tide, sunrise, sunset and now, with a vibration |
| Sheet and map recentring | 260-280 ms |
| Reduced motion | All of it immediate |

Nothing moves unless time or place changes.

## Components

Answer plate (normal, no clear window, danger, low confidence, offline, no data), tide staff, time rule, map with score, depth, coast and danger edge, place marker (first, ranked, selected, low confidence, vetoed, no data), chosen-point marker, legend, round button, three-position sheet or side panel, index scale, confidence blocks, windows list, factor bar (normal, limiting, missing), day tide curve, readings list with bearing arrow, sun bar, moon, places list, settings dialog, 14 SVG icons.

## What is real and what is not

- **Real:** coast near Xove, depth, tide times (Ría de Foz), sun, place names, and the unscaled wave and wind forecast in "Mar peligrosa".
- **Changed for the demo:** in the other states wave height is x0.42, period x0.86 and wind x0.6. The real forecast for these days is over the shore limit all week.
- **Illustrative:** score formula, safety limits, confidence, forecast ages, place exposure. The tide between turns is a cosine; the turns just outside the seven days are extrapolated.
- **Coarser:** the coast beyond the OpenStreetMap extract comes from the ~115 m depth grid.

## Screenshot review

- **Round 1:** scores bunched at 85-93, confidence cut off on the phone, best marker under the buttons, legend labels overlapping, dashed danger edge noisy. Fixed.
- **Round 2:** Cabo Burela ranked but off screen, two-column tablet sheet broken, curve labels under the hand, dark danger plate too pink, moon inverted in light mode. Fixed.
- **Round 3:** low confidence was repainting danger markers in white, and offline and long-day headlines overflowed. Fixed.

`screens/`: `m` 390x844, `t` 768x1024, `d` 1440x900.

## Known weaknesses

1. **The phone is dense.** Plate, sheet header and rule take about 46 % of the height at rest. The map keeps the rest, less the staff's 46 px.
2. **The hatching competes with the depth contours** where both are tight, and may shimmer on low-density screens.
3. **The tide appears twice** (staff and curve). That is the idea, but some people may see repetition.
4. **The index strip varies little** within a day, because it shows the best place at each hour.
5. **Ties are only named in the places list.** The map still numbers near-equal places 1, 2, 3.
6. **The hatching is finer than the wave grid.** Low confidence breaks the lines, but R9 also needs a low-resolution state inside the rías, which is missing.
7. **Not done:** search, favourites, geolocation, current, wind and temperature layers, Galician and English.
8. **Not tested:** real phones, sunlight, wet hands, screen readers, Firefox, Safari. Chrome only.
9. **Speed:** a repaint takes about 22 ms of script at 4x CPU slowdown, with the sheet closed, so 60 fps on a mid-range phone is not shown. The score lines are over half of it.

## Cost in MapLibre and React

Rough size, not a schedule.

| Part | Size | Note |
|---|---|---|
| Plate, sheet, readings, lists, themes | Medium | Plain React and CSS tokens. The sheet gesture needs the most care |
| Time rule and staff | Medium | Canvas components, portable almost as they are. Keep the time outside React state while dragging |
| Coast, contours, labels | Small | Standard vector layers, one style per mode |
| Engraved score | **Large, main risk** | A WebGL custom layer: score texture plus a fragment shader for line thickness. It should also fix the speed. Fallback: a raster tint with isolines |
| Markers | Small to medium | HTML markers; label collisions need own code or symbol layers |
| Danger edge | Small | A wide line layer under the coastline |
