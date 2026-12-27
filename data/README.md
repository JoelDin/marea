# Committed map data

Everything here is made by one command, except `v1/species-records.json`:

```
node tools/ground/rebuild.ts                 # uses .cache/ground-sources, downloads what is missing
node tools/ground/rebuild.ts --refresh       # asks every service again
node tools/ground/rebuild.ts --raw <folder>  # another folder for the downloads
```

It takes about 15 s with the downloads in place and 3 to 4 minutes without them (about 145 MB, no keys, 311 Open-Meteo calls). The same downloads always give the same files. `builtAt` in a tile is the time of the newest download. `npm test` checks the result.

| File | Content | Source and licence |
|---|---|---|
| `tiles/v1/seafloor/*.bin` | Depth below LAT, slope, relief, seabed | EMODnet Bathymetry DTM 2024 and EMODnet Geology, **CC BY 4.0** |
| `tiles/v1/coast/*.bin` | Land, shore distance and direction, exposure, headlands, closed zones | © OpenStreetMap contributors, **ODbL 1.0** |
| `v1/nodes.json` | Ocean model nodes of Galicia; `marineCells` adds the real cell of each | Derived from the coast tiles, **ODbL 1.0**; cells from Open-Meteo, CC BY 4.0 |
| `v1/gazetteer.json` | Coastal names | NGBE, Instituto Geográfico Nacional, **CC BY 4.0 ign.es** |
| `v1/spots.json` | Names and positions of candidate spots | Names NGBE; positions chosen with the tiles above |
| `v1/spots-seafloor.json` | Depth, relief and seabed of the spots | EMODnet, **CC BY 4.0** |
| `v1/spots-coast.json` | Shore facts of the spots | © OpenStreetMap contributors, **ODbL 1.0** |

- **Keep the two families apart.** Nothing from OpenStreetMap may enter a seafloor file, and they are never joined on disk. A test builds the seafloor with and without the coastline and expects the same bytes. Files derived from OpenStreetMap can be reused under the ODbL, with the same credit.
- **Not for navigation.** On the north coast the survey is smoothed between contours: single rocks and small reefs are missing.
- A spot is a place with a name or with marked relief. It says nothing about catches, access or permission.
- Land in the seafloor files is cut at 10 m above LAT. Relief is 0 on drying ground, and where too little water surrounds a cell.
- Level 1 is the median (depth) or the mean (slope, relief) of 16 level 0 cells, so its slopes are gentler.
