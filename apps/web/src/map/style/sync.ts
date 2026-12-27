import { type LayerSpecification, type Map as MapLibreMap, type StyleSpecification } from 'maplibre-gl';

/**
 * Brings the map to `style` without a reload: adds what is missing in its place, and changes colours. Used for a new
 * theme and for the base map arriving late. A full `setStyle` would drop the layers drawn by code and their textures.
 */
export function syncStyle(map: MapLibreMap, style: StyleSpecification): void {
  for (const [id, source] of Object.entries(style.sources)) if (!map.getSource(id)) map.addSource(id, source);
  let above: string | undefined;
  // From the top down, so that each new layer finds the one it goes under.
  for (const layer of [...style.layers].reverse()) {
    if (map.getLayer(layer.id)) paint(map, layer);
    else map.addLayer(layer, above);
    above = layer.id;
  }
}
function paint(map: MapLibreMap, layer: LayerSpecification): void {
  for (const [name, value] of Object.entries(layer.paint ?? {}))
    map.setPaintProperty(layer.id, name as Parameters<MapLibreMap['setPaintProperty']>[1], value as never);
}
