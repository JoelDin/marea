import {
  type Explanation, type MessageKey, type MessageRef, type ScoreQuery, BLOCK_REASONS, FACTOR_IDS, METHOD_IDS, SAFETY_CAUSES,
  SAFETY_LEVELS, SPECIES_IDS, VETO_REASONS, CONFIDENCE_CAUSES, SEABED_CLASSES, placeholders,
} from '@marea/shared'; // prettier-ignore
import { describe, expect, it, vi } from 'vitest';
import { NOW, XOVE } from '../../../../packages/scoring/src/testWorld.ts';
import { i18nFor } from '../i18n/index.ts';
import { createScoreClient } from './index.ts';
import { scoreMessages } from './messages.ts';
import { fakeData, fakeWorkers } from './testing.ts';
import { explanationText } from './text.ts';

/** Thousands of real cases: slow when the machine is busy with other suites. */
vi.setConfig({ testTimeout: 120_000 });

const { es } = scoreMessages;
const has = (key: string) => Object.hasOwn(es, key);

describe('score messages', () => {
  it('cover every identifier of the contracts', () => {
    const phases = ['dawn', 'day', 'dusk', 'night'];
    const tides = ['rising', 'falling', 'slackHigh', 'slackLow'];
    const kinds = ['dropOff', 'reef', 'channel', 'headland', 'flat'];
    const known = SEABED_CLASSES.filter((s) => s !== 'unknown');
    const keys = [
      ...SPECIES_IDS.flatMap((s) => [`species.${s}.name`, `species.${s}.object`]),
      ...METHOD_IDS.map((m) => `species.method.${m}`),
      ...FACTOR_IDS.map((f) => `factor.${f}.name`),
      ...SEABED_CLASSES.map((s) => `factor.seabed.value.${s}`),
      ...known.flatMap((s) => [`explain.pro.seabed.${s}`, `explain.con.seabed.${s}`]),
      ...phases.flatMap((p) => [
        `factor.light.value.${p}`,
        `explain.pro.light.${p}`,
        `explain.con.light.${p}`,
      ]),
      ...tides.flatMap((p) => [`factor.tide.value.${p}`, `explain.pro.tide.${p}`, `explain.con.tide.${p}`]),
      ...kinds.flatMap((k) => [`factor.structure.value.${k}`, `explain.pro.structure.${k}`]),
      ...VETO_REASONS.map((v) => `explain.veto.${v}`),
      ...CONFIDENCE_CAUSES.map((c) => `confidence.cause.${c}`),
      ...SAFETY_CAUSES.map((c) => `safety.cause.${c}`),
      ...(['waveHeight', 'wavePower', 'wind', 'gust', 'visibility', 'stormEnergy'] as const).map(
        (c) => `safety.care.${c}`,
      ),
      ...SAFETY_LEVELS.map((l) => `safety.level.${l}`),
      ...BLOCK_REASONS.map((b) => `safety.blocked.${b}`),
    ];
    expect(keys.filter((k) => !has(k))).toEqual([]);
  });

  it('cover what the engine really says, with the same parameters', async () => {
    const seen = new Map<string, MessageRef>();
    const collect = (v: unknown): void => {
      if (typeof v !== 'object' || v === null) return;
      if ('key' in v && typeof v.key === 'string') seen.set(v.key, v as MessageRef);
      for (const x of Object.values(v)) collect(x);
    };
    for (const [waves, wind] of [
      [0.1, 0.2],
      [0.4, 0.6],
      [2, 1.5],
    ] as const) {
      // prettier-ignore
      const score = createScoreClient((await fakeData({ waves, wind })).client, fakeWorkers().make);
      for (const mode of ['shore', 'boat'] as const) {
        for (const point of [XOVE, { lat: 43.8, lon: -7.6 }, { lat: 43.61, lon: -7.33 }]) {
          const query: ScoreQuery = { species: 'any', mode, methods: [], now: NOW };
          const r = await score.point(point, query);
          if (r.ok) collect(r.value);
        }
      }
    }
    expect(seen.size).toBeGreaterThan(60);
    for (const [key, ref] of seen) {
      expect(has(key), key).toBe(true);
      const given = Object.keys(ref.params ?? {});
      expect(
        placeholders(es[key as MessageKey]!).filter((p) => !given.includes(p)),
        key,
      ).toEqual([]);
    }
  }, 60_000);

  it('never promise fish or safety', () => {
    for (const messages of Object.values(scoreMessages))
      for (const [key, text] of Object.entries(messages))
        expect(text, key).not.toMatch(
          /probabilidad|probabilidade|probability|garant|guarant|\bsegur[oa]\b|\bsafe\b/i,
        );
  });

  it('make whole sentences in each language', () => {
    const e: Explanation = {
      template: 'prosCons',
      species: 'lubina',
      pros: [{ key: 'explain.pro.tide.rising' }, { key: 'explain.pro.season' }],
      cons: [{ key: 'explain.con.light.day' }],
    };
    expect(explanationText(i18nFor('es'), e)).toBe('La marea subiendo y la época del año favorecen a la lubina, pero es pleno día.'); // prettier-ignore
    expect(explanationText(i18nFor('gl'), e)).toBe('A marea subindo e a época do ano favorecen á robaliza, pero é pleno día.'); // prettier-ignore
    expect(explanationText(i18nFor('en'), { ...e, pros: e.pros.slice(0, 1) })).toBe('The rising tide favours sea bass, but it is full daylight.'); // prettier-ignore
    expect(explanationText(i18nFor('es'), { template: 'vetoed', species: 'pulpo', pros: [], cons: [{ key: 'explain.veto.noDepth' }] })).toBe('Sin índice: no se conoce la profundidad aquí.'); // prettier-ignore
  });
});
