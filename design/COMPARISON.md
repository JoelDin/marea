# Comparison of the three prototypes

Date: 2026-12-27. **Decision: build B, "Instrumento de puente", with three grafts.** The system itself is in `../DESIGN.md`.

## How it was judged

Each prototype was driven again in headless Chrome 390x844 (2x), 768x1024 and 1440x900, in three themes, four states and three sheet positions: 324 captures, plus a scrubber drag, a Tab walk, slider keys and measurements read from the rendered page. The authors' screenshots and figures were not used. No prototype logged a console error.

Not tested: a real phone, real sunlight, wet hands, a screen reader, or real anglers. "Bright sun" is judged from contrast, stroke weight and type size.

## Measurements at 390x844, light, normal

| | A | B | C |
|---|---|---|---|
| Map band between the panels, sheet low | 48.5 % | 52.8 % | 68.1 % |
| **Map really clear**, after removing text, controls, legend and staff | 43.9 % | about 43 % | 45.8 % |
| Smallest interface text | 12 px | 14 px | 12 px |
| Interactive targets under 44 px, any sheet position | 0 | 0 | 0 |
| Lowest text contrast found in HTML, light / dark / red | 7.35 / 8.28 / 5.21 | **4.46** / 6.06 / 5.12 | 4.67 / 4.97 / 4.64 |
| Dragging, CPU slowed 4x, sheet low: median / 95th percentile frame | 16.7 / 50 ms | 16.7 / 50 ms | 16.7 / 100 ms |
| Same, sheet half | 16.8 / 50 ms | 16.7 / 67 ms | **33.3** / 100 ms |
| Tab stops before the time control | 15 | 12 (skip link first) | 12 (skip link first) |

- C's 68 % is misleading: its headline is typeset on the sea, so it hides the map as much as a panel would. **The three leave almost the same usable map.** The app must do better than all of them.
- B's figure is worked out from painted areas, because its staff canvas is wider than what it paints.
- B's 4.46 is the white "1" on the orange marker, just under 4.5.
- Contrast covers HTML text over an opaque background. Text painted in a canvas was judged by eye.
- All three miss a steady 60 fps: the medians are fine, the slow frames are not.

## Scores

| Criterion | A | B | C | Evidence |
|---|---|---|---|---|
| Five-second answer | 8 | **9** | 8 | B's hours are the largest thing on screen. A shows two indexes at once (83 and 79). C reads as a clear sentence |
| Map as hero | 6 | 6 | **7** | Table above |
| Bright sun | 7 | **9** | 6 | B: white, black, 2 px rules, 58 px figures. C: soft blue-greys, thin grey contours |
| One-handed reach | 6 | **8** | 5 | C puts species, theme and layers in the top corners; A its settings. B keeps controls above the sheet |
| Score, depth and light kept apart | 4 | 6 | **8** | A draws score and depth as the same kind of curve. B's stripes cross the contours. C uses tint for score and line for depth |
| Danger | 8 | **9** | 7 | B's whole plate turns red with an octagon. C keeps a calm page under a thin strip |
| Honesty about uncertainty | **9** | 7 | 5 | A shows "≈75", a range, "Quizá" and "Seguridad sin comprobar". C keeps an exact 74 and "Buenas condiciones" at very low confidence |
| Red mode | 8 | 8 | 7 | A and B stay readable by line and shape. C's pure red has the least range |
| Typography and craft | 8 | 8 | 8 | All three are careful |
| Distinctiveness | **9** | 8 | 7 | A is a chart; B an instrument. C is close to a good weather app |
| Cost and frame rate in MapLibre | 4 | **7** | 7 | A needs coastal lines precomputed per region and restyled per segment. B becomes a shader once its stripes go. C's hillshade changes with the hour |
| Accessibility | 8 | 7 | **8** | Table above |
| **Total / 120** | **85** | **92** | **83** | |
| **Mean** | **7.1** | **7.7** | **6.9** | |

## Three weakest things on screen

**A, Carta grabada**
1. Score lines and depth contours look alike, and rings around islets read as shoals.
2. The legend is a five-line box over the map, in 12 px type.
3. The ochre land is the most saturated area, so the eye goes to where nobody fishes.

**B, Instrumento de puente**
1. Horizontal score stripes cut across contours and coast; the map looks scanned.
2. The staff takes 46 of 390 px and repeats the tide curve.
3. There is no view of the week: Thursday is found only by dragging through it.

**C, Luz atlántica**
1. The coast is one even green band with four spots at "74"; it tells little.
2. A demo button, a "now" button, a legend and a wind rose crowd the lower map, and cover markers at half height.
3. In danger the headline stays in ordinary ink and the red strip is thinner than the headline.

## Why B

The user stands outdoors, one hand free, and asks "can I go, when, where". B answers in the largest type and strongest contrast, and in danger the answer itself changes form. Its weak points are in the map drawing, which is being rewritten for the graphics card anyway. A's weak point is its main idea. C's strengths can be moved without its softness.

## Grafts: three, no more

1. **From C: the score as a smooth tint, with dots for good conditions and gaps for low confidence.** It replaces B's stripes. Depth contours become the only lines on the water, and one fragment shader draws it all.
2. **From A: the row of seven days with each day's best hours, or "peligro".** It fixes B's missing week. In a stormy week it is the most useful row on the screen.
3. **From A: honest numbers.** Low confidence gives "≈75" to the nearest 5 and "Quizá", never an exact figure. If waves are missing the app says safety is not checked and suggests nothing. A still suggested a window there; Marea will not.

## Left out on purpose

- C's sun-lit relief: subtle at midday, costly per frame, and it competes with the score.
- A's live soundings: attractive, but they add numbers to a map that already has index numbers. Depth now is in the sheet.
- A's ochre land and both serif families: a second voice would weaken the instrument.
- C's "Mar practicable" and B's "Sin aviso de mar". Both can be read as "safe". See the safety copy in `DESIGN.md`.
