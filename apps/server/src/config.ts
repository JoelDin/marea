import { z, type Schema, parseOrThrow } from '@marea/shared';

const int = (min: number, max: number, fallback: number) =>
  z._default(z.coerce.number().check(z.int(), z.minimum(min), z.maximum(max)), fallback);

const zEnv = z.object({
  PORT: int(0, 65535, 8787),
  HOST: z._default(z.string(), '127.0.0.1'),
  MAREA_MODE: z._default(z.enum(['live', 'demo', 'mock']), 'live'),
  MAREA_CACHE_DIR: z._default(z.string(), '.cache/marea'),
  OPEN_METEO_DAILY_BUDGET: int(0, 9000, 5000),
  TRUSTED_PROXIES: int(0, 5, 0),
  NODE_ENV: z.optional(z.string()),
});
export type ServerConfig = z.infer<typeof zEnv>;

export function readConfig(env: Readonly<Record<string, string | undefined>>): ServerConfig {
  // An empty line in .env means "use the default".
  const set = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v !== ''));
  const config = parseOrThrow(zEnv as Schema<ServerConfig>, set, 'environment');
  if (config.MAREA_MODE === 'mock' && config.NODE_ENV === 'production') {
    throw new Error('MAREA_MODE=mock is for tests only');
  }
  return config;
}
