import { expect, it } from 'vitest';
import { lanes } from './lanes.ts';

it('never passes the limit of a name, serves everybody and survives failures', async () => {
  const run = lanes(2);
  let now = 0;
  let most = 0;
  const job = (i: number) =>
    run('a', async () => {
      most = Math.max(most, ++now);
      await new Promise((done) => setTimeout(done, 1));
      now--;
      if (i === 1) throw new Error('one fails');
      return i;
    });
  const all = await Promise.allSettled(Array.from({ length: 7 }, (_, i) => job(i)));
  expect(most).toBe(2);
  expect(all.filter((r) => r.status === 'fulfilled')).toHaveLength(6);
  expect(await run('a', () => Promise.resolve('free'))).toBe('free');
});
