# C. Luz atlántica: notes

## Concept

The map is lit by the real sun of the hour being viewed. Azimuth and altitude are computed, then used to shade the real relief on land and seabed. At noon the light is flat and grey. At dusk the water goes cold and lead-coloured while slopes facing the sun turn warm. At night the relief almost disappears. Scrubbing moves that light, so the hour is felt before it is read.

- **Headline on open water.** The answer is typeset on the sea at the top, like the title of a nautical chart. There is no card.
- **One sentence leads.** Safety line, then when and where, then tide, then confidence.
- **Two colour territories.** Light: blue and cold rose, OKLCH chroma 0.05 or less. Index: yellow to green (gorse to kelp), chroma 0.06 or more. No hour can look like a score.
- **Danger removes the index.** Numbers, heat and ranking disappear; the coast is hatched and the headline changes.

## Palette

Water / land / paper in OKLCH (L, C, H), interpolated in OKLab by sun altitude.

| Hour | Light mode | Dark mode |
|---|---|---|
| Night | .76 .030 244 / .825 .012 245 / .94 .008 244 | .175 .028 248 / .255 .012 250 / .205 .014 248 |
| Blue hour | .785 .036 250 / .845 .014 252 / .945 .009 250 | .215 .044 262 / .29 .018 265 / .22 .02 262 |
| Dawn | .86 .024 240 / .905 .024 15 / .968 .006 20 | .27 .032 240 / .345 .024 12 / .24 .01 250 |
| Day | .885 .020 225 / .93 .004 200 / .982 .003 220 | .315 .03 228 / .415 .006 225 / .26 .012 228 |
| Dusk | .805 .018 262 / .87 .03 45 / .96 .008 40 | .24 .02 262 / .335 .024 42 / .228 .008 260 |

Red mode does not change with the hour. Green and blue are zero in every pixel, checked on 192 PNG captures. The JPEGs in `screens/` show slight colour bleed from compression.

**Contrast, worst value over 24 h** (computed from the flat palette in 10-minute steps; relief shading shifts it slightly):

| Pair | Light | Dark | Red |
|---|---|---|---|
| Main text on water | 8.02 | 11.21 | 5.25 |
| Main text on land | 10.01 | 7.61 | 4.92 |
| Main text on paper | 14.38 | 13.63 | 5.25 |
| Secondary text on water | 5.08 | 7.33 | 4.64 |
| Secondary text on paper | 9.1 | 8.92 | 4.64 |
| Secondary text on strip header | 7.91 | 7.5 | 4.52 |
| Control borders on paper | 5.84 | 4.46 | 3.19 |
| Coastline on water | 5.73 | 5.16 | 3.46 |
| Warning text on its block | 7.91 | 6.23 | 5.25 |
| Warning mark on water | 3.81 | 4.09 | 5.25 |
| Focus ring on water | 4.38 | 9.59 | 5.25 |
| Number on index chip | 4.67 | 4.65 | 4.60 |

Text needs 4.5, meaningful graphics 3.

**Index scale.** Equal steps in OKLab. Light mode: pale yellow to dark green. Dark mode: dark green to gorse yellow. Red mode: dim to bright red. Difference per 10 points between 40 and 90 is 0.078 to 0.090 in light and dark, normal and simulated protan, deutan and tritan vision, and 0.062 to 0.071 in red. Colour is always paired with a number, and with dots from 65 and larger dots from 80.

## Type

Piazzolla (serif, sturdy at small sizes) for sentences, headings and sea names. Archivo for interface, numbers and towns. Tabular figures.

| Use | Phone | Desktop |
|---|---|---|
| Headline | 29/31, 680 | 38/40 |
| Index numeral | 62, 720 | same |
| Section | 21/25, 680 | same |
| Reading sentence | 18/24 Piazzolla 560 | same |
| Body | 15.5 to 16 | 16 to 16.5 |
| Notes | 13.5/20 | same |
| Smallest (depth labels) | 11.5 | same |

## Spacing, shape, motion

- Steps 4, 8, 12, 20, 32. Side margin 20 on phone, 32 above. Corner radius 3. No shadows, no blur.
- Targets are at least 44 px; checked by script at 390, 768, 1440, 320 and 844x390.
- Light, tide buoy and foam width (wave height) follow the scrubber directly. Sheet moves in 220 ms, map reframing in 260 ms, time jumps in 420 ms. With reduced motion all of these jump.
- The scrubber snaps to high and low water, sunrise, sunset and now.

## Components

Conditions line (circle, diamond, triangle, dashed square), headline, five-step confidence bars, spot plate (rank and index, ties share a rank), index ruler, time strip with day tabs, sheet with three positions, tide curve, factor list (solid bar for, dashed bar against), almanac table, window list, sun and wind rose, option panel, 15 line icons on a 24 grid.

## Verification

Screenshots at the three sizes and three modes, several rounds. Fixed along the way: map tinted pink all over at dusk, index chips failing AA in red mode, controls covering the header with the sheet full, duplicate numbers, text selected while dragging, map framed with a stale sheet height, boat mode scoring points too close to shore, danger text suggesting a window already past.

Scripted checks: drag, tap, arrow keys, day tabs, sheet drag, Escape, panels, tap on sea, no external requests, no horizontal overflow. 648 combinations of size, mode, state, hour and sheet position ran with no console errors or warnings. Not tested: a real phone, sunlight, a screen reader, Firefox or Safari.

## Known weaknesses

1. **Speed.** In headless Chrome at 390x844, 2x, scrubbing gave a median frame of 17 to 33 ms between runs, with a 95th percentile of 33 ms. That does not hold 60 fps. The canvas redraws everything; WebGL should solve it, but that is untested.
2. **The light is subtle at midday and under cloud.** Someone who never scrubs may not notice the idea.
3. **Low index values in light mode at night** have weak colour contrast against the water (1.85 at index 70). The number and dots carry the meaning.
4. **Neighbouring zones look alike.** Most of the coast reads as one green band. Honest given the 8 km model, but not very informative.
5. **Red mode has little range.** Hierarchy depends on size and weight, and text sits just above 4.5.
6. The headline takes about a quarter of a phone screen. Short landscape phones have very little map.
7. Tide labels can touch the curve, and the strip hides a label close to the needle. Current labels can sit under a spot plate.
8. The sun mark on the rose has no visible caption.

## Cost in MapLibre and React

Estimates, not measured. In focused working days for one developer:

- **Base map and light, 3 to 4.** Vector coast, contours and labels are standard. MapLibre `hillshade` takes a light direction, which covers most of the effect; warm and cold sides use its highlight and shadow colours. EMODnet must be encoded as terrain tiles. Check that updating paint on every scrub frame stays smooth.
- **Index layer, 3 to 4.** Custom WebGL layer: static factors in a texture, hourly factors as uniforms, scale and dots in the shader. This is what makes scrubbing cheap.
- **Headline mask and camera padding, 1.** `setPadding` plus an overlay.
- **Time strip, 2.** Keep it as a canvas component; port the slider semantics.
- **Sheet, panels, states, 4 to 5.**
- **Theme, 1 to 2.** Palette function shared by CSS variables and map paint.

About 14 to 18 days. Main risk: custom layer and hillshade in red mode, where nothing may leak green or blue.
