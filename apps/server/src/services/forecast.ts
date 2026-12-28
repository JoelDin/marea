import { createHash } from 'node:crypto';
import {
  type ForecastGroup,
  type ForecastTile,
  type ForecastTileId,
  type ForecastVariable,
  type LatLon,
  type LayerData,
  type ModelNode,
  type NodeSource,
  type UtcMs,
  AGE_LIMITS,
  DAY,
  FORECAST_GROUPS,
  FORECAST_HOURS,
  FORECAST_PAST_HOURS,
  FORECAST_VARIABLE_NAMES,
  GALICIA_BOUNDS,
  HOUR,
  MAX_BORROW_KM,
  MISSING,
  type Schema,
  decodeContainer,
  distanceKm,
  encodeContainer,
  encodeForecastTile,
  gunzipBytes,
  gzipBytes,
  inBounds,
  nodeCentre,
  parseOrThrow,
  quantise,
  utcMs,
  variablesOf,
  z,
  zLat,
  zLon,
  zUtcMs,
} from '@marea/shared';
import { type Cached, type Priority, type RevalidatingCache } from '../cache/revalidate.ts';
import { type Entry } from '../cache/store.ts';
import { chargeOnce } from '../http/rateLimit.ts';
import { ServiceError, toServiceError } from '../upstream/errors.ts';
import { type NodeHours, type OpenMeteo } from '../upstream/openMeteo.ts';
import { type Land } from './land.ts';
import { type Nodes } from './nodes.ts';

/** A node on land stays on land: it is not asked for again for a week. */
const NO_DATA_FOR = 7 * DAY;

const zGroupHeader = z.object({
  start: zUtcMs,
  hours: z.int(),
  nodes: z.array(z.tuple([z.int(), z.int()])),
  /** Real cell of each node, or null when there is none near enough. */
  cells: z.array(z.nullable(z.object({ lat: zLat, lon: zLon, km: z.number() }))),
  /** When a node without data was last asked for. null = ask every time. */
  noDataSince: z.array(z.nullable(zUtcMs)),
});
type GroupHeader = z.infer<typeof zGroupHeader>;
/** One group of one tile, as it is kept in the cache: its own cells, start and age. */
export interface GroupCopy {
  readonly header: GroupHeader;
  readonly data: Readonly<Partial<Record<ForecastVariable, Int16Array>>>;
}

const encodeGroup = (group: ForecastGroup, c: GroupCopy) =>
  gzipBytes(
    encodeContainer(
      c.header,
      variablesOf(group).map((name) => ({ name, data: c.data[name]!, stride: c.header.hours })),
    ),
  );
async function decodeGroup(group: ForecastGroup, bytes: Uint8Array<ArrayBuffer>): Promise<GroupCopy> {
  const c = decodeContainer(await gunzipBytes(bytes));
  const header = parseOrThrow(zGroupHeader as Schema<GroupHeader>, c.header, 'cached forecast group');
  const data: Partial<Record<ForecastVariable, Int16Array>> = {};
  for (const name of variablesOf(group)) {
    const layer: LayerData | undefined = c.layers.get(name);
    if (!(layer instanceof Int16Array)) throw new Error(`cached forecast group lacks ${name}`);
    data[name] = layer;
  }
  return { header, data };
}

const cellOf = (node: ModelNode, hours: NodeHours): { lat: number; lon: number; km: number } | null => {
  const empty = Object.values(hours.values).every((column) => column.every((v) => v === null));
  const km = distanceKm(nodeCentre(node), hours.cell);
  return empty || km > MAX_BORROW_KM ? null : { ...hours.cell, km };
};

