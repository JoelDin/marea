# Review round 1: accessibility and performance

Date: 2026-12-27. Built from the working tree of that evening, which had changes not yet merged, in a separate copy.

| Area | Score |
|---|---|
| Accessibility | **7 / 10** |
| Performance | **6 / 10** |
| Overall | **6 / 10** |

**0 critical, 6 major, 11 minor.** The base is unusually good: keyboard, names, contrast, large text and reduced motion were built with care, and the map moves at 60 frames per second on a graphics card. Three things hold the scores down. A phone user who cannot pinch cannot zoom out. A screen reader hears nothing when the advice changes. And both performance gates of the project are red.

## How it was measured

- Production build, test server in mock mode, Chromium without a window, one page at a time, under the memory limit of the project. Lighthouse 13 with its mobile profile (processor slowed 4 times).
- **Renderer.** "Card" is the integrated Intel Iris Xe through Vulkan. "Software" is SwiftShader. The other card of the laptop was not used.
- Machine load (1 minute, 20 threads) was 2 to 5 during Lighthouse and 0.8 to 5.3 during the frame tests.
- The mock base map has two tiles, repeated here to fill the screen. A real map has more labels and roads.
- "Measured" is a number or an observed behaviour. "Judgement" is marked as such.

## Performance: measurements

### Lighthouse, mobile

| Run | Performance | Median | Blocking time, ms | Layout shift | Accessibility |
|---|---|---|---|---|---|
| `npm run check:lighthouse` (mock) | 73, 76, 78 | **76**, needs 85 | not printed | not printed | 100 |
| Same settings, second series | 78, 77, 76 | 77 | 127, 165, 208 | 0.46 | 100 |
| Mock, map on the card | 58, 76, 67 | **67** | 932, 225, 503 | 0.45 to 0.46 | 100 |
| Mock, map in software | 50, 51, 52 | 51 | 2316, 2257, 1636 | 0.45 to 0.46 | 100 |
| **Live, map on the card** | 80 (one run) | n/a | 438 | 0.107 | 100 |

First and largest paint were 0.9 s in every run. In the first two rows the browser has no WebGL, so the page says "Este dispositivo no puede dibujar el mapa" and **the map is not measured**.

Calculated, not measured: with the layout shift score of the live run, the second series would give 94 to 96, and the runs with the map on the card 75, 93 and 84.

### Size, `npm run check:size`

| Group | KB | Limit |
|---|---|---|
| Scripts before the first answer | 128.2 | 130 |
| Styles | 16.4 | 20 |
| Fonts | 57.7 | 60 |
| Service worker | 3.4 | 10 |
| **Scripts loaded later, all together** | **486.5** | **420** |
| Worker of MapLibre | 143.5 | 160 |

- First script, 396 KB before compression: React DOM 206, zod 31, shared package 23, score texts 22.
- Later scripts, compressed: map 300 (MapLibre is 974 of its 1,099 KB uncompressed), score worker 58, texts 27, ground worker 15, sheet 13, two parts of the configuration 9 and 8.

### Main thread while loading

Mock, card, processor slowed 4 times, first 6 s, one profile. Times include what each function calls.

| Work | ms |
|---|---|
| `ScoreLayer.upload`, with the packing and smoothing of `gl/frame.ts` | 348 |
| `sunMoonDay`, nearly all from `daysIn` in the dock | 134 |
| Creating the map engine | 54 |

The longest Lighthouse tasks were 293 ms (map on the card), 314 ms (software) and 251 ms (live).

### Frame time, ms

Time between frames; 16.7 is 60 per second. The two scripted gestures of pan and scrub last 4 s.

| Renderer, size, pixel ratio | Pan p95 / max | Zoom | Scrub | Jump of day |
|---|---|---|---|---|
| Card, 390x844, 3 | 16.7 / 50 | 16.7 / 17 | 16.7 / 17 | 16.7 / 17 |
| Card, 390x844, 3, processor slowed 4 times | 16.8 / 33 | 16.7 / 17 | 16.7 / 17 | **33.4 / 117** |
| Card, 1440x900, 1 | 16.7 / 17 | 16.8 / 17 | 16.8 / 17 | 16.8 / 67 |
| Software, 390x844, 1 | 16.8 / 67 | 16.8 / 33 | 16.7 / 17 | 16.8 / 33 |
| Software, 1440x900, 1 | 33.4 / 34 | 33.4 / 67 | 33.4 / 50 | 33.4 / 34 |

