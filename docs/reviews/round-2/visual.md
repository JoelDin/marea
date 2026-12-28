# Review round 2: visual design

Date: 2026-12-28. Commit reviewed: 4786639. Judged against section 6 of the spec and `DESIGN.md`.

## Score: 8 / 10

**0 critical, 3 major, 15 minor.** The map is now worthy of the rest: a smooth band along a finely drawn coast, marks that say what kind of place they are, and a legend that matches the drawing. The bad-news screens are clear. It is not at 9 because the first screen puts a figure beside a date it does not belong to, because a harbour whose safety is unknown still gets a large index and "Condiciones buenas", and because the wave layer can show nothing at all on a phone.

## How it was seen

- About 110 screenshots of the built app in headless Chromium, all looked at. The test server gave the forecast (calm, normal, storm, official warning, source down, daily limit, day-old data, no sea data) and the real base map tiles were put under it, so the coast is the real one. The test server adds a strip of 18 px at the top that users do not have.
- Live mode: first screen on phone and desktop, and on the phone also the weekly list, a harbour and the wave layer.
- Sizes: 390x844, 360x800, 390x664, 320x640, 844x390, 768x1024, 1440x900. Light, dark and red night.
- "Judgement" marks what is opinion. The causes named in the code were read, not tested with a change.

## Critical

None.

## Major

### M1. The index on the plate's mark is not the index of the hours written beside it

**Screen:** first screen, every size and theme, calm week.
**Seen:** the map says "**72** Punta de Morás / mejor jue 31, 6–10 h". The sheet below says "**87** Punta de Morás / jue 31, 09:00". The 72 is for now; the line under it is about Thursday. With the hand on Friday at 09:00 the map says "**≈90** / mejor jue 31, 6–10 h", so a day that is not the best has a higher figure than the best one. In boat mode it is 69 against 80.
**Consequence:** this is the first thing read on the map, and it reads as "Thursday is worth 72". Two figures for one place, and nothing says which is which.
**Should be:** a figure next to a date belongs to that date.
**Fix:** when the mark is for another time, leave the present index out and write that of the window: "jue 31, 6–10 h · 87". The hollow pennant with its clock already says "not now". `map/controls/marks.ts` (`later`), `map/controls/Markers.tsx`.

### M2. A harbour with unknown safety still shows a large index and "Condiciones buenas"

**Screen:** detail of Porto de Celeiro, 390x844, light, normal week. The header was also seen live, with ≈70.
**Seen:** the plate is red, "Esta semana no recomendamos pescar desde costa". The notice says "No recomendamos esta hora: faltan datos de seguridad". Just under it: a large outlined **≈65**, the green wedge and "**Condiciones buenas**". The header repeats ≈65, and the comparison puts ≈65 beside the octagon of the other place, so the harbour looks like the winner.
**Should be:** `DESIGN.md`, section 12, first rule: no index for a place "in danger or with safety unknown". Danger already does it well: "Índice retirado por el mar".
**Fix:** treat unknown safety like danger in the drawing. Replace the figure and the wedge with "Índice retirado: no sabemos qué ola hay dentro", put the "?" of the map in the header and in the comparison, and keep the figure only in the list of factors, in body size. `verdictOf` and `HIDE_INDEX` in `sheet/model.ts`, `sheet/Top.tsx`, `sheet/CompareSheet.tsx`.

### M3. On a phone, the wave layer can be on and show nothing

**Screen:** opening map, 390x844, layer "Olas".
**Seen:** in the calm week no arc and no label is in view: the map is the same as before, with no message. Live, three arcs are in view, all at the upper edge and half under the plate. With reduced motion, "Corrientes" (still arrows) leaves only the lower halves of some labels under the plate. On desktop the arcs are fine offshore but leave a hole of about 500 px in front of the coast around Viveiro and Xove, the middle of the opening view.
**Consequence:** the layer looks broken at the size most people will use.
**Cause, as read:** there is one symbol per model cell, at its centre, and centres that fall on land are dropped (`cellFeatures` in `map/engine/model.ts`).
**Should be:** a layer that is on always gives at least one reading in the free part of the map.
**Fix:** when a cell has sea in view but its centre is on land, under the plate or outside, move its symbol to the nearest free sea inside the same cell. That is still one symbol per cell. If none is left, show a note: "Olas: 0,4 m · 12 s en toda la vista".

## Minor

