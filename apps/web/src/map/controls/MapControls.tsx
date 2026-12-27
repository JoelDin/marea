import { type LatLon } from '@marea/shared';
import { useI18n } from '../../i18n/index.ts';
import { ErrorNote, IconButton } from '../../ui/index.tsx';
import { locate, useLocate } from './locate.ts';

export function MapControls({
  onZoom,
  onLocate,
}: {
  readonly onZoom: (step: 1 | -1) => void;
  readonly onLocate: (p: LatLon) => void;
}) {
  const { t } = useI18n();
  const status = useLocate((s) => s.status);
  return (
    <div className="map-buttons">
      {/* On phones too: not everybody can pinch, and nobody can with one hand on the rod. */}
      <span className="map-zoom">
        <IconButton icon="plus" label={t('map.control.zoomIn')} onClick={() => onZoom(1)} />
        <IconButton icon="minus" label={t('map.control.zoomOut')} onClick={() => onZoom(-1)} />
      </span>
      <span className="map-locate" data-busy={status === 'asking' || undefined}>
        <IconButton
          icon="locate"
          label={t(status === 'asking' ? 'map.control.locating' : 'map.control.locate')}
          onClick={() => locate(onLocate)}
        />
      </span>
    </div>
  );
}
/** Why there is no position, over the map until the user closes it or tries again. */
export function LocateNote({ onLocate }: { readonly onLocate: (p: LatLon) => void }) {
  const { t } = useI18n();
  const problem = useLocate((s) => s.problem);
  if (!problem) return null;
  return (
    <div className="map-problem">
      <ErrorNote
        code={problem}
        {...(problem === 'outsideCoverage' ? {} : { onRetry: () => locate(onLocate) })}
      />
      <IconButton
        icon="close"
        look="bare"
        label={t('ui.close')}
        onClick={() => useLocate.setState({ problem: null })}
      />
    </div>
  );
}
