# Decisions

One line each: decision, then reason. Newest last.

- 2026-12-27 · Each phase is built on its own branch and merged through a pull request on GitHub (`JoelDin/marea`). Reason: the owner asked for this on 2026-12-27; it replaces the original "do not push" rule for this repository only. Publishing elsewhere, deploying and spending money are still off limits.
- 2026-12-27 · The GitHub repository starts private. Reason: making it public is the owner's decision.
- 2026-12-27 · The full spec and the agent rules file stay on the owner's machine, untracked. Reason: the owner's global rule about what is uploaded to GitHub.
- 2026-12-27 · Only the orchestrator runs git commands; subagents just write the files they own. Reason: parallel agents would collide on the git index.
- 2026-12-27 · Research agents write to separate files in `docs/research/`; the orchestrator merges the source findings into `docs/DATA_SOURCES.md`. Reason: two agents must never edit the same file.
- 2026-12-27 · The owner is the only author of commits and pull requests, using the GitHub noreply address. Reason: the owner's rule, and it keeps the email private.
- 2026-12-27 · Closed-zone edges get a warning margin around the polygon, not a hard line. Reason: some polygons come out smaller than the official area, so a spot just outside may really be closed.
- 2026-12-27 · Every regulation has a start and end date; past its end date the app shows "not confirmed" with the official link. Reason: several rules expire on 2026-12-31.
- 2026-12-27 · The app opens on the sea off Xove (43.73, -7.48), and any chosen point on land snaps to the nearest sea cell with a visible note. Reason: the first test point, 43.72, -7.48, is on land.
- 2026-12-27 · Depth ships as quantised binary tiles built by a Node script, and the outputs are committed. Reason: half the size of terrain-RGB, no GDAL, and a clean clone works without downloads.
- 2026-12-27 · Files derived from OpenStreetMap stay separate from EMODnet-derived files. Reason: the ODbL share-alike terms apply only to the former.
- 2026-12-27 · Observer names are removed from the committed species fixtures. Reason: tests do not need personal data.
- 2026-12-27 · Nearby species records are shown as information and do not change the score at first. Reason: A Mariña has about 30 usable records per grid cell for all species, too few to correct for bias.
- 2026-12-27 · Tide-phase curves stay shallow, and pressure, moon, chlorophyll and fronts get low weights. Reason: research found little or no direct evidence for them.
- 2026-12-27 · The app stays non-commercial. Reason: the free Open-Meteo tier and part of the species records require it.
- 2026-12-27 · TypeScript 6.0 and jsdom 28.1 are pinned. Reason: newer versions do not fit typescript-eslint or the installed Node 22.22.0.
- 2026-12-27 · No server framework, chart library or PWA plugin. Reason: the needs are small and the caching rules are custom.
- 2026-12-27 · Currents and waves are requested separately. Reason: currents then come from a nearer model cell.
- 2026-12-27 · Closed-zone margin is 300 m, and 200 m for the national park. Reason: it covers the largest shortfall found against official areas.
- 2026-12-27 · A closure whose rule has expired still blocks recommendations on its usual dates until a new rule is confirmed. Reason: caution; it affects pollack from 2027-01-01.
- 2026-12-27 · Danger limits are the app's own: waves of 2.5 m from shore and 2 m by boat, plus power, wind, gust, visibility and storm limits in `safety.json`. Reason: no official limits for recreational fishing were found.
- 2026-12-27 · "Any species" takes the best species in season and always names it. Reason: an average would describe no real fish.
- 2026-12-27 · Structure and wind preferences are expert judgement and labelled so. Reason: the research found no direct source.
- 2026-12-27 · In shore mode, water beyond 300 m is dimmed and never ranked. Reason: it is out of casting range.
- 2026-12-27 · Mean sea level at seven ports is estimated from MeteoGalicia tide tables. Reason: no official figure was found.
- 2026-12-27 · Accessibility is checked with axe in the browser. Reason: the usual lint plugin does not support ESLint 10.
- 2026-12-27 · Visual direction B, "Instrumento de puente", with a smooth score tint, a seven-day row and approximate numbers taken from the other two. Reason: best average in an independent comparison (7.7 against 7.1 and 6.9) and the clearest time and danger display. See `design/COMPARISON.md`.
- 2026-12-27 · The no-safe-window screen does not link to boat mode. Reason: it would read as a way round the warning.
- 2026-12-27 · Danger limits lowered after review: boat 1.5 m, and 2.0 m from exposed rock; 2.5 m stays for less exposed shore. Reason: 2 m is the design limit of category C boats, and single waves reach almost twice the average height. Replaces the earlier boat limit.
- 2026-12-27 · A missing input that could rule a spot out blocks the recommendation. Reason: in tests, hiding an unsuitable seabed raised the index from 3 to 79.
- 2026-12-27 · An official warning applies until its own end time, however old the download is. Reason: losing signal must not clear a warning.
- 2026-12-27 · The app asks for a species on first use, with "any" as one option. Reason: in "any" mode most shore spots tie, so the ranking says little.
