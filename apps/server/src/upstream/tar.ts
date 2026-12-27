import { gunzipSync } from 'node:zlib';
import { ServiceError } from './errors.ts';

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_FILES = 200;
const invalid = (why: string) => new ServiceError('upstreamInvalid', `tar.gz: ${why}`);

/** Contents of the plain files in a tar.gz, in order. Names are never used, so they cannot point anywhere. */
export function untar(packed: Uint8Array): Uint8Array[] {
  let data: Buffer;
  try {
    data = gunzipSync(packed, { maxOutputLength: MAX_BYTES });
  } catch (e) {
    throw invalid(String(e));
  }
  const files: Uint8Array[] = [];
  let at = 0;
  while (at + 512 <= data.length) {
    const head = data.subarray(at, at + 512);
    if (head.every((b) => b === 0)) return files;
    if (head.toString('latin1', 257, 262) !== 'ustar') throw invalid('not a tar file');
    const size = Number.parseInt(head.toString('latin1', 124, 136).replaceAll('\0', ' ').trim(), 8);
    if (!Number.isInteger(size) || size < 0 || at + 512 + size > data.length) throw invalid('bad file size');
    const type = head[156];
    if (type === 0 || type === 48) {
      files.push(data.subarray(at + 512, at + 512 + size));
      if (files.length > MAX_FILES) throw invalid('too many files');
    }
    at += 512 + Math.ceil(size / 512) * 512;
  }
  throw invalid('cut short');
}