/** Half a cell of the sea model is about 5 km. */
const FAR_CELL_KM = 5;
/** Builds the copy of a group. Exported for its tests: it decides what "no data" means. */
export function buildGroup(
  group: ForecastGroup,
  nodes: readonly ModelNode[],
  answers: ReadonlyMap<string, NodeHours>,
  old: GroupCopy | null,
  now: UtcMs,
): GroupCopy {
  const cells: GroupHeader['cells'] = [];
  const noDataSince: GroupHeader['noDataSince'] = [];
  const data: Partial<Record<ForecastVariable, Int16Array>> = {};
  for (const v of variablesOf(group)) data[v] = new Int16Array(nodes.length * FORECAST_HOURS).fill(MISSING);
  const start =
    [...answers.values()][0]?.start ?? utcMs(Math.floor(now / DAY) * DAY - FORECAST_PAST_HOURS * HOUR);

  nodes.forEach((node, i) => {
    const answer = answers.get(`${node.row} ${node.col}`);
    const before = old?.header.nodes.findIndex(([r, c]) => r === node.row && c === node.col) ?? -1;
    const cell = answer ? cellOf(node, answer) : null;
    cells.push(cell);
    if (!answer) noDataSince.push(old?.header.noDataSince[before] ?? null);
    else {
      // A node that had data and lost it may be a fault of one day: ask again next time.
      const had = before >= 0 && old!.header.cells[before] !== null;
      noDataSince.push(cell === null && !had ? now : null);
    }
    if (!cell || !answer) return;
    if (answer.start !== start)
      throw new ServiceError('upstreamInvalid', 'Open-Meteo: places start on different days');
    for (const v of variablesOf(group)) {
      const column = answer.values[v]!;
      for (let h = 0; h < FORECAST_HOURS; h++) data[v]![i * FORECAST_HOURS + h] = quantise(v, column[h]);
    }
  });
  if (cells.every((c) => c === null) && old?.header.cells.some((c) => c !== null)) {
    throw new ServiceError('upstreamInvalid', `Open-Meteo: ${group} lost every value of the tile`);
  }
  return {
    header: { start, hours: FORECAST_HOURS, nodes: nodes.map((n) => [n.row, n.col]), cells, noDataSince },
    data,
  };
}

export interface GroupAnswer {
  readonly fetchedAt: UtcMs;
  readonly copy: GroupCopy;
}
/**
 * Joins the groups on one time axis: 00:00 UTC three days before the newest fetch. An older group is moved onto
 * it, and the hours it does not reach stay missing.
 */
export function joinGroups(
  id: ForecastTileId,
  nodes: readonly ModelNode[],
  groups: Readonly<Record<ForecastGroup, GroupAnswer | null>>,
  acrossLand: (group: ForecastGroup, node: ModelNode) => boolean,
  origin: 'live' | 'sample',
): ForecastTile {
  const newest = Math.max(...FORECAST_GROUPS.map((g) => groups[g]?.fetchedAt ?? 0));
  const start = utcMs(Math.floor(newest / DAY) * DAY - FORECAST_PAST_HOURS * HOUR);
  const data = {} as Record<ForecastVariable, Int16Array>;
  for (const v of FORECAST_VARIABLE_NAMES)
    data[v] = new Int16Array(nodes.length * FORECAST_HOURS).fill(MISSING);

  const meta = (group: ForecastGroup) => {
    const answer = groups[group];
    const sources = nodes.map((node, i): NodeSource | null => {
      if (!answer) return null;
      const { header, data: from } = answer.copy;
      const at = header.nodes.findIndex(([r, c]) => r === node.row && c === node.col);
      const cell = header.cells[at] ?? null;
      if (!cell) return null;
      const shift = (start - header.start) / HOUR;
      for (const v of variablesOf(group)) {
        for (let h = Math.max(0, -shift); h < FORECAST_HOURS && h + shift < header.hours; h++) {
          data[v][i * FORECAST_HOURS + h] = from[v]![at * header.hours + h + shift]!;
        }
      }
      return { ...cell, acrossLand: acrossLand(group, node) };
    });
    return { fetchedAt: answer?.fetchedAt ?? null, sources };
  };
  const header = {
    kind: 'forecast' as const,
    id,
    start,
    hours: FORECAST_HOURS,
    nodes: nodes.map(({ row, col }) => ({ row, col })),
    groups: { ocean: meta('ocean'), waves: meta('waves'), weather: meta('weather') },
    origin,
  };
  return { header, data };
}

export interface ForecastAnswer {
  readonly bytes: Uint8Array<ArrayBuffer>;
  /** Of the oldest group in the tile. */
  readonly fetchedAt: UtcMs;
  readonly outcome: Cached['outcome'];
}

