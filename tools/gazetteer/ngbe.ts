import { type LatLon } from '@marea/shared';

export interface NamedPlace extends LatLon {
  readonly id: string;
  /** The first name is the official one. */
  readonly names: readonly string[];
}

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescape = (text: string) =>
  text
    .replace(/&(?:#(\d+)|(\w+));/g, (all, code: string | undefined, name: string | undefined) =>
      code ? String.fromCodePoint(Number(code)) : (ENTITIES[name ?? ''] ?? all),
    )
    .replace(/\s+/g, ' ')
    .trim();

/** Reads the few tags needed from an INSPIRE geographical names answer. Entries without a point are left out. */
export function parseNamedPlaces(xml: string): NamedPlace[] {
  if (!xml.includes('<wfs:FeatureCollection')) throw new Error('not a feature collection');
  return xml
    .split('<wfs:member>')
    .slice(1)
    .flatMap((member) => {
      const id = /<base:localId>([^<]+)</.exec(member)?.[1];
      const [lat, lon] = (/<gml:pos[^>]*>([^<]+)</.exec(member)?.[1] ?? '').trim().split(/\s+/).map(Number);
      const names = member
        .split('<gn:GeographicalName>')
        .slice(1)
        .map((part) => ({
          text: unescape(/<gn:text>([^<]*)</.exec(part)?.[1] ?? ''),
          official: part.includes('NameStatusValue/official'),
        }));
      names.sort((a, b) => Number(b.official) - Number(a.official));
      const texts = [...new Set(names.map((n) => n.text).filter((t) => t !== ''))];
      if (!id || texts.length === 0 || !Number.isFinite(lat) || !Number.isFinite(lon)) return [];
      return [{ id, names: texts, lat: lat!, lon: lon! }];
    });
}

/** Request for one page of one type inside the box. */
export function placesUrl(type: string, start: number, count: number): string {
  const filter =
    '<fes:Filter xmlns:fes="http://www.opengis.net/fes/2.0" xmlns:gml="http://www.opengis.net/gml/3.2" ' +
    'xmlns:gn="http://inspire.ec.europa.eu/schemas/gn/4.0" xmlns:gmd="http://www.isotc211.org/2005/gmd"><fes:And>' +
    '<fes:BBOX><fes:ValueReference>gn:geometry</fes:ValueReference>' +
    '<gml:Envelope srsName="urn:ogc:def:crs:EPSG::4258"><gml:lowerCorner>41.80 -9.35</gml:lowerCorner>' +
    '<gml:upperCorner>43.85 -6.95</gml:upperCorner></gml:Envelope></fes:BBOX>' +
    '<fes:PropertyIsEqualTo><fes:ValueReference>gn:localType/gmd:LocalisedCharacterString</fes:ValueReference>' +
    `<fes:Literal>${type}</fes:Literal></fes:PropertyIsEqualTo></fes:And></fes:Filter>`;
  return `https://www.ign.es/wfs-inspire/ngbe?${new URLSearchParams({
    service: 'WFS',
    version: '2.0.0',
    request: 'GetFeature',
    typeNames: 'gn:NamedPlace',
    count: String(count),
    startIndex: String(start),
    filter,
  }).toString()}`;
}
