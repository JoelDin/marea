# Marine, weather, tide and chlorophyll APIs

> **Update, 28 December 2026.** Open-Meteo corrected two faults described below the day after this research. Hourly sea levels are no longer about 29 minutes early (measured now: -1 to -2 minutes at A Coruña and Vigo), and marine cells are centred on n / 12 degrees instead of (n + 0.5) / 12. The app follows the new behaviour and still measures the shift every day.


Retrieved and tested 2026-12-27 (about 00:10-00:25 UTC). "Observed" = measured from live responses that day.
UNVERIFIED = not confirmed. Fixtures: `fixtures/open-meteo`, `fixtures/meteogalicia`, `fixtures/erddap`
(each has a README with exact URLs).

## 0. Read this first: traps

1. **Open-Meteo sea level turning points come about 29 min early** at Galician ports (section 5). Correct them.
2. **`sea_level_height_msl` is not local mean sea level.** Its 30-day mean is about -0.42 m in Galicia. Remove the mean before converting datum. Skipping this puts depth about 0.4 m out.
3. **MeteoGalicia `hora` is Spanish civil time** (CET/CEST), not UTC. `data` is the local date.
4. **MeteoGalicia and both ERDDAP servers send no CORS header.** The browser cannot call them: use a server proxy or build-time fetch. Open-Meteo sends `access-control-allow-origin: *`.
5. **MeteoGalicia returns HTTP 200 with an HTML error page** for bad dates. Check the content type before parsing.
6. **Current speed is km/h by default** and `velocity_unit` is silently ignored. Use `wind_speed_unit=ms`.
7. **Direction conventions differ:** waves (and wind) = coming FROM; currents = going TOWARDS.
8. **Marine calls need sea cells.** `cell_selection=land` (and sometimes `nearest`) returns all nulls with HTTP 200.
9. **MODIS-Aqua chlorophyll looks fresh in its metadata but was 100 % null** in our area. Do not use it.
10. **Batching does not save quota:** 10 coordinates cost 10 calls.

## 1. Open-Meteo Marine

`https://marine-api.open-meteo.com/v1/marine` - docs: https://open-meteo.com/en/docs/marine-weather-api

| Variable | Unit | Model behind `best_match` | Native step | Last value seen (run of 26-27 Dec) |
|---|---|---|---|---|
| `wave_height/direction/period`, `wind_wave_*`, `swell_wave_*`, `secondary_swell_wave_*` | m, deg, s | MeteoFrance MFWAM, 0.08 deg | 3 h | 2027-01-04T23 (day 9) |
| `swell_wave_peak_period`, `wind_wave_peak_period` | s | matches DWD EWAM values, 0.05 deg | 1 h | 2026-12-29T18 (about 3 days) |
| `ocean_current_velocity/direction` | km/h, deg | MeteoFrance SMOC, 0.08 deg | 1 h | 2027-01-04T23 |
| `sea_level_height_msl`, `invert_barometer_height` | m | MeteoFrance SMOC, 0.08 deg | 1 h | 2027-01-04T23 |
| `sea_surface_temperature` | degC | MeteoFrance SST, 0.08 deg | 6 h | 2027-01-05T05 |

- Docs list MFWAM, SMOC and SST at 10 days. Observed today: 9 calendar days including today. **Show 7 days, treat day 8+ as optional, and always handle nulls.**
- `forecast_days`: the docs say 0-8, but the server accepts **0-16** and rejects 17 (`Allowed range 0 to 16`, fixture). Days beyond the model come back as `null`.
- `past_days`: docs 0-92; 92 worked for waves, sea level and SST. 93 was also accepted. `start_date`/`end_date` worked for June and July 2026.
- `wave_peak_period` and `tertiary_swell_wave_height` are all null under `best_match`. For total peak period use `models=ecmwf_wam` (about 15 days, `wave_peak_period`, no swell split).
- `wave_period` is a mean period (source maps it from VTM10), not peak. Do not label it peak.
- **`models=ncep_gfswave025` returned 0.0 m waves at Xove** while the others gave 1.6-2.3 m. Avoid it inshore; `ncep_gfswave016` was plausible.
- Model spread for the same hour at Xove: MFWAM 2.08, EWAM 1.80, GWAM 2.32, ECMWF 1.56 m. Useful as an uncertainty hint.

