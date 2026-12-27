import { type Result, MAX_PHOTO_BYTES, PHOTO_TYPES, appError, err, ok } from '@marea/shared';
import { stripMetadata } from './photoBytes.ts';

/** Longest side of the stored copy. */
export const PHOTO_SIDE = 1600;
/** A phone photo is under 25 MB. Bigger files are refused before they are read. */
const MAX_SOURCE_BYTES = 60_000_000;

/** Size that fits in the square without enlarging. */
export function fitWithin(w: number, h: number, side: number): { readonly w: number; readonly h: number } {
  const k = Math.min(1, side / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

const encode = (canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> =>
  new Promise((resolve) => canvas.toBlob(resolve, type, quality));

/**
 * Redraws the photo at 1600 px. Drawing keeps only the pixels, so the position, date and camera written by the
 * phone are gone. `badRequest` = the browser cannot read this image.
 */
export async function preparePhoto(file: Blob): Promise<Result<Blob>> {
  if (file.size === 0 || file.size > MAX_SOURCE_BYTES) return err(appError('badRequest'));
  let picture: ImageBitmap;
  try {
    picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return err(appError('badRequest'));
  }
  try {
    for (const side of [PHOTO_SIDE, 1200, 800]) {
      const { w, h } = fitWithin(picture.width, picture.height, side);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return err(appError('internal'));
      // JPEG has no transparency: without this, clear parts turn black.
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, w, h);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(picture, 0, 0, w, h);
      // Browsers that cannot write WebP answer with a PNG, which is far too big for a photo.
      let blob = await encode(canvas, 'image/webp', 0.8);
      if (blob?.type !== 'image/webp') blob = await encode(canvas, 'image/jpeg', 0.82);
      if (!blob || !(PHOTO_TYPES as readonly string[]).includes(blob.type)) return err(appError('internal'));
      if (blob.size > MAX_PHOTO_BYTES) continue;
      const clean = stripMetadata(new Uint8Array(await blob.arrayBuffer()), blob.type);
      return clean ? ok(new Blob([clean], { type: blob.type })) : err(appError('internal'));
    }
    return err(appError('badRequest'));
  } finally {
    picture.close();
  }
}
