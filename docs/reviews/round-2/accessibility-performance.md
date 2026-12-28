# Review round 2: accessibility and performance

Date: 2026-12-28. Commit reviewed: `b0d3fd1`.

## Score: 7 / 10

| Area | Score |
|---|---|
| Accessibility | 8 / 10 |
| Performance | 7 / 10 |

**0 critical, 3 major, 8 minor.** Most of round 1 is really fixed. The map moves at 60 frames per second with the processor slowed 4 times, changes of advice are announced, and axe finds nothing. Three things keep it under 9. With live data Lighthouse gives 81, under the target of 85, although the project's gate says 97. On a slow phone the first answer takes more than 6 seconds. And the keyboard focus is lost when a screen or a place closes.

## How it was tested

- Production build, headless Chromium, one page at a time, map drawn by an integrated graphics card. Load of the machine during Lighthouse and the frame tests: about 1.5 to 2.
- Test server in mock mode (calm, normal, storm, orange warning and daily limit), then a pass in live mode with real maps and forecasts. The live sea was dangerous from shore.
- "Read" marks a cause taken from the code and not tested with a change. "Judgement" marks opinion.

## Critical

None.

## Major

### P1. With live data the first screen misses the Lighthouse target: 81, needs 85

**Screen:** first visit, `/`, live, mobile.

| Lighthouse run | Performance | Blocking time, ms | Layout shift |
|---|---|---|---|
| Live 1, 2, 3 | 80, 83, 81 | 243, 223, 297 | 0.188, 0.242, 0.242 |
| Mock 1, 2, 3 | 97, 97, 97 | 155, 181, 171 | 0.028 each |

**Actual:** the screen jumps while it loads. The plate ends at 120 px while it loads, then at 175 with the danger, and at 216 when the official warning arrives. On a first visit the sheet also rises to half and the row of days disappears. That one step is worth 0.188. A returning visitor gets 0.103 in total, because the sheet stays low.
**Expected:** 85 or more, and a layout shift under 0.05 (`docs/ARCHITECTURE.md`, 12.1).
**Consequence:** with rough sea, which is common in winter, a finger that goes for a button finds another. The gate cannot see it, because it only runs in mock mode.
**Fix:** keep the plate at its loading height until the warnings have answered or their wait is over, and then change it once (`home/Answer.tsx`, `.app-plate` in `styles/shell.css`). Let the sheet rise with `transform` and without taking the row of days away in the same step (`[data-dock='compact']`). Add to `tools/check-lighthouse.ts` a case with danger and an official warning.

### P2. On a slow phone the first answer takes 6.4 s, and the gate measures another text

**Input:** calm week, no saved files, 1.6 Mb/s, 150 ms of delay, processor slowed 4 times. Three loads of each.

| Address | First paint | Answer in the plate |
|---|---|---|
| `/` | 1.4 s | 6.4, 6.4, 6.4 s |
| A shared place | 1.4 s | 5.6, 5.6, 5.6 s |
| `/zonas/semana` | 1.4 s | 6.4, 6.9, 6.4 s |

**Expected:** 2.5 s for "the home answer, never the map" (`docs/ARCHITECTURE.md`, 12.1).
**Why the gate says 97:** on the first visit the largest text is the notice "Marea estima condiciones, no capturas", which is there at 0.9 s. Addresses without that notice are under 85:

| Lighthouse, mock | Performance | Largest paint |
|---|---|---|
| Shared place | 78, 78, 78 | 5.6, 5.7, 5.6 s |
| `/zonas/semana` | 77, 76, 73 | 5.3, 5.5, 7.2 s |

**Cause, measured:** the requests go one after another. The list of spots ends at 2.8 s and only then the depth and coast tiles start (about 250 KB). They end at 4.6 s, and only then the second forecast tile, the satellite and the second port are asked for. The map script (274 KB) shares the line from 1.4 s. With the map scripts blocked, the answer came at 5.4 s instead of 6.4.
**Consequence:** with a weak signal on the coast, the user waits more than 6 seconds. Somebody who opens a shared link has the slowest kind of visit, the first one.
**Fix:** ask for all the needs of the opening area at once, without waiting for the list of spots (`score/client.ts`, `score/needs.ts`). Start the map when the answer is on screen or after a short limit, as the comment of `useAfterFirstPaint` in `app/Shell.tsx` already promises. `home/load.ts` may also hold a ready ranking up to 1.5 s for the sea of the spot (read): show it first. Make the gate measure a shared place too.

### A1. The keyboard focus is lost when a screen or a place closes

WCAG 2.4.3 (A). **Input:** keyboard only, 390x844 and 1440x900.

