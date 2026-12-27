import { type CatchExport, MAX_IMPORT_BYTES } from '@marea/shared';
import { describe, expect, it } from 'vitest';
import { NOW, SECRET, conditions, entry, jpegWith, latin } from './testing.ts';
import { stripMetadata } from './photoBytes.ts';
import { checkImport, exportFiles, fromBase64, readImportFile, toBase64 } from './transfer.ts';

const id = '3b241101-e2bb-4255-8caf-4136c566a962';
const clean = toBase64(stripMetadata(jpegWith(''), 'image/jpeg')!);
const only = entry({ photoIds: [id] });
const file = (patch: Partial<CatchExport> = {}): CatchExport => ({
  format: 'marea-catch-log',
  version: 1,
  exportedAt: NOW,
  entries: [only],
  photos: [{ id, type: 'image/jpeg', base64: clean }],
  ...patch,
});
const refused = { ok: false, error: { code: 'importInvalid' } };

describe('a file from outside', () => {
  it('passes when it is one of ours', () => {
    expect(checkImport(file())).toEqual({ ok: true, value: file() });
  });
  it('loses the position hidden in a photo', () => {
    const r = checkImport(file({ photos: [{ id, type: 'image/jpeg', base64: toBase64(jpegWith(SECRET)) }] }));
    expect(r.ok && latin(fromBase64(r.value.photos[0]!.base64))).not.toContain('GPS');
    expect(r.ok).toBe(true);
  });
  it.each<[string, unknown]>([
    ['nothing', null],
    ['a list', []],
    ['another format', { ...file(), format: 'other' }],
    ['a later version', { ...file(), version: 2 }],
    ['a date that cannot be printed', file({ entries: [entry({ caughtAt: 9e15 as never })], photos: [] })],
    ['a date of year 1', file({ entries: [entry({ caughtAt: -6.2e13 as never })], photos: [] })],
    [
      'conditions on a date that cannot be printed',
      file({ entries: [entry({ conditions: conditions({ t: 9e15 as never }) })], photos: [] }),
    ],
    [
      'a page posing as a photo',
      file({ photos: [{ id, type: 'image/jpeg', base64: btoa('<script>alert(1)</script>') }] }),
    ],
    ['an SVG', { ...file(), photos: [{ id, type: 'image/svg+xml', base64: btoa('<svg/>') }] }],
    ['a photo of nobody', file({ entries: [entry()] })],
    ['a missing photo', file({ photos: [] })],
    ['one photo in two catches', file({ entries: [entry({ photoIds: [id] }), entry({ photoIds: [id] })] })],
    ['the same photo twice', file({ photos: [...file().photos, ...file().photos] })],
    ['a note too long', file({ entries: [entry({ notes: 'x'.repeat(2001) })], photos: [] })],
    ['a photo too large', file({ photos: [{ id, type: 'image/jpeg', base64: 'A'.repeat(2_100_000) }] })],
    [
      'an address in place of a photo',
      { ...file(), photos: [{ id, type: 'image/jpeg', base64: 'https://example.com/x.jpg' }] },
    ],
    ['an id that is a path', { ...file(), entries: [{ ...entry(), id: '../../settings' }], photos: [] }],
  ])('is refused whole: %s', (_what, input) => {
    expect(checkImport(input)).toMatchObject(refused);
  });
  it('cannot reach the prototypes or bring fields we do not know', () => {
    const text = JSON.stringify(file({ entries: [entry()], photos: [] }))
      .replace('"notes":""', '"notes":"<img src=x onerror=alert(1)>","__proto__":{"admin":true},"evil":1')
      .replace('"factors":{', '"factors":{"__proto__":1,"constructor":1,"evil":0.5,');
    const r = checkImport(JSON.parse(text));
    if (!r.ok) throw new Error();
    const e = r.value.entries[0]!;
    expect(({} as { admin?: boolean }).admin).toBeUndefined();
    expect(Object.keys(e)).not.toContain('evil');
    expect(e.conditions!.factors).toEqual({ temperature: 0.9, seabed: null });
    // Kept as the text it is: React writes it as text.
    expect(e.notes).toBe('<img src=x onerror=alert(1)>');
  });
  it('is not even read when it is larger than the limit, or is not JSON', async () => {
    const huge = {
      size: MAX_IMPORT_BYTES + 1,
      text: () => Promise.reject(new Error('was read')),
    } as unknown as Blob;
    expect(await readImportFile(huge)).toMatchObject(refused);
    expect(await readImportFile(new Blob(['{"format":']))).toMatchObject(refused);
  });
});

describe('writing the file', () => {
  const parse = async (b: Blob): Promise<CatchExport> => JSON.parse(await b.text()) as CatchExport;
  it('makes one file that reads back the same', async () => {
    const files = exportFiles(file());
    expect(files).toHaveLength(1);
    expect(await parse(files[0]!)).toEqual(file());
    expect(await readImportFile(files[0]!)).toEqual({ ok: true, value: file() });
    expect(await parse(exportFiles(file({ entries: [], photos: [] }))[0]!)).toMatchObject({ entries: [] });
  });
  it('splits a log that would be too large to import again, each part complete', async () => {
    const entries = Array.from({ length: 10 }, (_, i) =>
      entry({ photoIds: [`3b241101-e2bb-4255-8caf-4136c566a96${i}`] }),
    );
    const photos = entries.map((e) => ({
      id: e.photoIds[0]!,
      type: 'image/jpeg' as const,
      base64: 'A'.repeat(4000),
    }));
    const files = exportFiles(file({ entries, photos }), 12_000);
    expect(files.length).toBeGreaterThan(3);
    for (const f of files) expect(f.size).toBeLessThanOrEqual(12_000);
    const parts = await Promise.all(files.map(parse));
    expect(parts.flatMap((p) => p.entries)).toEqual(entries);
    for (const p of parts) expect(p.photos.map((x) => x.id)).toEqual(p.entries.flatMap((e) => e.photoIds));
  });
});
