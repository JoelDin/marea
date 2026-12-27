/** Shared by the tests of the log and of the storage. Never imported by the app. */
import { type CatchEntry, type ConditionsSnapshot, type UtcMs, parseInstant, utcMs } from '@marea/shared';

export const NOW = parseInstant('2026-12-27T10:20Z');

export const conditions = (patch: Partial<ConditionsSnapshot> = {}): ConditionsSnapshot => ({
  t: parseInstant('2026-12-27T10:00Z'),
  forecastFetchedAt: parseInstant('2026-12-27T08:00Z'),
  scoringVersion: 1,
  score: 71,
  confidence: 56,
  factors: { temperature: 0.9, seabed: null },
  seaTemperatureC: 14.2,
  currentMs: 0.2,
  currentTowards: 80,
  waveHeightM: 1.4,
  wavePeriodS: 9,
  waveFrom: 315,
  windMs: 4,
  windFrom: 200,
  pressureHpa: 1021,
  cloudCover: 40,
  depthLatM: 8,
  tideHeightM: 2.7,
  tidePhase: 'rising',
  coefficient: 95,
  lightPhase: 'day',
  moonPhase: 0.6,
  origin: 'live',
  ...patch,
});
export const entry = (patch: Partial<CatchEntry> = {}): CatchEntry => ({
  id: crypto.randomUUID(),
  outcome: 'catch',
  caughtAt: NOW,
  createdAt: NOW,
  updatedAt: NOW,
  species: 'lubina',
  otherSpecies: null,
  lengthCm: 48,
  weightKg: null,
  released: false,
  mode: 'shore',
  method: null,
  point: { lat: 43.73123, lon: -7.48456 },
  placeName: 'Cabo de San Cibrao',
  notes: '',
  photoIds: [],
  conditions: conditions(),
  ...patch,
});
export const blank = (patch: Partial<CatchEntry> = {}): CatchEntry =>
  entry({ outcome: 'blank', species: null, lengthCm: null, ...patch });
export const later = (t: UtcMs, ms: number): UtcMs => utcMs(t + ms);

const bytes = (...parts: (string | readonly number[])[]): Uint8Array<ArrayBuffer> =>
  new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : [...p])));

/** What a phone hides in a photo. Tests look for this text in whatever is stored or sent. */
export const SECRET = 'GPS 43.73123 -7.48456';
const segment = (marker: number, body: string): number[] => [
  0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255, ...[...body].map((c) => c.charCodeAt(0)),
]; // prettier-ignore
/** The parts of a JPEG that a reader checks. It has no real picture inside. */
export const jpegWith = (secret: string): Uint8Array<ArrayBuffer> =>
  bytes(
    [0xff, 0xd8],
    segment(0xe0, 'JFIF\0\x01\x01\0\0\x01\0\x01\0\0'),
    segment(0xe1, `Exif\0\0${secret}`),
    segment(0xfe, secret),
    segment(0xdb, '\0'.repeat(65)),
    segment(0xc0, '\x08\0\x01\0\x01\x01\x01\x11\0'),
    segment(0xda, '\x01\x01\0\0\x3f\0'),
    [0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56, 0xff, 0xd9],
    // Phones append previews, with a position of their own, after the end.
    `trailer ${secret}`,
  );
export const latin = (b: Uint8Array): string => String.fromCharCode(...b);
export { bytes as bytesOf };
