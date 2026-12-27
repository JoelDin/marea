# GEBCO fixtures

Retrieved 2026-12-27. Public domain; the source must be acknowledged (https://www.gebco.net/data-products/gridded-bathymetry/terms-of-use).
Base: `https://dap.ceda.ac.uk/thredds/dodsC/bodc/gebco/global/gebco_2026/ice_surface_elevation/netcdf/GEBCO_2026.nc`

| File | Request |
|---|---|
| `opendap_gebco2026.dds` | base + `.dds` |
| `opendap_gebco2026_amarina.ascii` | base + `.ascii?elevation[32040:1:32160][41280:1:41520]` (lat 43.5..44.0, lon -8..-7; rows run south to north) |
| `error_opendap_index_out_of_range.txt` | base + `.ascii?elevation[99999:1:99999][0:1:0]` (HTTP 500 with an empty body, so the file is 0 bytes) |

Index: `latIdx = floor((lat+90)*240)`, `lonIdx = floor((lon+180)*240)`.