export interface ForecastOptions {
  readonly log?: (message: string) => void;
  readonly cache: RevalidatingCache;
  readonly openMeteo: OpenMeteo;
  readonly nodes: Nodes;
  readonly land: Land;
  readonly now: () => UtcMs;
  readonly origin: 'live' | 'sample';
}
const JOINED_KEPT = 40;

export class ForecastService {
  readonly #o: ForecastOptions;
  readonly #joined = new Map<string, Promise<Uint8Array<ArrayBuffer>>>();
  constructor(options: ForecastOptions) {
    this.#o = options;
  }

  async tile(id: ForecastTileId, beforeLoad?: () => void): Promise<ForecastAnswer> {
    const { nodes, beyond, elsewhere } = await this.#o.nodes.of(id);
    // Sea farther than 12 miles, or land: nothing to fetch and nothing to score.
    if (nodes.length === 0) return this.#empty(id);

    // One visitor's request counts once, not once per group.
    const once = chargeOnce(beforeLoad);
    const list = createHash('sha256')
      .update(nodes.map((n) => `${n.row},${n.col}`).join(' '))
      .digest('hex');
    const results = await Promise.allSettled(
      FORECAST_GROUPS.map((group) =>
        this.#o.cache.get({
          kind: elsewhere ? 'forecastElsewhere' : 'forecastGalicia',
          // The first number changes with the format of the copies.
          key: `2:${group}:${id}:${list.slice(0, 12)}`,
          ...AGE_LIMITS[group],
          beforeLoad: once,
          load: (old, priority) => this.#load(group, nodes, beyond, old, elsewhere, priority),
        }),
      ),
    );
    const good = results.map((r) => (r.status === 'fulfilled' ? r.value : null));
    if (good.every((g) => g === null)) {
      const errors = results.flatMap((r) => (r.status === 'rejected' ? [toServiceError(r.reason)] : []));
      throw errors.find((e) => e.code === 'budgetExhausted' || e.code === 'rateLimited') ?? errors[0]!;
    }
    const known = good.filter((g) => g !== null);
    const outcome = known.some((g) => g.outcome === 'stale')
      ? 'stale'
      : known.some((g) => g.outcome === 'miss')
        ? 'miss'
        : 'hit';
    const bytes = await this.#join(id, list, nodes, elsewhere, good);
    return { bytes, fetchedAt: utcMs(Math.min(...known.map((g) => g.fetchedAt))), outcome };
  }

  async #load(
    group: ForecastGroup,
    nodes: readonly ModelNode[],
    beyond: readonly ModelNode[],
    old: Entry | null,
    elsewhere: boolean,
    priority: Priority,
  ): Promise<Uint8Array<ArrayBuffer>> {
    const now = this.#o.now();
    const before = old ? await decodeGroup(group, old.body).catch(() => null) : null;
    const ask = nodes.filter((n) => {
      const at = before?.header.nodes.findIndex(([r, c]) => r === n.row && c === n.col) ?? -1;
      const since = before?.header.noDataSince[at] ?? null;
      return since === null || now - since > NO_DATA_FOR;
    });
    const own = ask.filter((n) => !beyond.includes(n));
    const others = ask.filter((n) => beyond.includes(n));
    const [ours, theirs] = await Promise.all([
      this.#o.openMeteo.nodes(group, own, { elsewhere, priority }),
      // With the budget of the rest of Europe used up, or its queue full, Galicia still gets its part of the tile.
      this.#o.openMeteo.nodes(group, others, { elsewhere: true, priority }).catch((e: unknown) => {
        const { code } = toServiceError(e);
        if (own.length > 0 && (code === 'budgetExhausted' || code === 'rateLimited')) return [];
        throw e;
      }),
    ]);
    const answers = new Map(
      [...own.map((n, i) => [n, ours[i]] as const), ...others.map((n, i) => [n, theirs[i]] as const)].flatMap(
        ([n, hours]) => (hours ? [[`${n.row} ${n.col}`, hours] as const] : []),
      ),
    );
    const built = buildGroup(group, nodes, answers, before, now);
    if (group !== 'weather') {
      // The provider moved its cells by half a cell once, without a word.
      const km = built.header.cells.flatMap((c) => (c ? [c.km] : []));
      const far = km.filter((d) => d > FAR_CELL_KM).length;
      if (km.length >= 6 && far > km.length / 2)
        this.#o.log?.(
          `forecast ${group}, node ${nodes[0]!.row}_${nodes[0]!.col} on: ${far} of ${km.length} cells over ${FAR_CELL_KM} km from their node`,
        );
    }
    return encodeGroup(group, built);
  }

  #join(
    id: ForecastTileId,
    list: string,
    nodes: readonly ModelNode[],
    elsewhere: boolean,
    cached: readonly (Entry | null)[],
  ): Promise<Uint8Array<ArrayBuffer>> {
    const key = [id, list, ...cached.map((c) => c?.fetchedAt ?? '-')].join(' ');
    let work = this.#joined.get(key);
    if (work) return work;
    work = (async () => {
      const groups = {} as Record<ForecastGroup, GroupAnswer | null>;
      for (const [i, group] of FORECAST_GROUPS.entries()) {
        const c = cached[i];
        groups[group] = c ? { fetchedAt: c.fetchedAt, copy: await decodeGroup(group, c.body) } : null;
      }
      const hasSea = (n: ModelNode) =>
        (['ocean', 'waves'] as const).some((g) => {
          const h = groups[g]?.copy.header;
          return (h?.cells[h.nodes.findIndex(([r, c]) => r === n.row && c === n.col)] ?? null) !== null;
        });
      // Outside Galicia there is no list: the nodes are those where the sea model has data. Without its answer, all.
      const marine = groups.ocean !== null || groups.waves !== null;
      const certain = (n: ModelNode) => !elsewhere && inBounds(nodeCentre(n), GALICIA_BOUNDS);
      const used = marine ? nodes.filter((n) => certain(n) || hasSea(n)) : nodes;
      const crossing = new Set<string>();
      for (const n of used)
        for (const g of FORECAST_GROUPS) {
          const h = groups[g]?.copy.header;
          const cell = h?.cells[h.nodes.findIndex(([r, c]) => r === n.row && c === n.col)];
          if (cell && (await this.#acrossLand(g, n, cell))) crossing.add(`${g} ${n.row} ${n.col}`);
        }
      const tile = joinGroups(
        id,
        used,
        groups,
        (g, n) => crossing.has(`${g} ${n.row} ${n.col}`),
        this.#o.origin,
      );
      return gzipBytes(encodeForecastTile(tile));
    })();
    this.#joined.set(key, work);
    work.catch(() => this.#joined.delete(key));
    if (this.#joined.size > JOINED_KEPT) this.#joined.delete(this.#joined.keys().next().value!);
    return work;
  }

  /**
   * Is the water of the node in another ria than the cell? The recorded answer holds while the sea model gives
   * the same cell. Air does not stop at a headland, so weather keeps the plain line to the centre.
   */
  async #acrossLand(group: ForecastGroup, node: ModelNode, cell: LatLon): Promise<boolean> {
    const { land, nodes } = this.#o;
    if (group === 'weather') return land.crosses(cell, nodeCentre(node));
    const known = nodes.recorded(node);
    const same =
      known !== null && Math.abs(known.lat - cell.lat) < 0.01 && Math.abs(known.lon - cell.lon) < 0.01;
    return same ? known.waterBehindLand > 0.5 : land.hidesWater(node, cell);
  }

  async #empty(id: ForecastTileId): Promise<ForecastAnswer> {
    const fetchedAt = this.#o.now();
    const none: GroupAnswer = {
      fetchedAt,
      copy: { header: { start: fetchedAt, hours: 0, nodes: [], cells: [], noDataSince: [] }, data: {} },
    };
    const tile = joinGroups(id, [], { ocean: none, waves: none, weather: none }, () => false, this.#o.origin);
    return { bytes: await gzipBytes(encodeForecastTile(tile)), fetchedAt, outcome: 'hit' };
  }
}