| Step | Focus should go to | Focus goes to |
|---|---|---|
| "Más opciones", then Ajustes, Mis capturas or Acerca, then Escape | "Más opciones" | Nothing. The next Tab also lands on nothing, and then the page starts again from the top |
| Open "Mis capturas" | Its title, as in Ajustes | Nothing. A screen reader hears no sign that the screen changed |
| Open a mark other than the proposal, then "Cerrar", phone | That mark | Nothing. The next Tab goes to the first mark |
| The same on a desktop | That mark | The title of the home sheet |

It works from the plate, from the mark of the proposal and from "Mejores zonas". Round 1 (m5) found the focus on the wrong title; now it is often nowhere.
**Consequence:** a keyboard user crosses the plate and the controls again after each visit, and a screen reader user loses the place without a word.
**Cause (read):** `app/View.tsx` moves the focus on opening but never gives it back, `log/LogView.tsx` does neither, and `ui/sheet.tsx` only returns to an element that still exists, while the map changes its marks when it moves.
**Fix:** remember the control that opened the screen (for the menu, "Más opciones", not the button inside the dialog that has closed) and return to it. For a place, look for the mark with the same spot, and if it is gone use the title of the home sheet. Test it with the keyboard in `e2e/access.spec.ts`.

## Minor

- **m1. The map takes the focus while the full sheet covers it.** WCAG 2.4.11 (AA). 390x844, a place, sheet at full: the last Tab lands on the map, and none of 3,773 points tested on it was visible. The arrows then move a map nobody sees. This also reaches desktop users with a high zoom, who get the phone layout. Give the map `inert` when the sheet is full (`app/Shell.tsx`).
- **m2. With forced colours the chosen day cannot be read.** This comes from the fix of round 1. The text of the day measures 1.2 and 1.9:1 on the light highlight and 1.3 and 1.4:1 on the dark one. The rule `.map-days > button[aria-pressed='true'] > *` in `map/map.css` loses against the colours of `> span` and `> b`. The chosen mark also looks like the others in this mode. Judgement: no AA criterion names it.
- **m3. A shared or reloaded place is titled "Punto del mapa · Marea".** WCAG 2.4.2. The sheet says "Punta de Morás", "Porto de Celeiro" or "Junto al puerto de Sanxenxo", in the three languages. `useTitle` in `app/Shell.tsx` only knows the name when the place was opened from the app. Use the name that the sheet shows.
- **m4. Header texts of the sheet are cut at two lines.** WCAG 1.4.10 and 1.4.12. At 320 px: "Junto al puerto de…", "Faltan datos para valorar la…" and the danger line with its limit. The danger line is also cut at 390 px with wide text spacing, and at 360 px in Galician and English. The full text is further down, which makes it minor. Remove the limit of lines at those sizes (`.ui-sheet-title h2`, `.ui-sheet-detail` in `styles/ui.css`).
- **m5. Scripts loaded later: 488.6 KB, limit 420.** `npm run check:size` still ends with an error, and it was 486.5 in round 1. Known and written down. What a user notices is in P2, so it is minor here. Remove code or change the limit with a reason, but do not leave a gate always red.
- **m6. On a phone with the sheet at half, the zoom buttons go away.** This is the usual state with a place open. Closing the place brings them back, so there is a way, but it is not evident. There are no buttons to move the map either; search is the alternative. Judgement. `.map-zoom` in `map/map.css`.
- **m7. Without WebGL the explanation is covered.** "Este dispositivo no puede dibujar el mapa" is cut by the land and boat switch when the sheet is at half, at 390x844. Put it at the top of the free area. `.map-none` in `map/map.css`.
- **m8. Two words for one confidence.** A mark says "confianza suficiente" to a screen reader and its sheet says "Confianza media". Use the same word. `map.confidence.enough` in `map/messages.ts`.

## Measurements

### Lighthouse, mobile

| Series | Performance | Median | Accessibility |
|---|---|---|---|
| `npm run check:lighthouse` (mock) | 96, 97, 97 | **97** | 100, 100, 100 |
| Mock, own series | 97, 97, 97 | 97 | 100, 100, 100 |
| **Live** | 80, 83, 81 | **81** | 100, 100, 100 |
| Mock, shared place | 78, 78, 78 | 78 | 100, 100, 100 |
| Mock, `/zonas/semana` | 77, 76, 73 | 76 | 100, 100, 100 |
| Mock, `/acerca` | 88 (one run) | n/a | 100 |

The map was drawn in the project's gate, which now checks it.

### Size

| Group | KB | Limit |
|---|---|---|
| Scripts before the first answer | 128.7 | 130 |
| Styles | 16.7 | 20 |
| Fonts | 57.7 | 60 |
| Service worker | 3.5 | 10 |
| **Scripts loaded later** | **488.6** | **420** |
| Worker of MapLibre | 143.5 | 160 |

### Frame time and blocking, processor slowed 4 times

Time between frames in ms; 16.7 is 60 per second.

