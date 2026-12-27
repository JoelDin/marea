# EMODnet fixtures

Retrieved 2026-12-27 (UTC 00:11-00:35). Raw, unmodified responses unless the name starts with `derived_`.
Bathymetry and seabed: CC BY 4.0, EMODnet. `osm_*`: © OpenStreetMap contributors, ODbL.

Abbreviations: `O=https://ows.emodnet-bathymetry.eu`, `G=https://drive.emodnet-geology.eu/geoserver/gtk`,
`WCS=O/wcs?service=WCS&version=2.0.1&request=GetCoverage&coverageId=emodnet__mean`.

| File | Request |
|---|---|
| `wcs_dtm2024_amarina_deflate.tif` | `WCS&format=image/tiff&subset=Lat(43.5,44.0)&subset=Long(-8.0,-7.0)&geotiff:compression=DEFLATE` (960x480 float32, big-endian) |
| `wcs_dtm2024_vigo_deflate.tif` | `WCS&format=image/tiff&subset=Lat(42.10,42.35)&subset=Long(-8.95,-8.60)&geotiff:compression=DEFLATE` |
| `wcs_describecoverage_mean.xml` | `O/wcs?service=WCS&version=2.0.1&request=DescribeCoverage&coverageId=emodnet__mean` |
| `error_wcs_invalid_axis_404.xml` | `WCS&format=image/tiff&subset=Latitude(43.71,43.72)` (HTTP 404, **no CORS header**) |
| `error_wcs_empty_intersection_404.xml` | `WCS&format=image/tiff&subset=Lat(5,6)&subset=Long(-7.49,-7.48)` (HTTP 404) |
| `rest_depth_sample_xove_default_LAND.json` | `https://rest.emodnet-bathymetry.eu/depth_sample?geom=POINT(-7.48%2043.72)` (+42 m: the point is on land) |
| `wms_getfeatureinfo_mean_xove_default.json` | `O/wms?service=WMS&version=1.3.0&request=GetFeatureInfo&layers=emodnet:mean&query_layers=emodnet:mean&crs=EPSG:4326&bbox=43.70,-7.50,43.74,-7.46&width=101&height=101&i=50&j=50&info_format=application/json` |
| `wfs_contours_amarina.json` | `O/wfs?service=WFS&version=2.0.0&request=GetFeature&typeNames=emodnet:contours&outputFormat=application/json&count=200&bbox=43.6,-7.6,43.8,-7.3,urn:ogc:def:crs:EPSG::4326` |
| `wfs_download_tiles_E3.json` | `O/wfs?...&typeNames=emodnet:download_tiles&outputFormat=application/json&bbox=43.7,-7.5,43.71,-7.49,urn:ogc:def:crs:EPSG::4326` |
| `erddap_dtm2024_info.csv` | `https://erddap.emodnet.eu/erddap/info/bathymetry_dtm_2024/index.csv` |
| `erddap_dtm2024_off_xove.csv` | `https://erddap.emodnet.eu/erddap/griddap/bathymetry_dtm_2024.csv?elevation[(43.755):1:(43.765)][(-7.485):1:(-7.475)]` (brackets percent-encoded) |
| `geology_wfs_describefeaturetype.json` | `G/wfs?service=WFS&version=2.0.0&request=DescribeFeatureType&typeNames=gtk:seabed_substrate_250k,gtk:seabed_substrate_1m&outputFormat=application/json` |
| `geology_wfs_substrate250k_xove.json` | `G/wfs?service=WFS&version=2.0.0&request=GetFeature&typeNames=gtk:seabed_substrate_250k&outputFormat=application/json&srsName=EPSG:4326&bbox=43.68,-7.55,43.80,-7.40,urn:ogc:def:crs:EPSG::4326` |
| `geology_wms_getfeatureinfo_off_xove.json` | `G/wms?service=WMS&version=1.3.0&request=GetFeatureInfo&layers=gtk:seabed_substrate_250k&query_layers=gtk:seabed_substrate_250k&crs=EPSG:4326&bbox=43.70,-7.54,43.82,-7.42&width=101&height=101&i=50&j=50&info_format=application/json&propertyName=folk_5cl,folk_5cl_txt,original_substrate` |
| `error_seabedhabitats_503.html` | `https://ows.emodnet-seabedhabitats.eu/geoserver/emodnet_open/wfs?service=WFS&version=2.0.0&request=GetCapabilities` (HTTP 503 after 136 s) |
| `osm_overpass_coastline_xove.json` | POST `https://overpass-api.de/api/interpreter`, `data=[out:json][timeout:25];way["natural"="coastline"](43.68,-7.55,43.80,-7.40);out geom;` |
| `derived_lat_to_msl_offset_quarter_degree.json` | **Derived**, not raw: LAT grid minus `E3_2024.msl.zip` / `F3_2024.msl.zip` (`https://downloads.emodnet-bathymetry.eu/v12/`), median per 0.25° block |
