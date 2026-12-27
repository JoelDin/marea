import { describe, expect, it } from 'vitest';
import { parseNamedPlaces, placesUrl } from './ngbe.ts';

const member = (id: string, pos: string, names: readonly (readonly [string, string])[]) => `
  <wfs:member><gn:NamedPlace><gn:geometry><gml:Point><gml:pos>${pos}</gml:pos></gml:Point></gn:geometry>
  <gn:inspireId><base:Identifier><base:localId>${id}</base:localId></base:Identifier></gn:inspireId>
  ${names
    .map(
      ([text, status]) => `<gn:name><gn:GeographicalName>
      <gn:nameStatus xlink:href="https://inspire.ec.europa.eu/codelist/NameStatusValue/${status}"/>
      <gn:text>${text}</gn:text></gn:GeographicalName></gn:name>`,
    )
    .join('')}</gn:NamedPlace></wfs:member>`;
const answer = (...members: string[]) =>
  `<wfs:FeatureCollection numberReturned="1">${members.join('')}</wfs:FeatureCollection>`;

describe('names of the national gazetteer', () => {
  it('puts the official name first and keeps the others once', () => {
    const [p] = parseNamedPlaces(
      answer(
        member('7', '43.7 -7.5', [
          ['Punta Fouciño', 'other'],
          ['Punta Agudela', 'official'],
          ['Punta Fouciño', 'other'],
        ]),
      ),
    );
    expect(p).toEqual({ id: '7', names: ['Punta Agudela', 'Punta Fouciño'], lat: 43.7, lon: -7.5 });
  });
  it('reads latitude before longitude and undoes the XML escapes', () => {
    const [p] = parseNamedPlaces(
      answer(member('8', ' 42.1  -8.9 ', [['Praia d&apos;Arnela &#38; Co', 'other']])),
    );
    expect(p).toMatchObject({ lat: 42.1, lon: -8.9, names: ["Praia d'Arnela & Co"] });
  });
  it('leaves out entries without a position and refuses an error page', () => {
    expect(parseNamedPlaces(answer(member('9', '', [['A Nada', 'other']])))).toEqual([]);
    expect(() => parseNamedPlaces('<ows:ExceptionReport/>')).toThrow();
  });
  it('asks for one type and one page', () => {
    const url = new URL(placesUrl('Playa', 1000, 500));
    expect(url.searchParams.get('startIndex')).toBe('1000');
    expect(url.searchParams.get('filter')).toContain('<fes:Literal>Playa</fes:Literal>');
  });
});
