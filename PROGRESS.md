# Progress

**Current phase:** 4 · Build, end of wave 1 and wave 2
**Exact next step:** `packages/{scoring,safety,astro,config}` and `apps/server` + `packages/tides` land on their own. All of `apps/web/src` is interdependent: when B7 is solid, land B7 with `data`, `score`, `worker`; then B6 (`log`, `offline`, `sw`), B4 (`map`), B8 (`home`) and B5 (`sheet`). Then the integration list below and the review rounds.
Work on the branch of the current phase; open a pull request into `main` when the phase is complete, merge it, then branch again for the next phase. One pull request per finished, runnable unit of work: no empty or padded ones.
If a report below is missing from disk, relaunch only that agent.

**Resuming:** an hourly in-session check restarts interrupted work. It disappears if the session is closed; then reopen the session in this folder and ask to continue.

## Checklist

- [x] State files, spec, git repository
- [x] 1 Research, merged into `docs/DATA_SOURCES.md`
- [x] 2 Architecture: plan and shared types, adversarial review, interface freeze
- [x] 3 Design: three prototypes, comparison, `DESIGN.md`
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
| Architect | contracts, now frozen | done |
| Architecture reviewer | `docs/reviews/architecture.md` | done: 3 critical, 18 major |
| Designer A, engraved chart | `design/prototypes/a/` | done |
| Designer B, bridge instrument | `design/prototypes/b/` | done |
| Designer C, Atlantic light | `design/prototypes/c/` | done |
| Design director | `DESIGN.md`, `design/COMPARISON.md`, `design/tokens.css` | done |
| B1 Data and cache | same | server and tides merged in #5; `apps/web/src/data` lands with B7 |
| B2 Bathymetry | same | done, merged in #4 |
| B3 Scoring | same | done, landing |
| B4 Map | same | resumed 15:44 after a session restart |
| B5 Detail sheet | same | wave 2, resumed 15:44; only the stub existed |
| B6 Catch log and offline | same | done; land it after B7, whose controls it uses |
| B7 Shell and translations | same | resumed 15:44 |
| B8 First answer and ranking | same | wave 2, resumed 15:44; only the stub existed |

## Pull requests

- #1 Research: merged
- #2 Design system and prototypes: merged
- #3 Architecture and contracts: merged
- #4 Seafloor, spots and place names: merged
- #5 Server and tides: merged
- #6 Conditions index, safety and ranking: landing

## Review scores

None yet.

## Integration to-do

- Mount `ConnectionNote` in the shell, the home answer and the sheet, so the expired notice and known warnings show.
- Make the map style files available offline from the first visit (`PRECACHE` in `apps/web/vite-plugins/service-worker.ts` omits json and pbf).
- End-to-end: log export, erase and import; offline map in a saved area; expired forecast with tides; warning kept offline; no alert in danger; update with a form open; privacy with the real client.
- Landing helper: `.git/marea-land.sh <branch> <title> <body-file> <paths>` (local, untracked).

- Lazy scripts measure 434.5 of the 420 KB we set ourselves, before the sheet and the home screens; look for savings.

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
