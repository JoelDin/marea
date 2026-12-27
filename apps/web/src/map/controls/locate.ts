import { type LatLon, EUROPE_BOUNDS, inBounds } from '@marea/shared';
import { create } from 'zustand';
import { useApp } from '../../app/store.ts';

export type LocateProblem = 'locationDenied' | 'locationUnavailable' | 'outsideCoverage';
interface LocateState {
  readonly status: 'idle' | 'asking' | 'found';
  /** Radius of the measurement, metres. */
  readonly accuracy: number | null;
  readonly problem: LocateProblem | null;
}
export const useLocate = create<LocateState>()(() => ({ status: 'idle', accuracy: null, problem: null }));

/** Asks once, only when the user presses the button. The position stays on the device. */
export function locate(onFound: (p: LatLon) => void): void {
  if (useLocate.getState().status === 'asking') return;
  const fail = (problem: LocateProblem) => useLocate.setState({ status: 'idle', problem });
  const { geolocation } = navigator as { geolocation?: Geolocation };
  if (!geolocation) return fail('locationUnavailable');
  useLocate.setState({ status: 'asking', problem: null });
  geolocation.getCurrentPosition(
    ({ coords }) => {
      const p = { lat: coords.latitude, lon: coords.longitude };
      if (!inBounds(p, EUROPE_BOUNDS)) return fail('outsideCoverage');
      useLocate.setState({ status: 'found', accuracy: coords.accuracy, problem: null });
      useApp.getState().setUserLocation(p);
      onFound(p);
    },
    (e) => fail(e.code === 1 ? 'locationDenied' : 'locationUnavailable'),
    { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
  );
}
