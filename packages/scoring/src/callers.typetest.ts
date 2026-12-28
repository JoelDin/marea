/**
 * Never runs: `tsc` checks it. One small caller per domain contract, written the way its builder and its users
 * need it. If a frozen type cannot do the job, this file stops compiling.
 */
import {
  type ForecastTile,
  type GroundInput,
  type GroundTileId,
  type HourInput,
  type HourVerdict,
  type LatLon,
  type PointAnswer,
  type RankCandidate,
  type RankedSpot,
  type Ranking,
  type RegulationsConfig,
  type SafetyInput,
  type SafetyResult,
  type ScoreFrame,
  type ScoreQuery,
  type ShownValues,
  type SpeciesId,
  type TideSeries,
  type TidesApi,
  type AstroApi,
  type BathymetryApi,
  type GroundSources,
  type UtcMs,
  type WarningsReport,
  type WorkerRequest,
  type WorkerResponse,
  FORECAST_GROUPS,
  HORIZON_HOURS,
  HOUR,
  addHours,
  floorHour,
  frameTransfers,
  nodeCentre,
  packFlags,
  seasonState,
  unpackFlags,
  validUntil,
} from '@marea/shared';
import { regulationsFor } from '@marea/config';
import { assessSafety, recommend, safetyOutlook, warningsAt, worstOfNodes } from '@marea/safety';
import { findWindows, homeAnswer, orderSpecies, rankSpots, scorePlace, structureStrength } from './index.ts';

declare const tides: TidesApi;
declare const astro: AstroApi;

interface Loaded {
  readonly ground: GroundInput;
  readonly at: LatLon;
  readonly origin: 'live' | 'sample';
  readonly series: TideSeries;
  readonly warnings: WarningsReport;
  readonly nodes: readonly { readonly weight: number; readonly cell: LatLon; readonly tile: ForecastTile }[];
  /** Read from the tiles by the scoring builder. */
  readonly hourOf: (node: number, t: UtcMs) => HourInput;
  readonly safetyHoursOf: (node: number, t: UtcMs) => SafetyInput['hours'];
  readonly shownAt: (t: UtcMs) => ShownValues;
}

/** B3: everything the worker does for one place, from tiles to the answer sent to the page. */
export function pointCaller(l: Loaded, query: ScoreQuery, species: readonly SpeciesId[]): PointAnswer {
  const first = floorHour(query.now);
  const judged = Array.from({ length: HORIZON_HOURS }, (_, i) => {
    const t = addHours(first, i);
    const inputs = l.nodes.map((n, k): SafetyInput => ({
      t,
      mode: query.mode,
      exposure: l.ground.exposure,
      cell: n.cell,
      hours: l.safetyHoursOf(k, t),
      warnings: warningsAt(l.warnings, l.at, t),
      warningsChecked: l.warnings.status === 'available',
      forecastExpired: false,
      leadHours: 0,
    }));
    const safety: SafetyResult = worstOfNodes(inputs.map(assessSafety));
    const verdicts = species.map((id): HourVerdict => {
      const result = scorePlace(
        {
          ground: l.ground,
          nodes: l.nodes.map((n, k) => ({ weight: n.weight, hour: l.hourOf(k, t) })),
          quality: {
            oceanDistanceKm: 16.2, cellAcrossLand: false, horizonHours: i, ageFraction: 0, tideSource: 'port',
            inGalicia: true,
          }, // prettier-ignore
        },
        id,
        query.mode,
      );
      const recommendation = recommend({
        mode: query.mode,
        safety,
        season: seasonState(regulationsFor(id), id, t),
        result,
        sunUp: astro.sunAt(l.at, t).altitudeDeg > 0,
        horizonHours: (t - first) / HOUR,
        forecastExpired: false,
      });
      return { t, result, recommendation };
    });
    const waves = l.nodes.map((_, k) => l.hourOf(k, t).waveHeightM).filter((h) => h !== null);
    const waveHeightM = waves.length ? Math.max(...waves) : null;
    return {
      t,
      input: l.hourOf(0, t),
      shown: l.shownAt(t),
      verdicts: orderSpecies(verdicts),
      safety,
      waveHeightM,
    };
  });
  const outlook = safetyOutlook(judged, l.ground.exposure);
  const windows = findWindows(
    judged.flatMap((h) => h.verdicts.slice(0, 1)),
    outlook,
    3,
  );
  const header = l.nodes[0]!.tile.header;
  const cell = header.groups.waves.sources[0];
  return {
    point: l.at,
    movedKm: 0,
    ground: l.ground,
    satellite: { chlorophyllDate: null, frontDate: null },
    provenance: {
      ocean: null,
      weather: null,
      waves: cell
        ? { group: 'waves', cell, distanceKm: 16.2, acrossLand: cell.acrossLand, fetchedAt: query.now }
        : null,
    },
    hours: judged,
    windows,
    outlook,
    origin: l.origin,
    validUntil: validUntil(
      query.now,
      FORECAST_GROUPS.flatMap((kind) => {
        const { fetchedAt } = header.groups[kind];
        return fetchedAt === null ? [] : [{ kind, fetchedAt }];
      }),
    ),
  };
}

