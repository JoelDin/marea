import { notImplemented } from '@marea/shared';
import { type DataClient, type ScoreClient } from '../contracts.ts';

export const createScoreClient: (data: DataClient) => ScoreClient = notImplemented('score.createScoreClient');
