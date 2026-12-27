import {
  type ForecastGroup,
  type ForecastVariable,
  type LatLon,
  type ModelNode,
  type ModelSeaLevel,
  type UtcMs,
  type Schema,
  FORECAST_HOURS,
  FORECAST_VARIABLES,
  HOUR,
  MINUTE,
  SECOND,
  modelSeaLevel,
  nodeCentre,
  parseOpenMeteoGmt,
  parseWith,
  variablesOf,
  z,
  zLat,
  zLon,
} from '@marea/shared';
import { type Priority } from '../cache/revalidate.ts';
import { ServiceError } from './errors.ts';
import { type Upstream } from './http.ts';
import { type Ledger } from './ledger.ts';

/** Half of what the provider allows per minute and hour. */
export const CALLS_PER_MINUTE = 300;
export const CALLS_PER_HOUR = 2500;
/**
 * Share of the daily budget for places outside Galicia: 1,500 of 5,000. Galicia, watched all day, needs up to
 * 3,426 (311 nodes x 11 refreshes, and 5 for the tide shift), and the two must fit together.
 */
const ELSEWHERE_SHARE = 0.3;
/** And of each minute, so that a view of the whole of Europe never makes Galicia wait. */
const ELSEWHERE_PER_MINUTE = 0.5;

export const PAST_DAYS = 3;
export const FORECAST_DAYS = 9;
const COORDINATES_PER_REQUEST = 50;
const JOIN_MS = 50;
/**
 * Without a model the marine service reports the cell of the waves, also for currents and temperature, which come
 * from another grid. Naming it gives the same values with their true cell.
 */
const OCEAN_MODEL = 'meteofrance_currents';

export interface CallContext {
  readonly elsewhere: boolean;
  readonly priority: Priority;
}
/** What a request costs by the provider's own rule. */
export const callCost = (locations: number, variables: number, days: number): number =>
  locations * Math.max(1, variables / 10) * Math.max(1, days / 14);

interface Waiting {
  readonly cost: number;
  readonly priority: Priority;
  readonly elsewhere: boolean;
  readonly start: () => void;
}
const rankOf = (w: Pick<Waiting, 'priority' | 'elsewhere'>): number =>
  w.priority === 'background' ? 2 : w.elsewhere ? 1 : 0;
export interface GateOptions {
  readonly ledger: Ledger;
  readonly dailyBudget: number;
  readonly now: () => UtcMs;
  readonly sleep: (ms: number) => Promise<void>;
  readonly perMinute?: number;
  readonly perHour?: number;
}

/** Keeps us inside the provider's limits: a daily count, and a queue where what is on screen goes first. */
export class OpenMeteoGate {
  readonly #o: Required<GateOptions>;
  readonly #started: { readonly at: number; readonly cost: number; readonly elsewhere: boolean }[] = [];
  readonly #queue: Waiting[] = [];
  #sleeping = false;
  #refusedOn = '';

  constructor(options: GateOptions) {
    this.#o = { perMinute: CALLS_PER_MINUTE, perHour: CALLS_PER_HOUR, ...options };
  }

  get exhausted(): boolean {
    return this.#o.ledger.used('openMeteo') >= this.#o.dailyBudget || this.#refusedOn === this.#day();
  }
  #day = () => new Date(this.#o.now()).toISOString().slice(0, 10);

