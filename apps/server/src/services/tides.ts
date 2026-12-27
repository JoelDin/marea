import { tidePorts } from '@marea/config';
import {
  type LatLon,
  type ModelNode,
  type Schema,
  type TidePort,
  type TideSeries,
  type TideTurn,
  type UtcMs,
  AGE_LIMITS,
  DAY,
  GALICIA_BOUNDS,
  HOUR,
  MAX_BORROW_KM,
  MINUTE,
  distanceKm,
  inBounds,
  modelSeaLevel,
  nodeAt,
  nodeCentre,
  parseOrThrow,
  toCivilDate,
  utcMs,
  z,
  zLat,
  zLon,
  zUtcMs,
} from '@marea/shared';
import {
  chooseShift,
  estimateShift,
  isTideLike,
  modelMean,
  nearestTidePort,
  turnsFromModel,
} from '@marea/tides';
import { type Cached, type Priority, type RevalidatingCache } from '../cache/revalidate.ts';
import { bytesJson, jsonBytes } from '../cache/store.ts';
import { chargeOnce } from '../http/rateLimit.ts';
import { ServiceError } from '../upstream/errors.ts';
import { type Upstream } from '../upstream/http.ts';
import { type Month, fetchTideMonth, monthOf, nextMonth } from '../upstream/meteogalicia.ts';
import { type OpenMeteo } from '../upstream/openMeteo.ts';

/** Kept beyond both ends when the table has them, so that the coefficient is known from the first hour. */
const EXTRA_TURNS = 4;
/** Ports whose tables measure how late the model is. */
const CALIBRATION_PORTS = [1, 3] as const;

const zTurns = z.array(z.object({ t: zUtcMs, kind: z.enum(['high', 'low']), height: z.number() }));
const zLevels = z.object({
  /** null = no sea level near this node. */
  cell: z.nullable(z.object({ lat: zLat, lon: zLon })),
  start: zUtcMs,
  levels: z.array(z.nullable(z.number())),
});
type Levels = z.infer<typeof zLevels>;
const zShift = z.object({ measured: z.array(z.nullable(z.number())) });
type Shift = z.infer<typeof zShift>;

const levelList = ({ start, levels }: Levels) =>
  levels.map((v, i) => ({ t: utcMs(start + i * HOUR), level: v === null ? null : modelSeaLevel(v) }));

/** The turns from just before `from` to just after `to`, and the part of the period they really cover. */
export function cutTurns(
  turns: readonly TideTurn[],
  from: UtcMs,
  to: UtcMs,
): { readonly turns: TideTurn[]; readonly from: UtcMs; readonly to: UtcMs } | null {
  const start = Math.max(from, turns[0]?.t ?? Infinity);
  const end = Math.min(to, turns.at(-1)?.t ?? -Infinity);
  if (start >= end) return null;
  const first = turns.findLastIndex((x) => x.t <= start);
  const last = turns.findIndex((x) => x.t >= end);
  return {
    turns: turns.slice(Math.max(0, first - EXTRA_TURNS), last + 1 + EXTRA_TURNS),
    from: utcMs(start),
    to: utcMs(end),
  };
}

export interface TideAnswer {
  readonly series: TideSeries;
  readonly outcome: Cached['outcome'];
}
export interface TideOptions {
  readonly cache: RevalidatingCache;
  readonly upstream: Upstream;
  readonly openMeteo: OpenMeteo;
  readonly now: () => UtcMs;
  readonly origin: 'live' | 'sample';
  /** Mean sea level above LAT where ground tiles state it. */
  readonly mslAboveLat: (point: LatLon) => Promise<number | null>;
  readonly log: (message: string) => void;
}

export class TideService {
  readonly #o: TideOptions;
  constructor(options: TideOptions) {
    this.#o = options;
  }

