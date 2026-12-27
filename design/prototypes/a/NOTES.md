# Direction A: Carta grabada

## Concept

The chart is the instrument. Three chart conventions carry the interface:

1. **More ink, better conditions.** Water lines run parallel to the coast, as on engraved charts. Their thickness and tone are the conditions index. The same mark appears in the legend, ranking, sheet and scrubber.
2. **Solid is known, broken is doubtful.** Dashes mean medium confidence, dots mean low. The rule covers the confidence sample, the tide curve beyond 72 h, markers, water lines and approximate coast.
3. **Live soundings.** The numbers at sea are chart depth plus tide at the chosen hour, in whole metres.

Danger has its own ink (chart magenta, near crimson), used for nothing else. It removes index, ranks and recommendations for those hours.

The graduated border is a scale: each block is one minute of latitude, one nautical mile.

## Palette

| Token | Day | Night | Red |
|---|---|---|---|
| Panel | `#fcfdfc` | `#0d1920` | `#000000` |
| Sea | `#f7faf9` | `#0a141a` | `#000000` |
| Land | `#ecd9a0` | `#2b2a1f` | `#200200` |
| Ink | `#12222d` | `#e8eeee` | `#ff4d40` |
| Second ink | `#465763` | `#a3b4bc` | `#ec3a2e` |
| Isobath and water names | `#3a5f77` | `#86a9bb` | `#e8382c` |
| Danger | `#a30d3f` | `#ff8fa8` | `#ff4d40` |

| Contrast | Day | Night | Red |
|---|---|---|---|
| Ink on panel | 15.9 | 15.2 | 6.4 |
| Ink on land | 11.6 | 12.3 | 6.0 |
| Ink on tide fill | 10.6 | 8.2 | 4.8 |
| Second ink on panel | 7.3 | 8.3 | 5.2 |
| Isobath on sea | 6.5 | 7.5 | 5.0 |
| Danger on panel | 7.7 | 8.3 | 6.4 |
| Text on danger block | 7.8 | 9.3 | 6.4 |
| Control border on panel | 4.1 | 4.6 | 3.9 |

Index scale, 7 bands (<30, 30s, 40s, 50s, 60s, 70s, 80+):

- Day: `#e8edbf #afd59e #71bb94 #3f9c90 #1b7b87 #0a5a78 #183860`
- Night: `#23364f #24576d #257b83 #3f9f8c #74c089 #bada86 #fcf1aa`
- Red: `#430002 #640005 #87000a #ac0311 #d1131d #f32e2e #ff5a4c`

Built with equal lightness steps in OKLCH. Lightness stays monotone under simulated protanopia, deuteranopia and tritanopia. OKLab steps: 0.10 to 0.13 day, 0.11 to 0.14 night. Red has about 0.09 (last step uneven) and leans more on thickness: 0.4 to 3.7 px. The weakest bands fall under 3:1 against the sea on purpose; markers and lists give the number.

## Type

Besley (a Clarendon, sturdy in sun) for figures, places and headings; its italic for water names. Archivo at 90 % width for everything else, with tabular figures.

Sizes in px: 38 index, 36 summary index, 25 answer, 18 name and time, 17 section, 15.5 sentence, 14.5 table, 13 to 14 secondary, 12 legend and strip. Isobath and latitude labels are 10.5, the minimum.

## Spacing

Base 4 px, with optical exceptions. Side margin 16 px on phone, 24 px on wider panels. Rows about 50 px. Targets at least 44 px. Hairlines divide; there are no shadows or rounded cards.

## Motion

- Dragging time moves the tide paper under a fixed needle; map, soundings and values follow.
- "Ahora" and the day buttons travel through the hours in 420 ms, so the tide is seen changing.
- The sheet moves in 240 ms.
- Reduced motion turns the jumps and transitions off.

## Components

Summary, danger block, status strip, chart, spot marker (rank plus index), crossed marker, live legend, zoom, tide strip with index comb and best-window bracket, day buttons, three-position sheet, index and confidence pair, tide curve, conditions table, factor bars (length is weight, fill is fit), ranking row, mode and state menu, line icons on a 24 px grid.

## Layouts

- 390x844: summary, map, collapsed sheet, scrubber, days. The sheet always sits above the scrubber.
- 768x1024: same order; half and full sheets use two columns.
- 1440x900: answer and ranking left, map centre, sheet right, whole week along the bottom.

## Checked

Headless Chrome, three sizes and three modes, in three review rounds. Scripted: strip drag, sheet drag, sea and land taps, strip keys, Escape, no external requests. Not tested: a real phone, sunlight, a screen reader, pinch, reduced motion, or people on the five-second question.

Main fixes from the reviews: vague headline, windows over-precise at half hours, zoom over the selected marker, duplicate index in the sheet, broken tablet columns, legend covering the half-height map, wrong wording at night, sheet drag lost with a mouse.

## Known weaknesses

- Water lines and isobaths are both thin curves. Inside the coloured band, isobaths take effort to read. **This is the main risk; test it first.**
- Rings around islets can look like depth contours.
- Conditions are similar along 12 km of coast, so ties are common ("1, 1, 1, 1, 5, 5, 7"). Honest, but it reads oddly.
- At half height on a phone the tide curve is only partly visible, and the colour legend is hidden.
- In low-confidence mode the window is still suggested ("Quizá hoy") while waves are missing. The product may prefer to suggest nothing.
- Red mode has one hue: danger relies on the solid block, hatching, crossed markers and words.
- Speed: median frame about 27 ms (collapsed) and 34 ms (half) with 4x CPU throttling in headless Chrome. That misses 60 fps.
- At 320 px wide the half-height map is small.
- Safety limits (2.5 m, 60 km/h) are demo values without an official source.
- No species, method or shore/boat controls, search, favourites, catch log or layer toggles. Spanish only.

## Cost in MapLibre and React

My estimates, for one developer who knows both:

| Piece | How | Days |
|---|---|---|
| Base style, three modes | Vector tiles, own style, light terrain contours | 2 to 3 |
| Isobaths and live soundings | GeoJSON or PMTiles; label from depth plus tide, updated per step | 2 |
| Water lines | Precomputed lines cut into ~110 m segments; width and colour by `feature-state` | 3 to 4 |
| Smooth tint | Canvas source | 1 to 2 |
| Tide strip | One canvas component plus an accessible slider | 3 |
| Sheet, tables, curve, states | React and SVG | 5 to 6 |
| Markers, ranking, layouts | HTML markers | 2 to 3 |

Total: 18 to 23 days. If `feature-state` misses 60 fps, add 4 to 6 days for a custom WebGL layer with a score texture.

Check two things early: whether the chosen MapLibre version accepts data-driven `line-dasharray` (if not, use one layer per confidence level), and the size of the water lines for all of Galicia, since they must be precomputed per region.
