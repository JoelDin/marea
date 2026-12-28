/**
 * Where the app lives and who answers its requests. There are two editions of the same code: with the server of
 * apps/server, at the root of its site, and without a server, in a folder of a site of plain files.
 */
const BASE = import.meta.env.BASE_URL;
export const WITHOUT_SERVER = import.meta.env.MODE === 'static';

/** Address of a file or screen of the app, written from "/", as the browser must ask for it. */
export const sitePath = (path: string): string => BASE + path.slice(1);
/** The other way round: the part of an address that belongs to the app, from "/". */
export const appPath = (pathname: string): string =>
  pathname.startsWith(BASE) ? pathname.slice(BASE.length - 1) : '/';

/** `fetch` for the data of the app. Without a server, the same services answer inside the page. */
export async function siteFetch(path: string, init: RequestInit): Promise<Response> {
  if (WITHOUT_SERVER && !path.startsWith('/data/')) {
    return (await import('../../../edge/src/answer.ts')).answer(path);
  }
  return fetch(sitePath(path), init);
}
