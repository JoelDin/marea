# Zone fixtures

Retrieved and checked: **2026-12-27**. CRS: WGS84, `[lon, lat]`. Legal background: `docs/research/regulations.md`.

| File | What it is | Source |
|---|---|---|
| `closed-zones.geojson` | 6 zones where recreational fishing is banned. `closedToRecreational: true` | Built, see below |
| `restricted-not-closed.geojson` | A Zanqueira (rod from land allowed) and 4 spearfishing-only lines. Never score as zero for rod fishing | Built from the legal texts |
| `emodnet-natura2000-sample.json` | 4 of 39 Natura 2000 sites | layer `natura2000areas` |
| `emodnet-ospar-mpa-sample.json` | 1 of 5 OSPAR areas | layer `marineprotectedareas` |
| `emodnet-military-sample.json` | All 6 military exercise areas | layer `militaryareaspoly` |
| `emodnet-ports-sample.json` | All 5 ports returned | layer `portlocations` |
| `emodnet-shellfish-empty.json` | Real answer with 0 features: no bateas for Galicia | layer `shellfish` |
| `error-emodnet-unknown-layer.xml` | HTTP 400 for an unknown layer | `typeNames=emodnet:nope`, no bbox |

EMODnet URL (replace `<layer>`):
`https://ows.emodnet-humanactivities.eu/wfs?service=WFS&version=2.0.0&request=GetFeature&outputFormat=application/json&srsName=EPSG:4326&typeNames=emodnet:<layer>&count=60&bbox=-9.4,42.1,-7.0,43.9,EPSG:4326`

Samples were cut down to fewer features and coordinates rounded to 5 decimals; attributes are untouched. `totalFeatures`/`numberReturned` still show the original counts. The licence of this service was not confirmed.

## How `closed-zones.geojson` was made

- **Illas Atlánticas**: polygon from EMODnet layer `nationallydesignatedareas` (`sitename` "Islas Atlánticas de Galicia", `designatio` ES08). It includes land.
- **Cedeira and Os Miñarzos**: vertices typed from the official texts (WGS84, degrees and decimal minutes).
  - Decreto 28/2009: https://www.xunta.gal/dog/Publicados/2009/20090217/AnuncioA442_es.html
  - Decreto 241/2008: https://www.xunta.gal/dog/Publicados/2008/20081029/Anuncio40382_es.html
  - The texts close most shapes "along the coast". That side comes from the OpenStreetMap shoreline in OpenFreeMap z14 tiles, so it carries © OpenStreetMap contributors (ODbL).

Areas do not all match the official figures, so treat the edges as approximate:

| Zone | Computed ha | Official ha | Reason |
|---|---|---|---|
| Cedeira, Esteiro | 29.1 | 46.90 | Published vertices enclose less; cause unknown |
| Cedeira, ZEP I | 113.6 | 40.30 | Legal south limit is the low-tide line, with no coordinates; drawn to the mapped shore |
| Cedeira, ZEP II | 140.7 | 144.30 | Good match |
| Miñarzos north | 53.6 | 78.8 | Published vertices enclose less; cause unknown |
| Miñarzos south | 20.3 | 61.3 | Published vertices enclose less; cause unknown |

The Miñarzos plan also closes two strips, towards Illa de Anguieiro and Illa dos Carreiros, described only in words. They are **not drawn**. Show a "check the official plan" notice near these reserves.

The spearfishing lines come from Annex VI of the Orden of 17 September 2009. Their datum was not checked.