1. **Week with no safe hours, phone: the map is a strip.** At 390x844 it is 218 px high and the controls take the lower half. With an official warning about 50 px stay free and a single octagon is left in view; at 360x800 in the storm week, none. `DESIGN.md` 2.3 asks for 240. Open the sheet lower, or join the land and boat switch with the species button in one row when the plate is tall. `styles/shell.css`.
2. **The drag handle touches the title.** Low sheet, phone, every theme: the handle ends at y = 617 and the title box starts at 616. "Bajo a 1,1 km al NNE de…" has the handle right on top of "NNE". Leave 8 px, or put the handle on the rule. `.ui-sheet-head`, `.ui-sheet-grip` in `styles/ui.css`.
3. **The chosen spot has no name or index on the phone map** (390 and 360, half sheet, also when comparing). The comment in `marks.ts` says that it always says its name, but if no side has room the label is dropped. Try again without the "mejor…" line, or centre the map a little lower.
4. **Port closed to fishing (Sanxenxo).** The new notice is clear and well placed, but the header above it says "69 · Confianza alta" and the block below "Condiciones buenas". Put "Junto a un puerto cerrado a la pesca" in the header, and use it for the title too: "Punto del mapa" says nothing.
5. **Aerial photo.** The sea is a purple-black area with square steps where the photo ends, on phone and desktop, also after 8 seconds. Show the photo on land only, with the usual sea colour, or cut it at a smooth distance from the coast. `photo` in `map/engine/engine.ts`.
6. **Edges that are still blocks.** In boat mode the outer limit of the tint is a hard wavy staircase, while from shore it fades. The danger hatch ends in a vertical cut east of Punta de Morás at the opening zoom. The simple coast, seen without connection, is drawn in steps with a thick line: smooth it or draw it thinner. `map/gl/scoreShader.ts`, `map/style/style.ts`.
7. **Wave chart: "límite 2,0 m" erases the curve of the first day** (phone and desktop, also live). Choosing the end with more room does not help when both are busy. Put the label under the line, or in the caption. `home/Sea.tsx`.
8. **Best spots, half sheet, phone:** one row in "Ahora" and not even one whole row in "Esta semana". Join the switch and the filter in one row, as the tablet already does, and move the notes below the list. `home/Ranking.tsx`.
9. **Night mode, chosen pennant:** the hands of the clock have the colour of the fill, so an empty ring is left. `map/map.css`, near line 107.
10. **Text at 200 %.** Names are whole now. But on the phone the attribution covers the clock of the pennant, and with the sheet at half it is cut by the plate; on desktop the plate covers the chosen spot, half of the tide flag and the title of the legend. Hide the flag and fold the legend at that size.
11. **Expired forecast:** "Previsión caducada" is said three times (plate, line of the sheet, yellow box). Leave the box out when the plate says it.
12. **The sheet repeats itself.** 72 in the header and 72 at 84 px just below; "Guardar" as a star and as a button. Show the small figure only when the large one has scrolled away.
13. **Dock on desktop:** the hand covers the time of a high tide ("11:11" at Friday, 09:00) and "dom 3" has no value, not even "—". The tide staff has no numeral at 0. `map/dock/draw.ts`, `map/controls/Staff.tsx`.
14. **Small alignments.** The "?" beside "Índice de condiciones" hangs below the text line, and in Galician at 360 px it falls to a line of its own. "Mis capturas" and "Ajustes" have titles and top bars of slightly different size and position. Dates of satellite data use heavy condensed figures beside plain text. The message "Zona guardada en favoritos" covers the land and boat switch.
15. **Still open from round 1:** the layers dialog hides the map and has no samples of the drawings (8); one generic fish in the log (9); the favourites row says "Sin aviso" but not its state now (14).

## What round 1 reported

| Round 1 | Now |
|---|---|
| V1 danger notices over the controls | Controls are whole at 390x664, 360x800 and 320x640, and the warning is in the plate. The map stays short: minor 1 |
| V2 offline and expired | Fixed: one place for connection and age, no floating boxes. See minor 11 |
| V3 index drawn as blocks | Fixed from shore, at the opening zoom and closer. See minor 6 for the rest |
| V4 low-confidence pattern | Fixed: fine gaps that fade, and the same sample in the legend |
| V5 the recommended place is not on the map | Half: it is marked and named on the opening map, and the sheet has its hour. See M1 |
| V6 two week scales on desktop | Fixed: each tab stands under its day |
| V7 tide reading cut | Fixed at 390 and 360, in the three languages |
| V8 "Reintentar" hidden | Fixed: it is in the plate, and the index scale is gone |
| V9 seabed legend | Fixed: folded into a button |
| V10 log on desktop | Fixed: a side panel beside the map |
| V11 text at 200 % | Names fixed. See minor 10 |
| Minors fixed | 1 night danger plate, 6 labels under the legend, 7 temperature, 10 search before typing, 11 age in the log |
| Minors half fixed | 3 title and handle, 12 icons yes and dates no, 14 desktop home panel yes and favourites no |
| Minors open | 2, 4, 5, 8, 9, 13 |

## What is good

- **The map leads.** From shore, the strong band on the coast against the pale offshore hint tells at once where one can fish. Anchors, umbrellas and peaks make the marks useful before any tap.
- **Not by colour alone.** Dots grow with the index, gaps mean doubt, hatching means danger, and marks change shape: disc, dashed disc, yellow disc with a diamond, octagon.
- **Danger, live:** the plate gives the reason, the limit, the next possible hours and the official warning in one block. It leaves no doubt.
- **Red night** is only red, and danger is now a frame on black and not a bright block. **Dark** is the most beautiful of the three.
- **Tide:** curve, staff, flag and reading agree, and the desktop week reads like a real tide table.
- **The new notices** (closed port, "Antes de bajar a la orilla", "En barco, lo que el índice no ve") use the existing parts and sit where they are needed.
- **States:** loading, slow signal, source down, daily limit, no sea data and server unreachable each have their own calm screen, with the action in sight.
- **One hand:** search, layers, menu, switch and hour are all in the lower half.
- **Galician and English** fit at 360 px on the opening, detail, list, comparison, settings and danger screens. The only odd break is in minor 14.

## Not tested

- Frame rate, smoothness and the feel of dragging: the browser had no graphics card. Reduced motion was only seen in still pictures.
- Real sunlight, a real phone, wet hands. Legibility is judged from the drawing. Contrast was not measured again.
- A real alert firing, the install bar, saving an area offline, the catch form with a photo and its errors.
- Live mode in tablet size, in dark and in night. The live sea was dangerous, so good weeks were only seen with test data.
- The whole species list and the lower part of "Acerca de Marea". Galician and English only in the light theme and at 360 px.
- One view at close zoom said "el mapa de fondo no responde". The tiles came through my own test script, so I do not count it as a defect.
