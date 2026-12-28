/** The page's side of the two scoring workers. See section 2.6 of docs/ARCHITECTURE.md. */
import {
  type AppError, type ForecastTileId, type Freshness, type LatLon, type PointAnswer, type Ranking, type Result, type ScoreGrid, type ScoreQuery, type UtcMs, type WorkerRequest, type WorkerResponse,
  FRESHNESS_LEVELS, HORIZON_HOURS, addHours, appError, distanceKm, err, floorHour, forecastTileAt, frameTransfers,
  groundCellAt, groundLevelFor, nodeAt, ok, scoreGridBounds, scoreGridFor, utcMs, type SpotWithGround,
} from '@marea/shared'; // prettier-ignore
import { type DataClient, type Loaded, type PointForecast, type ScoreClient } from '../contracts.ts';
import {
  type Need,
  coarseGround,
  joinNeeds,
  needsOfPoint,
  needsOfSpots,
  needsOfView,
  tideNeeds,
  needKey,
} from './needs.ts';
import { DataStore, Holdings, RETRY_MS } from './store.ts';

/** The part of a Worker that is used, so that tests can run the engine without one. */
export interface WorkerLike {
  postMessage: (request: WorkerRequest, transfer: ArrayBuffer[]) => void;
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  terminate: () => void;
}
export type MakeWorker = (name: 'grid' | 'spots') => WorkerLike;
const realWorker: MakeWorker = (name) =>
  new Worker(new URL('../worker/score.worker.ts', import.meta.url), { type: 'module', name });

/** Neither the satellite nor the warnings service may hold an answer longer than this. */
const EXTRAS_WAIT_MS = 3_000;
/** The satellite moves the index a little. It must not keep a danger waiting, and it corrects the answer when it comes. */
const SATELLITE_WAIT_MS = 1_000;
/** While data arrives the map is redrawn at most this often. */
const REDRAW_MS = 400;
/** With data past its limit there is nothing to wait for but a new copy. */
const EXPIRED_MS = 300_000;
const isExtra = (n: Need) => n.kind === 'satellite' || n.kind === 'warnings';

/** One worker: made when first needed, replaced if it breaks. */
class Side {
  readonly #name: 'grid' | 'spots';
  readonly #make: MakeWorker;
  readonly #onMessage: (r: WorkerResponse) => void;
  readonly #onBroken: () => void;
  readonly holdings: Holdings;
  #worker: WorkerLike | null = null;

