# Fixtures: meteogalicia

Raw, unmodified responses. Details: `docs/research/marine-apis.md`.

An unknown port (`?idPorto=999`) returned HTTP 404 with an empty body, so there is no file for it.

## mareas-all-ports-2026-12-27.json

All 15 ports; several have three tides. HTTP 200, retrieved 2026-12-27T00:20Z.

```
https://servizos.meteogalicia.gal/mgrss/predicion/mareas/jsonMareas.action?data=27/12/2026
```

## mareas-coruna-2026-12-27_2027-01-02.json

ALIGNED SET, local time. HTTP 200, retrieved 2026-12-27T00:20Z.

```
https://servizos.meteogalicia.gal/mgrss/predicion/mareas/jsonMareas.action?idPorto=1&dataIni=27/12/2026&dataFin=02/01/2027
```

## mareas-vigo-2026-12-27_2027-01-02.json

ALIGNED SET, local time. HTTP 200, retrieved 2026-12-27T00:20Z.

```
https://servizos.meteogalicia.gal/mgrss/predicion/mareas/jsonMareas.action?idPorto=3&dataIni=27/12/2026&dataFin=02/01/2027
```

## mareas-foz-2026-12-27_2027-01-02.json

ALIGNED SET, local time; port nearest Xove. HTTP 200, retrieved 2026-12-27T00:20Z.

```
https://servizos.meteogalicia.gal/mgrss/predicion/mareas/jsonMareas.action?idPorto=6&dataIni=27/12/2026&dataFin=02/01/2027
```

## mareas-coruna-june-2026.json

Summer month (CEST). HTTP 200, retrieved 2026-12-27T00:20Z.

```
https://servizos.meteogalicia.gal/mgrss/predicion/mareas/jsonMareas.action?idPorto=1&dataIni=01/06/2026&dataFin=30/06/2026
```

## mareas-coruna-dst-autumn-2026-10-24_26.json

Clock goes back on the 25th. HTTP 200, retrieved 2026-12-27T00:20Z.

```
https://servizos.meteogalicia.gal/mgrss/predicion/mareas/jsonMareas.action?idPorto=1&dataIni=24/10/2026&dataFin=26/10/2026
```

## mareas-coruna-dst-spring-2026-03-28_30.json

Clock goes forward on the 29th. HTTP 200, retrieved 2026-12-27T00:20Z.

```
https://servizos.meteogalicia.gal/mgrss/predicion/mareas/jsonMareas.action?idPorto=1&dataIni=28/03/2026&dataFin=30/03/2026
```

## mareas-error-bad-date.html

Error page served with HTTP 200. HTTP 200, retrieved 2026-12-27T00:20Z.

```
https://servizos.meteogalicia.gal/mgrss/predicion/mareas/jsonMareas.action?idPorto=1&dataIni=foo&dataFin=bar
```

## meteosix-v5-error-no-key.json

MeteoSIX v5 without a key, HTTP 200. HTTP 200, retrieved 2026-12-27T00:20Z.

```
https://servizos.meteogalicia.gal/apiv5/getTidesInfo?coords=-8.38,43.35
```
