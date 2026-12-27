/**
 * The job queue of the worker, without anything of the browser: messages come in through `handle`, answers go out
 * through `post`. The worker file only connects the two. See section 2.6 of docs/ARCHITECTURE.md.
 */
import {
  type AppError,
  type ScoreFrame,
  type WorkerData,
  type WorkerRequest,
  type WorkerResponse,
  appError,
  decodeCoastTile,
  decodeForecastTile,
  decodeSeafloorTile,
  frameTransfers,
  groundLevelFor,
  gunzipBytes,
} from '@marea/shared';
import { Cancelled, answerPoint, answerRank, verdictEnd } from './answers.ts';
import { type Cells, gridCells } from './cells.ts';
import { NO_SPECIES, computeHour } from './kernel.ts';
import { speciesFor } from './place.ts';
import { ScoreData, Sea } from './sea.ts';

type GridRequest = Extract<WorkerRequest, { type: 'grid' }>;
/** Buffers waiting to be used again; more than this are left to the garbage collector. */
const MAX_POOL = 64;

export interface Engine {
  readonly handle: (request: WorkerRequest) => void;
  /** Resolves when nothing is running. For tests. */
  readonly idle: () => Promise<void>;
}

/** Prepares a finished frame for the screen, in buffers from `take` that come back with the frame. */
export type DrawFrame = (
  frame: ScoreFrame,
  take: (bytes: number) => Uint8Array<ArrayBuffer>,
) => ScoreFrame['drawn'];

/** `nextTurn` must let the message queue run: a MessageChannel in the browser, setImmediate in Node. */
export function createEngine(
  post: (response: WorkerResponse, transfer: ArrayBuffer[]) => void,
  nextTurn: () => Promise<void>,
  draw: DrawFrame = () => null,
): Engine {
  const data = new ScoreData();
  const cancelled = new Set<number>();
  const pool = new Map<number, ArrayBuffer[]>();
  let epoch = -1;
  let sea: Sea | null = null;
  /** Tiles still being unpacked: questions wait for those that arrived before them. */
  let unpacking: Promise<void> = Promise.resolve();
  const jobs = new Set<Promise<void>>();
  let queue: Promise<void> = Promise.resolve();

  const seaAt = (now: Sea['now']): Sea => {
    if (!sea || sea.now !== now || sea.revision !== data.revision) sea = new Sea(data, now);
    return sea;
  };
  const take = (n: number): Uint8Array<ArrayBuffer> =>
    new Uint8Array(pool.get(n)?.pop() ?? new ArrayBuffer(n));

  async function store(d: WorkerData): Promise<void> {
    switch (d.kind) {
      case 'forecast':
      case 'seafloor':
      case 'coast': {
        // No bytes at all = the page asked and there is no such tile, so nobody should wait for it.
        const bytes = d.bytes.byteLength === 0 ? null : await gunzipBytes(new Uint8Array(d.bytes));
        if (d.kind === 'forecast') data.forecast.set(d.id, bytes ? decodeForecastTile(bytes) : 'absent');
        else if (d.kind === 'seafloor') data.seafloor.set(d.id, bytes ? decodeSeafloorTile(bytes) : 'absent');
        else data.coast.set(d.id, bytes ? decodeCoastTile(bytes) : 'absent');
        break;
      }
      case 'tides':
        data.tides.set(ScoreData.tideKey(d.series), d.series);
        break;
      case 'satellite':
        data.satellite.set(d.tile.id, d.tile);
        break;
      case 'warnings':
        data.warnings = d.report;
        break;
    }
    data.touch();
  }
  const dataId = (d: WorkerData): string => {
    switch (d.kind) {
      case 'forecast':
      case 'seafloor':
      case 'coast':
        return d.id;
      case 'tides':
        return ScoreData.tideKey(d.series);
      case 'satellite':
        return d.tile.id;
      case 'warnings':
        return 'warnings';
    }
  };

  async function runGrid(request: GridRequest): Promise<void> {
    const { query, grid, hours } = request;
    const current = () => request.epoch === epoch;
    if (!current()) return;
    let cells: Cells | null = null;
    for (const t of hours) {
      const now = seaAt(query.now);
      if (!cells || cells.sea !== now) cells = gridCells(now, query.mode, grid, groundLevelFor(grid.k), request.spots);
      const n = cells.count;
      const frame: ScoreFrame = {
        epoch: request.epoch,
        grid,
        t,
        score: take(n),
        confidence: take(n),
        flags: take(n),
        species: query.species === 'any' ? take(n).fill(NO_SPECIES) : null,
        drawn: null,
        partial: cells.partial,
        validUntil: verdictEnd(query.now, cells.nodes),
      };
      computeHour(cells, t, speciesFor(query, t), frame);
      const ready = { ...frame, drawn: draw(frame, take) };
      post({ type: 'frame', frame: ready }, frameTransfers(ready));
      await nextTurn();
      if (!current()) return;
    }
  } // prettier-ignore

  const failed = (id: number | null, error: AppError) => post({ type: 'failed', id, error }, []);
  /** Points and rankings one after another; grid jobs replace each other and do not wait for them. */
  function run(id: number | null, job: () => Promise<void>): void {
    const ready = unpacking;
    const task = async () => {
      await ready;
      try {
        if (id === null || !cancelled.has(id)) await job();
      } catch (e) {
        if (!(e instanceof Cancelled)) {
          console.error(e);
          failed(id, appError('internal'));
        }
      }
      if (id !== null) cancelled.delete(id);
    };
    const p = id === null ? task() : (queue = queue.then(task));
    jobs.add(p);
    void p.finally(() => jobs.delete(p));
  }
  const pauseFor = (id: number) => async () => {
    await nextTurn();
    return !cancelled.has(id);
  };

  function handle(request: WorkerRequest): void {
    switch (request.type) {
      case 'data': {
        const { data: d } = request;
        const before = unpacking;
        const one = store(d).catch(() => post({ type: 'dataRejected', kind: d.kind, id: dataId(d) }, []));
        unpacking = Promise.all([before, one]).then(() => undefined);
        break;
      }
      case 'dropData':
        void unpacking.then(() => {
          for (const id of request.ids) {
            if (request.kind === 'warnings') data.warnings = null;
            else data[request.kind].delete(id);
          }
          data.touch();
        });
        break;
      case 'grid':
        epoch = request.epoch;
        run(null, () => runGrid(request));
        break;
      case 'point': {
        const { id, query, point, hours } = request;
        run(id, async () => {
          const answer = await answerPoint(seaAt(query.now), query, point, hours, pauseFor(id));
          if (answer) post({ type: 'point', id, answer }, []);
          else failed(id, appError('outsideCoverage'));
        });
        break;
      }
      case 'rank': {
        const { id, query, spots, period, outlookAt } = request;
        run(id, async () => {
          const ranking = await answerRank(seaAt(query.now), query, spots, period, outlookAt, pauseFor(id));
          post({ type: 'rank', id, ranking }, []);
        });
        break;
      }
      case 'cancel':
        cancelled.add(request.id);
        break;
      case 'recycle':
        for (const b of request.buffers) {
          const list = pool.get(b.byteLength) ?? [];
          if (b.byteLength > 0 && list.length < MAX_POOL) pool.set(b.byteLength, [...list, b]);
        }
        break;
    }
  }
  return {
    handle,
    idle: async () => {
      await unpacking;
      while (jobs.size) await Promise.all(jobs);
    },
  };
}