/** B3: the week ranking and the first answer. */
export function rankCaller(
  candidates: readonly RankCandidate[],
  answerFor: (c: RankCandidate) => PointAnswer,
  here: PointAnswer,
  now: UtcMs,
): Ranking {
  const rows = candidates.flatMap((c) => {
    const answer = answerFor(c);
    const best = answer.hours.flatMap((h) => h.verdicts.slice(0, 1)).find((v) => v.recommendation.allowed);
    return best?.result.kind === 'scored'
      ? [
          {
            id: c.spot.id,
            score: best.result.score,
            distanceKm: c.distanceKm,
            c,
            best,
            result: best.result,
            answer,
          },
        ]
      : [];
  });
  const { spots, groupSizes } = rankSpots(rows);
  const ranked = spots.map((s): RankedSpot => ({
    spot: s.c.spot,
    distanceKm: s.distanceKm,
    t: s.best.t,
    result: s.result,
    recommendation: s.best.recommendation,
    search: s.answer.windows,
    tieGroup: s.tieGroup,
  }));
  const excluded = { danger: candidates.length - rows.length };
  const answer = homeAnswer({
    ranked, groupSizes, excluded, outlook: here.outlook, candidates, coastalWarning: false, now,
  }); // prettier-ignore
  return { ranked, groupSizes, excluded, answer, validUntil: here.validUntil };
}

/** B3 writes a frame, B4 reads its flags. */
export function frameCaller(request: Extract<WorkerRequest, { type: 'grid' }>): WorkerResponse {
  const cells = 4;
  const frame: ScoreFrame = {
    epoch: request.epoch,
    grid: request.grid,
    t: request.hours[0]!,
    score: new Uint8Array(cells),
    confidence: new Uint8Array(cells),
    flags: new Uint8Array(cells).fill(packFlags(null, 'danger', true, true)),
    species: request.query.species === 'any' ? new Uint8Array(cells) : null,
    drawn: null,
    partial: false,
    validUntil: validUntil(request.query.now, []),
  };
  const { safety, outOfReach, notRecommended } = unpackFlags(frame.flags[0]!);
  void [safety === 'danger' && outOfReach, notRecommended, frameTransfers(frame), request.query.methods];
  return { type: 'frame', frame };
}

/** B1: tides as the server and the sheet need them. */
export function tideCaller(series: TideSeries, t: UtcMs, at: LatLon) {
  const model = tides.turnsFromModel([], { mean30d: 0 as never, mslAboveLat: 2.1, shiftMinutes: 29 });
  return [
    tides.tideAt(series, t)?.phase,
    tides.tideCoefficient(series, t),
    tides.nearestTidePort(at)?.id,
    tides.estimateShift(model, model),
  ];
}
/** B2: one tile, and the strength used to choose spots. */
export async function groundCaller(api: BathymetryApi, id: GroundTileId, sources: GroundSources, now: UtcMs) {
  const { seafloor, coast } = await api.buildGroundTiles(id, sources, now);
  const strength = structureStrength({
    slopeDeg: 3, reliefNearM: 2, reliefWideM: null, headland: 0.5, seabed: 'rock', shoreDistanceM: 200,
  }); // prettier-ignore
  return [seafloor.depth, coast.exposure, Math.max(strength.reef ?? 0, strength.dropOff ?? 0), nodeCentre];
}
export type RulesAreData = RegulationsConfig['regulations'][number];
