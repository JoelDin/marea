/** Turns numbers into message references. The words live in apps/web/src/score/messages.ts. */
import {
  type Explanation,
  type FactorId,
  type FactorResult,
  type GroundInput,
  type HourInput,
  type MessageRef,
  type SpeciesProfile,
  type StructureKind,
  type VetoReason,
  FACTOR_IDS,
  msg,
} from '@marea/shared';
import { scoringConfig } from '@marea/config';
import { lightPhase, moonIllumination } from '@marea/astro';
import { structureGrade } from './factors.ts';

export const FAVOURS_FROM = 0.8;
export const HURTS_TO = 0.4;
const PRO_FROM = FAVOURS_FROM;
const CON_TO = 0.6;
const MOST = 2;

/** What the sentence needs to know about the place and hour. */
export interface Facts {
  readonly profile: SpeciesProfile;
  readonly ground: GroundInput;
  readonly hour: HourInput;
  readonly depthNowM: number;
  /** -1 to 1, null where the shore does not matter. */
  readonly onshore: number | null;
  /** A harbour: the wave outside is not the one here. */
  readonly sheltered?: boolean;
}

/** Currents are in m/s whatever unit the user has for wind; fronts in °C per 10 km. */
const round1 = (v: number) => Math.round(v * 10) / 10;

function mainStructure(f: Facts): StructureKind | 'flat' {
  const strength = structureGrade(f.ground);
  const affinity = f.profile.structure.value;
  const [kind, best] = (Object.keys(affinity) as StructureKind[])
    .map((k) => [k, affinity[k] * (strength[k] ?? 0)] as const)
    .reduce((a, b) => (b[1] > a[1] ? b : a));
  return best < 0.25 ? 'flat' : kind;
}
const windRelation = (onshore: number | null): 'onshore' | 'cross' | 'offshore' | 'open' =>
  onshore === null
    ? 'open'
    : onshore >= Math.SQRT1_2
      ? 'onshore'
      : onshore <= -Math.SQRT1_2
        ? 'offshore'
        : 'cross';
const light = (h: HourInput) => lightPhase(h.sunAltitudeDeg, h.sunRising); // prettier-ignore

/** The number behind a factor, for the breakdown. */
export function valueMessage(id: FactorId, f: Facts, suitability: number | null): MessageRef {
  const h = f.hour;
  const missing = msg('factor.missing');
  if (suitability === null) return id === 'swell' && f.sheltered ? msg('factor.swell.value.inside') : missing;
  switch (id) {
    case 'temperature':
      return h.seaTemperatureC === null
        ? missing
        : msg('factor.temperature.value', { temperature: { kind: 'temperature', value: h.seaTemperatureC } });
    case 'tide':
      return h.tide === null ? missing : msg(`factor.tide.value.${h.tide.phase}`);
    case 'current':
      return h.currentMs === null
        ? missing
        : msg('factor.current.value', { speed: round1(h.currentMs) });
    case 'depth':
      return msg('factor.depth.value', { depth: { kind: 'depth', value: f.depthNowM } });
    case 'structure':
      return msg(`factor.structure.value.${mainStructure(f)}`);
    case 'seabed':
      return msg(`factor.seabed.value.${f.ground.seabed}`);
    case 'swell': {
      if (h.waveHeightM === null) return missing;
      const height = { kind: 'height', value: h.waveHeightM } as const;
      return h.wavePeriodS === null
        ? msg('factor.swell.value.height', { height })
        : msg('factor.swell.value.full', {
            height,
            period: { kind: 'number', value: Math.round(h.wavePeriodS) },
          });
    }
    case 'wind':
      return h.windMs === null
        ? missing
        : msg(`factor.wind.value.${windRelation(f.onshore)}`, { speed: { kind: 'speed', value: h.windMs } });
    case 'light':
      return msg(`factor.light.value.${light(h)}`);
    case 'pressureMoon': {
      const moon = {
        kind: 'percent',
        value: Math.round(100 * moonIllumination(h.moonPhase)),
      } as const;
      return h.pressureTrendHpa === null
        ? msg('factor.pressureMoon.value.moon', { moon })
        : msg('factor.pressureMoon.value.full', {
            moon,
            change: { kind: 'number', value: round1(h.pressureTrendHpa) },
          });
    }
    case 'chlorophyllFronts': {
      const chlorophyll = h.chlorophyll === null ? null : ({ kind: 'number', value: round1(h.chlorophyll) } as const);
      const front =
        h.temperatureFront === null
          ? null
          : ({ kind: 'number', value: round1(h.temperatureFront * 10) } as const);
      if (chlorophyll && front) return msg('factor.chlorophyllFronts.value.full', { chlorophyll, front });
      if (chlorophyll) return msg('factor.chlorophyllFronts.value.chlorophyll', { chlorophyll });
      return front ? msg('factor.chlorophyllFronts.value.front', { front }) : missing;
    }
    case 'season':
      return msg('factor.season.value', {
        share: { kind: 'percent', value: Math.round(100 * suitability) },
      });
  }
} // prettier-ignore

