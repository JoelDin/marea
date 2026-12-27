# Marea design system

Direction: **Instrumento de puente** (a ship's bridge instrument). Why it won: `design/COMPARISON.md`. Values: `design/tokens.css`. If this file and the tokens disagree on a value, the tokens win.

Spanish in this file is final copy. `{braces}` are parameters. Galician and English follow the same rules.

---

## 1. Principles

1. **Safety, when, where, tide, confidence.** Always in that order, always without a tap.
2. **One clock.** The hand sets the hour; map, staff, curve and figures obey it.
3. **Large figures, plain words.** If it cannot be read at arm's length in the sun, it is not done.
4. **Danger changes the form, not just the colour.** The plate is replaced, the index is withdrawn, the coast is hatched.
5. **Never sharper than the data.** Doubt is drawn as gaps and written as "≈" and "quizá".
6. **The map keeps the space.** Every control earns its place over it.
7. **Nothing moves unless time, place or water moves.**

---

## 2. Layout

Base unit 4 px. Safe areas (`--safe-*`) are **added** to the heights below. Use `100dvh`, never `100vh`.

| | Phone, under 700 | Tablet, 700 to 1099 | Desktop, 1100 and up |
|---|---|---|---|
| Side margin `--gutter` | 16 | 24 | 24 |
| Answer plate | full width, 120 high | full width, 120 | 480 x 152, top left beside the staff |
| Plate in danger | 136 | 132 | 480 x 176 |
| Plate when the sheet is half or full | 64 | 64 | unchanged |
| Tide staff | 22 wide | 44 | 56, full map height |
| Detail | bottom sheet | bottom sheet, two columns | right panel, 416, full height |
| Dock (reading, rule, days) | 172 = 48 + 72 + 48 + lines | 196 | 196, up to the panel |
| Dock when the sheet is half or full | 124, no days | 148, no days | unchanged |

**Map share at 390x844, sheet low.** The band between panels is 496 px, 59 % of the screen. In a layout mock, 51 % stayed clear after the staff and the control row; the legend and the locate button take about 2 % more. **Acceptance: at least 48 % clear with the sheet low, and at least 300 px of map height with a normal half sheet.**

**Short landscape phones** (height under 500): plate 64, dock 124, and the sheet becomes a 360 px panel on the right. The staff is hidden.

**320 px wide and 200 % text:** the plate grows, the window and place stack, the "Ahora" label becomes its icon. Nothing is cut off; the page never scrolls sideways.

### 2.1 Main phone screen

```
┌──────────────────────────────────────┐ safe area above
│ ≈ Mar dentro del límite: 1,4 m  40 min│ safety line, age
│ 16–18 h   Mejor hoy                   │ window 56 px
│           Cabo de San Cibrao          │ 120
│ ▮▮▯ Confianza media · Marea subiendo  │
├─┬────────────────────────────────────┤
│▪│            100                     │
│ │   Mar Cantábrico                   │
│▪│        50 ~~~~~~~~~                │ map, 496
│ │    ·:·:(2)·:·:·    ·               │ tint + dots = index
│▪│◄2,7 m ▲ ·:·:·:·:(1) 81             │ staff flag = tide now
│█│    ~~~coast~~~~~~~                 │
│█│    Xove                       (⌖)  │ locate
│█│ ▁▂▄▆ Índice                        │ legend
│█│[Lubina · costa ⌄]   (⌕) (≡) (⋯)    │ species, search, layers, more
├─┴──────────────── ▬ ─────────────────┤
│ 81  Cabo de San Cibrao             ⌃ │ sheet, low: 56
├──────────────────────────────────────┤
│ 16:30  Marea subiendo, 2,7 m  [Ahora]│ reading 48
│        pleamar 18:59, en 2 h 29 min  │
│  ╱▔▔╲    ┃╱▔▔╲▒▒▒▒▒╱▔▔╲▒▒            │ rule 72: tide, night,
│ ▂▂▂▃▃▃[▆▆┃▆]▃▃▃▂▂▂▂▃▃▃▂▂  15  18  21 │ index strip, hours
│ hoy  │lun 28│mar 29│mié 30│jue 31│…  │ days 48
│16–18 │ 8–10 │17–19 │17–19 │peligro│   │
└──────────────────────────────────────┘ safe area below
```

The hand sits at 38 % of the rule's width on phones, so more future than past is visible. On desktop the whole week fits when the rule is over 1,000 px; then the hand moves and the rule stays.

### 2.2 Half sheet

```
│ ≈ Mar dentro del límite: 1,4 m       │ plate, 64
│ Mejor hoy  16–18 h  Cabo de San Cibrao│
├─┬────────────────────────────────────┤
│█│ map, about 312, recentred on the   │
│█│ chosen point; controls stay above  │
│█│ the sheet; legend hidden           │
├─┴──────────────── ▬ ─────────────────┤
│ Cabo de San Cibrao        ☆  ⌃  ✕    │ sheet, 41 % = 344
│ Cabo rocoso · acceso no comprobado   │
├──────────────────────────────────────┤
│ Índice de condiciones │ Confianza    │
│ 81  de 100            │ Media ▮▮▯    │
│ ▁▁▂▂▃▄▅▆▇█  ▼         │ oleaje a 17 km│
│ Ayudan la marea y el oleaje. Resta   │
│ la luz de pleno día.                 │
├──────────────────────────────────────┤
│ 16:30  Marea subiendo, 2,7 m  [Ahora]│ dock, 124
```

### 2.3 No safe window this week (`noSafeWindow`)

This is a main screen. The sheet opens at half on its own, with the outlook instead of a spot. The plate stays full height.

```
┌──────────────────────────────────────┐
│█ ⯃  Esta semana no recomendamos   ███│ plate, 136, solid danger
│█    pescar desde costa            ███│
│█ Olas de hasta 5,7 m. Nuestro límite,█
│█ no oficial, es 2,5 m.  hace 40 min  █
├─┬────────────────────────────────────┤
│█│  coast hatched, ⯃ on each spot,    │ map, 240
│█│  no index tint anywhere            │
│█│ [Lubina · costa ⌄]  (⌕) (≡) (⋯)    │
├─┴──────────────── ▬ ─────────────────┤
│ El mar, día a día                    │ sheet, 344, scrolls
│      ╱▨▨▨╲                           │ wave height, hatched
│   ╱▨▨▨▨▨▨▨▨╲___▨▨▨                   │ over the limit
│ - - límite 2,5 m - - - - - -◆- - - - │ ◆ calmest hour
│ dom  lun  mar  mié  jue  vie  sáb    │
│ Ninguna hora segura en los próximos  │
│ 7 días. Lo más calmado: 2,4 m, el    │
│ domingo 3 a las 9:00, con más mar    │
│ justo antes y después.               │
│ ──────────────────────────────────── │
│ ◷ Marea y luz de hoy               › │
│ ⌂ Zonas menos expuestas al oleaje  › │
│ ◔ Avisarme cuando baje             › │
│ ▤ Mis capturas                     › │
├──────────────────────────────────────┤
│ 16:30  Marea subiendo, 2,7 m  [Ahora]│
│ rule with the danger hatch           │
└──────────────────────────────────────┘
```

**Rules for this screen**

- Order: why, how long, when it eases, what is still useful.
- `firstUsable` set: "Podría quedar por debajo del límite el {día} a las {hora}. Vuelve a mirarlo antes de ir." It is never called a window or a recommendation.
- `calmest` under the limit but blocked by its neighbours: use the text in the sketch. Over the limit: "Lo más calmado: {h} m, el {día} a las {hora}. Sigue por encima del límite."
- `trend`: "El mar va bajando." / "El mar sigue subiendo." / "El mar sigue igual." Omit when unknown.
- **Zonas menos expuestas al oleaje** lists ports and inlets by distance. No index, rank, colour or time. First line, always: "Esto no es una recomendación. Solo mira la forma de la costa frente al oleaje del {rumbo}; no sabemos cómo rompe allí." Omit the row if exposure is unknown **or if an official coastal warning is active**.
- **Marea y luz de hoy** opens the tide curve, sunrise, sunset and moon, with no advice.
- No green, no index numeral, no "least bad" spot. No button suggests switching to a boat; the species control remains available as always.
- Desktop: the same outlook fills the right panel.

---

## 3. Colour

Three themes match `THEMES`: `light`, `dark`, `night` (red). Set `data-theme` on `<html>` before the first paint. "Sistema" chooses light or dark, never night. From 1 h after sunset the app may offer night mode once, in a toast; it never switches alone.

| Token | Light | Dark | Night | Use |
|---|---|---|---|---|
| `--c-face` | `#ffffff` | `#070d11` | `#000000` | Panels |
| `--c-face-2` | `#e9eef0` | `#16222a` | `#210000` | Notices, pressed rows |
| `--c-ink` | `#07161f` | `#f1f6f7` | `#ff4a3a` | Text, figures, icons |
| `--c-ink-2` | `#40525d` | `#a7b8c0` | `#f53626` | Secondary text, also disabled |
| `--c-rule` / `--c-rule-2` | `#07161f` / `#b9c5ca` | `#d7e1e5` / `#2c3d47` | `#e01e10` / `#4d0000` | 2 px structure / 1 px dividers |
| `--c-edge` | `#6c7d87` | `#6d828d` | `#c8180c` | Field and control borders |
| `--c-accent` | `#c43a00` | `#ff7a3d` | `#ff4a3a` | The hand, "ahora", the chosen spot. **Nothing else** |
| `--c-danger` / `--c-danger-text` | `#a80f1c` | `#c4141f` / `#ff8f80` | `#ff4a3a` | Danger only |
| `--c-caution` | `#ffe08a` | `#4a3800` | `#210000` | Caution line |
| `--c-tide` | `#0a5573` | `#176f92` | `#4a0000` | Water in staff and curves |
| `--c-factor` | `#0a5573` | `#6cc5e6` | `#f53626` | Factor bars |
| `--c-focus` | `#0b57d0` | `#9fd0ff` | `#ff7a6c` | Focus ring |

### 3.1 Measured contrast

A script read `tokens.css` and tested 22 text pairs (4.5:1) and 24 graphic pairs (3:1) in each theme. **138 checks, 0 failures.**

| | Light | Dark | Night |
|---|---|---|---|
| Ink on face | 18.4 | 17.9 | 6.3 |
| Second ink on face / face 2 | 8.1 / 7.0 | 9.5 / 7.9 | 5.4 / 5.1 |
| Accent text on face | 5.3 | 7.5 | 6.3 |
| Text on danger plate | 7.6 | 6.1 | 6.3 |
| Danger text on face / sea | 7.6 / 6.8 | 8.8 / 8.3 | 6.3 / 6.3 |
| Text on caution | 14.2 | 8.8 | 5.9 |
| Text on tide fill | 8.2 | 5.6 | 4.9 |
| Map label on sea / land | 16.4 / 11.7 | 16.9 / 11.7 | 6.3 / 5.9 |
| Sea name on sea | 6.6 | 9.6 | 5.4 |
| **Lowest text pair** | **5.31** accent on face | **5.64** text on tide | **4.87** text on tide |
| **Lowest graphic pair** | **3.37** accent on land | **4.03** edge on face 2 | **3.27** contour on sea |

**Pairs that are not allowed**

- **Text on a score colour.** Index numbers are ink on face, next to a swatch. Ink or face on the score scale drops to 4.39 in light and 2.53 in night.
- Accent directly on the tide fill (1.5 in light, 2.2 in dark). The hand has a 2 px face-coloured casing on each side.
- Accent text on the night band. The word "ahora" gets a face-coloured halo.
- The tide fill alone as a boundary in night mode (1.3). The curve always has a 2 px `--c-ink` top edge.
- Second ink on the map. Map text uses `--map-label` or `--map-label-sea`, with a halo.

### 3.2 Index scale

| Index | Light | Dark | Night |
|---|---|---|---|
| 0 | `#efeabc` | `#0f2c2a` | `#360304` |
| 10 | `#dad99b` | `#024138` | `#480506` |
| 20 | `#c4c97e` | `#005643` | `#5b0909` |
| 30 | `#aab966` | `#0b6b4a` | `#6f0d0d` |
| 40 | `#90a853` | `#2b7f4e` | `#831312` |
| 50 | `#759845` | `#4b9452` | `#981916` |
| 60 | `#5a883c` | `#6ba755` | `#ad201c` |
| 70 | `#407737` | `#8dba5b` | `#c22822` |
| 80 | `#276634` | `#b0cd64` | `#d73229` |
| 90 | `#0f5531` | `#d2df73` | `#ec3d31` |
| 100 | `#00442c` | `#f3f287` | `#ff493a` |

Interpolate the 11 stops in OKLab to the 256-colour table for `ScoreLayer.setPalette`. Light gets darker as it improves; dark and night get brighter.

**Colour vision check** (Machado 2009, full severity). Figures are the smallest and largest OKLab step between neighbouring stops.

| | Light | Dark | Night |
|---|---|---|---|
| Normal | 0.059 to 0.062 | 0.068 to 0.072 | 0.044 to 0.049 |
| Protanopia | 0.055 to 0.061 | 0.060 to 0.075 | 0.035 to 0.042 |
| Deuteranopia | 0.058 to 0.063 | 0.066 to 0.074 | 0.044 to 0.048 |
| Tritanopia | 0.055 to 0.063 | 0.058 to 0.075 | 0.012 to 0.052 |
| Lightness always in one direction | yes | yes | yes |

- **Night is weaker under tritanopia:** at least one step nearly vanishes, partly because the simulation leaves the screen's range. Dots and numbers carry the reading.
- **Danger red is close to some greens** for protan and deutan vision (OKLab distance 0.024 to 0.055), and equal to the top of the night scale. So danger is always hatching, octagon and words, and the tint is removed beneath it.

### 3.3 Second cue: dots, gaps and hatching

Screen-space patterns in the score shader. Sizes in CSS px; they do not scale with zoom.

| Meaning | Pattern |
|---|---|
| Index under 60 | Flat tint |
| 60 to 74, "buenas" | Dots of radius 1.2, on a 10 px staggered grid, colour `--score-dot` |
| 75 and over, "muy buenas" | Same grid, radius 2.2 |
| Confidence high or medium | Continuous tint |
| **Confidence low** (band `low`, including enclosed rías) | Fine horizontal gaps in the tint, which fade at the edge of the area. The legend shows the same gaps. Dots only on the tinted part |
| Out of casting reach, from shore | Tint at 25 %, no dots |
| **Danger** | No tint and no dots. Hatch at 45°, 2.5 px lines every 8 px, colour `--map-danger`. From shore, only within casting reach; from a boat, over the area at 50 % opacity with 14 px spacing |
| Safety unknown | No tint. Same hatch, broken into 6 px dashes, colour `--map-label-sea` |
| No data | Nothing drawn, and a map note says why |

Dots contrast with the tint by at least 3.0:1 from 60 up, in every theme.

The edges of the tint and of the hatch are smooth, but only in the drawing: a dangerous or closed cell is always covered whole, and nothing is painted on land.

Medium confidence is not marked on the map, because it is the usual case. The plate and sheet always name it.

---

## 4. Map

### 4.1 Base

| Element | Style |
|---|---|
| Sea | Flat `--map-sea`. No depth shading: it would compete with the index |
| Land | Flat `--map-land`. No relief, parks or buildings |
| Coast | `--map-coast`, 1.75 px; 2.25 from zoom 13. Above the score |
| Depth contours | `--map-contour`, 1 px. At 50 and 100 m, `--map-contour-index`, 1.75 px. Casing: `--map-halo`, +2 px, 55 % |
| Contour labels | 14 px, 600, along the line, halo 2 px, whole metres |
| Roads | `--map-road`, 1 px, from zoom 11, main roads first |
| Towns | 15 px, 600, `--map-label`, halo 2 px, 4 px square mark |
| Capes, beaches, islands | 14 px, 600, `--map-label`, from zoom 11 |
| Sea and ría names | 16 px, 500, letter spacing 0.06 em, `--map-label-sea` |
| Scale bar | Tablet and desktop, bottom left, 2 px |

- Contour levels: 5, 10, 20, 30, 50, 100, 200 m. 5 and 10 from zoom 12; 20 and 30 from zoom 10. No contour closer than the 115 m source grid allows.
- Drawing order, bottom to top: sea, colour layer, contours, land, roads, coast, zones, movement layer, labels, spots, chosen point.
- Map labels use Sofia Sans through the style's `font-faces` (listed for MapLibre GL JS 6.7 and later; 6.23.1 is installed). Whether it accepts a variable WOFF2 is **untested**: try it first, then a static TTF at 600. Last resort: the OpenFreeMap glyphs.
- MapLibre does not read CSS variables. Read the tokens once per theme change and rebuild the paint values.
- OpenFreeMap attribution is always visible, 14 px, in a button that opens the full list.

### 4.2 Layers, and which go together

**One colour layer + one movement layer + any lines.** Turning on a second colour layer turns off the first.

| Group | Layers (`MapLayer`) | Drawing |
|---|---|---|
| **Colour**, one or none | `score` | Section 3 |
| | `temperature` | `--temp-10` to `--temp-22` at 80 %, plus isotherms every 1 °C with labels |
| | `seabed` | No hue: chart patterns in `--map-contour` on the sea. Rock: crosses. Sand: fine dots. Mud: short dashes. Muddy sand: dots and dashes. Coarse: open circles. Mixed: circles and dots. Unknown: "?" every 48 px |
| | `photo` | IGN photo, Spain only. Not offered in night mode |
| **Movement**, one or none | `currents` | Particles in `--map-flow`, 1.5 px, at most 2,000, tail of 12 px. From zoom 12: one filled arrow per model cell |
| | `waves` | One set of three crest arcs per model cell, facing where the waves go. Arc size by height; label "1,4 m · 12 s" |
| | `wind` | One long arrow with a tail per model cell, pointing where the wind goes; label with speed |
| **Lines**, free | `depth` | Contours, on by default |
| | `zones` | On by default |

- Direction arrows always point where things go. The text says where wind and waves come from: "Viento del NO".
- Never draw more arrows than model cells. From zoom 12 a note says "Un dato cada {n} km".
- When another colour layer replaces the index, spots keep their numbers and the legend changes.
- In danger the hatch shows with **every** layer combination.
- Restricted zones use chart magenta `--map-zone`. Closed: 2 px outline with short inward ticks, sparse hatch at 135° (1 px every 12 px), label "Vedado". Warning margin: dashed outline only. Restricted: dashed outline and "Con normas". The hatch leans opposite to danger, so night mode can tell them apart.

### 4.3 Legend and land or boat

"Desde tierra / En barco" is a two-way selector over the species button. It leaves its drawings out where it does not fit, and stays in the species panel with very large text or almost no map.


120 x 34 px, above the species control. Shows the live tint with its dots, "Índice" and 0, 60, 75, 100. With low confidence it adds a gapped sample and "poca confianza". In danger: a hatch sample and "No recomendado". The index scale is hidden when no index is drawn. The key of the seabed folds into a button on phones. Hidden with the sheet at half on phones, and repeated in the layers panel.

---

## 5. Type

Two families, both SIL OFL 1.1, self-hosted. A cut-down pair (weights below, Latin, `tnum`) came to **42 KB in total** in a test, within the architecture's 60 KB. Keep `OFL.txt` beside them.

- **Sofia Sans**, 500 to 700: sentences, labels, headings, map.
- **Sofia Sans Extra Condensed**, 700 to 850: figures and the danger headline. Never for sentences.

| Token | Phone | 700 up | Use |
|---|---|---|---|
| `--t-index` | 84 | 84 | Index in the sheet |
| `--t-window` | 56 | 68 | Best hours |
| `--t-alert` | 32 | 44, desktop 36 | Danger headline |
| `--t-clock` | 36 | 44 | Hour chosen |
| `--t-reading` | 28 | 28 | Readings in the sheet |
| `--t-row-figure` | 24 | 24 | Lists, staff flag, spots |
| `--t-title` | 22 | 22 | Sheet title |
| `--t-heading` | 18 | 18 | Sections, place in the plate |
| `--t-lead` | 17 | 17 | Explanation |
| `--t-body` | 16 | 16 | Text, form fields |
| `--t-label` | 15 | 15 | Labels, buttons |
| `--t-small` | 14 | 14 | **Minimum anywhere, map and charts included** |

**Numerals**
- Tabular lining figures everywhere: `font-variant-numeric: tabular-nums lining-nums`.
- Decimal comma. Thin no-break space before units: "1,4 m", "14,5 °C", "18 km/h".
- Waves, tide: 1 decimal. Temperature: 1. Depth: whole metres. Wind: whole. Index: whole.
- Windows are whole hours: "16–18 h", with an en dash. In sentences: "de 16 a 18 h". Tide times keep minutes: "18:59".
- Coefficient: "Coeficiente ≈ 95 · marea muy viva", to the nearest 5.
- The prototype's font files lack "≈", "→" and "▲". "≈" may fall back to the system font. Never type arrows: use icons.

---

## 6. Space, lines, corners, depth

- Spacing: 4, 8, 12, 16, 24, 32, 48. Rows 48 minimum. Touch targets 48; 44 only for day tabs and links in lists. At least 8 px between round buttons.
- **2 px rules** separate parts; **1 px rules** divide inside a part. No boxes around content except the danger notice, 3 px.
- Corners are square. Only round buttons, pills and spot markers are round.
- **No shadows, blur or transparency on panels.** Depth comes from the 2 px rule. Dialogs use `--c-scrim`.

---

## 7. Icons

24 px grid, 2 px stroke, square caps, mitred joins, 2 px clear margin, `currentColor`. Shown at 24; 20 inside a text line; 44 in the danger plate. Own drawings, no icon font, never emoji. Decorative icons get `aria-hidden`; icon-only buttons get a name.

- **Already in `IconName`:** back, boat, calendar, camera, check, chevronDown, chevronUp, close, compare, current, danger, depth, download, export, favourite, favouriteOn, fish, import, info, layers, light, list, locate, log, map, moon, offline, pause, play, plus, search, seabed, settings, share, shore, sun, temperature, tide, trash, warning, wave, wind, zone.
- **To add:** `minus`, `chevronRight`, `chevronLeft`, `more`, `edit`, `external`, `unknown`, `bell`, `shelter`, `tideRising`, `tideFalling`, `themeNight`, `arrow` (rotates to a bearing), `clock`.

| Safety level | Icon | Shape |
|---|---|---|
| ok | `wave` | two wave lines, no enclosure |
| caution | `warning` | diamond with "!" |
| unknown | `unknown` | dashed square with "?" |
| danger | `danger` | filled octagon with "!" |

A tick is never used for the sea state: it would read as "safe".

---

## 8. Motion

| What moves | How | Reduced motion |
|---|---|---|
| Rule, staff, tint, values while dragging | Follow the finger in the same frame, no easing | Same: it is direct control |
| Release of the rule | Inertia up to 300 ms; snaps within 12 min of high and low water, sunrise, sunset, now and window edges; 10 ms vibration if allowed | No inertia; still snaps |
| Jump to an hour (Ahora, day, window) | `--d-travel` 420 ms, passing through the hours between | Immediate |
| Sheet | `--d-sheet` 240 ms, `--ease-out` | Immediate |
| Map recentring | `--d-camera` 280 ms | Immediate |
| Current particles | Speed in proportion to the current | One still arrow per cell |
| Toast | `--d-toast` 160 ms, fade | Immediate |
| Button press | `--d-press` 80 ms, colours inverted | Immediate |

- Nothing loops except the current particles, and only while that layer is on. They pause when the page is hidden, and have a pause button in the layers panel.
- Skeletons do not shimmer. Danger does not blink.
- "Reducir movimiento" in settings sets `data-motion="reduce"`.
- Animate only `transform` and `opacity`. While dragging, pixel ratio may fall to 1.5. Keep the hour outside React state while dragging.

---

## 9. Components

Shared focus ring: 3 px `--c-focus`, offset 2 px, with a 2 px `--c-face` gap when over the map. States for every control: rest, pressed (inverted), focus, disabled (second ink, dashed border), busy (label changes to a verb: "Guardando…").

**Tab order:** skip link "Ir a la hora", plate, species, search, layers, more, locate, sheet, dock, map, spots. On desktop the panel comes before the dock.

**Announcements:** one polite live region. It speaks when the hour settles for 500 ms: "{día} {hora}. {marea}. {seguridad}. Índice {n}." A new danger state uses `role="alert"` once.

### 9.1 Safety line and danger plate

The first line of the plate. Never dismissible.

| Level | Look | Copy |
|---|---|---|
| ok | Ink on face | "Mar dentro del límite: {1,4 m}" |
| caution | Caution band, full width | "Precaución: olas de {1,6 m} cada {12 s}" |
| unknown | Face 2 band | "Seguridad sin comprobar: falta {el oleaje}" |
| danger | The whole plate turns solid danger, octagon 44 px | Headline and cause, below |

- Danger headlines: "Hoy no recomendamos pescar desde costa", "Ahora no recomendamos pescar desde costa", "Esta semana no recomendamos pescar desde costa". For boats: "…salir en barco".
- Causes, worst first, at most two: "Olas de {h} m. Nuestro límite, no oficial, es {l} m." · "Mar de fondo muy potente: {h} m cada {t} s." · "Viento de {v} km/h." · "Rachas de {v} km/h." · "Tormentas previstas." · "Visibilidad de {n} m." · "Aviso oficial de AEMET: {tipo}, nivel {nivel}."
- Warnings not read: add "Avisos oficiales no disponibles" with a link to AEMET in the sheet.
- The ok level always carries, in the sheet: "Estar dentro del límite no significa que sea seguro. Mira el mar al llegar."
- **If now is dangerous but a safe window comes later today**, the plate keeps its danger form and the second line reads "Después: {17–19 h} en {lugar}".
- The safety level shown is that of now; the hatch follows the hour on the hand. If the chosen hour is dangerous and now is not, the line reads "A las {hora}: peligro, olas de {h} m", in danger form.

### 9.2 Answer plate (`HomeAnswer`)

Anatomy: safety line with age; window; label and place (two lines at most, then ellipsis, full name in the accessible name); confidence; tide. The whole plate is one button that opens the spot and moves the hand to the window.

| Answer | Window line | Label and place |
|---|---|---|
| `go`, now | "Ahora, hasta 18 h" | place |
| `go`, later | "16–18 h" | "Mejor hoy" / "Mejor mañana" / "Mejor el {jue 31}" |
| `go`, low confidence | "≈16–18 h" | "Quizá hoy" |
| `flat` | "Hoy, sin una hora mejor" | "Condiciones parecidas todo el día" |
| `noSafeWindow` | Danger plate | Section 2.3 |
| `nothingSuitable` | "Nada que recomendar" | Reason, section 10.3 |
| `noSpots` | "Sin zonas aquí" | "Toca el mar para ver sus condiciones" |

Third line, always: confidence blocks and words, then "Marea subiendo", "Marea bajando" or "Marea parada". Heading level 1 is the plate's sentence, spoken as: "Mejor hoy, de 16 a 18 horas, en Cabo de San Cibrao. Confianza media."

### 9.3 Tide staff

Painted gauge at the left edge of the map: alternating blocks of 0.1 m on desktop, 0.5 m on phones; numerals at whole metres (tablet and desktop only). Water in `--c-tide` up to the level now. A flag gives height and a rising or falling icon. Range: 0 to the port's highest tide of the week, rounded up. With an approximate tide: hatched water and "≈". Outside a known datum it is hidden. Decorative: `aria-hidden`, since the dock says the same in words. Hidden when the map is under 300 px high.

### 9.4 Dock: reading, rule and days (scrubber)

- **Reading.** Clock, day when it is not today, tide in words, next turn. "Ahora" button; when already now, it is replaced by the word "ahora" in accent.
- Away from the present hour, the reading gives the next turn without the countdown.
- When the whole week fits, each day tab stands under its day on the rule.
- **Rule.** Top to bottom: tide curve 44 px with night bands and times of the turns; index strip 10 px; hour labels 18 px. One hour is 20 px on phones and 24 above.
- **Index strip.** Tint and dots, as on the map, for the chosen spot, or for the best spot if none is chosen. Gaps when confidence is low. Danger hatch where the hour is blocked. The day's best window has a 3 px ink bracket.
- **The past** is `--c-tide-past`. Now is a dashed accent line. Beyond 72 h the curve edge stays solid, since tide tables are reliable, but the index strip shows its real confidence.
- **Hand.** 3 px accent with casing and a triangle on top.
- **Days.** Seven tabs of 48 px: day, then best hours ("16–18"), "peligro" with the octagon at 14 px, "≈8–10", "igual" when flat, "sin datos", or "—" when nothing suits. The current day has a 3 px accent bar on top.
- **Accessibility.** `role="slider"`, `aria-valuetext` such as "Domingo 27, 16:30. Marea subiendo, 2,7 metros. Índice 81, confianza media". Arrows: 10 min. Shift and arrows: 1 h. Page Up and Down: 1 day. Home: now. End: end of forecast. A tap on the rule jumps there, so dragging is never the only way. Days are a labelled group of buttons with `aria-pressed`.

### 9.5 Spot marker

- **Ranked:** 30 px ink disc with its rank in face colour, 2 px face ring. The index stands beside it, 24 px with halo. Name from zoom 11.
- **Proposed by the plate:** pennant, 38 px, pointing at the place, always with its name. With a clock and its hours when it is proposed for another time.
- **Kind of place, from land:** a small drawing under the mark for harbour, beach, cape, inlet or island, also in its spoken name. Harbours outside the ranking are quiet anchors that open their detail. By boat, harbours are a plain reference and do not say that one can launch there.
- **Ties:** equal rank for spots within 3 points. The list says "equivalentes".
- **Chosen:** accent fill, plus a 2 px ink outer ring.
- **Low confidence:** hollow disc, dashed edge, "≈75".
- **Danger:** octagon in `--map-danger` with "!" in halo colour. No rank and no index.
- **Tapped point:** ring of 22 px with a centre dot, and a crosshair for fine placing.
- **My position:** 14 px ink dot with a ring for accuracy. **Favourite:** small star at the disc's upper right.
- At most 7 on phones and 12 above, by rank. Hit area 48 px. When two overlap, the lower rank drops its label first, then itself.
- Each is a button: "1.º, Cabo de San Cibrao, índice 81, confianza media".

### 9.6 Ranked list

In the sheet, opened from "Más" or from the sheet's title when no spot is chosen. On desktop it is the panel's default.

- Switch: "Ahora" | "Esta semana". Subtitle: "{Lubina} desde costa, hasta {30} km".
- Row, 56 px: rank; name and reason ("Marea subiendo, olas de 1,4 m · 4 km"); hours in the week view; index as ink figure with a 6 px swatch bar.
- Ties are grouped under one rank, with "Equivalentes: elige por cercanía".
- Last row: "{12} no recomendados por oleaje", which opens the reasons. Blocked spots are never mixed in.

### 9.7 Detail sheet

| Position | Height on a phone | Shows |
|---|---|---|
| Low | 56 | Index, name, one line of state, chevron |
| Half | 41 % of the screen | Index, confidence, sentence, then scroll |
| Full | From the 64 px plate to the dock | Everything |

- Drag the header, or tap it to go up. The chevron button does the same: "Ampliar el detalle", "Reducir el detalle". Escape goes down one step, then closes. Release snaps to the nearest position, or the next one if faster than 0.5 px/ms.
- It is a region, not a modal: the map and dock stay usable. When opened from the keyboard, focus goes to its title; on close it returns to where it was.
- The dock is never covered.
- **Order:** title, place type and access note; danger notice if any; index and confidence; sentence; best windows here; factors; tide; readings; sun and moon; rules and minimum sizes with date and link; nearby records; sources and ages; buttons "Guardar", "Anotar captura", "Comparar", "Compartir".
- **Moved to sea:** "Has tocado tierra. Mostramos el punto de mar más cercano, a {0,4} km."
- **In danger:** a 3 px notice, "No recomendado", with cause, "Mantente lejos de la orilla" and a link to AEMET. The large index is replaced by "Índice retirado por el mar". In the factors section only, at body size: "Sin contar la seguridad saldría {71}. No es una recomendación."
- **Vetoes:** land "Aquí no hay mar"; closed zone "Zona vedada a la pesca"; margin "Muy cerca de una zona vedada: podría estar dentro"; dry "Con esta marea queda en seco"; too deep "Demasiado fondo para {especie}"; too far "Demasiado lejos de la costa"; no model "Sin datos de mar cerca"; no depth "Profundidad desconocida".

### 9.8 Index and factors

- Index: 84 px, "de 100", and a wedge scale that grows in height as well as colour, with the hand on it. Words: under 40 "flojas", 40 to 59 "normales", 60 to 74 "buenas", 75 and over "muy buenas". Low confidence: "≈75", outlined figure.
- "Índice de condiciones" has a help button: "Resume si las condiciones favorecen a esta especie. No es la probabilidad de pescar."
- **Factor row:** name; value in words; bar 0 to 100 % suitability; points lost at the right ("−9"). Heaviest loss first.
- **Bars:** favours, solid; neutral, solid at 60 % height; hurts, striped; limiting, striped with a 2 px ink outline and "frena todo el índice"; missing, empty with a dashed base and "sin dato".
- Total: "100 menos lo que resta cada factor = 81".
- Built as a list, with the text complete without the bar.

### 9.9 Tide curve

176 px high, midnight to midnight. Fill `--c-tide`, 2 px ink edge, night bands, time and height at each turn, metres at the left, dashed "ahora", hand at the chosen hour. Heading in words: "Marea subiendo, pleamar en 2 h 29 min". Below: "Coeficiente ≈ 95 · marea muy viva · amplitud 3,8 m", then the source text: "Estimado a partir de la amplitud prevista en {puerto} (MeteoGalicia). Referencia: Brest. Otras webs pueden dar valores distintos." Model tides: "Marea aproximada, calculada con un modelo", dashed edge, no coefficient. A hidden table lists the turns.

### 9.10 Confidence

Three blocks, 7 x 14 px in a line and 20 x 20 in the sheet: filled for the level, outlined for the rest. Always with the word. Low also shows its cause.

| Cause | Copy |
|---|---|
| `missingInputs` | "Falta {la temperatura del agua}" |
| `oceanCellFar` | "El oleaje se calcula a {17} km de aquí" |
| `enclosedWater` | "Dentro de la ría el modelo no ve el detalle" |
| `smoothedSeafloor` | "El fondo está suavizado en esta zona" |
| `approximateTide` | "Marea aproximada, sin tabla de puerto" |
| `outsideGalicia` | "Fuera de Galicia hay menos datos" |
| `longHorizon` | "Previsión a {6} días" |
| `oldForecast` | "Previsión de hace {19 h}" |
| `speciesProfile` | "Se sabe poco de {especie} aquí" |

### 9.11 Control row

Above the sheet, 8 px gap, moving with it: species pill at the left; round 48 px buttons at the right for **Buscar**, **Capas** and **Más**; **Mi posición** above them. Hidden with the sheet full. Tablet and desktop add zoom buttons, stacked on the right.

**Más** opens a menu: Mejores zonas, Favoritos, Mis capturas, Pantalla (Clara, Oscura, Roja), Ajustes, Acerca de Marea.

### 9.12 Panels: species and filters, layers

Bottom dialogs on phones, up to 80 % high; 420 px dialogs above. Title, close button, focus held inside, Escape closes. Changes apply at once; there is no "Aplicar".

- **Qué pescas** (species pill). "Desde dónde": Costa | Barco, with "Cambia los límites de seguridad". Species as a radio list with drawings, "Cualquier especie" first. "Cómo": methods as toggles. "Hasta": 5, 10, 30, 60 km, sin límite. The pill reads "Lubina · costa", and "· 2" when filters are on. First run: mode is asked here, not in a separate wizard.
- **Capas.** Three groups with the rule stated: "Color, elige una", "Movimiento, elige una", "Líneas". Each row: sample, name, switch or radio, data age. Then the full legend, zoom buttons on phones ("Acercar", "Alejar") and "Parar el movimiento". A layer that cannot load stays listed: "No disponible ahora".

### 9.13 Search

Opens full height on phones, as a 420 px dialog above. Field 48 px, 16 px text, label "Buscar un lugar de la costa". Before typing: favourites and the last five searches. Rows: name, type, nearest town. Bundled names answer first; online ones follow under "Más resultados". A combobox with a listbox: arrows, Enter, Escape. Clear button.

### 9.14 Favourites

Star in the sheet: "Guardar" / "Guardado". List rows: name, state now (index or "No recomendado"), next safe window, menu (rename, alert, delete). Alert: "Avisarme si el índice llega a {75} y el mar está dentro del límite". Always add: "Solo avisa con la app abierta." Deleting offers "Deshacer" for 8 s.

### 9.15 Catch log

- **Form**, full screen on phones. Title "Anotar captura". One hand, one column. First: photo ("Hacer foto o elegir"), species, length in cm with − and + buttons. "Más datos" holds weight, method, released, place, time and notes.
- "Condiciones guardadas" shows the snapshot, read only, with missing values as "sin dato". Beneath: "Se queda en este dispositivo. No se envía a ningún sitio."
- **Sin captura** is a first-class option at the top, so blank days count.
- "Guardar" sits at the bottom, 48 px, always visible above the keyboard. Only the time is required. Errors appear under the field, are linked to it, and take focus.
- Leaving with changes: "¿Descartar esta captura?" with "Seguir editando" and "Descartar".
- **List:** by month. Photo 56 px, or the species drawing; species and length; place; index that day. Actions: "Exportar", "Importar".

### 9.16 Settings

Plain list in sections: Idioma; Pantalla (Según el sistema, Clara, Oscura, Roja para la noche); Unidades de viento; Movimiento; Avisos; Zonas sin conexión (name, size, date, delete); Mis datos (exportar, importar, borrar todo, with confirmation); Acerca de (sources, licences, versions).

### 9.17 Buttons, toasts, install prompt

- **Primary:** ink fill, face text. One per screen. **Plain:** 2 px rule outline. **Danger:** danger outline, filled only in the final confirmation. Pills, 48 px high.
- **Toast:** ink fill, above the control row, one at a time, 5 s, or 8 s with an action. `role="status"`. Never for danger or for anything the user must read.
- **Install:** a row in the "Más" menu, and once as a bar above the sheet after the second visit with a favourite or catch: "Instala Marea para abrirla sin conexión." Buttons "Instalar" and "Ahora no". Never on a danger screen. If declined, only the menu row remains. iOS: "Pulsa Compartir y luego Añadir a pantalla de inicio."
- **First-run notice**, once, in the sheet, with "Entendido": "Marea estima condiciones, no capturas. No sirve para navegar. Mira siempre el mar y los avisos oficiales. Comprueba licencia, vedas, tallas y cupos."

---

## 10. States

Priority when several apply: danger, unknown or expired, offline, stale, low confidence. One band only; the rest go in the sheet.

### 10.1 Loading, age and connection

| State | What is shown | Copy |
|---|---|---|
| First load | Real layout; flat `--c-face-2` blocks in place of figures; base map first. Nothing says "safe" | "Cargando la previsión…" After 8 s: "Está tardando. La señal parece floja." |
| Map loading, answer ready | Sea and land flat | "Dibujando el índice…" |
| Refreshing | Old data stay; age becomes a verb | "actualizando…" |
| Fresh | Age at the right of the safety line | "hace 40 min" |
| Stale | Clock icon, `--c-ink` | "Previsión de hace {9 h}" |
| Refresh failed | Old data stay | "No se pudo actualizar. Datos de hace {9 h}." |
| **Offline, usable** | Offline icon in the safety line; days without data say "sin datos" | "Sin conexión · datos de hace {3 h}" |
| **Expired** | No window, index or tint. Tides stay | "Previsión caducada" / "Es de hace {3 días} y ya no sirve para decidir. La marea sigue siendo válida." |
| Offline, nothing saved | Map outline if cached | `offline`, below |
| Low confidence | Gaps, hollow markers, "≈", "Quizá" | "Confianza baja: {causa}" |
| Confidence too low to recommend | `nothingSuitable` | "Datos insuficientes para recomendar" |
| Waves or wind missing | Unknown plate. **No window** | "Seguridad sin comprobar: falta {el oleaje}. No recomendamos ninguna zona." |
| Demo data | Persistent label over the map | "Datos de demostración" |

### 10.2 Errors (`error.<code>`)

| Code | Title | Body |
|---|---|---|
| `offline` | Sin conexión | No hay ninguna previsión guardada en este dispositivo. Conéctate una vez para descargarla. |
| `timeout` | La respuesta tarda demasiado | Puede ser la cobertura. Prueba otra vez. |
| `serverUnreachable` | No llegamos al servidor de Marea | Tu conexión funciona, pero el servidor no responde. |
| `upstreamDown` | La fuente de datos no responde | {Open-Meteo} está fallando. Volveremos a intentarlo solos. |
| `upstreamInvalid` | Han llegado datos defectuosos | Los hemos descartado para no mostrarte algo falso. |
| `budgetExhausted` | Límite diario de datos alcanzado | Mañana habrá previsión nueva. Lo guardado sigue disponible. |
| `rateLimited` | Demasiadas peticiones | Espera {30 s} y prueba otra vez. |
| `badRequest` | No hemos entendido la petición | Es un fallo nuestro. Elige otro punto. |
| `notFound` | No encontrado | Ese enlace ya no lleva a ninguna parte. |
| `outsideCoverage` | Fuera de la zona cubierta | Marea cubre la costa europea. Elige un punto de mar. |
| `storageFull` | No queda espacio | Tu captura sigue aquí. Exporta el diario o libera espacio. |
| `storageUnavailable` | El navegador no deja guardar | Puedes usar Marea, pero no se guardará nada. Quizá estés en modo privado. |
| `importInvalid` | Ese archivo no es un diario de Marea | No hemos cambiado nada. |
| `locationDenied` | Sin permiso de ubicación | Actívalo en los ajustes del navegador o busca un lugar. |
| `locationUnavailable` | No encontramos tu posición | Prueba al aire libre o busca un lugar. |
| `mapUnavailable` | Este dispositivo no puede dibujar el mapa | La respuesta, las zonas y las mareas siguen funcionando. |
| `internal` | Algo ha fallado | Es un error nuestro. Vuelve a cargar; tus capturas están a salvo. |

Retry button, only when `retryable`: "Reintentar". An error in one section stays in that section.

### 10.3 Empty and blocked

| Reason | Title | Body and action |
|---|---|---|
| `noFavourites` | Aún no hay favoritos | Toca la estrella en cualquier zona. |
| `noCatches` | Tu diario está vacío | Anota también los días sin captura: son los que más enseñan. · "Anotar" |
| `noSearchResults` | Nada con «{texto}» | Prueba con la playa, el cabo o el puerto más cercano. |
| `noSpotsMatchFilters` | Ninguna zona con esos filtros | Amplía la distancia o quita un método. · "Quitar filtros" |
| `noSafeSpots` | Ninguna zona dentro del límite | {12} no recomendadas por {oleaje}. · "Ver cuándo baja" |
| `noWindow` | Sin horas recomendables | Ninguna hora reúne condiciones estos días. |
| `notEnoughCatches` | Faltan capturas para comparar | Con {10} anotaciones empezarás a ver patrones. |
| `noOceanModel` | Sin datos de mar aquí | El modelo no llega a este punto. |

| `nothingSuitable` reason | Copy |
|---|---|
| `closedSeason` | "{Especie} está en veda. Consulta la norma oficial." |
| `maybeClosedSeason` | "Puede haber veda de {especie}. Sin confirmar: consulta la norma oficial." |
| `nightFromBoat` | "Las horas buenas caen de noche. Desde barco no las recomendamos." |
| `outOfReach` | "Queda fuera del alcance de lance." |
| `lowConfidence` | "Hay pocos datos fiables para recomendar." |
| `forecastExpired` | "La previsión ha caducado." |
| `beyondHorizon` | "Aún no hay previsión para ese día." |

---

## 11. Voice

1. Plain Spanish, "tú", short sentences, verb first. Under 14 words where possible.
2. Say what is known, then how well. "Olas de 1,4 m, calculadas a 17 km."
3. **Never write "seguro", "sin peligro" or "practicable" about the sea.** Say "dentro del límite", and whose limit it is.
4. "Índice de condiciones", never "probabilidad", "éxito", "garantizado", "fiable" or "científico".
5. "Zona", never "puesto" or "sitio seguro". Never "aquí se puede pescar".
6. "No recomendamos", not "prohibido", unless a rule forbids it.
7. Errors say what happened, what still works and what to do. No jokes, no "¡Ups!", no exclamation marks.
8. Local words: pleamar, bajamar, mar de fondo, marea viva. Slack water is "marea parada"; the start of the flood is "empieza a subir". Avoid "repunte".
9. No emoji, no capitals for emphasis. Moon: "Influye poco; la evidencia es débil."

---

## 12. Forbidden

1. An index, rank, window or green tint for a place or hour in danger or with safety unknown.
2. A tick, a green light or the word "seguro" for the sea.
3. Text on a score colour, or meaning carried by colour alone.
4. A second accent colour. Orange is the hand; red is danger; magenta is zones.
5. Text under 14 px, or targets under 44 px.
6. Shadows, blur, glass, gradients as decoration, rounded cards, emoji.
7. Two colour layers, or two movement layers, at once.
8. More arrows or contours than the source grid has.
9. Covering the dock, or leaving under 48 % of a phone screen as clear map with the sheet low.
10. Exact figures at low confidence.
11. Motion that is not time, water, place or a direct response to a touch.
12. A modal on launch.

---

## 13. Needed from the architecture

1. **Frame flags.** The texture's alpha holds either danger or out of reach. The shore hatch needs both, so add a value for "danger and out of reach", or danger would hatch the whole sea.
2. **Less exposed zones.** `Spot` and `SafetyOutlook` carry no exposure. Section 2.3 needs, per spot, an exposure value and a distance. Without it, that row is left out.
3. **Wave chart of the week.** `SafetyOutlook` has only totals; take the hourly heights from `ScoreClient.point` at `outlookAt`.
4. **Default layers:** `score`, `depth` and `zones`. `DEFAULT_SETTINGS` has no `depth`.
5. **`IconName`** needs the 14 names in section 7. **`SheetProps`** needs the position (low, half, full) and a way to set it.
6. **Patterns:** dots mean good conditions and gaps mean low confidence. The architecture mentions dots for low confidence.
7. **Boat switch:** the architecture allows a "Ver embarcación" link on the no-safe-window screen. This design leaves it out: the species control already does it, and a link there reads as a way round the warning.

## 14. Not verified

- Sunlight, wet hands, a real phone, a screen reader, and the five-second question with real people. Test the plate and the no-safe-window screen first.
- Frame rate of the score shader with dots, gaps and hatching.
- The layout was mocked at 390x844 only, for the main and no-safe-window screens. Other sizes are specified from prototype B.
- Contrast of map labels over the score tint relies on the halo and has not been measured in MapLibre.
