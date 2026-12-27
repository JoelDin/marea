import {
  type GeocodeAnswer,
  type LatLon,
  type Schema,
  DAY,
  parseOrThrow,
  zGeocodeAnswer,
} from '@marea/shared';
import { type Cached, type RevalidatingCache } from '../cache/revalidate.ts';
import { bytesJson, jsonBytes } from '../cache/store.ts';
import { searchOpenMeteo, searchPhoton } from '../upstream/geocoders.ts';
import { type Upstream } from '../upstream/http.ts';

/** "  Praia  de ESTEIRO " and "praia de esteiro" are one question. */
export const normaliseQuery = (q: string): string =>
  q.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

export class GeocodeService {
  readonly #cache: RevalidatingCache;
  readonly #upstream: Upstream;
  readonly #log: (message: string) => void;
  constructor(cache: RevalidatingCache, upstream: Upstream, log: (message: string) => void) {
    this.#cache = cache;
    this.#upstream = upstream;
    this.#log = log;
  }

  async search(
    q: string,
    near: LatLon,
    beforeLoad?: () => void,
  ): Promise<Cached & { readonly answer: GeocodeAnswer }> {
    // Only the square degree is sent on: enough to favour nearby places, and it does not tell where somebody is.
    const box = { lat: Math.floor(near.lat) + 0.5, lon: Math.floor(near.lon) + 0.5 };
    const got = await this.#cache.get({
      kind: 'geocode',
      key: `${normaliseQuery(q)}|${box.lat}|${box.lon}`,
      schema: zGeocodeAnswer,
      soft: 7 * DAY,
      hard: 30 * DAY,
      beforeLoad,
      load: async () => {
        try {
          return jsonBytes({ results: await searchPhoton(this.#upstream, normaliseQuery(q), box) });
        } catch (e) {
          this.#log(`geocode: Photon: ${String(e)}`);
          return jsonBytes({ results: await searchOpenMeteo(this.#upstream, normaliseQuery(q)) });
        }
      },
    });
    const answer = parseOrThrow(
      zGeocodeAnswer as Schema<GeocodeAnswer>,
      bytesJson(got.body),
      'cached places',
    );
    return { ...got, answer };
  }
}
