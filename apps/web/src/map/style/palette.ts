/** Colours for the graphics card. Interpolation is in OKLab, so equal index steps look like equal colour steps. */
export type Rgb = readonly [r: number, g: number, b: number];

/** `#rgb`, `#rrggbb` or `rgb(r, g, b)` as 0 to 1. Unknown text gives black: a wrong token must be visible. */
export function parseColour(text: string): Rgb {
  const s = text.trim();
  const long = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(s);
  if (long) return [parseInt(long[1]!, 16) / 255, parseInt(long[2]!, 16) / 255, parseInt(long[3]!, 16) / 255];
  const short = /^#([\da-f])([\da-f])([\da-f])$/i.exec(s);
  if (short)
    return [parseInt(short[1]!, 16) / 15, parseInt(short[2]!, 16) / 15, parseInt(short[3]!, 16) / 15];
  const f = /^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/.exec(s);
  return f ? [Number(f[1]) / 255, Number(f[2]) / 255, Number(f[3]) / 255] : [0, 0, 0];
}

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

export function toOklab([r8, g8, b8]: Rgb): Rgb {
  const [r, g, b] = [toLinear(r8), toLinear(g8), toLinear(b8)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
export function fromOklab([L, a, b]: Rgb): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const gamut = (v: number) => Math.min(1, Math.max(0, toGamma(Math.max(0, v))));
  return [
    gamut(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    gamut(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    gamut(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}
export function mixColour(a: Rgb, b: Rgb, t: number): Rgb {
  const [x, y] = [toOklab(a), toOklab(b)];
  return fromOklab([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}
export const toHex = (c: Rgb): string =>
  `#${c
    .map((v) =>
      Math.round(v * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

/** Evenly spaced stops to `size` opaque RGBA colours. */
export function paletteBytes(stops: readonly string[], size = 256): Uint8Array<ArrayBuffer> {
  const colours = stops.map(parseColour);
  const out = new Uint8Array(size * 4);
  for (let i = 0; i < size; i++) {
    const at = (i / (size - 1)) * (colours.length - 1);
    const k = Math.min(colours.length - 2, Math.floor(at));
    const c = mixColour(colours[k]!, colours[k + 1]!, at - k);
    out.set([Math.round(c[0] * 255), Math.round(c[1] * 255), Math.round(c[2] * 255), 255], i * 4);
  }
  return out;
}