  /** Places outside Galicia wait in a short line: a longer one would only end in a timeout. */
  admit(elsewhere: boolean): void {
    if (!elsewhere) return;
    const waiting = this.#queue.filter((w) => w.elsewhere).reduce((n, w) => n + w.cost, 0);
    if (waiting >= this.#o.perMinute * ELSEWHERE_PER_MINUTE)
      throw new ServiceError('rateLimited', 'Open-Meteo: long queue outside Galicia', 60);
  }

  /** Counts the cost against today, or throws `budgetExhausted`. */
  charge(cost: number, elsewhere: boolean): void {
    const { ledger, dailyBudget } = this.#o;
    const total = { name: 'openMeteo', cost, limit: dailyBudget };
    const outside = { name: 'openMeteoElsewhere', cost, limit: Math.floor(dailyBudget * ELSEWHERE_SHARE) };
    if (ledger.spend(elsewhere ? [total, outside] : [total])) return;
    if (ledger.used('openMeteo') + cost > dailyBudget) this.#refusedOn = this.#day();
    const midnight = 24 * HOUR - (this.#o.now() % (24 * HOUR));
    throw new ServiceError(
      'budgetExhausted',
      'Open-Meteo daily budget reached',
      Math.ceil(midnight / SECOND),
    );
  }

  /** Resolves when the request may start. */
  turn(cost: number, priority: Priority, elsewhere = false): Promise<void> {
    return new Promise((start) => {
      const item = { cost, priority, elsewhere, start };
      const at = this.#queue.findIndex((w) => rankOf(w) > rankOf(item));
      if (at < 0) this.#queue.push(item);
      else this.#queue.splice(at, 0, item);
      this.#pump();
    });
  }

  #pump(): void {
    const { now, sleep, perMinute, perHour } = this.#o;
    while (this.#queue.length > 0) {
      const t = now();
      while (this.#started[0] && this.#started[0].at <= t - HOUR) this.#started.shift();
      let wait = Infinity;
      let next: Waiting | null = null;
      for (const w of this.#queue) {
        const all = Math.max(
          this.#waitFor(w.cost, MINUTE, perMinute, t, false),
          this.#waitFor(w.cost, HOUR, perHour, t, false),
        );
        const own = w.elsewhere
          ? this.#waitFor(w.cost, MINUTE, perMinute * ELSEWHERE_PER_MINUTE, t, true)
          : 0;
        if (all === 0 && own === 0) next = w;
        wait = Math.min(wait, Math.max(all, own));
        // Only what its own limit holds back may be overtaken.
        if (next || all > 0) break;
      }
      if (!next) {
        if (this.#sleeping) return;
        this.#sleeping = true;
        void sleep(wait).then(() => {
          this.#sleeping = false;
          this.#pump();
        });
        return;
      }
      this.#started.push({ at: t, cost: next.cost, elsewhere: next.elsewhere });
      this.#queue.splice(this.#queue.indexOf(next), 1);
      next.start();
    }
  }
  /** Milliseconds until `cost` more calls fit in the last `span`. */
  #waitFor(cost: number, span: number, limit: number, t: number, onlyElsewhere: boolean): number {
    const recent = this.#started.filter((s) => s.at > t - span && (s.elsewhere || !onlyElsewhere));
    let used = recent.reduce((n, s) => n + s.cost, 0);
    if (used + Math.min(cost, limit) <= limit) return 0;
    for (const s of recent) {
      used -= s.cost;
      if (used + Math.min(cost, limit) <= limit) return s.at + span - t;
    }
    return 0;
  }
}

/** Hourly values of one node, as the provider gave them. */
export interface NodeHours {
  /** Centre of the real model cell. */
  readonly cell: LatLon;
  readonly start: UtcMs;
  readonly hours: number;
  readonly values: Partial<Record<ForecastVariable, readonly (number | null)[]>>;
}

const zHourly = z.object({
  latitude: zLat,
  longitude: zLon,
  hourly_units: z.record(z.string(), z.string()),
  hourly: z.record(z.string(), z.array(z.union([z.string(), z.number(), z.null()]))),
});
type Hourly = z.infer<typeof zHourly>;

const invalid = (why: string) => new ServiceError('upstreamInvalid', `Open-Meteo: ${why}`);

/** One entry per coordinate asked for. A single coordinate comes back without the array. */
export function readHourly(
  json: unknown,
  coordinates: number,
  units: Readonly<Record<string, string>>,
): { readonly cell: LatLon; readonly start: UtcMs; readonly columns: Record<string, (number | null)[]> }[] {
  const list: unknown[] = Array.isArray(json) ? json : [json];
  if (list.length !== coordinates) throw invalid(`${list.length} places instead of ${coordinates}`);
  return list.map((item) => {
    const r = parseWith(zHourly as Schema<Hourly>, item);
    if (!r.ok) throw invalid(r.issues.slice(0, 3).join('; '));
    const { hourly, hourly_units, latitude, longitude } = r.value;
    const times = hourly['time'] ?? [];
    if (times.length === 0) throw invalid('no hours');
    let start: UtcMs;
    try {
      const instants = times.map((t) => parseOpenMeteoGmt(String(t)));
      start = instants[0]!;
      if (instants.some((t, i) => t !== start + i * HOUR)) throw invalid('hours are not consecutive');
    } catch (e) {
      throw e instanceof ServiceError ? e : invalid('unreadable time');
    }
    const columns: Record<string, (number | null)[]> = {};
    for (const [name, unit] of Object.entries(units)) {
      if (hourly_units[name] !== unit) {
        throw invalid(`${name} in "${hourly_units[name] ?? 'nothing'}", expected "${unit}"`);
      }
      const column = hourly[name];
      if (column?.length !== times.length || column.some((v) => typeof v === 'string')) {
        throw invalid(`${name} has the wrong length or type`);
      }
      columns[name] = column as (number | null)[];
    }
    return { cell: { lat: latitude, lon: longitude }, start, columns };
  });
}

interface Pending {
  readonly node: ModelNode;
  readonly resolve: (hours: NodeHours) => void;
  readonly reject: (e: unknown) => void;
}

export class OpenMeteo {
  readonly #upstream: Upstream;
  readonly #gate: OpenMeteoGate;
  readonly #joining = new Map<string, Pending[]>();

  constructor(upstream: Upstream, gate: OpenMeteoGate) {
    this.#upstream = upstream;
    this.#gate = gate;
  }

  /** Nodes asked for within 50 ms, also by other tiles, travel together. */
  async nodes(group: ForecastGroup, nodes: readonly ModelNode[], context: CallContext): Promise<NodeHours[]> {
    const id = `${group} ${context.elsewhere} ${context.priority}`;
    const all = await Promise.allSettled(
      nodes.map(
        (node) =>
          new Promise<NodeHours>((resolve, reject) => {
            const list = this.#joining.get(id);
            if (list) list.push({ node, resolve, reject });
            else {
              this.#joining.set(id, [{ node, resolve, reject }]);
              setTimeout(() => this.#send(id, group, context), JOIN_MS);
            }
          }),
      ),
    );
    return all.map((r) => {
      if (r.status === 'rejected') throw r.reason;
      return r.value;
    });
  }

  #send(id: string, group: ForecastGroup, context: CallContext): void {
    const list = this.#joining.get(id) ?? [];
    this.#joining.delete(id);
    for (let i = 0; i < list.length; i += COORDINATES_PER_REQUEST) {
      const part = list.slice(i, i + COORDINATES_PER_REQUEST);
      this.#fetchNodes(group, part, context).then(
        (hours) => part.forEach((p, k) => p.resolve(hours[k]!)),
        (e: unknown) => part.forEach((p) => p.reject(e)),
      );
    }
  }

  async #fetchNodes(
    group: ForecastGroup,
    part: readonly Pending[],
    context: CallContext,
  ): Promise<NodeHours[]> {
    const names = variablesOf(group);
    const units = Object.fromEntries(
      names.map((n) => [FORECAST_VARIABLES[n].upstream, FORECAST_VARIABLES[n].unit]),
    );
    const json = await this.#hourly(
      group === 'weather' ? 'weather' : 'marine',
      part.map((p) => nodeCentre(p.node)),
      Object.keys(units),
      { past: PAST_DAYS, ahead: FORECAST_DAYS },
      context,
      group === 'ocean' ? OCEAN_MODEL : undefined,
    );
    return readHourly(json, part.length, units).map(({ cell, start, columns }) => {
      const hours = columns[Object.keys(units)[0]!]!.length;
      if (hours !== FORECAST_HOURS) throw invalid(`${hours} hours instead of ${FORECAST_HOURS}`);
      const values = Object.fromEntries(names.map((n) => [n, columns[FORECAST_VARIABLES[n].upstream]!]));
      return { cell, start, hours, values };
    });
  }

  /** Raw sea level of the last 31 days and the next 9, for the tide outside the ports and to measure its shift. */
  async seaLevel(
    points: readonly LatLon[],
    context: CallContext,
  ): Promise<
    {
      readonly cell: LatLon;
      readonly levels: { readonly t: UtcMs; readonly level: ModelSeaLevel | null }[];
    }[]
  > {
    const name = 'sea_level_height_msl';
    const json = await this.#hourly(
      'marine',
      points,
      [name],
      { past: 31, ahead: FORECAST_DAYS },
      context,
      OCEAN_MODEL,
    );
    return readHourly(json, points.length, { [name]: 'm' }).map(({ cell, start, columns }) => ({
      cell,
      levels: columns[name]!.map((v, i) => ({
        t: (start + i * HOUR) as UtcMs,
        level: v === null ? null : modelSeaLevel(v),
      })),
    }));
  }

  async #hourly(
    source: 'marine' | 'weather',
    points: readonly LatLon[],
    variables: readonly string[],
    days: { readonly past: number; readonly ahead: number },
    { elsewhere, priority }: CallContext,
    model?: string,
  ): Promise<unknown> {
    const cost = callCost(points.length, variables.length, days.past + days.ahead);
    this.#gate.admit(elsewhere);
    this.#gate.charge(cost, elsewhere);
    await this.#gate.turn(cost, priority, elsewhere);
    const answer = await this.#upstream.request({
      source,
      path: source === 'marine' ? '/v1/marine' : '/v1/forecast',
      query: new URLSearchParams({
        latitude: points.map((p) => p.lat.toFixed(4)).join(','),
        longitude: points.map((p) => p.lon.toFixed(4)).join(','),
        hourly: variables.join(','),
        past_days: String(days.past),
        forecast_days: String(days.ahead),
        timezone: 'GMT',
        wind_speed_unit: 'ms',
        cell_selection: 'sea',
        ...(model ? { models: model } : {}),
        // Without it the air temperature is that of the ground at the point, often a hill beside the ría.
        ...(source === 'weather' ? { elevation: points.map(() => '0').join(',') } : {}),
      }),
      onAttempt: (attempt) => {
        if (attempt > 0) this.#gate.charge(cost, elsewhere);
      },
    });
    return answer.json();
  }
}
