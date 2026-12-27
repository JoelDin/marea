import { describe, expect, it } from 'vitest';
import { stripMetadata } from './photoBytes.ts';
import { SECRET, bytesOf, jpegWith, latin } from './testing.ts';

const u32 = (n: number) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255];
const pngChunk = (type: string, body: string) => [
  ...u32(body.length),
  ...[...(type + body)].map((c) => c.charCodeAt(0)),
  0,
  0,
  0,
  0,
];
const png = (size = '\0\0\0\x40\0\0\0\x40') =>
  bytesOf(
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    pngChunk('IHDR', size + '\x08\x02\0\0\0'),
    pngChunk('eXIf', SECRET),
    pngChunk('tEXt', SECRET),
    pngChunk('IDAT', 'data'),
    pngChunk('IEND', ''),
    SECRET,
  );
const le = (n: number) => u32(n).reverse();
const riff = (type: string, body: string) => [
  ...[...type].map((c) => c.charCodeAt(0)),
  ...le(body.length),
  ...[...body].map((c) => c.charCodeAt(0)),
  ...(body.length % 2 ? [0] : []),
];
const webp = () => {
  const chunks = [
    ...riff('VP8X', '\x1c' + '\0'.repeat(9)),
    ...riff('VP8 ', 'picture'),
    ...riff('EXIF', SECRET),
    ...riff('XMP ', SECRET),
  ];
  return bytesOf('RIFF', le(4 + chunks.length), 'WEBP', chunks, SECRET);
};

describe('stripMetadata', () => {
  it('refuses a picture that announces gigabytes', () => {
    const side = '\0\0\x75\x30'; // 30000
    expect(stripMetadata(png(side + side), 'image/png')).toBeNull();
  });
  it('refuses a WebP that announces gigabytes', () => {
    const chunk = riff('VP8X', '\0\0\0\0' + '\xff\x3f\0' + '\xff\x3f\0'); // 16384 x 16384
    const picture = riff('VP8 ', 'picture');
    expect(
      stripMetadata(
        bytesOf('RIFF', le(4 + chunk.length + picture.length), 'WEBP', chunk, picture),
        'image/webp',
      ),
    ).toBeNull();
  });
  it.each([
    ['image/jpeg', jpegWith(SECRET)],
    ['image/png', png()],
    ['image/webp', webp()],
  ])('cuts position, comments and trailers out of %s, and does nothing to a clean file', (type, file) => {
    expect(latin(file)).toContain(SECRET);
    const clean = stripMetadata(file, type)!;
    expect(latin(clean)).not.toContain(SECRET);
    expect(clean.length).toBeGreaterThan(20);
    expect(stripMetadata(clean, type)).toEqual(clean);
  });
  it('keeps the picture data of a JPEG, also when it looks like a mark', () => {
    expect([...stripMetadata(jpegWith(''), 'image/jpeg')!.slice(-9)]).toEqual([
      0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56, 0xff, 0xd9,
    ]);
  });
  it('drops the flags that announce metadata in WebP', () => {
    const clean = stripMetadata(webp(), 'image/webp')!;
    expect(clean[20]).toBe(0x10);
    expect(new DataView(clean.buffer).getUint32(4, true)).toBe(clean.length - 8);
  });
  it('refuses what is not the image it claims to be, or is cut short', () => {
    expect(stripMetadata(bytesOf('<svg onload="alert(1)">'), 'image/png')).toBeNull();
    expect(stripMetadata(bytesOf('<!doctype html><script>'), 'image/jpeg')).toBeNull();
    expect(stripMetadata(png(), 'image/jpeg')).toBeNull();
    expect(stripMetadata(png(), 'image/svg+xml')).toBeNull();
    for (const [type, file] of [
      ['image/jpeg', jpegWith('')],
      ['image/png', png()],
    ] as const)
      for (let n = 0; n < file.length - SECRET.length - 12; n += 3)
        expect(() => stripMetadata(file.slice(0, n), type)).not.toThrow();
    expect(stripMetadata(jpegWith('').slice(0, 60), 'image/jpeg')).toBeNull();
  });
});
