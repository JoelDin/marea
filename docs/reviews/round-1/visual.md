# Visual design review, round 1

Date: 2026-12-27. Judged from about 100 screenshots of a production build at 390x844, 768x1024 and 1440x900, plus 390x664, 360x640, 320x640 and landscape 844x390. Light, dark and red night themes.

**Score: 7/10.** The direction is distinctive and mostly well executed: this looks like an instrument, not a template. It is not at 9 because the map, which should be the hero, is its least refined surface, and because the screens with bad news, where clarity matters most, are the ones that break. No critical defects, 11 major, 14 minor.

## How it was seen

- Forecast scenarios came from the mock server, with the real base map tiles, so that the coast is the real one. The mock server adds a "Datos de ejemplo" strip (18 px on a phone at normal text size, more when it wraps) that a normal user does not have. Where it affects a finding, that is said.
- Live mode was checked at the first screen only, on phone (three themes) and desktop (light). The live sea was dangerous all week, so the calm map was only seen with mock data.
- **Not judged:** frame rate and smoothness of motion (the browser had no graphics card), real sunlight, a real phone, the aerial photo layer, boat mode, the filled-in comparison table, and Galician and English. Compact sizes were seen in the light theme only.

## What is good

- **Identity.** The tide staff with its flag, the ruled dock, square corners, 2 px rules and condensed figures belong together. No cards, shadows, gradients or emoji.
- **Hierarchy of the plate.** Hours, day, place and confidence are read in one look, at arm's length.
- **Danger changes the form.** The solid plate, octagons, hatching and "peligro" on each day leave no doubt, and do not rely on colour.
- **The three themes are one design.** Dark is excellent. Red night is really only red.
- **The detail sheet.** The index wedge, confidence blocks and tide curve are the best drawn parts of the app. Readings align well.
- **Consistent parts.** Switches, pills, rows and fields repeat faithfully. Phone form: one column, large targets, "Guardar" always at hand. No button or link under 44 px was found on the phone home screen.
- **The tablet detail** uses two columns with sense.

## Critical

None.

## Major

**V1. On a short phone, danger notices cover the map controls.** Light, 390x664 (the height left by a browser with its bars), scenario `orangeWarning`, first screen. The red plate and the yellow band leave about 47 px of map. The tops of the species, search, layers and menu buttons are under the band, and "Mi posición" is hidden completely. At 320x640 in `storm`, half of the control row is under the plate; at 360x640 only the control row fits. Without the mock strip there would be 18 px more: the location button would still be hidden at 390x664. At 390x844 the map keeps only about 154 px. The same warning is also said three times: plate, band and boxed notice.
*Fix:* when the plate already says danger, put the warning and its end time in the plate and drop the band (DESIGN section 10: one band only). Give the map a minimum height, and lower the sheet to fit it. Below that minimum, hide the location button. `styles/shell.css`, `app/Shell.tsx`, `app/ConnectionBar.tsx`. See `visual/phone-short-official-warning.png`.

**V2. Offline and expired states pile up notices and break the plate.** Light, 390x844. Load once, go offline, advance 3 h and reload: "Sin conexión · datos de hace 3 h" squeezes the safety sentence into a four-line column, and two more boxes cover the map ("Sin conexión: ves lo último guardado", "Mapa sencillo"). After 72 h, "Previsión caducada" appears four times, the map is a strip under two boxes, and the map attribution is hidden behind one of them.
*Fix:* one place for connection and age. Put the age on its own line when it is longer than "hace 40 min", remove the floating offline box when the plate says it, and leave "Mapa sencillo" for the layers panel while offline. `home/Answer.tsx`, `app/Shell.tsx` (`app-offline`), `map/controls/Notes.tsx`. See `visual/phone-offline-and-expired.png`.

**V3. The index on the coast is drawn as blocks.** All sizes and themes, first screen and zoomed in. The casting strip is a staircase of green squares with holes, spikes and a detached square off San Cibrao, against a finely drawn coastline. The pale tint offshore also ends in a staircase. Danger hatching has the same broken edge. SPEC asks for a smooth heatmap, and this is the first thing the eye finds on the map.
*Fix:* keep the calculation per cell, but draw the strip as a smooth band: a distance-to-coast mask with a soft edge, clipped by the land. Fade the offshore tint at its limit. Index values are already interpolated; the per-cell flags are not. `map/gl/scoreShader.ts`, `map/gl/ScoreLayer.ts`. See `visual/desktop-zoom-blocks.png`.

**V4. The low-confidence pattern looks like a fault, and the legend shows a different one.** Light, 1440x900, choose "vie 1"; also on the phone at "jue 31". A disc of white horizontal bars floats over the sea like a failed tile. The legend explains "poca confianza" with *vertical* bars, which match the strip in the dock but not the map.
*Fix:* draw the legend sample with horizontal gaps, as on the map. Make the gaps finer and fade them at the edge of the area. `Swatch` in `map/controls/Legend.tsx`, `map/gl/scoreShader.ts`. See `visual/desktop-low-confidence-and-two-axes.png`.

**V5. The map does not show the place the plate recommends.** Light, 390x844, 768x1024 and 1440x900, `calm`. The plate says "As Salseiras". On tablet and desktop the orange pennant is on another cape, with 74; on the phone there is no pennant, and As Salseiras is one of several unnamed discs marked "1". The low sheet gives it a large 91, next to a clock at 11:00, while its mark says 73: the 91 is for Thursday at 08:00, and the closed sheet does not say so.
*Fix:* always mark and name the plate's spot, with a shape of its own when it is for another hour. Write the hour beside the figure in the low sheet: "91 · jue 31, 8 h". `map/controls/marks.ts`, `map/controls/Markers.tsx`, `home/HomePanel.tsx`. See `visual/phone-calm-light.png`.