  /**
   * Table of a port for `days` from 00:00 UTC of a day. If the table cannot be had, the same place from the
   * ocean model, whose `source` says so. A period only partly published comes back shorter, with its real `to`.
   */
  async port(port: TidePort, from: UtcMs, days: number, beforeLoad?: () => void): Promise<TideAnswer> {
    const to = utcMs(from + days * DAY);
    try {
      return await this.#table(port, from, to, beforeLoad);
    } catch (e) {
      const near = this.#o.now();
      if (from > near + 9 * DAY || to < near - 31 * DAY) throw e;
      try {
        const model = await this.#model(nodeAt(port), port, port.mslAboveLat, beforeLoad);
        const part = cutTurns(model.series.turns, from, to);
        if (!part) throw e;
        this.#o.log(`tides: port ${port.id} from the ocean model`);
        return { ...model, series: { ...model.series, ...part } };
      } catch {
        throw e;
      }
    }
  }

  /** Series of one ocean node, always approximate. */
  async model(node: ModelNode, beforeLoad?: () => void): Promise<TideAnswer> {
    const centre = nodeCentre(node);
    // The app shows a port's table there. Serving the model too would let anybody spend Galicia's budget on it.
    if (nearestTidePort(centre)) throw new ServiceError('notFound', 'this node has a tide port');
    const mslAboveLat = await this.#o.mslAboveLat(centre);
    return this.#model(node, centre, mslAboveLat, beforeLoad);
  }

  async #table(port: TidePort, from: UtcMs, to: UtcMs, beforeLoad?: () => void): Promise<TideAnswer> {
    let month = monthOf(toCivilDate(utcMs(from - 2 * DAY)));
    const last = monthOf(toCivilDate(utcMs(to + 2 * DAY)));
    const main = monthOf(toCivilDate(from));
    const months: Month[] = [month];
    while (month !== last) months.push((month = nextMonth(month)));

