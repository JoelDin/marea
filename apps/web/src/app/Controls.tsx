import { useI18n } from '../i18n/index.ts';
import { FISHING_MODES } from '@marea/shared';
import { Chip, IconButton, Segmented } from '../ui/index.tsx';
import { speciesName } from './names.ts';
import { useShell } from './shell.ts';
import { useApp } from './store.ts';

/** From land or from a boat, species, search, layers and more, over the map and above the sheet. */
export function Controls() {
  const i18n = useI18n();
  const { t } = i18n;
  const species = useApp((s) => s.settings.species);
  const mode = useApp((s) => s.settings.mode ?? 'shore');
  const filters = useApp((s) => s.settings.methods.length);
  const { openDialog } = useShell.getState();
  const name = species === 'any' ? t('app.pill.any') : speciesName(i18n, species);
  return (
    <div className="app-controls" role="group" aria-label={t('app.region.controls')}>
      <div className="app-where">
        <Segmented
          label={t('app.where')}
          hideLabel
          value={mode}
          onChange={(m) => useApp.getState().updateSettings({ mode: m })}
          options={FISHING_MODES.map((m) => ({ value: m, label: t(`app.where.${m}`), icon: m }))}
        />
      </div>
      <Chip opens="dialog" onClick={() => openDialog('species')}>
        {filters > 0 ? t('app.pill.filters', { pill: name, count: filters }) : name}
      </Chip>
      <span className="app-controls-round">
        <IconButton
          icon="search"
          opens="dialog"
          label={t('app.control.search')}
          onClick={() => openDialog('search')}
        />
        <IconButton
          icon="layers"
          opens="dialog"
          label={t('app.control.layers')}
          onClick={() => openDialog('layers')}
        />
        <IconButton
          icon="more"
          opens="dialog"
          label={t('app.control.more')}
          onClick={() => openDialog('more')}
        />
      </span>
    </div>
  );
}
