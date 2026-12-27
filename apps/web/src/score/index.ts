import { notImplemented } from '@marea/shared';
import { type DataClient, type ScoreClient, type SnapshotOf } from '../contracts.ts';

export const createScoreClient: (data: DataClient) => ScoreClient = notImplemented('score.createScoreClient');
export const snapshotOf: SnapshotOf = notImplemented('score.snapshotOf');
