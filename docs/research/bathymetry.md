# Bathymetry, seabed and coastline research

Verified with real requests on 2026-12-27. Anything not verified is marked **UNVERIFIED**. Fixtures: `fixtures/emodnet/`, `fixtures/gebco/`.

## 1. Decisions

1. **Depth**: EMODnet DTM 2024 through WCS, coverage `emodnet__mean`, 1/960° grid, metres, negative below LAT.
2. **Format**: quantised Uint16 binary tiles (128x128 cells, 0.1 m), measured **1.45 MB for all Galicia**, 688 KB within 12 nm. Terrain-RGB PNG z6-z10 measured 2.7 MB.
3. **Seabed**: EMODnet **Geology** WFS `gtk:seabed_substrate_250k`, rasterised on the same grid (71 KB). EMODnet Seabed Habitats answered 503 to all five requests.
4. **Coastline**: OSM `natural=coastline` from Overpass, rasterised on the same grid (20 KB). ODbL.
5. **LAT to MSL**: use the measured offset table (2.0 to 2.4 m), section 4.
6. **Fallback**: GEBCO_2026 over OPeNDAP at CEDA.

> **The default point 43.72, -7.48 is on land** (EMODnet +42.2 m, and land in OSM). On the same meridian, 43.73 is sea (see section 3). The app needs a "snap to nearest sea cell" step or a different default.

## 2. EMODnet Bathymetry services

| Service | URL | CORS |
|---|---|---|
| WCS 2.0.1 | `https://ows.emodnet-bathymetry.eu/wcs` | `*` on success, **no header on errors** |
| WMS 1.3.0 | `https://ows.emodnet-bathymetry.eu/wms` | `*` |
| WFS 2.0.0 | `https://ows.emodnet-bathymetry.eu/wfs` | `*` |
| WMTS | `https://tiles.emodnet-bathymetry.eu/wmts/1.0.0/WMTSCapabilities.xml` | `*` |
| REST point/profile | `https://rest.emodnet-bathymetry.eu/depth_sample?geom=POINT(lon lat)`, `/depth_profile?geom=LINESTRING(...)` | echoes the Origin |
| ERDDAP | `https://erddap.emodnet.eu/erddap/griddap/bathymetry_dtm_2024` | **no header**, use from a script or proxy |

Because errors have no CORS header, a browser sees a WCS error as a network failure (`TypeError`), not a 404.

**WCS request that works**

```
https://ows.emodnet-bathymetry.eu/wcs?service=WCS&version=2.0.1&request=GetCoverage
  &coverageId=emodnet__mean&format=image/tiff
  &subset=Lat(43.5,44.0)&subset=Long(-8.0,-7.0)&geotiff:compression=DEFLATE
```

- Axis labels are `Lat` and `Long`; `Latitude` gives 404 `InvalidAxisLabel`.
- Formats: `image/tiff` (use this), `image/tiff;application=geotiff`, `text/plain`, `image/png`, `image/jpeg`, `application/gml+xml`.
- Coverages: `emodnet__mean` and `_2016`, `_2018`, `_2020`, `_2022`. The others (`_atlas_land`, `_multicolour`, `_rainbowcolour`) are, by name, styled pictures. `emodnet__mean` differs from `_2022` in 850 sea cells of the A Mariña box.
- `emodnet__mean` is taken to be the 2024 release: ERDDAP's 2024 dataset, the `E3_2024` download tile and the `latest`/`v12` tiles all point that way, but the WCS metadata does not state the year.
- Grid: 108960 x 75840 cells of 0.00104166° (1/960°), about 116 m north-south and 84 m east-west at 43.7° N. Advertised extent: lat 11 to 90, lon -70.5 to 43.
- Values: float32, big-endian TIFF. **Elevation, positive up**: sea negative, land positive (up to 1769 m in the Galicia box). The advertised unit (`W.m-2.Sr-1`) is wrong; values are metres.
- Nodata: `NaN` declared, no GDAL nodata tag, and no NaN in the Galicia box. ERDDAP does return NaN for 156,408 cells of the A Mariña box, about the number of land cells.
- Drying areas: land and intertidal cells are both simply >= 0. Nothing distinguishes a drying flat from low land except the coastline mask.
- Request size: the documented maximum is **UNVERIFIED**. All Galicia in one request (2592 x 2208 cells) worked: 30 MB uncompressed, 5.7 s. A 60° x 90° request failed with HTTP 500. Keep on-demand boxes at 1° or less.
- `scaleFactor=0.25` works.
- Compression saves about half: 807 KB against 1.9 MB for the A Mariña box.

