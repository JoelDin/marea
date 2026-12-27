# GBIF API v1 fixtures

Retrieved 2026-12-27 with curl. Unmodified, except that observer names in `occurrence-labrax-galicia.json` are replaced with `REDACTED`.

| File | HTTP | URL |
|---|---|---|
| `species-match-labrax.json` | 200 | `https://api.gbif.org/v1/species/match?name=Dicentrarchus%20labrax&kingdom=Animalia&strict=true` |
| `occurrence-labrax-galicia.json` | 200 | `https://api.gbif.org/v1/occurrence/search?taxonKey=2394622&geometry=POLYGON((-9.6%2041.8,-6.9%2041.8,-6.9%2044.3,-9.6%2044.3,-9.6%2041.8))&hasGeospatialIssue=false&occurrenceStatus=PRESENT&limit=3` |
| `facets-labrax-galicia.json` | 200 | `https://api.gbif.org/v1/occurrence/search?taxonKey=2394622&geometry=POLYGON((-9.6%2041.8,-6.9%2041.8,-6.9%2044.3,-9.6%2044.3,-9.6%2041.8))&hasGeospatialIssue=false&occurrenceStatus=PRESENT&limit=0&facet=license&facet=basisOfRecord&facet=datasetKey&facet=month&facetLimit=12` |
| `occurrence-conger-datras.json` | 200 | `https://api.gbif.org/v1/occurrence/search?taxonKey=2403490&datasetKey=03d14189-f1bc-4ed7-a638-8ece364305ed&geometry=POLYGON((-9.6%2041.8,-6.9%2041.8,-6.9%2044.3,-9.6%2044.3,-9.6%2041.8))&limit=3` |
| `error-bad-geometry.json` | 400 | `https://api.gbif.org/v1/occurrence/search?taxonKey=2394622&geometry=POLYGON((bad))&limit=1` |

`error-bad-geometry.json` is **plain text, not JSON**, exactly as GBIF sends it. Test that the client survives it.

Each record carries its own `license`. The live API returns observer names, which the BY and BY-NC licences require for attribution; the app must read them from the live response. Its coordinates are blurred by about 27 km.
