/**
 * Cuts everything out of an image file that is not the picture: position, camera, dates, thumbnails and
 * comments. Photos taken in the app are already redrawn, which drops all of it; this is the second lock, and
 * the only one for photos that come inside an imported file.
 */
const ascii = (b: Uint8Array, at: number, n: number): string =>
  String.fromCharCode(...b.subarray(at, at + n));

function join(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** A few bytes can announce a picture of gigabytes. */
const MAX_PIXELS = 50_000_000;

/** The JFIF header without the small copy of the picture it may carry. null = another use of the same mark. */
function jfif(segment: Uint8Array): Uint8Array | null {
  if (segment.length < 18 || ascii(segment, 4, 5) !== 'JFIF\0') return null;
  const out = segment.slice(0, 18);
  out.set([0, 16], 2);
  out.set([0, 0], 16);
  return out;
}

function jpeg(b: Uint8Array): Uint8Array<ArrayBuffer> | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  const parts = [b.subarray(0, 2)];
  let at = 2;
  let frame = false;
  while (at + 4 <= b.length) {
    if (b[at] !== 0xff) return null;
    const marker = b[at + 1]!;
    if (marker === 0xff) {
      at++;
      continue;
    }
    const end = at + 2 + ((b[at + 2]! << 8) | b[at + 3]!);
    if (end > b.length || end < at + 4) return null;
    // Start of frame. Without one there is no picture.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      const side = (i: number) => ((b[at + i] ?? 0) << 8) | (b[at + i + 1] ?? 0);
      if (side(5) * side(7) > MAX_PIXELS) return null;
      frame = true;
    }
    if (marker === 0xda) {
      // The picture itself, up to the end mark. Phones append previews with their own position after it.
      const stop = endOfPicture(b, end);
      if (stop === null || !frame) return null;
      parts.push(b.subarray(at, stop));
      return join(parts);
    }
    // Keep the tables, JFIF (APP0) and Adobe colour (APP14); drop the other APPn segments and comments.
    const metadata = (marker >= 0xe1 && marker <= 0xef && marker !== 0xee) || marker === 0xfe;
    const kept = marker === 0xe0 ? jfif(b.subarray(at, end)) : metadata ? null : b.subarray(at, end);
    if (kept) parts.push(kept);
    at = end;
  }
  return null;
}
/** Position after the end mark, or null when the file is cut short or hides something between its scans. */
function endOfPicture(b: Uint8Array, from: number): number | null {
  let i = from;
  while (i + 1 < b.length) {
    const next = b[i + 1]!;
    // Inside the picture data FF is followed by 00, by a restart mark or by another FF.
    if (b[i] !== 0xff || next === 0 || next === 0xff || (next >= 0xd0 && next <= 0xd7)) {
      i++;
      continue;
    }
    if (next === 0xd9) return i + 2;
    // Progressive files have more tables and scans here, but never application data.
    if ((next >= 0xe0 && next <= 0xef) || next === 0xfe || i + 3 >= b.length) return null;
    i += 2 + ((b[i + 2]! << 8) | b[i + 3]!);
  }
  return null;
}

const PNG_KEEP = new Set([
  'IHDR',
  'PLTE',
  'IDAT',
  'IEND',
  'tRNS',
  'gAMA',
  'cHRM',
  'sRGB',
  'sBIT',
  'bKGD',
  'pHYs',
]);
function png(b: Uint8Array): Uint8Array<ArrayBuffer> | null {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (!signature.every((v, i) => b[i] === v)) return null;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const parts = [b.subarray(0, 8)];
  for (let at = 8; at + 12 <= b.length;) {
    const end = at + 12 + view.getUint32(at);
    if (end > b.length) return null;
    const type = ascii(b, at + 4, 4);
    if (at === 8 && type !== 'IHDR') return null;
    if (type === 'IHDR' && view.getUint32(at + 8) * view.getUint32(at + 12) > MAX_PIXELS) return null;
    if (PNG_KEEP.has(type)) parts.push(b.subarray(at, end));
    if (type === 'IEND') return join(parts);
    at = end;
  }
  return null;
}

/** Pixels a chunk announces, at the start of its content. 0 = it does not say. */
function webpPixels(type: string, c: Uint8Array): number {
  const n = (i: number) => c[i] ?? 0;
  switch (type) {
    case 'VP8X':
      return (1 + n(4) + n(5) * 256 + n(6) * 65536) * (1 + n(7) + n(8) * 256 + n(9) * 65536);
    case 'VP8 ':
      return (n(6) + (n(7) & 0x3f) * 256) * (n(8) + (n(9) & 0x3f) * 256);
    case 'VP8L':
      return (1 + n(1) + (n(2) & 0x3f) * 256) * (1 + (n(2) >> 6) + n(3) * 4 + (n(4) & 0x0f) * 1024);
    default:
      return 0;
  }
}
const WEBP_KEEP = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH']);
function webp(b: Uint8Array): Uint8Array<ArrayBuffer> | null {
  if (b.length < 20 || ascii(b, 0, 4) !== 'RIFF' || ascii(b, 8, 4) !== 'WEBP') return null;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const stop = Math.min(b.length, 8 + view.getUint32(4, true));
  const parts: Uint8Array[] = [];
  let picture = false;
  for (let at = 12; at + 8 <= stop;) {
    const size = view.getUint32(at + 4, true);
    if (at + 8 + size > b.length) return null;
    const type = ascii(b, at, 4);
    const end = Math.min(b.length, at + 8 + size + (size & 1));
    if (webpPixels(type, b.subarray(at + 8, end)) > MAX_PIXELS) return null;
    if (WEBP_KEEP.has(type)) {
      const chunk = b.slice(at, end);
      // The header announces what follows: only transparency is still there.
      if (type === 'VP8X') chunk[8] = chunk[8]! & 0x10;
      parts.push(chunk);
    }
    picture ||= type === 'VP8 ' || type === 'VP8L';
    at = end;
  }
  if (!picture) return null;
  const body = join(parts);
  const head = b.slice(0, 12);
  new DataView(head.buffer).setUint32(4, 4 + body.length, true);
  return join([head, body]);
}

/** The same picture without the rest, or null when the bytes are not a whole image of that type. */
export function stripMetadata(bytes: Uint8Array, type: string): Uint8Array<ArrayBuffer> | null {
  switch (type) {
    case 'image/jpeg':
      return jpeg(bytes);
    case 'image/png':
      return png(bytes);
    case 'image/webp':
      return webp(bytes);
    default:
      return null;
  }
}
