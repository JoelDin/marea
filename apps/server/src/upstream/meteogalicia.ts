import { type CivilDate, type TideTurn } from '@marea/shared';
import { parseTideTable } from '@marea/tides';
import { ServiceError } from './errors.ts';
import { type Upstream } from './http.ts';

/** "2026-12" */
export type Month = `${number}-${number}`;
export const monthOf = (date: CivilDate): Month => date.slice(0, 7) as Month;
export const daysIn = (month: Month): number => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};
export const nextMonth = (month: Month): Month => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7) as Month;
};

/**
 * One port and one month per request: longer ranges are cut in silence, and requests for all ports lose days.
 * Bad dates answer 200 with a web page, which the JSON check rejects.
 */
export async function fetchTideMonth(
  upstream: Upstream,
  portId: number,
  month: Month,
  ahead = false,
): Promise<TideTurn[]> {
  const [year, mm] = month.split('-') as [string, string];
  const last = String(daysIn(month)).padStart(2, '0');
  const answer = await upstream
    .request({
      source: 'meteogalicia',
      path: '/mgrss/predicion/mareas/jsonMareas.action',
      query: new URLSearchParams({
        idPorto: String(portId),
        dataIni: `01/${mm}/${year}`,
        dataFin: `${last}/${mm}/${year}`,
      }),
    })
    .catch((e: unknown) => {
      // Next year's table is published late in the year: asking every few minutes only spends calls.
      if (e instanceof ServiceError && e.code === 'upstreamInvalid' && ahead)
        throw new ServiceError(e.code, e.message, 6 * 3600);
      throw e;
    });
  const turns = parseTideTable(answer.json(), {
    portId,
    first: `${month}-01` as CivilDate,
    last: `${month}-${last}` as CivilDate,
  });
  if (!turns.ok)
    throw new ServiceError('upstreamInvalid', `MeteoGalicia: no full table, port ${portId}, ${month}`);
  return turns.value;
}
