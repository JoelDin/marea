/**
 * Rebuilds every committed file of `data/` that comes from maps:
 *
 *   node tools/ground/rebuild.ts [--raw <folder>] [--refresh]
 *
 * Downloads are kept in the raw folder (.cache/ground-sources by default) and used again until --refresh.
 */
import { buildGazetteer } from '../gazetteer/build.ts';
import { buildSpots } from '../spots/build.ts';
import { readOptions } from './raw.ts';
import { buildNodes } from './nodes.ts';
import { buildTiles } from './tiles.ts';

const options = readOptions();
await buildTiles(options);
await buildNodes(options);
await buildSpots(await buildGazetteer(options), options);
