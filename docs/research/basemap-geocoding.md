# Basemap and place search without keys

All services tested on **2026-12-27**. Sample answers: `fixtures/basemap/`.

## 1. Recommendation

| Need | Use | Fallback |
|---|---|---|
| Basemap | **OpenFreeMap** vector tiles with our own MapLibre style | Self-hosted **Protomaps** extract of Galicia |
| Aerial photo (optional) | IGN PNOA | none |
| Place search | **Bundled gazetteer first, then Photon** | Open-Meteo geocoding |

## 2. Basemap comparison

| Option | Key | CORS | Restyle | Offline | Verdict |
|---|---|---|---|---|---|
| OpenFreeMap | No | `*` | Yes, vector | Yes, with limits | **Primary** |
| Protomaps / PMTiles | No | `*` | Yes, vector | Yes, our own file | **Fallback** |
| IGN WMTS (base and PNOA photo) | No | `*` | No, images | Terms do not mention it | Photo layer; Spain only |
| EMODnet bathymetry tiles | No | `*` | No, images | Not checked | Depth overlay only; blurred at zoom 14 |

### OpenFreeMap terms

- Home page: "Using our public instance is completely free: there are no limits on the number of map views or requests. There's no registration, no user database, no API keys, and no cookies."
- [Terms](https://openfreemap.org/tos/), updated 19 December 2026. Automated collection is banned "except for offline downloads as described below":
  - "at most 3,000 tiles and at most 50 MB" per offline download
  - "at most 4 parallel requests"
  - larger areas must be separate downloads started by the user
- The person integrating it must be 18 or older.
- There is no uptime guarantee, which is why a fallback is needed.
- **Attribution required:** "OpenFreeMap © OpenMapTiles Data from OpenStreetMap". MapLibre adds it automatically; do not hide it.

### Addresses

- TileJSON: `https://tiles.openfreemap.org/planet`
- Fonts: `https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf`
- Sprite: `https://tiles.openfreemap.org/sprites/ofm_f384/ofm`
- Ready styles: `https://tiles.openfreemap.org/styles/` + `liberty`, `positron`, `bright`, `dark` or `fiord`

### Traps

- The tile path contains a build date. Always read it from the TileJSON; never hard-code it.
- **A missing tile returns 200 with 0 bytes**, not 404. Do not store it as valid offline data.
- Tiles stop at zoom 14. Closer zooms stretch the same data.

### Themes

Use one style file with our own colours for light, dark and red-night. The colours of vector layers can be changed; the IGN images cannot, so hide the photo layer in red-night mode.

### Coast quality near Xove

The zoom 14 shoreline was drawn over the IGN photo at Morás and Praia de Lago. It follows rocks and harbour walls well. Sandy beaches are slightly off, as expected with tides. One tile was checked, not the whole coast.

### Offline

Save tiles only when the user asks, for a chosen area, within the limits above. Estimate the number of tiles before starting.

### Protomaps fallback

- Daily builds: `https://build.protomaps.com/YYYYMMDD.pmtiles`, kept for about a week.
- The docs discourage linking to these directly, so make our own copy with the `pmtiles extract` tool.
- Estimated size for Galicia (-9.5, 41.8 to -6.9, 43.95): **117 MB to zoom 14, 65 MB to zoom 13**. This was a dry run; the file has not been created.
- Data is ODbL and needs OpenStreetMap attribution. Its layer names differ from OpenFreeMap's, so it needs a second style mapping.

### IGN

The service states "CC BY 4.0 scne.es" and no fees. Addresses are in the fixtures README.

## 3. Place search comparison

| Query | Photon | Open-Meteo | CartoCiudad |
|---|---|---|---|
| Xove | Found | Found | Found, but coordinates are 0,0 |
| Praia de Esteiro | **Found, Xove beach first** | Not found | Ribadeo and Malpica, not Xove |
| Burela | Found | Found | Found, but coordinates are 0,0 |
| San Cibrao | Found; railway stops come first | Not found | Other places with the same name |
| Cabo Ortegal | Found | Found | Streets |

- **Photon** (`https://photon.komoot.io/api/`), CORS `*`. "You can use the API for your project, but please be fair - extensive usage will be throttled." Availability is not guaranteed. Data is OpenStreetMap, ODbL.
- **Open-Meteo geocoding**, CORS `*`. Non-commercial, "Less than 10'000 API calls per day, 5'000 per hour and 600 per minute", CC BY 4.0. The terms do not name the geocoding service specifically. When nothing is found the `results` field is absent.
- **CartoCiudad** needs a second call to get coordinates and ranks coastal names badly.
- **Nominatim must not be used for search-as-you-type.** [Its policy](https://operations.osmfoundation.org/policies/nominatim/) says "you must not implement such a service on the client side using the API" and allows one request per second at most.

### How to build it

1. Search the bundled gazetteer first. It is instant and works offline.
2. Ask Photon only after about 300 ms without typing and at least 3 letters. Send `lat` and `lon` to favour nearby results, and cache the answers.
3. Remove railway and bus stops from Photon results (`osm_key` `railway`, `osm_value` `bus_stop`).
4. Ignore accents, and treat *de*, *do* and *da* as equal. IGN writes "Praia **do** Esteiro" for the Xove beach that OpenStreetMap calls "Praia **de** Esteiro".
5. Show the municipality or distance: there are several beaches called Esteiro.

### Bundled gazetteer

`fixtures/basemap/gazetteer-ngbe-north-galicia.json` holds 884 coastal and town names from Cedeira to Ribadeo (92 KB).

- Source: NGBE, Instituto Geográfico Nacional, **CC BY 4.0 ign.es**. Credit it in the app.
- It contains Xove, Burela, San Cibrao, Cabo Ortegal and the Xove beach.
- It covers the north coast only. The same IGN service can supply the rest of Galicia.
- It has no municipality field, so work out the nearest town or show the distance.
