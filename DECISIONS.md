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
