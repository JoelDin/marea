import { type MapLayer } from '@marea/shared';
import { useApp } from '../../app/store.ts';
import { useFormat, useI18n } from '../../i18n/index.ts';
import { useMap } from '../engine/state.ts';
import { NODE_KM } from '../model/cells.ts';

const MODEL: readonly MapLayer[] = ['temperature', 'currents', 'waves', 'wind'];

/** What the map cannot show, said on the map. The two that matter most; the rest wait. */
export function Notes() {
  const { t } = useI18n();
  const f = useFormat();
  const m = useMap();
  const layers = useApp((s) => s.settings.layers);
  const online = useApp((s) => s.online);
  const model = layers.some((l) => MODEL.includes(l));
  const every = { distance: { kind: 'distance', value: NODE_KM } } as const;
  const notes: string[] = [];
  if (m.status === 'unavailable') return null;
  if (m.scoreFailed && layers.includes('score')) notes.push(t('map.note.scoreFailed'));
  if (m.shownHour !== null)
    notes.push(t('map.note.otherHour', { time: f.clock(m.shownHour), day: f.dayShort(m.shownHour) }));
  if (m.drawing && layers.includes('score')) notes.push(t('map.note.drawing'));
  if (m.model === 'failed') notes.push(t('map.note.layerFailed'));
  if (m.model === 'loading') notes.push(t('map.note.layerLoading'));
  if (m.enclosed) notes.push(t('map.note.enclosed', every));
  else if (model && m.zoom >= 12) notes.push(t('map.note.every', every));
  // Without a connection the plate already says why.
  if (m.ownBase && online) notes.push(t('map.note.ownBase'));
  if (m.zoom < 6.5 && layers.includes('score')) notes.push(t('map.note.zoomIn'));
  else if (m.zoom >= 14 && layers.includes('score')) notes.push(t('map.note.finest'));
  return (
    <div className="map-notes" role="status">
      {notes.slice(0, 2).map((n) => (
        <p key={n}>{n}</p>
      ))}
    </div>
  );
}