**WMS layers**: `emodnet:mean`, `mean_atlas_land`, `mean_multicolour`, `mean_rainbowcolour`, `contours`, `quality_index` (styles `quality_index_combined`, `_horizontal`, `_vertical`, `_age`, `_purpose`), `source_references`, `hr_bathymetry_area`, `download_tiles`, `coastlines` (styles `coastline_lat`, `_msl`, `_mhw`, `_osm`). GetFeatureInfo on `emodnet:mean` returns `{"Depth": 42.248}`.

**WMTS**: `https://tiles.emodnet-bathymetry.eu/latest/mean_atlas_land/web_mercator/{z}/{x}/{y}.png`. The template order is TileCol then TileRow, so it is a normal XYZ source. Matrix ids go up to 15. A tile was fetched at z9 (256 px). These are pictures, not data.

**WFS contours**: only 50 m and 100 m lines came back for A Mariña, which is too coarse for fishing. Generate our own.

**WFS axis trap**: the bbox needs `lat,lon` **and** the suffix `urn:ogc:def:crs:EPSG::4326`. The other two forms tried returned 0 features with HTTP 200.

### Datum, licence, attribution

- Datum: "water depth (refering to the Lowest Astronomical Tide Datum - LAT)", "on a DTM grid of 1/16 * 1/16 arc minute" ([catalogue record](https://emodnet.ec.europa.eu/geonetwork/srv/api/records/cf51df64-56f9-4a99-b1aa-36b8d7b743a1)). ERDDAP names the variable "Elevation relative to Lowest Astronomical Tide datum".
- Licence: "data products created by EMODnet are owned by the EU and therefore licensed under Creative Commons CC-BY 4.0" ([terms](https://emodnet.ec.europa.eu/en/terms-use-emodnet-online-services-data-and-data-products)). The terms page states no rate limits.
- The record also says "DO NOT USE FOR NAVIGATION". Show this in the app.
- Suggested credit: `EMODnet Bathymetry Consortium (2024), EMODnet DTM, https://doi.org/10.12770/cf51df64-56f9-4a99-b1aa-36b8d7b743a1, CC BY 4.0`.

## 3. Real GeoTIFF check

Decoded in Node 22 with `geotiff` 3.0.5 (pure JS).

| Box | Cells | Decode | Min / max | Cells >= 0 | Median depth of sea cells |
|---|---|---|---|---|---|
| A Mariña 43.5-44.0, -8..-7 | 960 x 480 | 13 ms | -301 / 1000 m | 34 % | 132.8 m |
| Rías 42.05-42.7, -9.1..-8.55 | 528 x 624 | 14 ms | -138 / 731 m | 55 % | 46.1 m |
| Galicia 41.8-44.1, -9.6..-6.9 | 2592 x 2208 | 103 ms | -4967 / 1769 m | 58 % | 174.0 m |

| Place | Lat, lon | Value (m, LAT) | Plausibility |
|---|---|---|---|
| Default Xove point | 43.72, -7.48 | +42.2 | land, agrees with OSM |
| Same meridian | 43.73, -7.48 | -23.4 | sea; -14.4 at 43.725 |
| Off Xove, 3.1 km out | 43.76, -7.48 | -73.2 | plausible |
| Offshore | 43.95, -7.50 | -109.2 | GEBCO -112 |
| Off Estaca de Bares | 43.80, -7.68 | -39.0 | GEBCO -32 |
| Off Burela | 43.67, -7.33 | -24.2 | GEBCO -19 |
| Viveiro ría mouth | 43.71, -7.60 | -18.4 | GEBCO -20 |
| Viveiro, inner | 43.67, -7.60 | -0.4 | shallow inner ría |
| Vigo ría, centre | 42.24, -8.76 | -38.9 | plausible |
| Rande | 42.287, -8.66 | -10.0 | plausible |
| Arousa ría | 42.53, -8.90 | -13.1 | plausible |
| Inland Xove | 43.62, -7.50 | +378 | hills |

The check is against GEBCO and general geography, not a nautical chart. GEBCO is not fully independent, because grids can share source surveys. Over 4,437 A Mariña points between 1 and 100 m deep, GEBCO minus EMODnet has median 0.0 m, 5th percentile -3.2 m and 95th percentile +3.2 m.

A rendered picture of the decoded tiles, mask and contours showed the expected coast (Estaca de Bares, Viveiro, San Cibrao).

### Effective resolution is worse than the grid

The `source_references` layer, filtered to release 2024, shows what lies under each test point:

- A Mariña, Bares, Ortegal, Ribadeo and A Coruña: `291701`, an IEO model of the Cantabrian Sea described as a 100 m grid built from **isobaths, depth points and nautical charts** ([record](https://sextant.ifremer.fr/record/SDN_CPRD_353_291701)).
- Vigo: `SPAIHM_MDT_GALPONM`; Arousa: `SPAIHM_MDT_GALPONS`. The names suggest Spanish hydrographic office models; their details are **UNVERIFIED**.

So on the north coast the relief is smoothed between contours. Individual rocks and small reefs are absent. ERDDAP's `interpolation_flag` marks only 489 of 304,398 sea cells there as interpolated, so **do not use it as a quality signal**. Use the source identifier, and give structure metrics lower confidence where the source is `291701`.

## 4. LAT to MSL offset

EMODnet also publishes a mean-sea-level version of each download tile, for example `https://downloads.emodnet-bathymetry.eu/v12/E3_2024.msl.zip` (199 MB). An EMODnet progress report attributes the conversion to the Deltares GTSM model ([Q3 2024 report](https://emodnet.ec.europa.eu/sites/emodnet.ec.europa.eu/files/public/reports/20241014_EMODnetBathymetry_Q32024.pdf), seen as a search extract only). Subtracting the two versions gives the offset:

| Area | MSL above LAT |
|---|---|
| A Mariña / Xove | 2.34 to 2.37 m |
| A Coruña | 2.22 m |
| Finisterre | 2.06 m |
| Arousa | 2.10 m |
| Vigo | 2.05 to 2.08 m |

Medians per 0.25° block are in `fixtures/emodnet/derived_lat_to_msl_offset_quarter_degree.json`. 99.93 % of cells between 1 and 200 m deep lie within 0.1 m of their block median. A few cells differ a lot (the Arousa test point gives 0.94 m), so use block medians, never per-cell differences.

```
depthNow = depthLAT + offset(lat, lon) + seaLevelMSL     // Open-Meteo, MSL
depthNow = depthLAT + tideHeight                         // only if the table's zero is LAT
```

Whether the MeteoGalicia harbour zero equals LAT is **UNVERIFIED** here. Outside Galicia, compute the offset from another tile or mark it unknown and lower the confidence.

## 5. Pipeline (no GDAL)

Build-time Node script, dependency `geotiff` only. Grid: west -9.6, north 44.1, 2592 x 2208 cells, 1/960°. Cell centre: `lon = -9.6 + (i + 0.5)/960`, `lat = 44.1 - (j + 0.5)/960`.

| Step | Measured |
|---|---|
| 1. One WCS request for Galicia | 5.7 s, 30 MB |
| 2. Decode with `geotiff` | 103 ms |
| 3. Overpass coastline: 2,710 ways, 128,093 points | 1 s, 8.6 MB |
| 4. Land mask | 31 ms |
| 5. Exact distance to shore, with nearest shore cell | 141 ms |
| 6. Slope (Horn) | 235 ms |
| 7. Relief index at two radii | 143 ms |
| 8. Encode 187 depth tiles | 279 ms, 1,453 KB, largest 21 KB |
| 9. Contours 5, 10, 20, 30, 50, 100, 200 m, simplified | 402 ms, 425 KB, 109 KB gzipped |
| 10. Seabed raster | 841 ms, 71 KB gzipped |

Total compute is about 2.5 s. Commit the generated tiles, so a clean clone needs no downloads.

### Step 4: land mask without building polygons

OSM coastline ways have **land on the left** of their direction. For each grid row, collect where ways cross the row's latitude and whether each goes north or south, then sort by longitude. After a northbound crossing the cell to the east is water; after a southbound one it is land. Before the first crossing the state is the opposite. Alternating directions act as a self-check: 0 inconsistencies across all rows. The 297 rows with no crossings are all north of the coast, so they are sea; other regions need that decision made from the DTM sign.

```js
for each way segment a->b with a.lat !== b.lat:
  up = b.lat > a.lat
  for rows j with min(lat) <= lat(j) < max(lat): rows[j].push([lonAtRow, up])
for each row: sort by lon; state = crossings[0].up ? LAND : SEA
  walk east; at each crossing state = up ? SEA : LAND
```

Agreement with the DTM sign: 2,866 cells are land in OSM but below 0; 8,951 are sea in OSM but at or above 0 (median +1.25 m, 95th percentile +8.9 m). The second group is mostly inner rías and shore edges.

Cell state: OSM land is `land`; OSM sea with z < 0 is `sea`; OSM sea with z >= 0 is `drying`. Show "drying or shallow, depth uncertain" for drying cells.

### Step 5: distance and shore direction

Two-pass distance transform (columns, then the lower envelope of parabolas per row) with `dx = 111320/960 * cos(lat)` and `dy = 111320/960`, carrying the index of the nearest land cell. The bearing to that cell is the shore direction.

- Onshore wind component = `speed * cos(windTowards - bearingToShore)`, where `windTowards = windFrom + 180`.
- A single nearest cell gives a noisy bearing inside rías. Recommended instead: the bearing of the mean vector to all shore cells within 1 km of the nearest one. **Not prototyped.**

### Steps 6 and 7: structure

Treat land neighbours as equal to the centre cell, or cliffs create false slopes. Relief index = depth value minus the mean of sea cells in a square of radius r cells, via integral images.

Measured on Galician cells 0 to 100 m deep:

| Metric | 5 % | 50 % | 90 % | 95 % | 99 % |
|---|---|---|---|---|---|
| Slope (degrees) | 0.07 | 0.63 | 2.03 | 2.69 | 4.28 |
| Relief, r = 3 (about 300 m) | -2.2 m | 0.0 | 1.6 | 2.9 | 6.6 |
| Relief, r = 10 (about 1 km) | -5.6 m | -0.1 | 6.5 | 9.7 | 16.6 |

Starting thresholds, proposed from those percentiles and to be tuned:

- Drop-off: slope >= 2.7°. Do not expect 10° slopes at this resolution.
- Rise or possible reef: relief(r=3) >= +3 m, stronger if the seabed is rock.
- Channel or hole: relief(r=3) <= -2.2 m, or relief(r=10) <= -5.6 m.
- Headland: shore cell where land fills less than about 35 % of a 1 km circle; bay above about 65 %. **Not prototyped.**

### Step 8: tile encoding

- 128 x 128 cells, name `{tx}_{ty}.bin`, `tx = i >> 7`, `ty = j >> 7`. Tiles with no sea are omitted.
- Value `v = round((100 - z) * 10)`, clamped to 0..65534; `65535` = land. Covers +100 m to -6453 m.
- Delta from the left cell (first column: from the cell above), zigzag to 16 bits, all high bytes first, then all low bytes, then gzip.
- Verified by decoding all 187 tiles: 2,398,827 sea cells, maximum error 0.05 m, 0.18 ms per tile in Node.
- Drying cells can be recognised as `v <= 1000`.
- In the browser use `DecompressionStream('gzip')`. Some servers send `.gz` files with `Content-Encoding: gzip`, which makes the browser unpack them first. Name them `.bin` and check for the bytes `1f 8b` before unpacking.

Put mask, seabed class and distance in separate tiles or whole-coast files. Distance can be computed on the device from the mask.

### Binary tiles or terrain-RGB

| | Binary tiles | Terrain-RGB PNG |
|---|---|---|
| Galicia size | 1.45 MB | 1.98 MB at z10, 2.7 MB for z6-z10 |
| Values | original cells, 0.05 m error | resampled to Web Mercator |
| Land and drying cells | explicit | need a separate mask |
| Reading a point | direct index | canvas read, exposed to colour changes |
| Map hillshade | needs a custom layer | built into MapLibre |

**Recommendation: binary tiles for all calculations.** For the map, use our contours plus EMODnet WMTS as an online background. If hillshade is wanted, generate terrain-RGB on the device from the binary tiles through MapLibre's `addProtocol`.

Contours: fill land cells with the nearest sea value before contouring. The prototype filled them with 0, which drew false lines along the shore.

### Any other European point

Tested for Brest (48.25-48.5, -5.0..-4.5); all three allow cross-origin requests:

| Request | Size | Time |
|---|---|---|
| WCS with DEFLATE | 397 KB | 0.55 s |
| Geology WFS, `srsName=EPSG:4326` | 431 KB | 0.53 s |
| Overpass coastline | 1.5 MB | 0.42 s |

1. Snap the request to fixed 0.25° x 0.5° boxes so the cache is reusable; store results in IndexedDB.
2. Decode with `geotiff` in a Web Worker, then run the same steps 4 to 8.
3. If Overpass fails, use the DTM sign as the mask and lower the confidence.
4. If WCS fails, use GEBCO and label it.
5. Never request point by point. `depth_sample` is for debugging only.

## 6. Seabed type

### EMODnet Geology (recommended)

- WFS and WMS: `https://drive.emodnet-geology.eu/geoserver/gtk/wfs` and `/wms`, CORS `*`.
- Features in the Galicia box: 563 at 250k (562 from IGME, Spain), 530 at 1M, 5 at 100k (all Portuguese), 0 in every multiscale layer from 1.5k to 70k.
- Attributes: `folk_5cl`, `folk_5cl_txt`, `folk_7cl`, `folk_7cl_txt`, `folk_16cl*` (no data here), `original_substrate`, `original_scale`, `country`, `data_holder`, `conf_tot`, geometry `geom` (MultiPolygon).
- **Default output is EPSG:3857.** Add `srsName=EPSG:4326` to get lon, lat.
- A bbox query works. `INTERSECTS(geom,POINT(lon lat))` with degrees returned 0 features; use WMS GetFeatureInfo for a point. Off Xove (43.76, -7.48) it returns `5. Rock & boulders`, `original_substrate: Rock`.

| `folk_5cl` | Text | `folk_7cl` split | Our class |
|---|---|---|---|
| 1 | 1. Mud to muddy Sand | 11 Mud, 12 sandy Mud | `mud` |
| 1 | 1. Mud to muddy Sand | 13 muddy Sand | `sand`, flagged muddy |
| 2 | 2. Sand | 2 | `sand` |
| 3 | 3. Coarse-grained sediment | 3 | `coarse` |
| 4 | 4. Mixed sediment | 4 | `mixed` |
| 5 | 5. Rock & boulders | 5 | `rock` |
| none, 6 or other | no data | | `unknown` |

Use `folk_7cl` first: class 1 of the 5-class scheme mixes mud with muddy sand.

Share of sea cells by class (%):

| Area | none | mud group | sand | coarse | mixed | rock |
|---|---|---|---|---|---|---|
| All sea in the box | 16.3 | 23.3 | 37.5 | 3.8 | 4.2 | 14.9 |
| Within 3 nm | 0.6 | 11.9 | 21.2 | 10.2 | 6.5 | 49.6 |
| Within 1 km | 1.9 | 16.6 | 19.6 | 3.1 | 9.1 | 49.7 |
| A Mariña within 3 nm | 0.8 | 6.7 | 25.9 | 5.6 | 0.0 | 60.9 |

Coverage is good; detail is not. The source scale is mostly 1:250,000, with 122 of 563 polygons from 1:50,000. The catalogue gives a smallest mapped unit of about 0.3 km² at 1:250k, so small sand patches between rocks are missing. Say "mostly rock in this area", never "rock here". `conf_tot` ranges from 1 to 3 here; its scale is **UNVERIFIED**.

Licence: one catalogue record for this product lists "Creative Commons BY 4.0" ([record](https://emodnet.ec.europa.eu/geonetwork/srv/api/records/67602462-9e00-40e6-98d5-1f560a010855)). Another lists only a copyright notice and "no limitations to public access" ([record](https://emodnet.ec.europa.eu/geonetwork/srv/api/records/6eaf4c6bf28815e973b9c60aab5734e3ef9cd9c4)). The general EMODnet terms say CC BY 4.0. Credit EMODnet Geology and IGME.

### EMODnet Seabed Habitats (optional, down during this research)

- Documented endpoints: WMS `https://ows.emodnet-seabedhabitats.eu/geoserver/emodnet_view/wms`, WFS `.../geoserver/emodnet_open/wfs`, layer `emodnet_open:eusm2023_subs_full` ([record](https://emodnet.ec.europa.eu/geonetwork/srv/api/records/b17f3c56-1087-473f-8dfd-5c55c3e89efa)).
- WFS (four requests) and WMS (one) all returned HTTP 503 after about 135 s. Attributes, class values, CORS and Galician coverage are therefore **UNVERIFIED**.
- The 2021 version is a 480 MB zip (`https://files.emodnet-seabedhabitats.eu/data/C20211012_Substrate_2021.zip`, responds to HEAD). Its substrate comes from EMODnet Geology plus biological substrates, licence CC BY 4.0 ([record](https://emodnet.ec.europa.eu/geonetwork/srv/api/records/dd52a1a4-842c-4306-9e03-c322c5028c2d)). It would add little for us.
- Do not make the app depend on this server.

## 7. Coastline

| Source | Result |
|---|---|
| **OSM through Overpass** | Works, 8.6 MB for Galicia. Recommended |
| [OSM land polygons](https://osmdata.openstreetmap.de/data/land-polygons.html) | 935 MB shapefile; only worth it for a Europe-wide build |
| EMODnet coastlines (LAT, MSL, MHW, OSM) | WMS pictures only; not in the WFS |
| Spanish IDEE hydrography WFS | HTTP 503 |
| EMODnet DTM sign | Always available; fallback |

Overpass query: `[out:json][timeout:60];way["natural"="coastline"](41.8,-9.6,44.1,-6.9);out geom;` by POST to `https://overpass-api.de/api/interpreter`.

- It returned 406 to the default curl User-Agent and to a generic `Mozilla/5.0 (compatible; ...)`, and 200 to a descriptive one (`coastline-research-script/1.0`). Set one in the build script. Behaviour with a real browser's User-Agent is **UNVERIFIED**, so on-demand use needs the DTM fallback.
- Licence ODbL: credit "© OpenStreetMap contributors", and share derived databases under ODbL ([copyright page](https://www.openstreetmap.org/copyright)). The mask, distance and shore direction are probably derived databases, so keep them in **separate files** with their own licence note. This is a cautious reading, not legal advice.
- The depth tiles above store OSM land as 65535. To keep them purely CC BY, store the DTM value for every cell and ship the mask separately. Tile size without the mask was not measured.

## 8. GEBCO fallback

- GEBCO_2026, 15 arc-second grid (about 460 m north-south, 335 m east-west here), Int16 metres, positive up.
- Datum: sources are combined "assuming all of them to be referred to mean sea level", and some shallow areas use other datums ([page](https://www.gebco.net/data-products/gridded-bathymetry-data)). Do not add the LAT offset to GEBCO depths.
- Licence: "placed in the public domain and may be used free of charge"; the source must be acknowledged and no official status implied ([terms](https://www.gebco.net/data-products/gridded-bathymetry/terms-of-use)).
- Access, no key, CORS `*`:

```
https://dap.ceda.ac.uk/thredds/dodsC/bodc/gebco/global/gebco_2026/ice_surface_elevation/netcdf/GEBCO_2026.nc.ascii?elevation[32040:1:32160][41280:1:41520]
latIdx = floor((lat + 90) * 240)    lonIdx = floor((lon + 180) * 240)
```

- 121 x 241 cells took 8.3 s and 166 KB. Rows run **south to north**, the opposite of EMODnet.
- An out-of-range index gives HTTP 500 with an empty body.
- The WMS at `https://wms.gebco.net/mapserv` works for pictures; GetFeatureInfo on `GEBCO_LATEST_2` returned no results.

## 9. Traps

1. The default point is on land.
2. EMODnet values are elevations: depth is `-z`.
3. LAT to MSL is about 2.3 m in A Mariña and 2.05 m in Vigo. Ignoring it is a large error in shallow water.
4. GEBCO is on MSL and EMODnet on LAT; never mix them in one grid without converting.
5. WCS errors lack CORS headers, so browsers cannot read the reason.
6. A WFS bbox with the wrong axis order returns an empty success, which looks like "no data".
7. Geology WFS returns EPSG:3857 unless told otherwise.
8. The 115 m grid is smoother than it looks on the north coast.
9. One degree of longitude is about 28 % shorter than one of latitude here. Correct slope and distance for it.

## 10. Open items

- MeteoGalicia tide table zero compared with LAT.
- EMODnet Seabed Habitats content, once its server is back.
- WCS documented size limit.
- Overpass from real browsers.
- Headland and smoothed shore bearing need prototyping and tuning.
- A check against a nautical chart at a few points.
