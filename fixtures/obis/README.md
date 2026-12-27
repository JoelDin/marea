# OBIS API v3 fixtures

Retrieved 2026-12-27 with curl, saved unmodified.

| File | HTTP | URL |
|---|---|---|
| `taxon-dicentrarchus-labrax.json` | 200 | `https://api.obis.org/v3/taxon/Dicentrarchus%20labrax` |
| `occurrence-labrax-galicia.json` | 200 | `https://api.obis.org/v3/occurrence?taxonid=126975&geometry=POLYGON((-9.6%2041.8,-6.9%2041.8,-6.9%2044.3,-9.6%2044.3,-9.6%2041.8))&size=3` |
| `occurrence-labrax-fields.json` | 200 | `https://api.obis.org/v3/occurrence?taxonid=126975&geometry=POLYGON((-9.6%2041.8,-6.9%2041.8,-6.9%2044.3,-9.6%2044.3,-9.6%2041.8))&size=5&fields=id,species,decimalLatitude,decimalLongitude,eventDate,coordinateUncertaintyInMeters,dataset_id` |
| `grid-labrax-p4.json` | 200 | `https://api.obis.org/v3/occurrence/grid/4?taxonid=126975&geometry=POLYGON((-9.6%2041.8,-6.9%2041.8,-6.9%2044.3,-9.6%2044.3,-9.6%2041.8))` |
| `dataset-inaturalist.json` | 200 | `https://api.obis.org/v3/dataset/eaea291a-1e1d-4382-b86f-ac3cc15b8d5a` |
| `empty-unknown-name.json` | 200 | `https://api.obis.org/v3/occurrence?scientificname=Notafish%20imaginarius&size=1` |
| `error-bad-geometry.json` | 500 | `https://api.obis.org/v3/occurrence?taxonid=126975&geometry=POLYGON((bad))&size=1` |

An unknown name returns HTTP 200 with an `error` field, so check the body as well as the status.

Licences are per dataset (`intellectualrights`). The iNaturalist subset is CC BY-NC 4.0; cite it and OBIS.

Observer names in `occurrence-labrax-galicia.json` are replaced with `REDACTED`; the file is otherwise as received (reformatted).
