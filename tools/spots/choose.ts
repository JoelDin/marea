import { type Window, cellCentre, cellIndex, distanceTo, windowOf } from '@marea/bathymetry';
import {
  type FishingMode,
  GALICIA_BOUNDS,
  type LatLon,
  type Place,
  type StructureKind,
  distanceKm,
} from '@marea/shared';
import { closedPortAt } from '@marea/config';
import { structureStrength } from '@marea/scoring';
import { type Facts, type FactsAt } from './ground.ts';
import { type Footing } from './footing.ts';

export interface Candidate extends LatLon {
  readonly mode: FishingMode;
  readonly facts: Facts;
  /** Shore: the named place. Boat: the nearest cape, island or port. */
  readonly place: Place;
  /** Boat only: the most marked kind of relief. */
  readonly feature: Exclude<StructureKind, 'headland'> | null;
}

/**
 * How marked the relief is, without the ceiling of the scoring ramps: 1 is about the 99th percentile of Galician
 * water under 100 m. With a ceiling, a third of the coast would tie and the first cell would win.
 */
export function relief(f: Facts): Record<Exclude<StructureKind, 'headland'>, number> {
  const { slopeDeg, reliefNearM, reliefWideM, seabed } = f.seafloor;
  const near = reliefNearM ?? 0;
  return {
    dropOff: (slopeDeg ?? 0) / 4.3,
    reef: (Math.max(0, near) / 6.6) * (seabed === 'rock' ? 1 : 0.7),
    channel: Math.max(-near / 6.6, -(reliefWideM ?? 0) / 16.6, 0),
  };
}
const reliefSum = (f: Facts) => Object.values(relief(f)).reduce((a, b) => a + b, 0);

/** Cells of the box in one grid, with the distance to land that can be reached on foot. */
export interface Coast {
  readonly window: Window;
  /** Metres to the mainland or to an island with a town; Infinity elsewhere. */
  readonly onFootM: Float32Array;
}
export function reachableCoast(isLand: (p: LatLon) => boolean, towns: readonly LatLon[]): Coast {
  const window = windowOf(GALICIA_BOUNDS, 0);
  const { rows, cols } = window;
  const land = new Uint8Array(rows * cols);
  for (let k = 0; k < land.length; k++) land[k] = isLand(cellCentre(window, k)) ? 1 : 0;
  const reached = new Uint8Array(rows * cols);
  const queue: number[] = [];
  const add = (k: number) => {
    if (k < 0 || !land[k] || reached[k]) return;
    reached[k] = 1;
    queue.push(k);
  };
  for (const t of towns) add(cellIndex(window, t));
  while (queue.length > 0) {
    const k = queue.pop()!;
    const col = k % cols;
    if (col > 0) add(k - 1);
    if (col < cols - 1) add(k + 1);
    if (k >= cols) add(k - cols);
    if (k < cols * (rows - 1)) add(k + cols);
  }
  return { window, onFootM: distanceTo(reached, window).distance };
}

/**
 * The rules, seasons and closed zones of the app are those of Galicia: nothing east of the Eo or south of the Miño.
 * The banks of the Eo are told apart by their nearest town.
 */
const GALICIAN_SEA = { south: 41.862, east: -7.03 } as const;
const inGalicia = (p: LatLon, towns: readonly Place[]) =>
  p.lat >= GALICIAN_SEA.south &&
  p.lon <= GALICIAN_SEA.east &&
  !ASTURIAN.includes(nearestOf(p, towns)?.name ?? '');
const STATE_PORTS = ['A Coruña', 'Ferrol', 'Vigo', 'Marín', 'Vilagarcía de Arousa'];
const ASTURIAN = ['Castropol', 'Vegadeo', 'Tapia de Casariego'];
const nearestOf = (p: LatLon, towns: readonly Place[]): Place | undefined =>
  towns.reduce<Place | undefined>((a, b) => (!a || distanceKm(b, p) < distanceKm(a, p) ? b : a), undefined);

const SHORE = {
  /** Casting distance: beyond it the app does not rank shore spots. */
  reachM: 300,
  /**
   * Near enough to be the place that the name says. With 1 km for beaches, Esteiro (Xove) was scored at the other end
   * of its bay, facing another way.
   */
  fromNameKm: 0.5,
  /** Always under water, and no deeper than a cast can use. */
  depthM: [0.5, 40],
  /** Inner rías are left out, but not harbours: that is where people fish in winter. */
  leastExposure: 0.1,
  /** With an islet nearer than the mainland, only a cast from the mainland this short makes it a shore spot. */
  besideIsletM: 120,
  /** Names are placed by hand on the map, some metres off. */
  nameOnFootM: 40,
  apartKm: 1,
  /** Places of one kind are spread wider, so that one name after another does not repeat the same coast. */
  sameKindApartKm: 2.5,
  /**
   * Village harbours are added to the coast already chosen, and take nobody's place. A quay and the cape beside it
   * are two places: one is where people go when the sea is up at the other.
   */
  harbourApartKm: { port: 0.6, other: 0.25 },
} as const;
/**
 * Quays of commercial harbours, marinas and the like: named like ports, but nobody may fish there.
 */
