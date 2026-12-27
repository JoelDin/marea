# Fixtures: erddap

Raw, unmodified responses. Details: `docs/research/marine-apis.md`.

`last` in a URL is relative: repeating the request later returns newer data.

## chl-viirs-n20-weekly-amarina.json

Primary chlorophyll. HTTP 200, retrieved 2026-12-27T00:20Z.

```
https://coastwatch.noaa.gov/erddap/griddap/noaacwN20VIIRSchlaWeekly.json?chlor_a%5Blast%5D%5B(0.0)%5D%5B(44.0):1:(43.4)%5D%5B(-8.0):1:(-7.0)%5D
```

## chl-viirs-n20-daily-last14-amarina.json

Last 14 time steps, many cloud gaps. HTTP 200, retrieved 2026-12-27T00:20Z.

```
https://coastwatch.noaa.gov/erddap/griddap/noaacwN20VIIRSchlaDaily.json?chlor_a%5Blast-13:1:last%5D%5B(0.0)%5D%5B(44.0):1:(43.4)%5D%5B(-8.0):1:(-7.0)%5D
```

## chl-olci-s3a-daily-last14-amarina.json

Last 14 time steps, many cloud gaps; contains modified Copernicus Sentinel data. HTTP 200, retrieved 2026-12-27T00:21Z.

```
https://coastwatch.noaa.gov/erddap/griddap/noaacwS3AOLCIchlaDaily.json?chlor_a%5Blast-13:1:last%5D%5B(0.0)%5D%5B(44.0):1:(43.4)%5D%5B(-8.0):1:(-7.0)%5D
```

## chl-modis-8day-all-null-amarina.json

Negative case: every value null. HTTP 200, retrieved 2026-12-27T00:21Z.

```
https://coastwatch.pfeg.noaa.gov/erddap/griddap/erdMH1chla8day_R2022NRT.json?chlorophyll%5Blast%5D%5B(44.0):1:(43.4)%5D%5B(-8.0):1:(-7.0)%5D
```

## sst-mur-1km-amarina.json

SST, every second cell. HTTP 200, retrieved 2026-12-27T00:21Z.

```
https://coastwatch.pfeg.noaa.gov/erddap/griddap/jplMURSST41.json?analysed_sst%5Blast%5D%5B(43.6):2:(44.0)%5D%5B(-7.8):2:(-7.2)%5D
```

## error-pfeg-time-out-of-range.txt

Plain-text error. HTTP 404, retrieved 2026-12-27T00:21Z.

```
https://coastwatch.pfeg.noaa.gov/erddap/griddap/jplMURSST41.json?analysed_sst%5B(2030-01-01T00:00:00Z)%5D%5B(43.6)%5D%5B(-7.8)%5D
```

## error-coastwatch-time-out-of-range.html

HTML error page. HTTP 404, retrieved 2026-12-27T00:21Z.

```
https://coastwatch.noaa.gov/erddap/griddap/noaacwN20VIIRSchlaDaily.json?chlor_a%5B(2030-01-01T00:00:00Z)%5D%5B(0.0)%5D%5B(44.0):1:(43.4)%5D%5B(-8.0):1:(-7.0)%5D
```
