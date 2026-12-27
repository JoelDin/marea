# Basemap, place search and warning fixtures

Retrieved: **2026-12-27**, with a generic User-Agent. Terms and recommendations: `docs/research/basemap-geocoding.md`.

## Basemap

| File | URL |
|---|---|
| `ofm-style-liberty.json`, `ofm-style-dark.json` | `https://tiles.openfreemap.org/styles/liberty`, `/styles/dark` |
| `ofm-tilejson.json` | `https://tiles.openfreemap.org/planet` |
| `ofm-tile-14-7851-5975.pbf` (Morás / Praia de Lago) | `https://tiles.openfreemap.org/planet/20261220_080001_pt/14/7851/5975.pbf` |
| `ofm-tile-12-1962-1493.pbf` | same path, `12/1962/1493.pbf` |
| `ofm-glyphs-sample.pbf` | `https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf` |
| `ofm-sprite.json` | `https://tiles.openfreemap.org/sprites/ofm_f384/ofm.json` |
| `ign-base-14-7851-5975.jpg` | `https://www.ign.es/wmts/ign-base?layer=IGNBaseTodo&style=default&tilematrixset=GoogleMapsCompatible&Service=WMTS&Request=GetTile&Version=1.0.0&Format=image/jpeg&TileMatrix=14&TileCol=7851&TileRow=5975` |
| `ign-pnoa-14-7851-5975.jpg` | Same URL with `/wmts/pnoa-ma` and `layer=OI.OrthoimageCoverage` |
| `error-ofm-missing-tile-200-empty.pbf` | `.../planet/20261220_080001_pt/14/99999/5967.pbf`: **HTTP 200, 0 bytes** |
| `error-ign-wmts-unknown-layer.xml` | IGN URL above with `layer=Nope`: HTTP 400 |
| `error-ign-vector-style-403.txt` | A guessed IGN vector style address: HTTP 403 |

## Place search

`geocode-<service>-<query>.json` for Xove, Praia de Esteiro, Burela, San Cibrao and Cabo Ortegal.

| Service | URL |
|---|---|
| Photon | `https://photon.komoot.io/api/?q=<q>&limit=5&lat=43.72&lon=-7.48` |
| Open-Meteo | `https://geocoding-api.open-meteo.com/v1/search?name=<q>&count=5&language=es&countryCode=ES` |
| CartoCiudad | `https://www.cartociudad.es/geocoder/api/geocoder/candidates?q=<q>&limit=5` |
| Nominatim | `https://nominatim.openstreetmap.org/search` (JSON output) |

Errors: `error-photon-missing-q-400.json` (400), `error-open-meteo-geocoding-missing-name-400.json` (400), `error-cartociudad-missing-q-204-empty.json` (**204, empty**), `error-nominatim-missing-parameter.json` (`/lookup?format=jsonv2` without ids: **200, `[]`**).

## Offline gazetteer

`gazetteer-ngbe-north-galicia.json`: 884 beaches, capes, islands, inlets, ports, towns and villages from Cedeira to Ribadeo. Real data, ready to bundle.

- Source: NGBE (Instituto Geográfico Nacional), **CC BY 4.0 ign.es** as stated in the service capabilities.
- URL, paged with `startIndex` 0 to 7000: `https://www.ign.es/wfs-inspire/ngbe?service=WFS&version=2.0.0&request=GetFeature&typeNames=gn:NamedPlace&count=1000&startIndex=0&bbox=43.52,-8.10,43.80,-6.98,urn:ogc:def:crs:EPSG::4326`
- 7,030 names downloaded, filtered by `localType`, exact duplicates removed. Coordinates are ETRS89 (EPSG:4258), used here as WGS84.
- `error-ngbe-unknown-type-400.xml`: `typeNames=gn:Nope`.

## Warnings

| File | URL |
|---|---|
| `aemet-galicia-rss.xml` | `https://www.aemet.es/documentos_d/eltiempo/prediccion/avisos/rss/CAP_AFAC71_RSS.xml` |
| `error-aemet-request-rejected-200.html` | Same URL with an `Origin` header and another User-Agent: **HTTP 200 with an HTML "Request Rejected" page** |
| `meteoalarm-spain-a-marina-subset.json` | `https://feeds.meteoalarm.org/api/v1/warnings/feeds-spain`. Cut to 5 of 366 warnings, with only the areas ES845 and ES206. All had expired when retrieved |
| `error-meteoalarm-unknown-feed.txt` | `.../warnings/feeds-nowhere`: HTTP 404, empty body |
| `meteogalicia-avisos-xove-empty.json` | `https://servizos.meteogalicia.gal/mgrss/predicion/adversos/jsonAvisosConcellos.action?dia=-1&idConcello=27025` |
| `error-meteogalicia-unknown-concello-200-empty.json` | Same with an unknown `idConcello`: **200, same empty list** |
| `error-meteogalicia-404.html` | A wrong path on the same server: 404 |