const NOT_FOR_FISHING =
  /tran?satl[aá]ntic|transversal|calvo sotelo|ladreda|corvaceiras|comercial|ferroviari|d[aá]rsena|deportiv|club|pasaxeir|pesquer|aduana|frontera|fronteira|besada/i;
/** The gazetteer files a few quays as beaches. */
const QUAY = /^(muelle|peirao)\b/i;
const KIND_ORDER = ['cape', 'beach', 'port', 'inlet', 'island'] as const;

export function shoreCandidates(
  places: readonly Place[],
  coast: Coast,
  at: FactsAt,
  footing: (p: LatLon) => Footing,
): Candidate[] {
  const towns = places.filter((p) => p.kind === 'town');
  const found: (Candidate & { readonly interest: number })[] = [];
  for (const place of places) {
    if (!KIND_ORDER.some((k) => k === place.kind) || NOT_FOR_FISHING.test(place.name)) continue;
    if (place.kind !== 'port' && QUAY.test(place.name)) continue;
    if (place.kind === 'port' && closedPortAt(place)) continue;
    // Quays of the State ports, whose rules we have not found.
    if (QUAY.test(place.name) && STATE_PORTS.includes(nearestOf(place, towns)?.name ?? '')) continue;
    // An islet beside the coast is not a place to stand. Only islands joined to land, or with a town, count.
    const own = cellIndex(coast.window, place);
    if (own < 0 || (place.kind === 'island' && coast.onFootM[own]! > 0)) continue;
    // Nor is any other name that belongs to an islet: it would send people across the channel.
    const there = footing(place);
    if (there.isletM < there.onFootM && there.onFootM > SHORE.nameOnFootM) continue;
    const within = SHORE.fromNameKm;
    let best: (Candidate & { readonly interest: number }) | null = null;
    let bestValue = -1;
    for (const p of cellsAround(coast.window, place, within)) {
      if (coast.onFootM[cellIndex(coast.window, p)]! > SHORE.reachM) continue;
      const facts = at(p);
      if (!facts || facts.coast.state !== 'sea' || facts.coast.zone !== 'none') continue;
      if (facts.coast.shoreDistanceM > SHORE.reachM) continue;
      if (place.kind !== 'port' && facts.coast.exposure < SHORE.leastExposure) continue;
      const { onFootM, isletM } = footing(p);
      if (onFootM > SHORE.reachM || (isletM < onFootM && onFootM > SHORE.besideIsletM)) continue;
      const { depth } = facts.seafloor;
      if (depth === null || depth < SHORE.depthM[0] || depth > SHORE.depthM[1]) continue;
      // The relief decides; between similar cells, the one nearer the name.
      const interest = reliefSum(facts);
      const value = interest - 0.6 * (distanceKm(p, place) / within);
      if (value > bestValue || best === null) {
        best = { ...p, mode: 'shore', facts, place, feature: null, interest };
        bestValue = value;
      }
    }
    if (best && inGalicia(best, towns)) found.push(best);
  }
  // Turns by kind: the best cape, the best beach, the best port... so that no kind crowds out the others.
  const queues = KIND_ORDER.map((kind) =>
    found
      .filter((c) => c.place.kind === kind && !isVillageHarbour(c.place))
      .sort((a, b) => rank(b) - rank(a) || a.place.id.localeCompare(b.place.id)),
  );
  const kept: Candidate[] = [];
  for (let turn = 0; queues.some((q) => turn < q.length); turn++) {
    for (const q of queues) {
      const c = q[turn];
      if (!c) continue;
      const clash = kept.some((k) => {
        const km = distanceKm(k, c);
        return km < (k.place.kind === c.place.kind ? SHORE.sameKindApartKm : SHORE.apartKm);
      });
      if (!clash) kept.push(c);
    }
  }
  for (const c of found.filter((c) => isVillageHarbour(c.place)).sort((a, b) => rank(b) - rank(a)))
    if (
      kept.every((k) => distanceKm(k, c) >= SHORE.harbourApartKm[k.place.kind === 'port' ? 'port' : 'other'])
    )
      kept.push(c);
  return kept;
}
/** From OpenStreetMap, because the national gazetteer lacks them. */
const isVillageHarbour = (p: Place) => p.kind === 'port' && p.id.startsWith('osm-');
/** Order inside a kind: marked relief, then open water, and for capes how far they stick out. */
const rank = (c: Candidate & { readonly interest: number }): number =>
  c.interest + c.facts.coast.exposure + (c.place.kind === 'cape' ? (c.facts.coast.headland ?? 0) : 0);