**15-minutely.** `minutely_15` works for sea level, currents, SST and waves. It is interpolation, not extra information: :00 values equal the hourly ones exactly, and the rest fit a cubic through the hourly points within 0.005 m. Hourly is enough.

**Units.** Observed: `wind_speed_unit=ms|kn` changes currents. `velocity_unit=ms` is ignored without error. `length_unit=imperial` gives sea level in ft. `temperature_unit=fahrenheit` works. Always read `hourly_units`.
Weak currents are coarsely rounded: at Xove only 0.0, 0.2, 0.3 ... 1.0 km/h appear (about 0.05 m/s steps), so direction jumps between multiples such as 0/90/180/297/315. Ignore direction below about 0.3 km/h.

**Directions (official quotes).**
- Waves: "always reported as the direction the waves come from. 0deg = From north towards south; 90deg = From east".
- Currents: "Direction following the flow of the current. E.g. where the current is heading towards. 0deg = Going north; 90deg = Towards east."
- Sanity checks passed: Florida Current 355-2 deg (northward) at 6 km/h; Strait of Gibraltar 37-72 deg (Atlantic inflow, eastward); Galician swell 296-298 deg (from WNW).

**Grid.** About 8 km. Response `latitude`/`longitude` are the cell used, not your point. Xove (43.72,-7.48) maps to 43.875,-7.458 for a mixed request, about 17 km offshore; asking only SMOC gave 43.79. Vigo and Marin map to outer-ria cells. Docs: "Accuracy at coastal areas is limited. This is not suitable for coastal navigation". Compute the distance point-to-cell and lower confidence with it.
`cell_selection`: keep the default `sea`.

**Multi-coordinate.** Comma-separated lists; the response becomes a JSON **array** (a single point is an object). Provider's stated limit: 1000 locations (https://openmeteo.substack.com/p/weather-data-for-multiple-locations). Observed: 1001 in a GET fails earlier with **HTTP 414**. Use batches of 50-100.

**Time.** Docs: DST changes within the range are ignored when a `timezone` is set. **Always request `timezone=GMT`** and convert locally.

## 2. Open-Meteo Forecast

`https://api.open-meteo.com/v1/forecast` - docs: https://open-meteo.com/en/docs

- Request: `wind_speed_10m, wind_direction_10m, wind_gusts_10m, pressure_msl, cloud_cover, precipitation, temperature_2m, weather_code, visibility, cape, is_day`. Units: km/h, deg, hPa, %, mm, degC, WMO code, m, J/kg.
- Default 7 days, maximum 16. All of these had values to about day 16.
- Gusts are the maximum of the preceding hour; precipitation is the preceding-hour sum.
- **`lightning_potential` is all null here.** Thunder signal: `weather_code` 95/96/97/99 plus `cape`. 96/99 are only reported by models with hail forecasts; others use 95/97.
- `cell_selection` defaults to `land` in this API. Use `sea` for a coastal fishing spot.

Models observed at Xove:

| `models=` | Horizon seen | Notes |
|---|---|---|
| `best_match` | about 16 days | First hours were identical to ICON-EU here |
| `icon_eu` | about 5 days | No visibility |
| `meteofrance_arome_france` | about 2 days | Covers Xove; wind 16-19 km/h against ICON-EU 12-17 |
| `meteofrance_arome_france_hd` | about 2 days | No pressure, cloud or weather code |
| `ecmwf_ifs` | about 15 days | Good second opinion |
| `icon_d2` | none | HTTP 400, "No data is available for this location" |

Recommendation: `best_match`; compare with `ecmwf_ifs` for confidence. Which model is most accurate in Galicia is UNVERIFIED (no comparison against stations was made).

## 3. Open-Meteo limits, licence, CORS

