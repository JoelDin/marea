import { SEABED_CLASSES, type SeabedClass, parseOrThrow, z } from '@marea/shared';
import { distanceTo } from './distance.ts';
import { type Polygon, fillPolygon } from './polygons.ts';
import { type Window } from './window.ts';

const position = z.array(z.number()).check(z.minLength(2));
const polygon = z.array(z.array(position));
const code = z.nullish(z.union([z.number(), z.string()]));
const zGeology = z.object({
  features: z.array(
    z.object({
      id: z.nullish(z.union([z.string(), z.number()])),
      properties: z.object({ folk_5cl: code, folk_7cl: code, original_scale: code }),
      geometry: z.nullable(
        z.discriminatedUnion('type', [
          z.object({ type: z.literal('Polygon'), coordinates: polygon }),
          z.object({ type: z.literal('MultiPolygon'), coordinates: z.array(polygon) }),
        ]),
      ),
    }),
  ),
});

/** The seven-class code first: class 1 of the five-class scheme mixes mud with muddy sand. */
export function seabedClassOf(folk7: unknown, folk5: unknown): SeabedClass {
  switch (Number(folk7 ?? NaN)) {
    case 11:
    case 12:
      return 'mud';
    case 13:
      return 'muddySand';
    case 2:
      return 'sand';
    case 3:
      return 'coarse';
    case 4:
      return 'mixed';
    case 5:
      return 'rock';
  }
  switch (Number(folk5 ?? NaN)) {
    case 1:
      return 'mud';
    case 2:
      return 'sand';
    case 3:
      return 'coarse';
    case 4:
      return 'mixed';
    case 5:
      return 'rock';
  }
  return 'unknown';
}

export interface SeabedShape {
  readonly id: string;
  readonly seabed: SeabedClass;
  readonly polygons: readonly Polygon[];
}
/** Checks an EMODnet Geology answer in longitude, latitude. In metres (its default), it is refused. */
export function parseSeabed(json: unknown): SeabedShape[] {
  const { features } = parseOrThrow(zGeology, json, 'seabed');
  const shapes = features.flatMap((f, k): SeabedShape[] => {
    if (!f.geometry) return [];
    const polygons = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    const first = polygons[0]?.[0]?.[0];
    if (first && (Math.abs(first[0]!) > 180 || Math.abs(first[1]!) > 90)) {
      throw new Error('seabed shapes are not in degrees');
    }
    return [
      {
        id: String(f.id ?? k),
        seabed: seabedClassOf(f.properties.folk_7cl, f.properties.folk_5cl),
        polygons,
      },
    ];
  });
  // The service gives no order. Where shapes overlap, the same one must win on every run.
  return shapes.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** At 1:250,000 a line on the map is about this uncertain, so gaps this narrow along the shore are not real. */
const GAP_M = 300;

/**
 * Index into SEABED_CLASSES by cell. A cell without a class takes the nearest one within 300 m, else `unknown`.
 * Land gets the class of the water beside it too: the coastline is not used here, to keep the licences apart.
 */
export function rasterSeabed(shapes: readonly SeabedShape[], w: Window): Uint8Array {
  const out = new Uint8Array(w.rows * w.cols);
  for (const { seabed, polygons } of shapes) {
    const value = SEABED_CLASSES.indexOf(seabed);
    if (value === 0) continue;
    for (const p of polygons) fillPolygon(p, w, (q) => (out[q] = value));
  }
  const known = out.map((v) => (v === 0 ? 0 : 1));
  const { distance, nearest } = distanceTo(known, w);
  const source = out.slice();
  for (let p = 0; p < out.length; p++) {
    if (out[p] === 0 && distance[p]! <= GAP_M) out[p] = source[nearest[p]!]!;
  }
  return out;
}