The dearer shader does not show on this card. It does in software on a desktop: 72 % of the scrub frames took longer than 20 ms. The slowdown applies to the processor only, so this is not a phone.

### Memory, lists and requests

| Measure | Result |
|---|---|
| Heap after collection, opening and closing places, dialogs and days | 17.2 MB at the start, 20.5 after 4 cycles, 21.8 after 15, 22.3 after 30. Nodes and listeners flat |
| Log with 1,001 entries | first rows in 193 ms, 60 rows drawn, 60 more on request |
| First visit | 133 requests, 879 KB seen by the page, including the copy the service worker keeps |
| Second visit | 4 requests, 1 KB. None in 20 s at rest |

The memory test lasted about 3 minutes, not 10. From cycle 22 the script no longer changed the day. Memory of the workers and of the card was not read.

## Accessibility: measurements

| Check | Result |
|---|---|
| axe, WCAG A and AA plus good practice | 0 violations in 126 combinations: 15 screens in calm and 6 in storm, three themes, land and boat |
| Keyboard, 390x844 and 1440x900 | Every control reached, ring always 3 px and never hidden by a panel. No trap |
| Keyboard journeys | Proposal, place, sheet up and down, search, species, land or boat, hour, day, mark, catch form: all can be completed |
| Hour slider | Arrows, Shift, Page, Home and End work, with a full spoken sentence. In danger it says so and leaves the index out |
| Alternative to the map | Ranked lists, search and a sheet with everything in text; each mark has a full name |
| Text contrast on real pixels | Home, place and list, land and boat in calm, land in storm, three themes: **no text under its limit** |
| Drawings on real pixels | Marks, kinds of place, harbour anchors and icons at least 3:1, except m1 and m2 below |
| Colour blindness, four simulations | Index readable by dots, wedge and number; danger by octagon, hatching and words |
| 200 % text, 390 px | Nothing lost; names wrap. The row of days slides sideways |
| 320 px, and 400 % zoom (320x256) | No sideways scroll on nine screens. See m3 |
| Targets | All at least 44 px, except three help buttons of 24 px, which is the AA minimum |
| Reduced motion | No animation, hour changes in one step, currents stop |
| Form errors | Field marked, message linked, focus moved to it. Escape asks before discarding |
| Language of the page | Changes with the setting |

## Critical

None.

## Major

**A1. On a phone there is no way to zoom out without a two-finger gesture.** WCAG 2.5.1 (A) and 2.5.7 (AA).
*Reproduce:* 390x844. No zoom button exists on the map or in "Capas del mapa"; at 1440x900 they do. Zooming with a keyboard works, but a phone has none. Moving the map also needs a drag: a tap only recentres when it falls near an edge, and it opens a place. Search does move the map, so counting the drag as a failure is a judgement; the zoom is not.
*Fix:* `map/controls/MapControls.tsx` hides the buttons unless the layout is tablet or desktop. DESIGN 9.12 already asks for "Acercar" and "Alejar" in the layers panel on phones: add them in `app/Dialogs.tsx`, with four buttons to move the map.

**A2. The advice changes and a screen reader is not told.** WCAG 4.1.3 (AA).
*Reproduce:* with a screen reader or a watcher on live regions, change "Desde tierra" to "En barco", or the species. The plate changes, also to "Esta semana no recomendamos salir en barco", and the only announcement is "Dibujando el índice…". Loading the page in a storm announces no danger either. DESIGN 9 asks for an alert when a danger is new.
*Fix:* in `home/Answer.tsx`, call `announce(view.spoken)` when the answer changes after the first one, and use an alert when its tone becomes danger.

**A3. With forced colours, choices lose their state.** Judgement on severity: no AA criterion names this mode, but Windows users with low vision depend on it.
*Reproduce:* emulate `forced-colors: active`. The chosen half of "Desde tierra / En barco", "Ahora / Esta semana", language and wind units looks like the other. That first pair decides the safety limits. The three confidence blocks all look empty, the chosen day is not marked, and map names become black blots.
*Fix:* the styles have no `forced-colors` rule. Add one in `styles/ui.css` and `map/map.css`: `Highlight` and `HighlightText` with `forced-color-adjust: none` for checked and pressed controls and filled blocks, and no text stroke on `.map-mark-label`.

