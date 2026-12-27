import {
  type OfficialWarning,
  type Schema,
  type UtcMs,
  HOUR,
  WARNING_LEVELS,
  parseInstant,
  parseWith,
  z,
} from '@marea/shared';
import { ServiceError } from './errors.ts';
import { type Upstream } from './http.ts';
import { untar } from './tar.ts';

export const AEMET_PAGE = 'https://www.aemet.es/es/eltiempo/prediccion/avisos?k=gal';
type Level = OfficialWarning['level'];
type Type = OfficialWarning['type'];
type Ring = [number, number][];

const invalid = (source: string, why: string) => new ServiceError('upstreamInvalid', `${source}: ${why}`);
const isLevel = (s: string): s is Level => (WARNING_LEVELS as readonly string[]).includes(s);
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// ---- AEMET: RSS that names a tar.gz of CAP files -----------------------------------------------------------

/** The feed is rewritten several times a day. An old one is a broken service, not a quiet week. */
const FEED_MAX_AGE = 48 * HOUR;

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescape = (s: string) =>
  s.replace(/&(?:#(\d{1,6})|#x([0-9a-f]{1,5})|(amp|lt|gt|quot|apos));/gi, (_, dec: string, hex: string, name: string) =>
    name ? ENTITIES[name.toLowerCase()]! : String.fromCodePoint(Math.min(0x10ffff, dec ? Number(dec) : parseInt(hex, 16))),
  ); // prettier-ignore
/** Contents of each element. Reads the text once, also when nothing is ever closed. */
function blocks(xml: string, tag: string): string[] {
  const out: string[] = [];
  const open = `<${tag}`;
  for (let at = xml.indexOf(open); at >= 0; at = xml.indexOf(open, at)) {
    at += open.length;
    // "<areaDesc>" is not an "<area>".
    if (!/[\s>]/.test(xml[at] ?? '')) continue;
    const from = xml.indexOf('>', at) + 1;
    const end = from === 0 ? -1 : xml.indexOf(`</${tag}>`, from);
    if (end < 0) break;
    out.push(xml.slice(from, end));
    at = end;
  }
  return out;
}
const first = (xml: string, tag: string): string | null => {
  const b = blocks(xml, tag)[0];
  return b === undefined ? null : unescape(b.trim());
};
/** `<parameter><valueName>name</valueName><value>…` and the same shape for codes. */
const named = (xml: string, tag: string, name: string): string | null => {
  const b = blocks(xml, tag).find((x) => first(x, 'valueName') === name);
  return b === undefined ? null : first(b, 'value');
};

/** `none` only when the feed says it in words. Anything unclear throws. */
export function readAemetFeed(text: string, now: UtcMs): { kind: 'none' } | { kind: 'file'; name: string } {
  if (!text.trimStart().startsWith('<?xml') || !text.includes('<rss')) throw invalid('AEMET', 'not a feed');
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw invalid('AEMET', 'feed with a document type');
  const items = blocks(text, 'item');
  const published = Date.parse(first(items[0] ?? '', 'pubDate') ?? '');
  if (!Number.isFinite(published) || now - published > FEED_MAX_AGE) throw invalid('AEMET', 'feed is old');
  const whole = items.find((i) => /Estado completo de avisos/i.test(first(i, 'title') ?? ''));
  if (!whole) throw invalid('AEMET', 'feed without a full state');
  if (/No hay avisos/i.test(first(whole, 'title') ?? '')) return { kind: 'none' };
  // Only the name is taken from the feed; the address is ours.
  const name = /Z_CAP_C_LEMM_\d{14}_AFAC71\.tar\.gz/.exec(whole)?.[0];
  if (!name) throw invalid('AEMET', 'feed without a file');
  return { kind: 'file', name };
}

const AEMET_LEVELS: Readonly<Record<string, Level | null>> = {
  verde: null,
  amarillo: 'yellow',
  naranja: 'orange',
  rojo: 'red',
};
/** Codes of the Meteoalerta plan. A squall from a sudden wind change (galerna, GA) is a danger of the coast. */
const AEMET_TYPES: Readonly<Record<string, Type>> = {
  CO: 'coastal',
  GA: 'coastal',
  VI: 'wind',
  TO: 'thunderstorm',
  PR: 'rain',
  P1: 'rain',
  P2: 'rain',
  NI: 'fog',
};

interface Area {
  readonly name: string;
  readonly zone: string;
  readonly ring: Ring | null;
}
function readAreas(xml: string): Area[] {
  return blocks(xml, 'area').map((a) => {
    const ring = (first(a, 'polygon') ?? '')
      .split(/\s+/)
      .map((p) => p.split(',').map(Number))
      .filter((p) => p.length === 2 && p.every(Number.isFinite))
      .map(([lat, lon]): [number, number] => [lon!, lat!]);
    return {
      name: cut(first(a, 'areaDesc') ?? '', 200),
      zone: named(a, 'geocode', 'AEMET-Meteoalerta zona') ?? '',
      ring: ring.length >= 4 ? ring : null,
    };
  });
}

/**
 * Warnings for Galicia in a set of CAP files. Green entries are not warnings. Each area becomes its own entry:
 * polygons of neighbouring areas share borders, and joined in one entry those borders would cancel out.
 *
 * AEMET draws wind or storm areas on land only, up to the shore. A person on the rocks or 300 m out would fall
 * outside, so the coastal area with the same number is added to them.
 */
export function readCapFiles(files: readonly string[]): OfficialWarning[] {
  for (const xml of files) {
    if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw invalid('AEMET', 'CAP file with a document type');
    if (!/<alert[\s>]/.test(xml)) throw invalid('AEMET', 'file without an alert');
  }
  const coast = new Map<string, Area>();
  for (const a of files.flatMap(readAreas)) if (/^\d{6}C$/.test(a.zone) && a.ring) coast.set(a.zone, a);

  const out = new Map<string, OfficialWarning>();
  for (const xml of files) {
    const identifier = first(xml, 'identifier');
    if (!identifier) throw invalid('AEMET', 'alert without identifier');
    if (first(xml, 'status') !== 'Actual' || first(xml, 'msgType') === 'Cancel') continue;
    blocks(xml, 'info').forEach((info, i) => {
      if (first(info, 'language') !== 'es-ES') return;
      const level = AEMET_LEVELS[(named(info, 'parameter', 'AEMET-Meteoalerta nivel') ?? '').toLowerCase()];
      if (level === undefined) throw invalid('AEMET', 'warning without a level');
      if (level === null) return;
      const code = (named(info, 'eventCode', 'AEMET-Meteoalerta fenomeno') ?? '').slice(0, 2);
      let onset: UtcMs;
      let expires: UtcMs;
      try {
        onset = parseInstant(first(info, 'onset') ?? '');
        expires = parseInstant(first(info, 'expires') ?? '');
      } catch {
        throw invalid('AEMET', 'warning without times');
      }
      const areas = readAreas(info).filter((a) => a.zone.startsWith('71'));
      if (areas.length === 0) throw invalid('AEMET', 'warning without an area of Galicia');
      const add = (a: Area) =>
        out.set(`${identifier}#${i}#${a.zone}`, {
          id: `${identifier}#${i}#${a.zone}`,
          source: 'aemet',
          level,
          type: AEMET_TYPES[code] ?? 'other',
          onset,
          expires,
          headline: cut(
            [first(info, 'headline'), first(info, 'description')].filter(Boolean).join('. '),
            400,
          ),
          areaName: a.name,
          areaCodes: [a.zone],
          polygon: a.ring ? [a.ring] : null,
          url: AEMET_PAGE,
        });
      for (const a of areas) {
        add(a);
        const beside = coast.get(`${a.zone}C`);
        if (beside && !areas.some((x) => x.zone === beside.zone)) add({ ...beside, name: a.name });
      }
    });
  }
  return [...out.values()];
}

export async function fetchAemet(upstream: Upstream, now: UtcMs): Promise<OfficialWarning[]> {
  const base = '/documentos_d/eltiempo/prediccion/avisos';
  const feed = await upstream.request({ source: 'aemet', path: `${base}/rss/CAP_AFAC71_RSS.xml` });
  const state = readAemetFeed(feed.text(), now);
  if (state.kind === 'none') return [];
  const file = await upstream.request({ source: 'aemet', path: `${base}/cap/${state.name}` });
  const files = untar(file.bytes).map((b) => new TextDecoder().decode(b));
  if (files.length === 0) throw invalid('AEMET', 'empty file');
  const warnings = readCapFiles(files);
  // The feed said there are warnings. A list without any was not understood.
  if (warnings.length === 0) throw invalid('AEMET', 'feed announces warnings and the file has none');
  return warnings;
}

// ---- MeteoAlarm: the same warnings through the European service ---------------------------------------------

/** Land areas ES202 to ES217 and coasts ES845 to ES850, read from the live feed on 2026-12-27. */
export function isGalicianArea(code: string): boolean {
  const n = /^ES(\d{3})$/.exec(code)?.[1];
  const v = Number(n);
  return n !== undefined && ((v >= 202 && v <= 217) || (v >= 845 && v <= 850));
}

const zPair = z.object({ valueName: z.string(), value: z.string() });
const zInfo = z.object({
  language: z.optional(z.string()),
  headline: z.optional(z.string()),
  event: z.string(),
  description: z.optional(z.string()),
  onset: z.optional(z.string()),
  effective: z.string(),
  expires: z.string(),
  parameter: z.optional(z.array(zPair)),
  area: z.array(z.object({ areaDesc: z.string(), geocode: z.optional(z.array(zPair)) })),
});
const zMeteoalarm = z.object({
  warnings: z.array(
    z.object({
      alert: z.object({
        identifier: z.string(),
        status: z.string(),
        msgType: z.string(),
        references: z.optional(z.string()),
        info: z.array(zInfo),
      }),
    }),
  ),
});
type Feed = z.infer<typeof zMeteoalarm>;

const METEOALARM_TYPES: Readonly<Record<string, Type>> = {
  '1': 'wind',
  '3': 'thunderstorm',
  '4': 'fog',
  '7': 'coastal',
  '10': 'rain',
};

/**
 * Live warnings for Galicia. The feed mixes them with green and expired ones and repeats each in two languages.
 * `clear` tells whether the feed has any live entry about Galicia, green included: without one, an empty list
 * proves nothing.
 */
export function readMeteoalarm(json: unknown, now: UtcMs): { warnings: OfficialWarning[]; clear: boolean } {
  const feed = parseWith(zMeteoalarm as Schema<Feed>, json);
  if (!feed.ok) throw invalid('MeteoAlarm', feed.issues.slice(0, 3).join('; '));
  const alerts = feed.value.warnings.map((w) => w.alert);
  const replaced = new Set(
    alerts.flatMap((a) => (a.references ?? '').split(/\s+/).map((r) => r.split(',')[1] ?? '')),
  );
  const warnings: OfficialWarning[] = [];
  let clear = false;
  for (const a of alerts) {
    if (a.status !== 'Actual' || a.msgType === 'Cancel' || replaced.has(a.identifier)) continue;
    const info = a.info.find((i) => i.language?.startsWith('es')) ?? a.info[0];
    if (!info) continue;
    const codes = (area: Feed['warnings'][number]['alert']['info'][number]['area'][number]) =>
      (area.geocode ?? []).filter((g) => g.valueName === 'EMMA_ID').map((g) => g.value);
    const areas = info.area.filter((x) => codes(x).some(isGalicianArea));
    if (areas.length === 0) continue;
    let onset: UtcMs;
    let expires: UtcMs;
    try {
      onset = parseInstant(info.onset ?? info.effective);
      expires = parseInstant(info.expires);
    } catch {
      throw invalid('MeteoAlarm', `${a.identifier} has unreadable times`);
    }
    if (expires <= now) continue;
    const parameter = (name: string) =>
      info.parameter?.find((p) => p.valueName === name)?.value.split(';') ?? [];
    const level = parameter('awareness_level')[1]?.trim().toLowerCase();
    if (level === undefined) throw invalid('MeteoAlarm', `${a.identifier} has no level`);
    clear = true;
    if (!isLevel(level)) continue; // green or white
    const type = METEOALARM_TYPES[parameter('awareness_type')[0]?.trim() ?? ''] ?? 'other';
    warnings.push({
      id: a.identifier,
      source: 'meteoalarm',
      level,
      type,
      onset,
      expires,
      headline: cut([info.headline ?? info.event, info.description].filter(Boolean).join('. '), 400),
      areaName: cut(areas.map((x) => x.areaDesc).join(', '), 200),
      areaCodes: areas.flatMap(codes),
      polygon: null,
      url: 'https://www.meteoalarm.org/',
    });
  }
  return { warnings, clear: clear || warnings.length > 0 };
}

export async function fetchMeteoalarm(upstream: Upstream, now: UtcMs): Promise<OfficialWarning[]> {
  const answer = await upstream.request({ source: 'meteoalarm', path: '/api/v1/warnings/feeds-spain' });
  const { warnings, clear } = readMeteoalarm(answer.json(), now);
  if (!clear) throw invalid('MeteoAlarm', 'nothing live about Galicia, not even green: unclear');
  return warnings;
}
