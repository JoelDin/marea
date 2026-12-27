import { type Map as MapLibreMap } from 'maplibre-gl';
import { ANCHOR } from '../controls/kinds.tsx';
import { type MapTokens } from './tokens.ts';

const RATIO = 2;
type Draw = (c: CanvasRenderingContext2D) => void;

function image(width: number, height: number, draw: Draw): ImageData {
  const canvas = document.createElement('canvas');
  canvas.width = width * RATIO;
  canvas.height = height * RATIO;
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  c.scale(RATIO, RATIO);
  draw(c);
  return c.getImageData(0, 0, canvas.width, canvas.height);
}
const path = (c: CanvasRenderingContext2D, points: readonly (readonly [number, number])[]) => {
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
};
/** A line with a halo under it, so it reads on any tint. */
function inked(c: CanvasRenderingContext2D, t: MapTokens, width: number, shape: () => void): void {
  c.lineCap = 'butt';
  c.lineJoin = 'miter';
  for (const [colour, w] of [
    [t.halo, width + 3],
    [t.flow, width],
  ] as const) {
    c.strokeStyle = colour;
    c.lineWidth = w;
    shape();
    c.stroke();
  }
}

/** Symbols point north and are turned by the style. All are drawn here from the tokens: there is no sprite file. */
export function mapImages(t: MapTokens): Readonly<Record<string, ImageData>> {
  return {
    blank: image(34, 34, () => undefined),
    town: image(8, 8, (c) => {
      c.fillStyle = t.halo;
      c.fillRect(0, 0, 8, 8);
      c.fillStyle = t.label;
      c.fillRect(2, 2, 4, 4);
    }),
    harbour: image(20, 20, (c) => {
      const anchor = new Path2D(ANCHOR);
      c.translate(2, 2);
      for (const [colour, width] of [
        [t.halo, 5],
        [t.label, 1.75],
      ] as const) {
        c.strokeStyle = colour;
        c.lineWidth = width;
        c.stroke(anchor);
      }
    }),
    // Leans opposite to the danger hatch, so that red night mode can tell them apart.
    'zone-hatch': image(12, 12, (c) => {
      c.strokeStyle = t.zone;
      c.lineWidth = 1;
      for (const d of [-12, 0, 12]) {
        path(c, [[d - 1, -1], [d + 13, 13]]);
        c.stroke();
      }
    }), // prettier-ignore
    'arrow-current': image(32, 36, (c) => {
      const shape = () => {
        path(c, [[16, 4], [26, 31], [16, 25], [6, 31]]);
        c.closePath();
      }; // prettier-ignore
      c.lineJoin = 'miter';
      c.strokeStyle = t.halo;
      c.lineWidth = 4;
      shape();
      c.stroke();
      c.fillStyle = t.flow;
      c.fill();
    }),
    'arrow-wave': image(40, 40, (c) => {
      const crests = () => {
        c.beginPath();
        for (const y of [12, 21, 30]) {
          c.moveTo(6, y + 5);
          c.quadraticCurveTo(20, y - 7, 34, y + 5);
        }
      };
      inked(c, t, 2.25, crests);
    }),
    'arrow-wind': image(28, 48, (c) => {
      inked(c, t, 2.25, () => {
        path(c, [[14, 45], [14, 6]]);
        c.moveTo(6, 15);
        c.lineTo(14, 5);
        c.lineTo(22, 15);
        c.moveTo(14, 45);
        c.lineTo(21, 40);
        c.moveTo(14, 38);
        c.lineTo(21, 33);
      }); // prettier-ignore
    }),
  };
}
export function addImages(map: MapLibreMap, t: MapTokens): void {
  for (const [id, data] of Object.entries(mapImages(t))) {
    if (map.hasImage(id)) map.updateImage(id, data);
    else map.addImage(id, data, { pixelRatio: RATIO });
  }
}