  constructor(
    name: 'grid' | 'spots',
    make: MakeWorker,
    onMessage: (r: WorkerResponse) => void,
    onBroken: () => void,
  ) {
    this.#name = name;
    this.#make = make;
    this.#onMessage = onMessage;
    this.#onBroken = onBroken;
    this.holdings = new Holdings(name, (request, transfer) => this.post(request, transfer));
  }
  post(request: WorkerRequest, transfer: ArrayBuffer[] = []): void {
    if (!this.#worker) {
      const worker = this.#make(this.#name);
      worker.onmessage = (e) => this.#onMessage(e.data);
      worker.onerror = () => {
        if (this.#worker !== worker) return;
        worker.terminate();
        this.#worker = null;
        this.holdings.clear();
        this.#onBroken();
      };
      this.#worker = worker;
    }
    this.#worker.postMessage(request, transfer);
  }
}

interface GridJob {
  readonly grid: ScoreGrid;
  readonly deliver: (response: WorkerResponse) => void;
  readonly broken: () => void;
  readonly dataLost: () => void;
}

export function createScoreClient(data: DataClient, makeWorker: MakeWorker = realWorker): ScoreClient {
  const store = new DataStore(data);

  // ---- grid ------------------------------------------------------------------------------------------------
  let epoch = 0;
  let job: GridJob | null = null;
  const gridSide = new Side(
    'grid',
    makeWorker,
    (r) => {
      if (r.type === 'dataRejected') lost(gridSide, r);
      else if (r.type === 'frame' && (!job || r.frame.epoch !== epoch)) client.recycle(r.frame);
      else job?.deliver(r);
    },
    () => job?.broken(),
  );
  const lost = (side: Side, r: Extract<WorkerResponse, { type: 'dataRejected' }>) => {
    store.reject(r.kind, r.id);
    side.holdings.forget(r.kind, r.id);
    if (side === gridSide) job?.dataLost();
  };

  const watchGrid: ScoreClient['watchGrid'] = (request, onFrame, onError) => {
    const grid = scoreGridFor(request.view, request.zoom, request.quality);
    const needs = needsOfView(scoreGridBounds(grid), groundLevelFor(grid.k));
    const unpin = gridSide.holdings.pin(needs);
    let query = request.query;
    /** The app clock now is that of the question plus the time since it was asked. */
    let askedAt = performance.now();
    const clock = () => query.now + Math.round(performance.now() - askedAt);
    let stopped = false;
    let spots: readonly SpotWithGround[] = [];
    let settled = false;
    /** Whether the frames now being computed had everything. */
    let complete = false;
    let lastPost = -Infinity;
    let redraw: ReturnType<typeof setTimeout> | undefined;
    let again: ReturnType<typeof setTimeout> | undefined;
    let backAt = Infinity;
    let ends = Infinity;

    const wanted = (): readonly UtcMs[] => {
      const near = floorHour(request.around);
      const two = [near, addHours(near, 1)];
      if (request.quality === 'full' || !settled) return two;
      const first = floorHour(query.now);
      const week = Array.from({ length: HORIZON_HOURS }, (_, i) => addHours(first, i));
      return week.sort((a, b) => Math.abs(a - near) - Math.abs(b - near) || a - b);
    };
    const draw = () => {
      clearTimeout(redraw);
      redraw = undefined;
      if (stopped || failureOf(needs, store)) return; // nothing to draw with yet
      gridSide.holdings.send(needs, store);
      complete = settled;
      lastPost = performance.now();
      ends = Infinity;
      epoch++;
      gridSide.post({ type: 'grid', epoch, query, grid, spots, hours: wanted() });
    };
    /** Something arrived: draw at once when all is here, else now and then with what there is. */
    const arrived = () => {
      if (stopped) return;
      if (settled) draw();
      else redraw ??= setTimeout(draw, Math.max(0, lastPost + REDRAW_MS - performance.now()));
    };
    const comeBack = (ms: number) => {
      const due = performance.now() + ms;
      if (due >= backAt) return; // the earlier of a retry and the end of the hour
      backAt = due;
      clearTimeout(again);
      again = setTimeout(() => void refresh(), ms);
    };
    /** At the full hour, when data expires, or to retry. In demo mode the clock does not move, nor do frames age. */
    const refresh = async () => {
      backAt = Infinity;
      const meta = await data.meta().catch(() => null);
      if (stopped) return;
      if (meta?.ok && meta.value.fixedNow !== null) {
        if (!needs.some((n) => store.get(n)?.error)) return;
      } else {
        query = { ...query, now: utcMs(clock()) };
        askedAt = performance.now();
      }
      load();
    };
    const load = () => {
      settled = false;
      const main = needs.filter((n) => !isExtra(n));
      const watch = (n: Need) => {
        const before = store.get(n)?.version ?? 0;
        return store.load(n, query.now).then(() => {
          if ((store.get(n)?.version ?? 0) !== before) arrived();
        });
      };
      // Tiles that are already here give a first picture at once.
      if (main.some((n) => store.get(n)?.payload)) arrived();
      const extras = Promise.all(needs.filter(isExtra).map(watch));
      const known = data.spots().then((r) => {
        const { north, south, east, west } = scoreGridBounds(grid);
        const inside = ({ spot: s }: SpotWithGround) =>
          s.mode === query.mode && s.lat <= north && s.lat >= south && s.lon <= east && s.lon >= west;
        if (r.ok) spots = r.value.filter(inside);
      });
      void Promise.all([
        ...main.map(watch),
        Promise.race([Promise.all([extras, known]), wait(EXTRAS_WAIT_MS)]),
      ]).then(() => {
        if (stopped) return;
        settled = true;
        const error = failureOf(needs, store);
        if (error) {
          clearTimeout(redraw);
          redraw = undefined;
          onError(error);
        } else draw();
        if (needs.some((n) => store.get(n)?.error?.retryable)) comeBack(RETRY_MS + 500);
      });
    };

    const mine: GridJob = {
      grid,
      deliver: (r) => {
        if (r.type === 'failed') return onError(r.error);
        if (r.type !== 'frame') return;
        // The worker does not know which tiles are still on their way and which are not coming.
        const frame = { ...r.frame, partial: !complete };
        if (frame.validUntil < ends) {
          ends = frame.validUntil;
          if (complete) comeBack(ends > clock() ? ends - clock() + 500 : EXPIRED_MS);
        }
        onFrame(frame);
      },
      broken: () => onError(appError('internal')),
      dataLost: () => comeBack(RETRY_MS + 500),
    };
    job = mine;
    load();
    return () => {
      if (stopped) return;
      stopped = true;
      clearTimeout(redraw);
      clearTimeout(again);
      unpin();
      if (job !== mine) return;
      job = null;
      // An empty job stops the one that is running.
      epoch++;
      if (lastPost > -Infinity) gridSide.post({ type: 'grid', epoch, query, grid, spots: [], hours: [] });
    };
  };

  // ---- points and rankings -----------------------------------------------------------------------------------
  let nextId = 1;
  type Answer = Extract<WorkerResponse, { type: 'point' | 'rank' }>;
  const waiting = new Map<number, (r: Result<Answer>) => void>();
  const spotsSide = new Side(
    'spots',
    makeWorker,
    (r) => {
      if (r.type === 'dataRejected') lost(spotsSide, r);
      else if (r.type === 'point' || r.type === 'rank') waiting.get(r.id)?.(ok(r));
      else if (r.type === 'failed' && r.id !== null) waiting.get(r.id)?.(err(r.error));
    },
    () => {
      for (const done of [...waiting.values()]) done(err(appError('internal')));
    },
  );
  /** There is no code for "cancelled": whoever cancels does not look at the answer. */
  const cancelled = () => err(appError('internal'));

  const ask = (make: (id: number) => WorkerRequest, signal?: AbortSignal): Promise<Result<Answer>> => {
    if (signal?.aborted) return Promise.resolve(cancelled());
    const id = nextId++;
    return new Promise((resolve) => {
      const stop = () => {
        spotsSide.post({ type: 'cancel', id });
        done(cancelled());
      };
      const done = (r: Result<Answer>) => {
        waiting.delete(id);
        signal?.removeEventListener('abort', stop);
        resolve(r);
      };
      waiting.set(id, done);
      signal?.addEventListener('abort', stop);
      try {
        spotsSide.post(make(id));
      } catch {
        done(err(appError('internal')));
      }
    });
  };
  /** Since when each extra is waited for. The questions of one screen come one after another and share the wait. */
  const waitedSince = new Map<string, number>();
  const loadExtra = async (n: Need, now: UtcMs): Promise<void> => {
    const key = needKey(n);
    const since = waitedSince.get(key) ?? performance.now();
    waitedSince.set(key, since);
    const limit = n.kind === 'satellite' ? SATELLITE_WAIT_MS : EXTRAS_WAIT_MS;
    const come = store.load(n, now).then(() => void waitedSince.delete(key));
    await Promise.race([come, wait(Math.max(0, since + limit - performance.now()))]);
  };
  const loadAll = async (needs: readonly Need[], now: UtcMs, signal?: AbortSignal): Promise<void> => {
    const load = (n: Need) => store.load(n, now);
    const all = Promise.all([
      ...needs.filter((n) => !isExtra(n)).map(load),
      ...needs.filter(isExtra).map((n) => loadExtra(n, now)),
    ]);
    await (signal ? Promise.race([all, aborted(signal)]) : all);
  };
  /** Loads, hands over and asks. The data stays in the worker until the answer comes. */
  const answer = async (
    needs: readonly Need[],
    now: UtcMs,
    make: (id: number) => WorkerRequest,
    signal?: AbortSignal,
  ): Promise<Result<Answer & { readonly missing: Missing }>> => {
    const unpin = spotsSide.holdings.pin(needs);
    try {
      await loadAll(needs, now, signal);
      if (signal?.aborted) return cancelled();
      const error = failureOf(needs.filter((n) => n.kind === 'forecast'), store); // prettier-ignore
      if (error) return err(error);
      const missing = missingOf(needs, store);
      spotsSide.holdings.send(needs, store);
      const r = await ask(make, signal);
      return r.ok ? ok({ ...r.value, missing }) : r;
    } finally {
      unpin();
    }
  };

  /** Needs of a point, with the coarse ground where the fine one is missing. */
  const pointNeeds = async (point: LatLon, now: UtcMs, signal?: AbortSignal): Promise<Need[]> => {
    const needs = needsOfPoint(point);
    const fine = needs.filter((n) => n.kind === 'seafloor' || n.kind === 'coast');
    await loadAll(fine, now, signal);
    const id = groundCellAt(point, 0).tile;
    const has = (['seafloor', 'coast'] as const).every((kind) => store.get({ kind, id })?.payload?.kind === 'bytes');
    return has ? needs : joinNeeds(needs, coarseGround(point));
  }; // prettier-ignore

  const askPoint = async (
    point: LatLon,
    query: ScoreQuery,
    hours: readonly UtcMs[],
    signal?: AbortSignal,
  ): Promise<Result<Loaded<PointForecast>>> => {
    // The weather starts to load together with the ground.
    void loadAll(needsOfPoint(point), query.now, signal);
    const needs = await pointNeeds(point, query.now, signal);
    const r = await answer(needs, query.now, (id) => ({ type: 'point', id, query, point, hours }), signal);
    if (!r.ok) return r;
    if (r.value.type !== 'point') return err(appError('internal'));
    const value: PointAnswer = r.value.answer;
    const tide = tideNeeds([nodeAt(value.point)])[0];
    const freshness = freshnessFor([forecastTileAt(value.point)], store) ?? oldest(needs, store);
    if (!freshness) return err(appError('outsideCoverage'));
    const tides = tide ? store.tides(tide.id) : null;
    const tidesFailed = !tides && !!tide && !!store.get(tide)?.error;
    return ok({ value: { ...value, tides, tidesFailed }, freshness, ...r.value.missing });
  };

  const client: ScoreClient = {
    watchGrid,
    recycle: (frame) => {
      const buffers = frameTransfers(frame).filter((b) => b.byteLength > 0);
      if (buffers.length) gridSide.post({ type: 'recycle', buffers }, buffers);
    },
    point: (point, query, signal) => {
      const first = floorHour(query.now);
      const hours = Array.from({ length: HORIZON_HOURS }, (_, i) => addHours(first, i));
      return askPoint(point, query, hours, signal);
    },
    snapshotAt: async (point, query, t) => {
      const r = await askPoint(point, query, [floorHour(t)]);
      if (!r.ok) return r;
      const hour = r.value.value.hours[0];
      if (!hour) return ok(null);
      // An hour the forecast no longer has comes back with every model value empty.
      const known = Object.values(hour.shown).some((v) => v !== null);
      // Loaded on demand: only the catch log needs it, and it brings the species file along.
      return ok(known ? (await import('./snapshot.ts')).snapshotOf(hour, r.value.value) : null);
    },
    rank: async ({ query, outlookAt, from, maxDistanceKm, period }, signal) => {
      // At once with the list of spots: with a weak signal each wait in line is a second.
      void loadAll(needsOfPoint(outlookAt), query.now, signal);
      const all = await data.spots();
      if (!all.ok) return all;
      const spots = all.value
        .filter((s) => s.spot.mode === query.mode)
        .map((s) => ({ ...s, distanceKm: distanceKm(from.point, s.spot) }))
        .filter((s) => maxDistanceKm === null || s.distanceKm <= maxDistanceKm);
      const there = await pointNeeds(outlookAt, query.now, signal);
      const needs = joinNeeds(there, needsOfSpots(spots.map((s) => s.spot)));
      const r = await answer(needs, query.now, (id) => ({ type: 'rank', id, query, spots, period, outlookAt }), signal); // prettier-ignore
      if (!r.ok) return r;
      if (r.value.type !== 'rank') return err(appError('internal'));
      const value: Ranking = r.value.ranking;
      const freshness = oldest(needs, store);
      return freshness ? ok({ value, freshness, ...r.value.missing }) : err(appError('outsideCoverage'));
    },
  };
  return client;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const aborted = (signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) resolve();
    else signal.addEventListener('abort', () => resolve(), { once: true });
  });

