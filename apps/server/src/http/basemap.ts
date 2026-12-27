import { readFile } from 'node:fs/promises';
import { type IncomingMessage, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { ServiceError } from '../upstream/errors.ts';
import { SECURITY_HEADERS, send } from './respond.ts';

/** Two real tiles near Xove, so that end-to-end tests draw a map without the internet. */
export function sampleBasemap(fixturesDir: string) {
  return async (req: IncomingMessage, res: ServerResponse, path: string): Promise<void> => {
    if (path === '/basemap/tiles.json') {
      const source = JSON.parse(
        await readFile(join(fixturesDir, 'basemap/ofm-tilejson.json'), 'utf8'),
      ) as object;
      // The map loads tiles in a worker, where an address without a host has no meaning.
      const host = /^[\w.-]+(:\d{1,5})?$/.exec(req.headers.host ?? '')?.[0] ?? '127.0.0.1';
      const body = Buffer.from(
        JSON.stringify({ ...source, tiles: [`http://${host}/basemap/{z}/{x}/{y}.pbf`] }),
      );
      send(req, res, {
        type: 'application/json; charset=utf-8',
        body,
        headers: { 'cache-control': 'no-cache' },
      });
      return;
    }
    const tile = /^\/basemap\/(\d{1,2})\/(\d{1,7})\/(\d{1,7})\.pbf$/.exec(path);
    if (!tile) throw new ServiceError('notFound', path);
    try {
      const body = await readFile(join(fixturesDir, `basemap/ofm-tile-${tile[1]}-${tile[2]}-${tile[3]}.pbf`));
      const packed = body[0] === 0x1f && body[1] === 0x8b;
      send(req, res, {
        type: 'application/x-protobuf',
        body,
        headers: { 'cache-control': 'no-cache', ...(packed ? { 'content-encoding': 'gzip' } : {}) },
      });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
      res.writeHead(204, SECURITY_HEADERS).end();
    }
  };
}
