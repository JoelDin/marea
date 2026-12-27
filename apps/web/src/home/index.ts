import { createElement, lazy } from 'react';
import { type RankingPanelComponent } from '../contracts.ts';
import { loadMessages } from '../i18n/index.ts';

export { HomePanel } from './HomePanel.tsx';
/** Its code and texts arrive when a list is opened. */
const Lists = lazy(async () => (await Promise.all([import('./Ranking.tsx'), loadMessages()]))[0]);
export const RankingPanel: RankingPanelComponent = (props) => createElement(Lists, props);