type Missing = Pick<Loaded<unknown>, 'incomplete' | 'later'>;
/** What an answer made now has to do without, and may still come. */
function missingOf(needs: readonly Need[], store: DataStore): Missing {
  const loading = (kind: Need['kind']) =>
    needs.flatMap((n) => (n.kind === kind ? (store.get(n)?.loading ?? []) : []));
  const warnings = loading('warnings');
  const satellite = loading('satellite');
  // The warnings matter at once. The satellite is waited for whole: one new answer, not one for each tile.
  const coming = [...warnings, ...(satellite.length ? [Promise.all(satellite)] : [])];
  const incomplete = needs.some((n) => {
    const e = store.get(n);
    return !!e && !e.loading && (e.loadedAt === null || !!e.error?.retryable);
  });
  return { incomplete, ...(coming.length ? { later: Promise.race(coming) } : {}) };
}

/** An error only when nothing of some kind that the answer cannot do without could be read. */
function failureOf(needs: readonly Need[], store: DataStore): AppError | null {
  for (const kind of ['forecast', 'seafloor', 'coast'] as const) {
    const entries = needs.filter((n) => n.kind === kind).map((n) => store.get(n));
    if (entries.length === 0 || entries.some((e) => e?.payload)) continue;
    return entries.find((e) => e?.error)?.error ?? appError('internal');
  }
  return null;
}
/** The worst level, and of that level the oldest: the answer is only as fresh as that. */
function worst(list: readonly Freshness[]): Freshness | null {
  const rank = (f: Freshness) => FRESHNESS_LEVELS.indexOf(f.level);
  return list.reduce<Freshness | null>(
    (a, b) => (!a || rank(b) > rank(a) || (rank(b) === rank(a) && b.ageMs > a.ageMs) ? b : a),
    null,
  );
}
const freshnessFor = (ids: readonly ForecastTileId[], store: DataStore): Freshness | null =>
  worst(ids.flatMap((id) => store.get({ kind: 'forecast', id })?.freshness ?? []));
const oldest = (needs: readonly Need[], store: DataStore): Freshness | null =>
  freshnessFor(needs.flatMap((n) => (n.kind === 'forecast' ? [n.id] : [])), store); // prettier-ignore
