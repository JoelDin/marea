import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { format, resolveConfig } from 'prettier';
import { DATA } from './raw.ts';

/** Writes one file of data/v1 the way the formatter of the project wants it. */
export async function writeData(name: string, content: unknown): Promise<void> {
  const path = join(DATA, name);
  await mkdir(DATA, { recursive: true });
  const text = await format(JSON.stringify(content), { ...(await resolveConfig(path)), filepath: path });
  await writeFile(path, text);
  console.log(`  ${name}: ${Math.round(Buffer.byteLength(text) / 1024)} KB`);
}
