import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Bounds, HOUR, parseInstant, utcMs } from '@marea/shared';
import { describe, expect, it, vi } from 'vitest';
import { NOW, ROOT, fixture, json, tarGz, upstreamWith } from '../testing.ts';
import { readOpenMeteoPlaces, readPhoton } from './geocoders.ts';
import { groundSources, tiffSize } from './groundSources.ts';
import { type FetchLike } from './http.ts';
import { fetchTideMonth } from './meteogalicia.ts';
import { untar } from './tar.ts';
import { fetchAemet, isGalicianArea, readAemetFeed, readCapFiles, readMeteoalarm } from './warningSources.ts';

const html = () =>
  new Response(fixture('basemap/error-aemet-request-rejected-200.html'), {
    headers: { 'content-type': 'text/html' },
  });
const xml = (text: string) => new Response(text, { headers: { 'content-type': 'application/xml' } });
const feed = fixture('basemap/aemet-galicia-rss.xml');

const LAND = '42.9,-9.3 43.4,-9.3 43.4,-8.2 42.9,-8.2 42.9,-9.3';
const SEA = '42.9,-9.6 43.6,-9.6 43.6,-9.3 42.9,-9.3 42.9,-9.6';
const area = (name: string, zone: string, polygon: string) =>
  `<area><areaDesc>${name}</areaDesc><polygon>${polygon}</polygon><geocode>` +
  `<valueName>AEMET-Meteoalerta zona</valueName><value>${zone}</value></geocode></area>`;
const cap = (o: { level: string; code: string; areas: string; id?: string; extra?: string }) =>
  `<?xml version="1.0"?>${o.extra ?? ''}<alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">` +
  `<identifier>${o.id ?? 'id1'}</identifier><status>Actual</status><msgType>Alert</msgType>` +
  ['es-ES', 'en-GB']
    .map(
      (language) =>
        `<info><language>${language}</language><eventCode><valueName>AEMET-Meteoalerta fenomeno</valueName>` +
        `<value>${o.code};x</value></eventCode><onset>2026-12-27T12:00:00+01:00</onset>` +
        `<expires>2026-12-27T23:59:59+01:00</expires><headline>Aviso &amp; m&#225;s</headline><parameter>` +
        `<valueName>AEMET-Meteoalerta nivel</valueName><value>${o.level}</value></parameter>${o.areas}</info>`,
    )
    .join('') +
  '</alert>';
const announcing = feed.replace(
  /<item>[\s\S]*<\/item>/,
  `<item><title>Estado completo de avisos</title><link>https://evil.example/Z_CAP_C_LEMM_20261227100000_AFAC71.tar.gz</link>` +
    `<pubDate>Sun, 27 Dec 2026 09:00:00 +0000</pubDate></item>`,
);

describe('AEMET', () => {
  it('says "none" only when the feed says so in words', () => {
    expect(readAemetFeed(feed, NOW)).toEqual({ kind: 'none' });
    // Without the words, the file has to say it, and one that is all green does not (below).
    expect(readAemetFeed(feed.replaceAll('No hay avisos', ''), NOW).kind).toBe('file');
    expect(() => readAemetFeed(feed.replaceAll('tar.gz', 'zip').replaceAll('No hay', ''), NOW)).toThrow();
    expect(() => readAemetFeed(feed, utcMs(NOW + 60 * HOUR))).toThrow('old');
    expect(() => readAemetFeed(feed.replace('<rss', '<!DOCTYPE x><rss'), NOW)).toThrow();
    expect(() => readAemetFeed(fixture('basemap/error-aemet-request-rejected-200.html'), NOW)).toThrow();
  });
  it('reads the file it announces, from our address and not from the one in the feed', async () => {
    const files = { 'a.xml': cap({ level: 'naranja', code: 'CO', areas: area('Costa', '711501C', SEA) }) };
    const fetch = vi.fn<FetchLike>((url) =>
      Promise.resolve(url.endsWith('.xml') ? xml(announcing) : new Response(tarGz(files))),
    );
    const { upstream } = await upstreamWith(fetch);
    const list = await fetchAemet(upstream, NOW);
    expect(new URL(fetch.mock.calls[1]![0]).host).toBe('www.aemet.es');
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      level: 'orange',
      type: 'coastal',
      headline: 'Aviso & más',
      areaCodes: ['711501C'],
      onset: parseInstant('2026-12-27T11:00Z'),
    });
    // Rings are [lon, lat].
    expect(list[0]!.polygon![0]![0]).toEqual([-9.6, 42.9]);
  });
  it('a feed with warnings and a file with none is not understood', async () => {
    const files = { 'a.xml': cap({ level: 'verde', code: 'CO', areas: area('Costa', '711501C', SEA) }) };
    const { upstream } = await upstreamWith((url) =>
      Promise.resolve(url.endsWith('.xml') ? xml(announcing) : new Response(tarGz(files))),
    );
    await expect(fetchAemet(upstream, NOW)).rejects.toMatchObject({ code: 'upstreamInvalid' });
  });
  it('a wind warning on land also covers the coast beside it', () => {
    const list = readCapFiles([
      cap({ level: 'amarillo', code: 'VI', areas: area('Noroeste', '711501', LAND) }),
      cap({ id: 'id2', level: 'verde', code: 'CO', areas: area('Costa', '711501C', SEA) }),
    ]);
    expect(list.map((w) => [w.type, w.areaCodes[0]])).toEqual([
      ['wind', '711501'],
      ['wind', '711501C'],
    ]);
  });
  it('refuses entities, unknown levels and files that are not alerts', () => {
    const areas = area('Costa', '711501C', SEA);
    expect(() => readCapFiles([cap({ level: 'rojo', code: 'CO', areas, extra: '<!DOCTYPE a>' })])).toThrow();
    expect(() => readCapFiles([cap({ level: 'morado', code: 'CO', areas })])).toThrow('level');
    expect(() => readCapFiles(['<html></html>'])).toThrow();
  });
  it('the tar reader refuses anything cut, foreign or huge', () => {
    expect(untar(tarGz({ '../../etc/passwd': 'text' }))).toHaveLength(1);
    expect(() => untar(new TextEncoder().encode('<html>'))).toThrow();
    expect(() => untar(tarGz({ big: 'x'.repeat(6 * 1024 * 1024) }))).toThrow();
    expect(() =>
      untar(tarGz(Object.fromEntries(Array.from({ length: 201 }, (_, i) => [`f${i}`, 'x'])))),
    ).toThrow('many');
  });
});

