# Data sources

Checked with real requests on 2026-12-27. Details and evidence are in `research/`; raw samples are in `../fixtures/`. "UNVERIFIED" means not confirmed.

| Data | Primary (no key) | Fallback | Browser access | Licence and credit |
|---|---|---|---|---|
| Sea temperature, currents, waves, sea level | Open-Meteo Marine | None without a key | Yes | CC BY 4.0, **non-commercial use only**. Credit Open-Meteo and the Copernicus Marine Service |
| Weather | Open-Meteo Forecast, `best_match` | MeteoSIX v5 (key; v5 details UNVERIFIED) | Yes | Same as above |
| Tides, Galicia | MeteoGalicia `jsonMareas.action` | Open-Meteo sea level, corrected, "approximate" | No, use the server | Xunta general reuse notice, with credit; whether it covers this service is UNVERIFIED |
| Depth | EMODnet WCS `emodnet__mean` | GEBCO_2026 (CEDA) | Yes; errors lack CORS | EMODnet CC BY 4.0; GEBCO public domain with credit |
| Seabed type | EMODnet Geology WFS `gtk:seabed_substrate_250k` | "Unknown", lower confidence | Yes | CC BY 4.0 in one catalogue record, unclear in another |
| Coastline | OpenStreetMap through Overpass, at build time | Sign of the EMODnet depth | UNVERIFIED | ODbL; keep derived files separate |
| Chlorophyll | NOAA `noaacwN20VIIRSchlaWeekly` | `noaacwS3AOLCIchlaDaily` | No, use the server | Free with credit; OLCI needs the Copernicus Sentinel statement |
| Temperature fronts | JPL MUR `jplMURSST41` | Leave the factor out | No, use the server | Free with credit |
| Species records | OBIS v3, GBIF v1 | Curated profiles only | Yes | Per record; some are CC BY-NC |
| Closed zones | `fixtures/zones/closed-zones.geojson`, from official texts | Official link | Bundled | EMODnet Human Activities licence UNVERIFIED |
| Weather warnings | AEMET, zone 712701 for A Mariña | MeteoAlarm ES845 | No, use the server | AEMET: reuse with credit |
| Basemap | OpenFreeMap | Self-hosted Protomaps extract | Yes | "OpenFreeMap © OpenMapTiles Data from OpenStreetMap" |
| Place search | Bundled IGN gazetteer, then Photon | Open-Meteo geocoding | Yes | IGN CC BY 4.0; OpenStreetMap |

## Conventions

- **Time:** store UTC. MeteoGalicia `hora` is Europe/Madrid civil time; request Open-Meteo with `timezone=GMT`.
- **Direction:** waves and wind come FROM; currents flow TOWARDS.
- **Speed:** send `wind_speed_unit=ms` to both Open-Meteo APIs. The marine default is km/h and `velocity_unit` is ignored.
- **Depth:** EMODnet is metres, negative below LAT. GEBCO refers to mean sea level.
- **Depth now, Galicia:** LAT depth plus tide-table height. This assumes the table's zero equals LAT. That is unconfirmed officially, but two independent estimates of mean sea level above zero agree: 2.22 and 2.23 m at A Coruña, 2.05-2.08 and 2.14 m at Vigo.
- **Depth now, elsewhere:** LAT depth + LAT-to-MSL offset + (Open-Meteo sea level minus its 30-day mean).

## Limits

- **Open-Meteo:** 600 calls a minute, 5,000 an hour, 10,000 a day. Each coordinate costs a call, so deduplicate by grid cell and cache.
- **OpenFreeMap offline:** 3,000 tiles and 50 MB per user-started download, 4 parallel requests.
- **MeteoGalicia tides:** one port and at most 31 days per request.

## A successful status can hide a failure

| Source | What happens |
|---|---|
| MeteoGalicia | HTTP 200 with an HTML page for bad dates |
| Open-Meteo Marine | HTTP 200 with all nulls for land cells |
| EMODnet WFS | HTTP 200 with no features when the axis order is wrong |
| OpenFreeMap | HTTP 200 with 0 bytes for missing tiles |
| AEMET | HTTP 200 with an HTML rejection page |
| MeteoAlarm | Expired and green entries mixed with live ones |
| OBIS | HTTP 200 and no records for unknown names |

An empty or failed warnings response is shown as "warnings unavailable", never as "no warnings".