    const once = chargeOnce(beforeLoad);
    const pages = await Promise.allSettled(months.map((m) => this.#month(port.id, m, once)));
    const wanted = pages[months.indexOf(main)]!;
    if (wanted.status === 'rejected') throw wanted.reason;

    // Neighbouring months add to the wanted one while they are there and fit it.
    let turns = wanted.value.turns;
    const used = [wanted.value];
    const add = (i: number, before: boolean): boolean => {
      const page = pages[i];
      if (page?.status !== 'fulfilled') return false;
      const joined = before ? [...page.value.turns, ...turns] : [...turns, ...page.value.turns];
      if (!isTideLike(joined)) return false;
      turns = joined;
      used.push(page.value);
      return true;
    };
    for (let i = months.indexOf(main) - 1; i >= 0 && add(i, true); i--);
    for (let i = months.indexOf(main) + 1; i < months.length && add(i, false); i++);

    const part = cutTurns(turns, from, to);
    if (!part) throw new ServiceError('notFound', `no table for port ${port.id} in that period`);
    return {
      series: {
        source: { kind: 'port', portId: port.id },
        datum: 'lat',
        ...part,
        fetchedAt: utcMs(Math.min(...used.map((p) => p.fetchedAt))),
        origin: this.#o.origin,
      },
      outcome: used.some((p) => p.outcome === 'miss')
        ? 'miss'
        : used.some((p) => p.outcome === 'stale')
          ? 'stale'
          : 'hit',
    };
  }

  async #month(portId: number, month: Month, beforeLoad?: () => void) {
    const { body, fetchedAt, outcome } = await this.#o.cache.get({
      kind: 'tides',
      key: `${portId}:${month}`,
      schema: zTurns,
      ...AGE_LIMITS.tides,
      beforeLoad,
      load: async () =>
        jsonBytes(
          await fetchTideMonth(this.#o.upstream, portId, month, month > monthOf(toCivilDate(this.#o.now()))),
        ),
    });
    const turns = parseOrThrow(zTurns as Schema<TideTurn[]>, bytesJson(body), 'cached tide table');
    return { turns, fetchedAt, outcome };
  }

  async #model(
    node: ModelNode,
    place: LatLon,
    mslAboveLat: number | null,
    beforeLoad?: () => void,
  ): Promise<TideAnswer> {
    const elsewhere = !inBounds(place, GALICIA_BOUNDS);
    const { body, fetchedAt, outcome } = await this.#o.cache.get({
      kind: 'tideModel',
      key: `${node.row}_${node.col}`,
      schema: zLevels,
      ...AGE_LIMITS.ocean,
      beforeLoad,
      load: (_old, priority) => this.#loadLevels(node, elsewhere, priority),
    });
    const saved = parseOrThrow(zLevels as Schema<Levels>, bytesJson(body), 'cached sea level');
    const levels = levelList(saved);
    const mean30d = modelMean(levels, fetchedAt);
    if (!saved.cell || mean30d === null) {
      throw new ServiceError('outsideCoverage', `no sea level at node ${node.row}_${node.col}`);
    }
    const shift = await this.#shift();
    const turns = turnsFromModel(levels, { mean30d, mslAboveLat, shiftMinutes: shift.shiftMinutes }).map(
      // To the minute and the centimetre: more digits would promise what an approximation cannot keep.
      (x) => ({
        ...x,
        t: utcMs(Math.round(x.t / MINUTE) * MINUTE),
        height: Math.round(x.height * 100) / 100,
      }),
    );
    if (turns.length < 2) throw new ServiceError('outsideCoverage', 'no tide to speak of here');
    return {
      series: {
        source: { kind: 'model', ...saved.cell, ...shift },
        datum: mslAboveLat === null ? 'msl' : 'lat',
        turns,
        from: turns[0]!.t,
        to: turns.at(-1)!.t,
        fetchedAt,
        origin: this.#o.origin,
      },
      outcome,
    };
  }

  async #loadLevels(node: ModelNode, elsewhere: boolean, priority: Priority) {
    const centre = nodeCentre(node);
    const [answer] = await this.#o.openMeteo.seaLevel([centre], { elsewhere, priority });
    const { cell, levels } = answer!;
    const usable = distanceKm(centre, cell) <= MAX_BORROW_KM && levels.some((l) => l.level !== null);
    const saved: Levels = {
      cell: usable ? cell : null,
      start: levels[0]!.t,
      levels: usable ? levels.map((l) => l.level) : [],
    };
    return jsonBytes(saved);
  }

  /** Measured again every day against two ports, because the provider may correct its times at any moment. */
  async #shift() {
    try {
      const { body } = await this.#o.cache.get({
        kind: 'system',
        key: 'tide-shift',
        schema: zShift,
        soft: DAY,
        hard: 7 * DAY,
        load: async (_old, priority) => jsonBytes({ measured: await this.#measureShift(priority) }),
      });
      return chooseShift(
        parseOrThrow(zShift as Schema<Shift>, bytesJson(body), 'cached tide shift').measured,
      );
    } catch (e) {
      this.#o.log(`tides: shift not measured: ${String(e)}`);
      return chooseShift([]);
    }
  }
  async #measureShift(priority: Priority): Promise<(number | null)[]> {
    const ports = CALIBRATION_PORTS.map((id) => tidePorts().find((p) => p.id === id)!);
    const now = this.#o.now();
    const seaLevel = await this.#o.openMeteo.seaLevel(ports, { elsewhere: false, priority });
    return Promise.all(
      ports.map(async (port, i) => {
        const past = seaLevel[i]!.levels.filter((l) => l.t <= now);
        const mean30d = modelMean(past, now);
        if (mean30d === null) return null;
        const table = await this.#table(port, utcMs(now - 31 * DAY), now);
        const model = turnsFromModel(past, { mean30d, mslAboveLat: null, shiftMinutes: 0 });
        return estimateShift(model, table.series.turns);
      }),
    );
  }
}