function* cellsAround(w: Window, p: LatLon, km: number): Generator<LatLon> {
  const dLat = km / 111.32;
  const dLon = dLat / Math.cos((p.lat * Math.PI) / 180);
  const box = windowOf(
    { north: p.lat + dLat, south: p.lat - dLat, west: p.lon - dLon, east: p.lon + dLon },
    w.level,
  );
  for (let k = 0; k < box.rows * box.cols; k++) {
    const c = cellCentre(box, k);
    if (distanceKm(c, p) <= km && cellIndex(w, c) >= 0) yield c;
  }
}

const BOAT = {
  offshoreM: [300, 22_000],
  depthM: [5, 100],
  leastStrength: 0.6,
  apartKm: 1.5,
  perBox: 6,
  boxDegrees: 0.25,
} as const;
/**
 * Two EMODnet surveys meet at 42.838 to 42.844 N, west of the coast, up to 4 m apart. The step looks like a drop-off
 * and is not one. Measured on 2026-12-27.
 */
const SEAM = { south: 42.834, north: 42.848, east: -9.05 } as const;

export function boatCandidates(places: readonly Place[], window: Window, at: FactsAt): Candidate[] {
  const landmarks = places.filter(
    (p) => p.kind === 'cape' || p.kind === 'island' || (p.kind === 'port' && !isVillageHarbour(p)),
  );
  const towns = places.filter((p) => p.kind === 'town');
  const found: (Omit<Candidate, 'place'> & { readonly interest: number })[] = [];
  const marked = (p: LatLon) => {
    const facts = at(p);
    if (!facts || facts.coast.state !== 'sea') return null;
    const strength = structureStrength({ ...facts.seafloor, ...facts.coast });
    return { facts, strength: Math.max(strength.dropOff ?? 0, strength.reef ?? 0, strength.channel ?? 0) };
  };
  const step = { lat: rowStep(window), lon: rowStep(window) };
  for (let k = 0; k < window.rows * window.cols; k++) {
    const p = cellCentre(window, k);
    if (p.lat > SEAM.south && p.lat < SEAM.north && p.lon < SEAM.east) continue;
    if (!inGalicia(p, towns)) continue;
    const here = marked(p);
    if (!here || here.strength < BOAT.leastStrength || here.facts.coast.zone !== 'none') continue;
    const { depth } = here.facts.seafloor;
    const off = here.facts.coast.shoreDistanceM;
    if (depth === null || depth < BOAT.depthM[0] || depth > BOAT.depthM[1]) continue;
    if (off < BOAT.offshoreM[0] || off > BOAT.offshoreM[1]) continue;
    // One odd sounding makes a single marked cell. Real relief also shows in most cells around it.
    let support = 0;
    let highest = true;
    const kinds = relief(here.facts);
    const interest = Math.max(...Object.values(kinds));
    for (let q = 0; q < 9 && highest; q++) {
      if (q === 4) continue;
      const beside = marked({
        lat: p.lat + (1 - Math.floor(q / 3)) * step.lat,
        lon: p.lon + ((q % 3) - 1) * step.lon,
      });
      if (!beside) continue;
      if (beside.strength >= BOAT.leastStrength / 2) support++;
      if (Math.max(...Object.values(relief(beside.facts))) > interest) highest = false;
    }
    if (!highest || support < 5) continue;
    const feature = (Object.keys(kinds) as (keyof typeof kinds)[]).reduce((a, b) =>
      kinds[b] > kinds[a] ? b : a,
    );
    found.push({ ...p, mode: 'boat', facts: here.facts, feature, interest });
  }
  found.sort((a, b) => b.interest - a.interest || b.lat - a.lat || a.lon - b.lon);
  const kept: Candidate[] = [];
  const perBox = new Map<string, number>();
  for (const c of found) {
    const box = `${Math.floor(c.lat / BOAT.boxDegrees)},${Math.floor(c.lon / BOAT.boxDegrees)}`;
    if ((perBox.get(box) ?? 0) >= BOAT.perBox) continue;
    if (kept.some((k) => distanceKm(k, c) < BOAT.apartKm)) continue;
    const place = landmarks.reduce((a, b) => (distanceKm(b, c) < distanceKm(a, c) ? b : a));
    kept.push({ ...c, place });
    perBox.set(box, (perBox.get(box) ?? 0) + 1);
  }
  return kept;
}
const rowStep = (w: Window) => cellCentre(w, 0).lat - cellCentre(w, w.cols).lat;
