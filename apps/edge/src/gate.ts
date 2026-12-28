import { OpenMeteoGate } from '../../server/src/upstream/openMeteo.ts';

/** Open-Meteo gives each address 600 calls a minute, 5,000 an hour and 10,000 a day. A little is left over. */
export const OWN_QUOTA = { perMinute: 550, perHour: 4500, dailyBudget: 9000 } as const;

/**
 * The queue of a single visitor. On the server, places outside Galicia get half of each minute, so that one
 * person looking at Europe never makes the others wait. Here there are no others: they may use all of it.
 */
export class OwnGate extends OpenMeteoGate {
  override admit(): void {
    // Nobody else is waiting.
  }
  override turn(cost: number, priority: Parameters<OpenMeteoGate['turn']>[1]): Promise<void> {
    return super.turn(cost, priority, false);
  }
}
