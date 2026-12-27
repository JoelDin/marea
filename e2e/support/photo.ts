import { type Page } from '@playwright/test';

/** Text put in the metadata of the test photo: none of it may be stored, exported or sent. */
export const CAMERA = 'PRUEBA-CAMARA-77';

/** Entries of 12 bytes of an EXIF directory, big endian. */
function directory(entries: readonly (readonly [tag: number, type: number, count: number, value: Buffer])[]) {
  const out = Buffer.alloc(2 + entries.length * 12 + 4);
  out.writeUInt16BE(entries.length, 0);
  entries.forEach(([tag, type, count, value], i) => {
    const at = 2 + i * 12;
    out.writeUInt16BE(tag, at);
    out.writeUInt16BE(type, at + 2);
    out.writeUInt32BE(count, at + 4);
    value.copy(out, at + 8);
  });
  return out;
}
const long = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};
/** Degrees, minutes and seconds as fractions. */
const angle = (d: number, m: number, s: number) =>
  Buffer.concat([d, 1, m, 1, Math.round(s * 100), 100].map(long));

/** A JPEG as a phone writes it: camera and position (43°39'40" N, 7°21'24" W) in its EXIF block. */
export async function photoWithPosition(page: Page): Promise<Buffer> {
  const plain = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 1200;
    c.height = 900;
    const g = c.getContext('2d')!;
    g.fillStyle = '#486';
    g.fillRect(0, 0, 1200, 900);
    g.fillStyle = '#fc3';
    g.fillRect(200, 300, 700, 250);
    return c.toDataURL('image/jpeg', 0.9).split(',')[1]!;
  });
  const jpeg = Buffer.from(plain, 'base64');
  const camera = Buffer.from(`${CAMERA}\0`);
  const first = 8;
  const gps = first + 2 + 2 * 12 + 4;
  const data = gps + 2 + 4 * 12 + 4;
  const tiff = Buffer.concat([
    Buffer.from('MM\0*'),
    long(first),
    directory([
      [0x010f, 2, camera.length, long(data)],
      [0x8825, 4, 1, long(gps)],
    ]),
    directory([
      [1, 2, 2, Buffer.from('N\0\0\0')],
      [2, 5, 3, long(data + camera.length)],
      [3, 2, 2, Buffer.from('W\0\0\0')],
      [4, 5, 3, long(data + camera.length + 24)],
    ]),
    camera,
    angle(43, 39, 40.43),
    angle(7, 21, 24.41),
  ]);
  const body = Buffer.concat([Buffer.from('Exif\0\0'), tiff]);
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), head, body, jpeg.subarray(2)]);
}
/** What a photo file says besides the picture. */
export const hasMetadata = (bytes: Buffer): boolean =>
  ['Exif', 'EXIF', 'GPS', 'http://ns.adobe.com/xap', CAMERA].some((mark) => bytes.includes(mark));

/** Photos kept in the browser. */
export const storedPhotos = async (page: Page): Promise<Buffer[]> => {
  const all = await page.evaluate(
    () =>
      new Promise<string[]>((resolve, reject) => {
        const asked = indexedDB.open('marea');
        asked.onerror = () => reject(new Error('database'));
        asked.onsuccess = () => {
          const db = asked.result;
          const got = db.transaction('photos').objectStore('photos').getAll();
          got.onerror = () => reject(new Error('photos'));
          got.onsuccess = () => {
            db.close();
            resolve(
              (got.result as { bytes: ArrayBuffer | Uint8Array<ArrayBuffer> }[]).map(({ bytes }) => {
                let text = '';
                for (const b of new Uint8Array(bytes)) text += String.fromCharCode(b);
                return btoa(text);
              }),
            );
          };
        };
      }),
  );
  return all.map((b) => Buffer.from(b, 'base64'));
};
