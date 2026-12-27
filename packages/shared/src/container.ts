/**
 * Binary container for forecast, seafloor and coast tiles.
 *
 *   "MREA" | u16 version | u16 zero | u32 header length | UTF-8 JSON header | layer bytes...
 *
 * Integers are little-endian. `header.layers` lists name, type, length and (for tests and tools) row length.
 * Each layer stores the difference from the previous value of the same row, zigzag coded; 16-bit layers put
 * all high bytes before all low bytes. That compresses about 40 % better. The file travels gzipped at
 * application level, so size and integrity do not depend on proxies or Cache Storage.
 */
export type LayerType = 'u8' | 'i8' | 'u16' | 'i16';
export type LayerData = Uint8Array | Int8Array | Uint16Array | Int16Array;
export interface LayerSpec {
  readonly name: string;
  readonly type: LayerType;
  readonly length: number;
  /** Values per row; the difference restarts at each row. */
  readonly stride: number;
}
export interface Container<H> {
  readonly header: H;
  readonly layers: ReadonlyMap<string, LayerData>;
}

const MAGIC = 0x4145524d; // "MREA" read as little-endian u32
export const CONTAINER_VERSION = 1;
const MAX_HEADER = 256 * 1024;
/** Upper limit for one unpacked file. The largest real tile is about 0.5 MB. */
export const MAX_CONTAINER_BYTES = 8 * 1024 * 1024;

const make = {
  u8: (n: number) => new Uint8Array(n),
  i8: (n: number) => new Int8Array(n),
  u16: (n: number) => new Uint16Array(n),
  i16: (n: number) => new Int16Array(n),
};
const wide = (t: LayerType) => t === 'u16' || t === 'i16';
const typeOf = (d: LayerData): LayerType =>
  d instanceof Uint8Array ? 'u8' : d instanceof Int8Array ? 'i8' : d instanceof Uint16Array ? 'u16' : 'i16';

export class ContainerError extends Error {
  override name = 'ContainerError';
}

export function encodeContainer(
  header: Readonly<Record<string, unknown>>,
  layers: readonly { readonly name: string; readonly data: LayerData; readonly stride: number }[],
): Uint8Array<ArrayBuffer> {
  const specs: LayerSpec[] = layers.map((l) => ({
    name: l.name,
    type: typeOf(l.data),
    length: l.data.length,
    stride: l.stride,
  }));
  const head = new TextEncoder().encode(JSON.stringify({ header, layers: specs }));
  const body = specs.reduce((n, s) => n + s.length * (wide(s.type) ? 2 : 1), 0);
  const out = new Uint8Array(12 + head.length + body);
  const view = new DataView(out.buffer);
  view.setUint32(0, MAGIC, true);
  view.setUint16(4, CONTAINER_VERSION, true);
  view.setUint32(8, head.length, true);
  out.set(head, 12);
  let at = 12 + head.length;
  for (const { data, stride } of layers) {
    const n = data.length;
    const is16 = data.BYTES_PER_ELEMENT === 2;
    const shift = is16 ? 16 : 24;
    for (let i = 0, prev = 0; i < n; i++) {
      if (i % stride === 0) prev = 0;
      const v = data[i]!;
      const d = ((v - prev) << shift) >> shift;
      const z = (d << 1) ^ (d >> 31);
      prev = v;
      if (is16) {
        out[at + i] = (z >> 8) & 255;
        out[at + n + i] = z & 255;
      } else out[at + i] = z & 255;
    }
    at += n * data.BYTES_PER_ELEMENT;
  }
  return out;
}

export function decodeContainer(bytes: Uint8Array): Container<unknown> {
  const fail = (why: string): never => {
    throw new ContainerError(why);
  };
  if (bytes.length < 12) fail('too short');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== MAGIC) fail('not a Marea tile');
  if (view.getUint16(4, true) !== CONTAINER_VERSION) fail(`unknown version ${view.getUint16(4, true)}`);
  const headLength = view.getUint32(8, true);
  if (headLength > MAX_HEADER || 12 + headLength > bytes.length) fail('bad header length');
  let head: { header: unknown; layers: LayerSpec[] };
  try {
    head = JSON.parse(new TextDecoder().decode(bytes.subarray(12, 12 + headLength))) as typeof head;
  } catch {
    return fail('header is not JSON');
  }
  if (!Array.isArray(head.layers)) fail('no layer list');
  const layers = new Map<string, LayerData>();
  let at = 12 + headLength;
  for (const { name, type, length, stride } of head.layers) {
    if (!Object.hasOwn(make, type) || !Number.isInteger(length) || length < 0 || !(stride > 0)) {
      fail(`bad layer ${name}`);
    }
    const is16 = wide(type);
    const size = length * (is16 ? 2 : 1);
    if (at + size > bytes.length) fail(`layer ${name} is cut short`);
    const data = make[type](length);
    for (let i = 0, prev = 0; i < length; i++) {
      if (i % stride === 0) prev = 0;
      const z = is16 ? (bytes[at + i]! << 8) | bytes[at + length + i]! : bytes[at + i]!;
      data[i] = prev + ((z >>> 1) ^ -(z & 1));
      prev = data[i]!;
    }
    layers.set(name, data);
    at += size;
  }
  if (at !== bytes.length) fail('extra bytes at the end');
  return { header: head.header, layers };
}

async function pump(
  bytes: Uint8Array<ArrayBuffer>,
  stream: CompressionStream | DecompressionStream,
  limit: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const writer = stream.writable.getWriter();
  // Errors surface on the reading side; this only avoids an unhandled rejection.
  const writing = writer.write(bytes).then(
    () => writer.close(),
    () => undefined,
  );
  writing.catch(() => undefined);
  const reader = stream.readable.getReader() as ReadableStreamDefaultReader<Uint8Array>;
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel();
      throw new ContainerError('file is larger than allowed');
    }
    parts.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
export const gzipBytes = (b: Uint8Array<ArrayBuffer>) => pump(b, new CompressionStream('gzip'), Infinity);
/** Unpacks only when the gzip signature is there: some proxies unpack on the way. */
export const gunzipBytes = (b: Uint8Array<ArrayBuffer>, limit = MAX_CONTAINER_BYTES) =>
  b[0] === 0x1f && b[1] === 0x8b ? pump(b, new DecompressionStream('gzip'), limit) : Promise.resolve(b);