**V6. On desktop the dock has two week scales that disagree.** 1440x900, every theme. The rule puts "lun 28" at x = 97 and the tab below it puts "lun 28" at x = 220. With "vie 1" chosen, the selected tab sits under "sáb 2" of the rule and the hand is outside it. The midnight lines also cross out tide times (20:43, 21:39, 22:44, 23:52, 00:59).
*Fix:* when the whole week fits, align each tab with its day on the rule, with a narrower "hoy", and drop the repeated day names. Give the times a background, or stop the midnight line below them. `map/dock/Dock.tsx`, `map/dock/draw.ts`. See `visual/desktop-low-confidence-and-two-axes.png`.

**V7. The tide reading is cut as soon as the hour changes.** Light, 390x844, tap "jue 31": "pleamar 10:04, en 2 h 4 …". Measured on "mar 29": the text needs 175 px and has 147. At 360 px it is cut even at the present hour. This is a core reading, at the reference size.
*Fix:* away from the present hour, drop the countdown and leave "pleamar 10:04", or put the date under the clock. `map/dock/Dock.tsx`, `map/map.css` (ellipsis near line 510). See `visual/phone-scrubbed-hour-cut.png`.

**V8. When the source fails, "Reintentar" cannot be seen.** Light, 390x844, `upstreamDown`. The button is at y = 809, inside the closed sheet and under the dock. The first screen offers no action, and the legend still explains an index that is not there.
*Fix:* put "Reintentar" in the plate, and hide the index scale when no index is drawn. `home/Answer.tsx`, `map/controls/Legend.tsx`.

**V9. The seabed legend covers what it explains.** Light, 390x844, layer "Tipo de fondo". Seven rows, about 120x180 px, hide the ría de Viveiro, stretches of coast and the marks of several spots, including As Salseiras.
*Fix:* fold it on phones into a "Fondo" button, or show only the classes in view in two columns. `SeabedKey` in `map/controls/Legend.tsx`. See `visual/phone-seabed-legend.png`.

**V10. The catch log on desktop looks unfinished.** Light, 1440x900, `/capturas`, empty. It takes the whole window: a few lines at the top left, the buttons at the bottom left and nothing else. Settings opens as a panel beside the map, so the two do not look like the same app.
*Fix:* use the same side panel as settings. `log/LogView.tsx`, `log/log.css`.

**V11. At 200 % text, names are lost.** Light, 390x844, root text size doubled, detail open. The plate reads "Enseada …" and the sheet title "Enseada de…": the name cannot be read in either. Rank digits spill out of their discs and the attribution is half hidden under the plate. DESIGN section 2 says nothing is cut.
*Fix:* let both names wrap without limit at large text, move the sheet buttons to their own row, and size the discs in rem. `styles/shell.css` (ellipsis near line 262), `styles/ui.css`, `map/map.css`. See `visual/phone-text-200.png`.

## Minor

1. **Night, danger, phone:** the plate is a solid bright red area of about 138 px, the brightest thing on a screen meant to protect night vision. Use a black plate with a thick red frame, octagon and red text.
2. **Best spots, phone, half sheet:** controls and notes leave room for one result. Join the filter and the switch in one row, and move the age and access notes below the list.
3. **Full sheet, phone:** the title grows, so "Enseada de Regodola" wraps and touches the drag handle, while it fits in one line at half. Keep one size, and leave 8 px under the handle.
4. **Detail sheet:** the index appears twice, small in the header and large just below. Show it in the header only after the large one scrolls away.
5. **Selected spot, phone:** the pennant loses its index and name, which the tablet shows.
6. **Legend, attribution and tide flag, phone and tablet:** they cut the labels of Viveiro, Burela and Ortigueira. Tell the map to keep labels out of those areas.
7. **Water temperature layer:** with uniform water the map is one flat magenta, the strongest colour in the app, and the labels are half hidden under the plate. Lower its strength, and fit the scale to the range in view.
8. **Layers panel:** no samples of the drawings and no full legend, which DESIGN 9.12 asks for. The dialog also hides the map, so a layer is chosen blind.
9. **Species:** the chooser has no drawings, and the log repeats one generic fish for all. DESIGN 9.12 and 9.15 ask for drawings.
10. **Search before typing:** an empty white screen. Offer favourites, or nearby places when there are none.
11. **"Previsión descargada hace 1 min"** heads the catch log, where it means nothing.
12. **Small inconsistencies in the sheet:** satellite dates use heavy condensed figures while the ages beside them use plain text; "Presión" has no icon; "Aire" shows a sun with "cielo cubierto al 100 %".
13. **Wave chart, phone and desktop:** the "límite 2,0 m" label erases the curve of the first day. Put it at a free end of the line.
14. **Favourites:** the row says "Sin aviso" but not the index or state now, which DESIGN 9.14 asks for. The desktop home panel, in turn, repeats the plate and leaves its lower third empty: the first rows of the ranking would fit there.

## What would raise the score most

V3, V4 and V5 make the map worthy of the rest. V1, V2 and V8 repair the bad-news screens. V7 is small and is seen all the time.
