import {
  type CivilDate,
  type Result,
  type Schema,
  type TideTurn,
  type UtcMs,
  DAY,
  HOUR,
  MINUTE,
  appError,
  civilToUtc,
  err,
  ok,
  parseCivilDate,
  parseWith,
  z,
} from '@marea/shared';

/** Mean time between a high and the next low. */
export const HALF_TIDE_MS = 6 * HOUR + 12 * MINUTE + 30_000;
/** Real tides in Galicia are 5 h to 7 h 30 min apart. Outside this the table is broken or was read wrongly. */
const MIN_GAP = 4 * HOUR;
const MAX_GAP = 9 * HOUR;

const zDay = z.object({
  /** Local date, always at 00:00:00. */
  data: z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}T/)),
  idPorto: z.int(),
  listaMareas: z.array(
    z.object({
      altura: z.number().check(z.minimum(-2), z.maximum(12)),
      hora: z.string().check(z.regex(/^\d{1,2}:\d{2}$/)),
      /** 0 low, 1 high. */
      idTipoMarea: z.union([z.literal(0), z.literal(1)]),
    }),
  ),
});
const zTable = z.object({ mareas: z.array(zDay) });
type Table = z.infer<typeof zTable>;

const civilDays = (first: CivilDate, last: CivilDate): string[] => {
  const out: string[] = [];
  const end = Date.parse(`${last}T00:00Z`);
  for (let t = Date.parse(`${first}T00:00Z`); t <= end; t += DAY) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
};

/**
 * Turning points of one port from a `jsonMareas.action` answer. `hora` is Spanish civil time, so an hour of the
 * autumn change exists twice: the reading that fits the neighbouring tides wins. Anything that does not look
 * like a complete table for the days asked for is `upstreamInvalid`: never a shorter table in silence.
 */
export function parseTideTable(
  json: unknown,
  want: { readonly portId: number; readonly first: CivilDate; readonly last: CivilDate },
): Result<TideTurn[]> {
  const invalid = err(appError('upstreamInvalid'));
  const table = parseWith(zTable as Schema<Table>, json);
  if (!table.ok) return invalid;

  const byDay = new Map<string, Table['mareas'][number]['listaMareas']>();
  for (const d of table.value.mareas) {
    if (d.idPorto !== want.portId) return invalid;
    byDay.set(d.data.slice(0, 10), d.listaMareas);
  }
  const rows: { times: UtcMs[]; kind: TideTurn['kind']; height: number }[] = [];
  for (const day of civilDays(want.first, want.last)) {
    const list = byDay.get(day);
    // Three tides in a day are normal: the fourth falls after midnight.
    if (!list || list.length < 2 || list.length > 5) return invalid;
    for (const r of list) {
      const [hour, minute] = r.hora.split(':').map(Number) as [number, number];
      if (hour > 23 || minute > 59) return invalid;
      const times = civilToUtc({ ...parseCivilDate(day), hour, minute });
      if (times.length === 0) return invalid; // an hour the spring change skips
      rows.push({ times, kind: r.idTipoMarea === 1 ? 'high' : 'low', height: r.altura });
    }
  }
  const turns = rows.map((r, i): TideTurn => {
    const before = rows[i - 1]?.times[0];
    const after = rows[i + 1]?.times.at(-1);
    const misfit = (t: UtcMs) =>
      (before === undefined ? 0 : Math.abs(t - before - HALF_TIDE_MS)) +
      (after === undefined ? 0 : Math.abs(after - t - HALF_TIDE_MS));
    const t = r.times.reduce((best, x) => (misfit(x) < misfit(best) ? x : best));
    return { t, kind: r.kind, height: r.height };
  });
  return isTideLike(turns) ? ok(turns) : invalid;
}

/** Highs and lows alternate, at a believable distance, and every high is above the lows beside it. */
export function isTideLike(turns: readonly TideTurn[]): boolean {
  return turns.every((x, i) => {
    const p = turns[i - 1];
    if (!p) return true;
    const gap = x.t - p.t;
    const rise = x.kind === 'high' ? x.height - p.height : p.height - x.height;
    return x.kind !== p.kind && gap >= MIN_GAP && gap <= MAX_GAP && rise >= 0;
  });
}