| Gesture | Phone 390x844, p95 / max | Desktop 1440x900, p95 / max | Phone, live map, p95 / max |
|---|---|---|---|
| Drag the hour | 16.7 / 17 | 16.8 / 17 | 16.8 / 17 |
| Pan | 16.8 / 17 | 16.8 / 17 | 16.8 / 17 |
| Zoom | 16.7 / 17 | 16.7 / 17 | 16.7 / 17 |
| Jump of day | 16.7 / 17 | 16.8 / 17 | 16.8 / 33 |
| Change of species | 16.8 / 50 | 16.8 / 50 | 16.8 / 50 |
| Open a place | 16.8 / 83 | 16.8 / 100 | 16.8 / 33 |

No task over 50 ms while dragging the hour, panning or zooming. The longest one was 75 ms, on opening a place on the desktop. The slowdown applies to the page and not to the graphics card, so this is not a real phone.

### Memory, network and offline

| Measure | Result |
|---|---|
| Heap after collection, 102 cycles in about 5 and a half minutes (day, hour, pan, place, layers, land and boat) | 17.4 MB at the start, 25.4 after 15 cycles, 26.2 at the end. Nodes and listeners flat |
| First visit, mock | 578 KB from the network |
| Second visit, mock | 1 request, 1 KB. None in 20 s at rest |
| First visit, live, by Lighthouse | 767 to 1,235 KB, with the real base map |
| Offline after one visit | Home, place, week, log, settings and about open with the age of the data. A far place says that it has no forecast and recommends nothing |
| Console errors | None in live mode. In mock mode only the 503 of the daily limit case, and offline the failed requests that the browser itself writes |

### Accessibility

| Check | Result |
|---|---|
| axe, WCAG A and AA with good practice | 0 violations in 190 mock runs: 16 screens (the place twice) and 4 dialogs, in three themes and three languages, and the first visit. 0 in 9 live views |
| Text contrast on real pixels | 627 texts in mock and 221 live, three themes, with aerial photo and temperature: none under its limit |
| Keyboard | Ring of 3 px on every stop of nine walks, no trap. See A1 and m1 |
| Path to the first answer without the map | The heading of the plate says it all in one sentence. The skip link goes to the hour |
| Path to a place without the map | Search announces "8 lugares", the arrows walk the list, Enter opens the place with the focus on its title |
| Hour slider | Arrows, Shift, Page, Home and End, each with a full spoken sentence |
| Reflow at 320 px and 400 % zoom, text at 200 %, wide spacing | No sideways scroll on nine screens. See m4 |
| Targets | At least 44 px, except help buttons of 24 px, the AA minimum |
| Reduced motion | No animation running |
| New: closed harbour | Header, notice, reason and link in text and in order. The mark is not only a colour |
| New: withdrawn index in Porto de Celeiro | "Índice retirado: no conocemos la seguridad", "?" on the map, no figure in the header. The 67 appears only below, as "No es una recomendación" |
| New: boat note | A heading and a list of three points |
| New: dated mark | "Propuesta para otra hora, mejor jue 31, 6–10 h", with its name and index. The shape and a clock tell it apart |

## State of the round 1 defects

| Round 1 | State |
|---|---|
| A1 no zoom button on phones | Fixed with the sheet low. See m6 |
| A2 changes not announced | Fixed. Boat, land and species are announced, and danger on loading is an alert |
| A3 forced colours | Fixed for the switches and the blocks. The chosen day got a new fault: m2 |
| P1 the gate gives 76 | Fixed: 97 |
| P2 the gate leaves the map out | Fixed as written: the map is measured and its frames no longer block. The live result is still under 85: P1 above |
| P3 scripts loaded later | **Not fixed.** See m5 |
| m1 octagon without "!" at night | Fixed |
| m2 legend sample at night | Fixed: 4.25:1 |
| m3 log at 400 % zoom | Fixed: the foot scrolls with the page |
| m4 same title everywhere | Fixed, except for links to places: m3 above |
| m5 focus on closing a place | **Partly.** See A1 |
| m6 headings, m7 help button, m8 tab order | Fixed |
| m9 plate cut at 320 px | Fixed in the plate. The sheet has a similar case: m4 above |
| m10 layout shift in live mode | **Worse in this sea state:** 0.107 then, 0.188 to 0.242 now, for another reason. See P1 |
| m11 language names without `lang` | Fixed |

## Not tested

- A real phone and a real screen reader. Names and announcements come from the accessibility tree of the browser and from a watcher on live regions.
- axe with the sheet at full, on favourites, and on the confirmation dialogs. Tablet, and a phone on its side.
- Contrast of the names that the map itself draws on its canvas. The automatic measure covers texts of the page, including the marks.
- Colour blindness was not simulated again.
- Memory of the workers and of the graphics card, and more than 6 minutes of use.
- Live mode in a calm week, and the slow connection in live mode.
- An update of the service worker, saving an area, and Firefox or Safari. The project's own browser tests were not run.
