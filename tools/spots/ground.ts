import {
  GROUND_STATE,
  type LatLon,
  NO_BEARING,
  SEABED_CLASSES,
  SEAFLOOR_LAYERS,
  type SpotsCoast,
  type SpotsSeafloor,
  ZONE_STATE,
  decodeDepth,
  groundState,
  zoneState,
} from '@marea/shared';
import { type GroundAt } from '../ground/committed.ts';

export type SeafloorFacts = SpotsSeafloor['spots'][string];
export type CoastFacts = SpotsCoast['spots'][string];
export interface Facts {
  readonly seafloor: SeafloorFacts;
  readonly coast: CoastFacts;
}

const tidy = (v: number, digits: number) => Number(v.toFixed(digits));

/** What the level 0 tile says about one water cell. Null on land. */
export function factsOf(g: GroundAt | null): Facts | null {
  if (!g) return null;
  const { index: i, seafloor: s, coast: c } = g;
  const state = groundState(c.state[i]!);
  if (state === GROUND_STATE.land) return null;
  const zone = zoneState(c.state[i]!);
  return {
    seafloor: {
      depth: decodeDepth(s.depth[i]!),
      slopeDeg: tidy(s.slope[i]! * SEAFLOOR_LAYERS.slope.step, 2),
      reliefNearM: tidy(s.reliefNear[i]! * SEAFLOOR_LAYERS.reliefNear.step, 2),
      reliefWideM: tidy(s.reliefWide[i]! * SEAFLOOR_LAYERS.reliefWide.step, 1),
      seabed: SEABED_CLASSES[s.seabed[i]!]!,
      smoothed: s.header.smoothedSource,
      depthSource: s.header.depthSource,
    },
    coast: {
      state: state === GROUND_STATE.sea ? 'sea' : 'drying',
      zone: zone === ZONE_STATE.closed ? 'closed' : zone === ZONE_STATE.margin ? 'margin' : 'none',
      shoreDistanceM: c.shoreDistance[i]! * 100,
      toShore: c.shoreBearing[i] === NO_BEARING ? null : c.shoreBearing[i]! * 1.5,
      exposure: tidy(c.exposure[i]! / 255, 3),
      headland: tidy(c.headland[i]! / 255, 3),
      maskFromDepth: c.header.maskSource === 'depthSign',
    },
  };
}

/** Same facts for a position written in spots.json. */
export type FactsAt = (p: LatLon) => Facts | null;
