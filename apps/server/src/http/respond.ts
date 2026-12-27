import { createHash } from 'node:crypto';
import { type IncomingMessage, type ServerResponse } from 'node:http';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';
import { type CacheOutcome, type ErrorCode, HEADER_AGE, HEADER_CACHE } from '@marea/shared';
import { type ServiceError } from '../upstream/errors.ts';

const TILES = 'https://tiles.openfreemap.org https://www.ign.es';
export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'content-security-policy': [
    "default-src 'self'",
    "script-src 'self'",
    "worker-src 'self'",
    "style-src 'self' 'unsafe-inline'", // MapLibre sets inline styles
    `connect-src 'self' ${TILES}`, // MapLibre loads picture tiles with fetch
    `img-src 'self' data: blob: ${TILES}`,
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join('; '),
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'permissions-policy': 'geolocation=(self), camera=(), microphone=()',
};

const br = promisify(brotliCompress);
const gz = promisify(gzip);
export const etagOf = (body: Uint8Array): string =>
  `"${createHash('sha256').update(body).digest('base64url').slice(0, 22)}"`;
const matches = (header: string | undefined, etag: string): boolean =>
  !!header && (header === '*' || header.split(',').some((t) => t.trim().replace(/^W\//, '') === etag));

export type Encoding = 'br' | 'gzip' | null;
export function chooseEncoding(req: IncomingMessage): Encoding {
  const accepted = String(req.headers['accept-encoding'] ?? '')
    .split(',')
    .filter((x) => !/;\s*q=0(\.0*)?\s*$/.test(x))
    .map((x) => x.split(';')[0]!.trim());
  return accepted.includes('br') ? 'br' : accepted.includes('gzip') ? 'gzip' : null;
}
export const compress = async (body: Uint8Array, encoding: Encoding, quality = 5): Promise<Uint8Array> =>
  encoding === 'br'
    ? br(body, { params: { [constants.BROTLI_PARAM_QUALITY]: quality } })
    : encoding === 'gzip'
      ? gz(body)
      : body;

export interface Reply {
  readonly status?: number;
  readonly type: string;
  readonly body: Uint8Array;
  readonly headers?: Readonly<Record<string, string>>;
}
/** Answers with an ETag, or 304 when the browser already has the same bytes. */
export function send(
  req: IncomingMessage,
  res: ServerResponse,
  { status = 200, type, body, headers = {} }: Reply,
) {
  const etag = etagOf(body);
  const all = { ...SECURITY_HEADERS, ...headers, etag };
  if (status === 200 && matches(req.headers['if-none-match'], etag)) {
    res.writeHead(304, all).end();
    return;
  }
  res.writeHead(status, { ...all, 'content-type': type, 'content-length': String(body.length) });
  res.end(req.method === 'HEAD' ? undefined : body);
}

/** Age and origin of the copy, on every data answer. */
export const dataHeaders = (ageMs: number, cache: CacheOutcome): Record<string, string> => ({
  [HEADER_AGE]: String(Math.max(0, Math.round(ageMs / 1000))),
  [HEADER_CACHE]: cache,
  'cache-control': 'private, max-age=60',
});

export async function sendJson(
  req: IncomingMessage,
  res: ServerResponse,
  value: unknown,
  headers: Readonly<Record<string, string>>,
): Promise<void> {
  const raw = Buffer.from(JSON.stringify(value));
  const encoding = raw.length > 1000 ? chooseEncoding(req) : null;
  send(req, res, {
    type: 'application/json; charset=utf-8',
    body: await compress(raw, encoding),
    headers: { ...headers, vary: 'accept-encoding', ...(encoding ? { 'content-encoding': encoding } : {}) },
  });
}

const STATUS: Partial<Record<ErrorCode, number>> = {
  badRequest: 400,
  notFound: 404,
  outsideCoverage: 404,
  rateLimited: 429,
  upstreamInvalid: 502,
  upstreamDown: 503,
  budgetExhausted: 503,
  timeout: 504,
};
/** Only the code leaves the server. */
export function sendError(
  res: ServerResponse,
  e: Pick<ServiceError, 'code' | 'retryAfter'>,
  status?: number,
): void {
  if (res.headersSent) {
    res.destroy();
    return;
  }
  const retryAfter = e.retryAfter === undefined ? {} : { retryAfter: e.retryAfter };
  const body = Buffer.from(JSON.stringify({ error: { code: e.code, ...retryAfter } }));
  res.writeHead(status ?? STATUS[e.code] ?? 500, {
    ...SECURITY_HEADERS,
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(body.length),
    'cache-control': 'no-store',
    ...(e.retryAfter === undefined ? {} : { 'retry-after': String(e.retryAfter) }),
  });
  res.end(body);
}
