# Progress

**Current phase:** finished on 2026-12-28; what is open is listed below
**Exact next step:** see "Next step" under the review scores.
Work on the branch of the current phase; open a pull request into `main` when the phase is complete, merge it, then branch again for the next phase. One pull request per finished, runnable unit of work: no empty or padded ones.
If a report below is missing from disk, repeat only that task.

**Memory:** at most two tasks at once and one heavy command at a time, with a memory cap. Running six tasks in parallel exhausted the 13 GB of the laptop.


## Checklist

- [x] State files, spec, git repository
- [x] 1 Research, merged into `docs/DATA_SOURCES.md`
- [x] 2 Architecture: plan and shared types, adversarial review, interface freeze
- [x] 3 Design: three prototypes, comparison, `DESIGN.md`
- [x] 4 Build: adapters and cache, bathymetry, scoring, map, detail sheet, catch log and offline, translations
- [x] 5 Integrate
- [ ] 6 Review rounds (minimum 3)
- [ ] 7 Definition of done verified, final report

## Ownership

| Task | Owns | Status |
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
| B3 Scoring | same | done, merged in #6 and #7 |
| B4 Map | same | done, merged in #9 |
| B5 Detail sheet | same | done, merged in #11 |
| End-to-end tests | `e2e/**`, `playwright.config.ts` | done, merged in #16 |
| Review 1, scoring | `docs/reviews/round-1/scoring.md` | done, 4/10; fixed in #13 |
| Review 1, data | `docs/reviews/round-1/data.md` | done, 6/10; fixed in #14 |
| Review 1, security and code | `docs/reviews/round-1/security.md` | done, 7/10; fixed in #16 |
| Review 1, visual | `docs/reviews/round-1/visual.md` | done, 7/10; shell and plate fixed in the tree, map being fixed |
| Review 1, angler | `docs/reviews/round-1/angler.md` | done, 5/10 (1 critical); critical and majors fixed in the tree |
| Review 1, QA; accessibility and performance | `docs/reviews/round-1/` | to launch when the two above end |
| B6 Catch log and offline | same | done, merged in #7 |
| B7 Shell and translations | same | done, merged in #7 with the data client, B6 and the map worker |
| B8 First answer and ranking | same | done, merged in #10 |

## Pull requests

- #1 Research: merged
- #2 Design system and prototypes: merged
- #3 Architecture and contracts: merged
- #4 Seafloor, spots and place names: merged
- #5 Server and tides: merged
- #6 Conditions index, safety and ranking: merged
- #7 App shell, catch log, offline mode and data client: merged
- #8 Galician dates, retry, caution wording and wave trend: merged
- #9 Map, layers and time scrubber: merged
- #10 First answer, no-safe-window screen and ranking: merged
- #11 Detail sheet and spot comparison: merged
- #12 True model cell of currents and temperature: merged
- #13 Strict limits on exposed coast, and the scoring review: merged
- #14 Data review: merged
- #15 Octopus closed inside the rías: merged
- #16 Browser tests and the fixes of the security review: merged
- #17 Reports of the visual and angler reviews, documents tidied: merged
- #18 From land or by boat, harbours on the map, and the fixes of the visual and angler reviews: merged
- #19 Village harbours from OpenStreetMap: merged
- #20 Fixes of the accessibility, performance and QA reviews: merged
- #21 Fixes of the round 2 security and QA reviews: merged
- #22 Fixes of the round 2 angler and scoring reviews: merged
- #23 Fixes of the round 2 data and visual reviews: merged
- #24 Fixes of the round 2 accessibility and performance review: merged
- #25 Fixes of the last review: merged
- #26 Close: satellite wait, README with screenshots and deployment: merged

## Review scores

| Round | Visual | Angler | Data | Scoring | QA | Accessibility and performance | Security and code |
|---|---|---|---|---|---|---|---|
| 1 | 7 | 5 | 6 | 4 | 7 | 6 | 7 |
| 2 | 8 | 6 | 7 | 7 | 7 | 7 | 7 |

Round 3 was one narrow review of #21 to #24, without scores: 0 critical, 1 major (fixed), 4 minor (m2 and m3 fixed; m1 and m4 open). Report: `docs/reviews/round-3/final.md`.

**Next step:** none. Closed with #26: clean clone started from the README, live walk of 21 screens in three languages without console errors, overflow or missing texts, Lighthouse 99 (sample) and 95 to 97 (live), accessibility 100. Not met: a shared place opened for the first time gets 63 with live data; scores of 9 and two clean rounds were dropped by the owner.

Left from round 1: scoring m3, m4 and m6; data m6 and m8; angler m7 and m9; visual minors 2, 4, 8, 9, 10, 12 and 14.

Left from round 2: scoring m2 (order of the windows), m3, m4, m5, m7 and m8, and the boat index at far zoom; angler m9 and the rules of the State ports (A Coruña, Ferrol, Vigo, Marín, Vilagarcía); data m1, m3, m4, m5 and m6; visual minors 1, 3, 5 to 15; accessibility m5 (lazy scripts 488 of 420 KB), m6, m7 and m8; the first answer on a slow phone (5.1 s against 2.5) and Lighthouse of a shared place (79).

## Integration to-do

- Check that the first answer, the sheet and the map never contradict each other (the shell's sample plate said "Mejor hoy" over a map full of danger).
- Review the texts of B5 and B8 in Galician and English.
- End-to-end: log export, erase and import; offline map in a saved area; expired forecast with tides; warning kept offline; no alert in danger; update with a form open; privacy with the real client.
- Landing helper: `.git/marea-land.sh <branch> <title> <body-file> <paths>` (local, untracked).

- Lazy scripts exceed the 420 KB we set ourselves. MapLibre alone is about 259 KB. Possible savings: load `zones.json` as data (about 6 KB) and one language at a time in `i18n/later.ts` (up to about 10 KB).
- Map at 200 % text on phones hides the legend; phone landscape leaves the map 127 px high.
- Frame time at 1440x900 with 4x CPU slowdown is 20.8 ms (p95), over the 16.7 ms target.
- Plate names are cut short at 200 % text.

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
