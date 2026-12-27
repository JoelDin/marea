# Fixtures: open-meteo

Raw, unmodified responses. Details: `docs/research/marine-apis.md`.

URLs with `forecast_days` or `past_days` are relative to the retrieval date.

## marine-hourly-all-vars-xove.json

All needed marine variables; trailing nulls past each model's horizon. HTTP 200, retrieved 2026-12-27T00:20Z.

```
https://marine-api.open-meteo.com/v1/marine?latitude=43.72&longitude=-7.48&hourly=sea_surface_temperature,ocean_current_velocity,ocean_current_direction,sea_level_height_msl,invert_barometer_height,wave_height,wave_direction,wave_period,wind_wave_height,wind_wave_direction,wind_wave_period,swell_wave_height,swell_wave_direction,swell_wave_period,swell_wave_peak_period,secondary_swell_wave_height,secondary_swell_wave_direction,secondary_swell_wave_period&past_days=1&forecast_days=12&timezone=GMT
```

## marine-15min-xove.json

15-minute sea level and currents (interpolated from hourly). HTTP 200, retrieved 2026-12-27T00:20Z.

```
https://marine-api.open-meteo.com/v1/marine?latitude=43.72&longitude=-7.48&minutely_15=sea_level_height_msl,ocean_current_velocity,ocean_current_direction&forecast_days=2&timezone=GMT
```

## marine-sealevel-aligned-coruna-vigo-foz.json

ALIGNED SET: array of 3 (A Coruña, Vigo, Foz), 27 Dec-2 Jan, UTC. Pairs with the three meteogalicia week files. HTTP 200, retrieved 2026-12-27T00:20Z.

```
https://marine-api.open-meteo.com/v1/marine?latitude=43.35,42.233334,43.566666&longitude=-8.383333,-8.716667,-7.233333&hourly=sea_level_height_msl,invert_barometer_height&start_date=2026-12-27&end_date=2027-01-02&timezone=GMT
```

## marine-sealevel-history-30d-coruna.json

30 days for calibrating time shift and mean; pairs with mareas-coruna-june-2026.json. HTTP 200, retrieved 2026-12-27T00:20Z.

```
https://marine-api.open-meteo.com/v1/marine?latitude=43.35&longitude=-8.383333&hourly=sea_level_height_msl&start_date=2026-06-01&end_date=2026-06-30&timezone=GMT
```

## marine-currents-ms-xove.json

Currents in m/s through wind_speed_unit=ms. HTTP 200, retrieved 2026-12-27T00:20Z.

```
https://marine-api.open-meteo.com/v1/marine?latitude=43.72&longitude=-7.48&hourly=ocean_current_velocity,ocean_current_direction&forecast_days=1&wind_speed_unit=ms&timezone=GMT
```

## marine-land-cell-all-null.json

HTTP 200 but every value null (cell_selection=land). HTTP 200, retrieved 2026-12-27T00:20Z.

```
https://marine-api.open-meteo.com/v1/marine?latitude=43.72&longitude=-7.48&hourly=sea_level_height_msl,wave_height,sea_surface_temperature&forecast_days=1&cell_selection=land&timezone=GMT
```

## marine-error-invalid-variable.json

Error body. HTTP 400, retrieved 2026-12-27T00:20Z.

```
https://marine-api.open-meteo.com/v1/marine?latitude=43.72&longitude=-7.48&hourly=tide_height
```

## marine-error-forecast-days-17.json

Error body. HTTP 400, retrieved 2026-12-27T00:20Z.

```
https://marine-api.open-meteo.com/v1/marine?latitude=43.72&longitude=-7.48&hourly=wave_height&forecast_days=17
```

## forecast-hourly-xove.json

16-day weather. HTTP 200, retrieved 2026-12-27T00:20Z.

```
https://api.open-meteo.com/v1/forecast?latitude=43.72&longitude=-7.48&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m,pressure_msl,cloud_cover,precipitation,temperature_2m,weather_code,visibility,cape,is_day&forecast_days=16&timezone=GMT&cell_selection=sea
```

## forecast-error-invalid-variable.json

Error body. HTTP 400, retrieved 2026-12-27T00:20Z.

```
https://api.open-meteo.com/v1/forecast?latitude=43.72&longitude=-7.48&hourly=wind_speed&forecast_days=1
```
