# Progress

**Current phase:** 2 · Architecture and 3 · Design prototypes, in parallel
**Exact next step:** architecture agent writes `docs/ARCHITECTURE.md` and the shared types on branch `architecture`; then an adversarial reviewer; then fix and freeze. The three prototypes go on branch `design`; when all are done, a fourth agent compares them and `DESIGN.md` is written.
Work on the branch of the current phase; open a pull request into `main` when the phase is complete, merge it, then branch again for the next phase. One pull request per finished, runnable unit of work: no empty or padded ones.
If a report below is missing from disk, relaunch only that agent.

**Resuming:** an hourly in-session check restarts interrupted work. It disappears if the session is closed; then reopen the session in this folder and ask to continue.

## Checklist

- [x] State files, spec, git repository
- [x] 1 Research, merged into `docs/DATA_SOURCES.md`
- [ ] 2 Architecture: plan and shared types, adversarial review, interface freeze
- [ ] 3 Design: three prototypes, comparison, `DESIGN.md`
- [ ] 4 Build: adapters and cache, bathymetry, scoring, map, detail sheet, catch log and offline, translations
- [ ] 5 Integrate
- [ ] 6 Review rounds (minimum 3)
- [ ] 7 Definition of done verified, final report

## Subagent ownership

| Agent | Owns | Status |
|---|---|---|
| Marine, weather and tide APIs | `docs/research/marine-apis.md`, `fixtures/{open-meteo,meteogalicia,erddap}/` | done |
| Bathymetry and seabed | `docs/research/{bathymetry.md,prototypes/}`, `fixtures/{emodnet,gebco}/` | done |
| Species biology and records | `docs/research/species{.md,-draft.json}`, `fixtures/{obis,gbif}/` | done |
| Regulations, zones, basemap | `docs/research/{regulations,basemap-geocoding}.md`, `fixtures/{zones,basemap}/` | done |
| Competing apps | `docs/research/competitors.md` | done |
| Architect | `docs/ARCHITECTURE.md`, `packages/shared/`, root tooling, workspace shells | done |
| Architecture reviewer | `docs/reviews/architecture.md` | running |
| Designer A, engraved chart | `design/prototypes/a/` | done, not yet committed |
| Designer B, bridge instrument | `design/prototypes/b/` | done, not yet committed |
| Designer C, Atlantic light | `design/prototypes/c/` | done, not yet committed |
| Design director | `DESIGN.md`, `design/COMPARISON.md`, `design/tokens.css` | running since 04:52 |

## Pull requests

- #1 Research: merged

## Review scores

None yet.

## Known bugs

None yet.

## Must recheck before release

- EU recreational pollack rule for areas 8 and 9 from 2027-01-01 (the 2026 rule expires on 2026-12-31).
- Cedeira and Miñarzos reserve plans for 2027 (current ones expire on 2026-12-31).
- EMODnet Geology licence (its catalogue records disagree) and EMODnet Seabed Habitats (503 on 2026-12-27).
- Whether the MeteoGalicia tide zero equals LAT; until then, state the depth uncertainty.
- Tide coefficient constants over a full year, not only December and January.

## Environment

Node 22.22, npm 10.9, Python 3.13, Google Chrome, Docker, Playwright browsers cached. No GDAL and no pnpm.
