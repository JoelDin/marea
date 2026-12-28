# Review round 3: changes of pull requests #21 to #24

Date: 2026-12-28. Reviewed: `git diff 4383927^1 7adaa61` (main at 7adaa61), code only. This is the final, narrow review: what the fixes broke or left half done. Items already listed as open in `PROGRESS.md` are not repeated.

**0 critical, 1 major, 4 minor.**

## Major

### S1. A tap on exposed rock is answered with the looser limits of calmer water beside it

- **Input.** Shore, any species, tap at 43.71196, -7.60339: rock that dries, exposure 0.50. Real week of the test fixture with waves x0.75, hour 2026-12-30T07:00Z.
- **Expected.** Danger. With exposure over 0.35 the strict limits apply (2.0 m, 20 kW/m), and the wave power is over them. Until #21 the app judged this point so.
- **Actual.** The tap moves 104 m to a cell of exposure 0.25, with the ordinary limits (2.5 m, 28 kW/m). The hour is allowed, "caution", with index 88. Three hours of the next 72 change from danger to allowed.
- **Second example.** 43.44830, -8.30553 (dries, 0.38 to 0.25, 102 m): nine hours, the first one with waves of 2.01 m and index 77.
- **How often.** On the north coast, 4,442 random taps moved; 16 of them crossed from strict to ordinary limits (0.4 %). With waves x0.75, 15 of those 16 had hours that went from danger to allowed. With waves x1, none: the sea is over both limits. So it shows in a middling sea, which is when people decide.
- **In the app.** Seen at both points in the running app: the sheet uses the limit of 2.5 m. It does say that the tap was moved 0.1 km, but not that other limits apply. At the first point the advice for exposed rock ("Antes de bajar a la orilla") is missing too. The unsafe hours themselves were reproduced with the engine and not in the browser: no mock scenario has a sea of that height.
- **Same cause, closed zones.** A tap on the shore of a reserve can move to free water outside it, and the sheet does not name the reserve. At 43.67978, -8.07010 the nearest water is closed; the answer is now a point 338 m away with index 83. Before, it was refused. 5 of 8,034 moved taps in Galicia (one closed, four in the margin).
- **Cause.** `packages/scoring/src/answers.ts:115-129` (`groundNear`): `nearestCell(..., fishable)` looks only at the zone, cast and depth of the destination. The exposure of the tapped cell and the zone of the nearest water are forgotten.
- **Suggested fix.** Judge the safety with the higher exposure of the two: that of the tapped cell (or of the nearest water, for a tap on land) and that of the destination. Do not move when the nearest water is in a closed zone or its margin. Add a test with the two points above and the reserve.

## Minor

- **m1.** The beach "Praia da Panadeira" (`praia-da-panadeira-sanxenxo`) is 116 m from the point of the closed harbour of Sanxenxo. It can be proposed, and its sheet is then headed "Puerto cerrado a la pesca". It is the only one of the 403 shore spots. `tools/spots/choose.ts` leaves out closed harbours only among places of kind `port`.
- **m2.** A tap within 350 m of a closed harbour can move outside that radius, and the notice goes: `PlaceSheet.tsx` asks with the moved point. 6 of 8,034 moved taps. Ask with both points.
- **m3.** Read, not run: the server renewed the keys of its forecast and satellite copies for the new grid (`2:`), and the device did not (`apps/web/src/data/index.ts:156` and `:331`). A copy saved by the previous version is read half a cell away until it is renewed. Only for who already had the app.
- **m4.** Read, not run: `apps/server/src/upstream/mock.ts:199` still rounds the cell of the sample down (`Math.floor`), on purpose according to its comment. The distances to the model shown in the mock mode are therefore not those of the live one.

## Checked and found right

- **Unit tests** of `scoring`, `safety` and `shared`: 157 pass, among them the comparison of the map with `scorePlace` at the same place and hour, shore and boat.
- **Sheltered shore.** `isSheltered` and class 0 of the kernel use the same limit and the same mode. The missing swell is in neither the index nor the unknown limits.
- **`farAhead` and `leadHours`.** Map, sheet and lists get them from the same function. A wave over the limit stays danger, never "too far ahead".
- **`isFlat` and the home answer.** Read: a week with under 90 % of its hours allowed is not flat, and only allowed hours can be proposed.
- **Unknown safety.** Not allowed in any path read, and the sheet withdraws the index.
- **Moved taps and spots.** None of the 403 shore spots moves when it is opened, so list and sheet speak of the same point.
- **Grid on n/12.** 400,000 random points, a third of them on or halfway between nodes: every node with weight is in the tiles asked for, each node is inside the bounds of its tile, and the weights add up to 1.
- **The map always arrives.** In 0.2 to 0.9 s when the answer comes, and in 4.4 s when it does not. Run: calm, upstream down, budget used up, server that never answers, server cut off, map script that fails, first visit or not, home and shared place, at 390x844, 844x390 and 1280x800. Not every combination.
- **Nothing stays hidden.** After the wait, no part under the first-use notice was left hidden in any of those cases.
- **`inert`.** On with the sheet at full height on a phone, off when the window becomes wide, on again when it narrows.
- **Focus.** On closing a place it returns to its mark, or to the title of the sheet if the mark has gone. On leaving Settings it returns to the menu. Pressing Tab 80 ms after closing a place was respected on a desktop. The arrival of the map does not take the focus from an open dialog.
- **Address and title.** Search, Back and Forward keep the address and the open place equal. A shared place gives its title to the page.

## Not checked

- Live data, a real phone, a screen reader and browsers other than Chromium.
- A slow line with a throttled processor: the times above are of a fast machine, with answers cut or held by hand.
- An installed app going offline: the service worker was blocked in these runs.
- Lint, type check, end-to-end tests and Lighthouse.
- The tide shift, the rate limits, the photo clean-up and the search changes: at most read.