- Free tier: 600/min, 5,000/hour, 10,000/day, 300,000/month (https://open-meteo.com/en/pricing). Applied per IP and application; shared hosts such as Vercel or Netlify may be limited earlier (https://open-meteo.com/en/terms).
- Cost is in the `X-RateLimit-Cost` header, readable by browsers. Observed: 1 location = 1.0 (1, 7 or 16 days, 1 variable); 12 variables = 1.2; 10 locations = 10; 10 locations x 12 variables = 12. Working formula: `locations x max(1, variables/10)`. Longer ranges also cost more (published formula: x days/14).
- `X-RateLimit-Remaining`, `X-RateLimit-Reset` and `retry-after` are also exposed. A real 429 was not provoked, so its body is UNVERIFIED.
- Deduplicate points by grid cell before calling: many spots share one 8 km cell.
- **Non-commercial only**: the terms count subscriptions or advertising as commercial.
- Data licence CC BY 4.0: credit, licence link, note of changes, and a link to open-meteo.com next to displayed data (https://open-meteo.com/en/licence). Also credit the source models; for MeteoFrance marine data: "generated using E.U. Copernicus Marine Service Information".

## 4. MeteoGalicia tides

`https://servizos.meteogalicia.gal/mgrss/predicion/mareas/jsonMareas.action`
Docs: https://meteo-estaticos.xunta.gal/datosred/infoweb/meteo/docs/rss/JSON_Mareas_es.pdf

**Parameters:** none = today, all ports. `data=dd/MM/yyyy`, or `dataIni` + `dataFin` (same format), and `idPorto`.
- Documented maximum 30 days. Observed: a longer range is silently cut to **31 days**. Page through it.
- `dataIni` alone is ignored (returns today).
- Range observed: 2020-02-01 and 2028-01-02 work; 2028-02-01 gives 404. So more than a year ahead is available today.
- Unknown port: HTTP 404, empty body. Bad date: **HTTP 200, `text/html`**.
- UTF-8 (`charset=UTF-8`), gl names. `idTipoMarea`: 0 low, 1 high. Heights have 0.1 m resolution.

| idPorto | Port | lat, lon | idPortoRef |
|---|---|---|---|
| 1 | A Coruña | 43.35, -8.383333 | 1 |
| 2 | Xixón (Asturias) | 43.55, -5.68333 | 2 |
| 3 | Vigo | 42.233334, -8.716667 | 3 |
| 4 | Vilagarcía | 42.583332, -8.766667 | 4 |
| 6 | **Ría de Foz (nearest to Xove, about 26 km)** | 43.566666, -7.233333 | 1 |
| 7 | Corcubión | 42.95, -9.2 | 4 |
| 8 | Ría de Camariñas | 43.13333, -9.183333 | 4 |
| 9 | Ría de Corme | 43.233334, -9.0 | 4 |
| 10 | A Guarda | 41.9, -8.883333 | 10 |
| 11 | Ribeira | 42.55, -8.983333 | 4 |
| 12 | Muros | 42.766666, -9.05 | 4 |
| 13 | Pontevedra | 42.433334, -8.65 | 4 |
| 14 | Ferrol Porto Exterior | 43.462776, -8.325556 | 14 |
| 15 | Marín | 42.406113, -8.691111 | 15 |
| 16 | Ferrol | 43.476112, -8.248333 | 16 |

There is no id 5. Official meaning of `idPortoRef`: the port from which the prediction was obtained. Foz is derived from A Coruña (observed about +4 min and slightly larger range).

**Time zone: Europe/Madrid civil time.** Evidence:
- Autumn change: 2026-10-24 last tide 21:57, next listed 03:10 on the 25th. That is 5 h 13 min on the clock and 6 h 13 min once the repeated hour is counted.
- Spring change: 2026-03-29 has 01:37 then 08:59, 7 h 22 min on the clock and 6 h 22 min real.
- Against Open-Meteo (UTC) at A Coruña the offset is the same in June (-28.7 min) and December (-28.9 min) only if `hora` is Europe/Madrid. Read as UTC it would be -149 and -89 min.
- The PDF does not state the zone. A tide falling between 02:00 and 03:00 on the autumn change day is ambiguous: pick the reading closest to 6 h 12 min from its neighbours.

**Days with fewer tides.** About 4 days in 30 have three tides instead of four at every port. That is normal: tides are about 6 h 12 min apart, so one falls past midnight. Today's example: Vigo, Vilagarcía, Marín and others have no low before 06:00 because it fell late on the 26th. Never assume four, and load the day before and after for interpolation. High and low alternated correctly in every month tested.
**All-port range queries drop Xixón days** (December: 4 of 30; June: 0 of 30), while `idPorto=2` alone returns all of them. Query one port at a time.

**Height datum: the hydrographic zero (cero hidrográfico).** Not stated in the PDF; inferred by matching section 6: the average of highs and lows equals the official mean sea level above the hydrographic zero at A Coruña, Vigo, Vilagarcía and Gijón within 0.02 m. At A Coruña the port zero would give 2.69 m, which does not fit.

**Licence.** The Xunta portal notice allows commercial and non-commercial reuse if the source is cited and the content is not distorted (https://www.xunta.gal/es/footer/aviso-legal). Whether that notice covers `meteogalicia.gal` services is UNVERIFIED: the MeteoGalicia legal page needs JavaScript, and datos.gob.es was under maintenance. Credit "MeteoGalicia (Xunta de Galicia)". No rate limit is documented; cache tables for days, they are deterministic.

## 5. Fallback: turning points from Open-Meteo sea level

Method: find local extremes in the hourly series, fit a parabola through three points. Tested on 7 ports, 116 tides each, in June and in 5 Dec-3 Jan. Every tide in the tables was found. Five points or 15-minute data made no real difference.

| Port | Raw time bias | Mean time error after calibration* | p90 / max | Mean / max height error* |
|---|---|---|---|---|
| A Coruña | -29 min | 2.0 min | 4.9 / 10.0 | 0.08 / 0.34 m |
| Vigo | -29 | 1.8 | 4.3 / 6.5 | 0.08 / 0.40 |
| Foz | -24 | 2.3 | 4.8 / 12.3 | 0.09 / 0.41 |
| Ferrol Exterior | -28 | 2.2 | 4.5 / 9.1 | 0.08 / 0.40 |
| Corcubión | -32 | 1.9 | 3.7 / 8.3 | 0.10 / 0.36 |
| Marín | -29 | 1.7 | 3.8 / 8.1 | 0.08 / 0.38 |
| A Guarda | -35 | 5.7 | 11.7 / 16.3 | 0.09 / 0.43 |

\* Time and height offsets fitted on June, tested on December-January. Height errors include real weather surge, which the tables leave out.

- **Without correction the error is about 24-36 min. With a single +29 min shift** the mean error is about 2 min at most ports, 5.6 at Foz and 8.0 at A Guarda.
- Cause: Open-Meteo's downloader converts the file time to whole hours (`Int($0) * 3600` in `MfWaveDownload.swift`), so half-hour stamps would be cut to :00. This fits the bias, but that the source files use hh:30 is UNVERIFIED. Five US gauges (NOAA predictions) were also early, by 32-68 min, so it is not only Galicia.
- The same files carry the currents, so **current timing is probably about 30 min early too** (UNVERIFIED).
- The bug may be fixed upstream at any time. **Do not hard-code it blindly**: re-estimate the shift against MeteoGalicia when both are available, and fall back to +29 min.
- Outside Galicia the shift is unproven. Show times as "approximate, +/- 30 min or more".

## 6. Datum: "depth right now"

**Official definitions.** The IHM uses LAT as the vertical reference of Spanish charts, and calls it cero hidrográfico (https://armada.defensa.gob.es/ihm/doc/Cero_Hidrografico.pdf). So nominally hydrographic zero = LAT = the EMODnet reference.

Port levels from Puertos del Estado REDMAR reports (data to 2017), `https://bancodatos.puertos.es/BD/informes/globales/GLOB_2_3_<code>.pdf`:

| Port (code) | MSL above REDMAR zero | Hydrographic zero relative to REDMAR zero | **MSL above hydrographic zero** | MeteoGalicia mean tide, Dec 2026 |
|---|---|---|---|---|
| A Coruña (3219) | 2.69 m | +0.465 m | **2.23 m** | 2.23 |
| Vigo (3221) | 2.07 | -0.068 | **2.14** | 2.15 |
| Vilagarcía (3220) | 2.20 | +0.080 | **2.12** | 2.13 |
| Ferrol inner (3217) | 2.17 | -0.060 | **2.23** | 2.25 |
| Gijón (3108) | 2.74 | +0.250 | **2.49** | 2.48 (4 days only) |

No official figure was found for Foz; MeteoGalicia implies 2.34 m, and 2.05 at Marín, 1.90 at A Guarda.
Trap: REDMAR reports use the port zero. At A Coruña it is 0.465 m below the hydrographic zero.
Check of zero = LAT: the lowest astronomical tide in the reports sits 0.02 m (A Coruña, Vilagarcía), 0.08 m (Vigo) and 0.10 m (Gijón) above the hydrographic zero.

**Formula** (depths positive down, metres):

```
With a tide table:   depth_now = D_LAT + h_table(t) + surge(t)
Without a table:     h(t) = SL(t + shift) - mean30d(SL) + Z0
                     depth_now = D_LAT + h(t)
```

- `D_LAT`: EMODnet depth below LAT. Check the sign of the service used.
- `h_table(t)`: cosine interpolation between consecutive tides.
- `surge(t)`: optional, `invert_barometer_height`; -0.27 to +0.10 m at A Coruña in December. Do not add it to the second formula: `SL` already contains it.
- `SL` = `sea_level_height_msl`. The model runs about 29 min early, so the true level at time t is the model value stamped **t - 29 min**: `shift = -29 min`.
- `Z0` = MSL above hydrographic zero: table above, else the port's mean of MeteoGalicia highs and lows, else about 2.2 m in Galicia. Outside Galicia do not guess: show depth relative to chart datum only.
- The 30-day mean removes real slow anomalies too (a few cm to about 0.2 m).

**Uncertainty** (engineering estimate, not an official figure): zero vs LAT 0.1 m; tide table 0.1 m plus rounding 0.05; interpolation 0.1-0.2; weather 0.1-0.4; about 0.3 m combined. **EMODnet depth error is larger**, often metres over rock within a 115 m cell. Display whole metres and label them approximate, never for navigation.

## 7. MeteoSIX v5 (optional, key)

- Base `https://servizos.meteogalicia.gal/apiv5/`. Without a key, `getTidesInfo` returns HTTP 200 with `{"exception":{"code":"005",...}}` (fixture), so check for `exception`, not the status.
- Key: free, requested at https://www.meteogalicia.gal/web/modelos-numericos/meteosix (address given by the API itself). Not requested.
- Adds, per the official catalogue and manual index: numerical forecasts from MeteoGalicia's own models, tides, and sunrise/sunset for any point (`getNumericForecastInfo`, `getTidesInfo`, `getSolarInfo`).
- The v5 manual PDF returned 404 today and the Internet Archive was offline. Parameters, models, limits, time zone and CORS are UNVERIFIED (no CORS header on the error response).
- Verdict: extra, not needed for launch.

## 8. Chlorophyll and high-resolution SST (keyless ERDDAP)

Box tested: 41.8-44.2 N, 9.6-7.0 W. Units mg m^-3. No CORS header on either server.

| Use | Dataset | Grid | Newest data on 27 Dec | Result |
|---|---|---|---|---|
| **Primary** | `noaacwN20VIIRSchlaWeekly` (coastwatch.noaa.gov) | 0.0375 deg, about 4 km | 13 Dec (**14 days old**) | About 2,040 of 4,550 cells filled (land included), 68 near Xove |
| **Fresher / backup** | `noaacwS3AOLCIchlaDaily` (same server) | 0.0375 deg | 24 Dec (3 days) | 0 to 2,183 cells per day; 5 of 15 days empty |
| Also daily | `noaacwN20VIIRSchlaDaily` | 0.0375 deg | 23 Dec (4 days) | 0 to 2,129 cells per day; some dates missing |
| Rejected | `erdMH1chla8day_R2022NRT`, `erdMH1chla1day_R2022NRT` (coastwatch.pfeg) | 4 km | 15 / 25 Dec | **All null** in 6 composites and 15 days; cause unknown |
| Stale | `noaacwNPPN20VIIRSDINEOFDaily` (gap-filled, 9 km) | 9 km | 3 Nov | Good idea, stopped updating |
| **SST fronts** | `jplMURSST41` (coastwatch.pfeg) | 0.01 deg, about 1 km | 25 Dec (2 days) | Gap-free over sea; 14.3-15.1 degC, consistent with Open-Meteo 14.7 |

URL pattern (time, altitude, latitude descending, longitude):
`https://coastwatch.noaa.gov/erddap/griddap/noaacwN20VIIRSchlaWeekly.json?chlor_a[last][(0.0)][(44.0):1:(43.4)][(-8.0):1:(-7.0)]`

- MUR has no altitude axis and latitude ascends: `analysed_sst[last][(43.6):1:(44.0)][(-7.8):1:(-7.2)]`.
- Percent-encode brackets (`%5B`, `%5D`). Use `last-3` without parentheses for steps: `(last-3)` means 3 seconds.
- **Coastal artefacts:** the 99th percentile was 42-59 mg/m3 and the maximum 373, while the median was about 0.4. Drop values above about 20 (our choice), then use the median of a 3x3 or larger window, on a log scale.
- Suggested signal: weekly value; if at least 5 valid OLCI cells exist in the last 5 days nearby, use their median. Otherwise report "no recent data" and give the factor zero weight. Always show the data date.
- MUR is a blended analysis: 1 km is the grid, not the true detail under cloud. Use fronts as a weak signal.
- Unknown time: HTTP 404, plain text on pfeg but a **39 KB HTML page** on coastwatch.noaa.gov.
- Licence (dataset metadata): free use and redistribution, no warranty, not for legal use. OLCI requires the statement "Contains modified Copernicus Sentinel data". Credit NOAA CoastWatch and JPL MUR. No rate limit was looked up: UNVERIFIED. Fetch once a day.

## 9. Copernicus Marine (optional, free account)

- Registration is free: https://help.marine.copernicus.eu/en/articles/4220332-how-to-sign-up-for-copernicus-marine-service
- Main gain: `IBI_ANALYSISFORECAST_PHY_005_001`, 0.028 deg (about 3 km), 10-day horizon, daily update, 15-minute surface fields (https://data.marine.copernicus.eu/product/IBI_ANALYSISFORECAST_PHY_005_001/description), against 8 km in Open-Meteo. IBI waves (`..._WAV_005_005`) are also 1/36 deg, hourly, up to 10 days.
- Also offers chlorophyll products; not evaluated here.
- Still too coarse for inner rías. It needs credentials and a server job, so keep it as an extra.
- Credit line: "Generated using E.U. Copernicus Marine Service Information" (https://marine.copernicus.eu/user-corner/service-commitments-and-licence).

## 10. Recommended defaults

| Item | Default |
|---|---|
| Tides in Galicia | MeteoGalicia, one port per request, proxy, 31-day pages, parse as Europe/Madrid, store UTC |
| Tides elsewhere / fallback | Open-Meteo hourly, parabola, time and mean corrected, labelled approximate |
| Marine | Hourly, `timezone=GMT`, `wind_speed_unit=ms`, `cell_selection=sea`, 7 days |
| Weather | `best_match`, `cell_selection=sea`, `timezone=GMT`, 7 days |
| Xove tide port | Foz (6) |
| Chlorophyll | VIIRS weekly, then OLCI daily, low weight |
| Cache | Tides: weeks. Marine: 6-12 h (SMOC and SST update every 24 h, MFWAM every 12 h). Weather: 1-3 h. Chlorophyll and MUR: 24 h |

If you mix wind and currents in m/s, remember `wind_speed_unit=ms` on both APIs.

## 11. Unresolved

- MeteoGalicia licence for this exact service, and any rate limit.
- MeteoSIX v5 details (manual offline).
- Whether the source files are stamped hh:30, and so whether currents share the time shift.
- Fallback accuracy outside Galicia.
- Best weather model for Galicia against stations.
- Official mean sea level figure for Foz or Burela.