describe('MeteoAlarm', () => {
  type Feed = { warnings: { alert: { info: Record<string, unknown>[] } }[] };
  const read = () => JSON.parse(fixture('basemap/meteoalarm-spain-a-marina-subset.json')) as Feed;
  it('drops what has expired, and then nothing is clear', () => {
    expect(readMeteoalarm(read(), utcMs(NOW + 30 * 24 * HOUR))).toEqual({ warnings: [], clear: false });
  });
  it('gives each warning once, in Spanish', () => {
    const json = read();
    for (const w of json.warnings) for (const i of w.alert.info) i['expires'] = '2026-12-28T00:00:00+01:00';
    const { warnings } = readMeteoalarm(json, NOW);
    expect(new Set(warnings.map((w) => w.id)).size).toBe(warnings.length);
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings.every((w) => /aviso/i.test(w.headline))).toBe(true);
  });
  it('rejects another shape and knows the areas of Galicia', () => {
    expect(() => readMeteoalarm({ detail: 'Not found' }, NOW)).toThrow();
    expect(['ES202', 'ES217', 'ES845', 'ES850'].every(isGalicianArea)).toBe(true);
    expect(['ES201', 'ES218', 'ES844', 'ES851', 'PT010', 'ES2020'].some(isGalicianArea)).toBe(false);
  });
});

describe('MeteoGalicia', () => {
  it('a "bad date" page and a table without the days are failures', async () => {
    const page = await upstreamWith(() =>
      Promise.resolve(
        new Response(fixture('meteogalicia/mareas-error-bad-date.html'), {
          headers: { 'content-type': 'text/html' },
        }),
      ),
    );
    await expect(fetchTideMonth(page.upstream, 1, '2026-12')).rejects.toMatchObject({
      code: 'upstreamInvalid',
    });
    const empty = await upstreamWith(() => Promise.resolve(json({ mareas: [] })));
    await expect(fetchTideMonth(empty.upstream, 1, '2026-12')).rejects.toMatchObject({
      code: 'upstreamInvalid',
    });
  });
});

describe('search', () => {
  it('reads both providers and rejects their errors', () => {
    const photon = readPhoton(JSON.parse(fixture('basemap/geocode-photon-burela.json')));
    expect(photon[0]).toMatchObject({ name: 'Burela', source: 'photon' });
    const openMeteo = readOpenMeteoPlaces(JSON.parse(fixture('basemap/geocode-open-meteo-burela.json')));
    expect(openMeteo[0]?.source).toBe('openMeteo');
    expect(() => readPhoton(JSON.parse(fixture('basemap/error-photon-missing-q-400.json')))).toThrow();
  });
});

describe('ground on demand', () => {
  const box: Bounds = { south: 48.25, north: 48.5, west: -4.75, east: -4.5 };
  const tif = readFileSync(join(ROOT, 'fixtures/emodnet/wcs_dtm2024_amarina_deflate.tif'));
  it('knows a TIFF by its first bytes, and its size', () => {
    expect(tiffSize(tif)!.width).toBeGreaterThan(100);
    expect(tiffSize(Buffer.from(fixture('emodnet/error_seabedhabitats_503.html')))).toBeNull();
  });
  it('rejects a page and a grid of another size', async () => {
    for (const body of [fixture('emodnet/error_seabedhabitats_503.html'), new Uint8Array(tif)]) {
      const { upstream } = await upstreamWith(() => Promise.resolve(new Response(body)));
      await expect(groundSources(upstream).depth(box, 0)).rejects.toMatchObject({ code: 'upstreamInvalid' });
    }
  });
  it('asks once more, wider, when the seabed comes empty', async () => {
    const fetch = vi.fn<FetchLike>(() => Promise.resolve(json({ type: 'FeatureCollection', features: [] })));
    const { upstream } = await upstreamWith(fetch);
    expect(await groundSources(upstream).seabed(box)).toMatchObject({ features: [] });
    const boxes = fetch.mock.calls.map((c) => new URL(c[0]).searchParams.get('bbox'));
    expect(boxes).toEqual([
      '48.25,-4.75,48.5,-4.5,urn:ogc:def:crs:EPSG::4326',
      '48,-5,48.75,-4.25,urn:ogc:def:crs:EPSG::4326',
    ]);
  });
  it('does not take part of a coast for a coast', async () => {
    const { upstream } = await upstreamWith(() =>
      Promise.resolve(json({ elements: [], remark: 'runtime error: Query timed out' })),
    );
    await expect(groundSources(upstream).coastline(box)).rejects.toMatchObject({ code: 'upstreamInvalid' });
  });
  it('rejects a page in place of the seabed', async () => {
    const { upstream } = await upstreamWith(() => Promise.resolve(html()));
    await expect(groundSources(upstream).seabed(box)).rejects.toThrow();
  });
});