**P1. The Lighthouse gate fails: 76, needs 85.**
*Cause, measured:* the strip "Datos de ejemplo" arrives after the first paint and pushes the whole screen down 20 px. That is 0.434 of the 0.46 of layout shift. People in live mode do not see it; people in demo mode do.
*Fix:* have the server write the mode into the page, so that `DemoStrip` in `app/Bars.tsx` has its place from the first paint. Do not leave the strip out of the test.

**P2. The gate does not measure the map, and with the map the target is missed.** 67 in mock and 80 in live, on a graphics card.
*Fix:* (1) start Chrome with WebGL in `tools/check-lighthouse.ts`, and fail if the page says that the map is not available. (2) Move `packFrame` and `maskFrame` from `map/gl/ScoreLayer.ts` to the score worker, and leave only the upload on the main thread. (3) Work out `daysIn` once in `map/dock/Dock.tsx`: `useRuleData` and `Days` each call it. Ask `packages/astro` only for sunrise and sunset there, without the moon.

**P3. Scripts loaded later: 486.5 KB, limit 420.** The project's own gate exits with an error.
*Fix:* the check adds up every file, so splitting does not help; only removing does. zod is in the page and again in both workers (32 KB uncompressed each): check the data once, in the page. The configuration is in the page and again in the score worker (72 KB uncompressed there). These may not cover the 66 KB, because MapLibre is most of the total. It also helps to report what one visitor downloads: the three languages always arrive together in `i18n/later.ts`.

## Minor

- **m1. In the red theme the danger octagon of the plate has no "!".** It is a plain red shape (1.0:1). `--icon-cut` is `--c-danger`, the colour of the octagon itself. Set it to `--c-face` in the night rule of `styles/ui.css`, near line 919, and for `.ui-safety`.
- **m2. The "poca confianza" sample in the night legend measures 2.87:1**, under 3:1 (WCAG 1.4.11). Use a lighter stop. `map/controls/Legend.tsx`.
- **m3. At 400 % zoom the catch log has 36 px for its list**, because its two buttons stay fixed; without the example strip there would be a little more. WCAG 1.4.10. Let the foot scroll when the height is under 400 px. `log/log.css`.
- **m4. Every address has the title "Marea".** WCAG 2.4.2. Write "Mejores zonas · Marea", and so on, in `app/router.ts`.
- **m5. Closing a place does not return the focus to what opened it**, as DESIGN 9.7 asks. It goes to the title of the home sheet, whose own opening takes it. `ui/sheet.tsx`.
- **m6. Headings.** The map screen has two of level 1. The log, settings and about have none on phones, because the first is in the part that is switched off. `app/Shell.tsx`, `app/View.tsx`, `log/LogView.tsx`.
- **m7. The help button sits inside its heading**, which is read "Índice de condiciones Qué es el índice de condiciones". Put it beside the heading. `sheet/Top.tsx`.
- **m8. Tab order.** "Ir a mi posición" is last, after all the marks, although it sits beside the other buttons. DESIGN 9 puts it after "Más". `map/MapView.tsx`.
- **m9. The compact plate cuts the place at 320 px and with wide text spacing** ("Punta de Mor…"). WCAG 1.4.12. Let it wrap to two lines. `styles/shell.css`.
- **m10. The buttons move while the page loads in live mode:** 0.094 of the 0.107 of layout shift; 0.1 is the recommended limit. Move them with `transform`, or give the sheet its height before they are drawn. `styles/shell.css`, `.app-controls`.
- **m11. Language names have no `lang`**, so "Galego" and "English" are read with a Spanish voice. WCAG 3.1.2. `app/Settings.tsx`.

## Not tested

- A real phone: touch, heat, battery, frame rate and memory. A real screen reader (TalkBack, VoiceOver, NVDA): names and announcements come from the browser's accessibility tree and a watcher on live regions. Voice control and switches.
- Ten minutes of continuous use, and the memory of workers and card.
- Frame rate with the real base map, the aerial photo or the wind and wave layers. Live mode beyond one Lighthouse run.
- Contrast over the aerial photo and the temperature layer, and of the danger hatching over real sea.
- Forced colours in Windows itself. Tablet, and a phone on its side, for accessibility.

## What would raise the scores most

A1, A2 and A3 are small changes and would put accessibility near 9. For performance, P1 is one change, and moving the frame preparation to the worker is the one that people on slow phones would notice.