/** Noun phrase, singular, so that one or two of them fit the same template. */
function pro(id: FactorId, f: Facts): MessageRef {
  const h = f.hour;
  switch (id) {
    case 'temperature':
      return msg('explain.pro.temperature', {
        temperature: { kind: 'temperature', value: h.seaTemperatureC ?? 0 },
      });
    case 'tide':
      return msg(`explain.pro.tide.${h.tide?.phase ?? 'rising'}`);
    case 'depth':
      return msg('explain.pro.depth', { depth: { kind: 'depth', value: f.depthNowM } });
    case 'structure':
      return msg(`explain.pro.structure.${mainStructure(f)}`);
    case 'seabed':
      return msg(`explain.pro.seabed.${f.ground.seabed}`);
    case 'swell':
      return msg('explain.pro.swell', { height: { kind: 'height', value: h.waveHeightM ?? 0 } });
    case 'light':
      return msg(`explain.pro.light.${light(h)}`);
    case 'current':
    case 'wind':
    case 'pressureMoon':
    case 'chlorophyllFronts':
    case 'season':
      return msg(`explain.pro.${id}`);
  }
}

/** Full clause, so that grammar is never put together from pieces. */
function con(id: FactorId, f: Facts): MessageRef {
  const { hour: h, profile: p } = f;
  switch (id) {
    case 'temperature': {
      const value = h.seaTemperatureC ?? 0;
      const [low, high] = p.temperatureC.preferred.value;
      const variant = value < low ? 'cold' : value > high ? 'warm' : 'falling';
      return msg(`explain.con.temperature.${variant}`, { temperature: { kind: 'temperature', value } });
    }
    case 'tide':
      return msg(`explain.con.tide.${h.tide?.phase ?? 'slackLow'}`);
    case 'current': {
      const value = h.currentMs ?? 0;
      return msg(`explain.con.current.${value < p.currentMs.value[0] ? 'weak' : 'strong'}`, {
        speed: round1(value),
      });
    }
    case 'depth':
      return msg(
        `explain.con.depth.${f.depthNowM < p.depthM.anglerUseful.value[0] ? 'shallow' : 'deep'}`,
        { depth: { kind: 'depth', value: f.depthNowM } },
      );
    case 'structure':
      return msg(`explain.con.structure.${mainStructure(f) === 'flat' ? 'flat' : 'slight'}`);
    case 'seabed':
      return msg(`explain.con.seabed.${f.ground.seabed}`);
    case 'swell': {
      const value = h.waveHeightM ?? 0;
      const { idealLow, idealHigh } = p.swellHsM.value;
      const variant = value > idealHigh ? 'rough' : value < idealLow ? 'calm' : 'period';
      return msg(`explain.con.swell.${variant}`, { height: { kind: 'height', value } });
    }
    case 'wind': {
      const value = h.windMs ?? 0;
      const variant = value > p.wind.value.idealMaxMs ? 'strong' : 'direction';
      return msg(`explain.con.wind.${variant}`, { speed: { kind: 'speed', value } });
    }
    case 'light':
      return msg(`explain.con.light.${light(h)}`);
    case 'pressureMoon':
    case 'chlorophyllFronts':
    case 'season':
      return msg(`explain.con.${id}`);
  }
} // prettier-ignore

/** Up to two reasons on each side: for, by weight; against, by points lost. */
export function explain(factors: readonly FactorResult[], f: Facts): Explanation {
  const order = (a: FactorResult, b: FactorResult) => FACTOR_IDS.indexOf(a.id) - FACTOR_IDS.indexOf(b.id);
  const known = factors.filter((x) => x.suitability !== null);
  const enclosed = f.ground.exposure < scoringConfig().confidence.enclosedExposure;
  const pros = known
    // In enclosed water the figure is that of the open sea outside: no reason to praise it.
    .filter((x) => x.suitability! >= PRO_FROM && !(x.id === 'swell' && enclosed))
    .sort((a, b) => b.weight - a.weight || order(a, b))
    .slice(0, MOST)
    .map((x) => pro(x.id, f));
  const cons = known
    .filter((x) => x.suitability! <= CON_TO && x.pointsLost > 0)
    .sort((a, b) => b.pointsLost - a.pointsLost || order(a, b))
    .slice(0, MOST)
    .map((x) => con(x.id, f));
  const template = pros.length ? (cons.length ? 'prosCons' : 'pros') : cons.length ? 'cons' : 'average';
  return { template, species: f.profile.id, pros, cons };
}
export const explainVeto = (veto: VetoReason, profile: SpeciesProfile): Explanation => ({
  template: 'vetoed',
  species: profile.id,
  pros: [],
  cons: [msg(`explain.veto.${veto}`)],
});
