import { useI18n } from '../i18n/index.ts';
import { Chip, IconButton } from '../ui/index.tsx';
import { speciesName } from './names.ts';
import { useShell } from './shell.ts';
import { useApp } from './store.ts';

/** Species, search, layers and more, over the map and above the sheet. */
export function Controls() {
  const i18n = useI18n();
  const { t } = i18n;
  const species = useApp((s) => s.settings.species);
  const mode = useApp((s) => s.settings.mode ?? 'shore');
  const filters = useApp((s) => s.settings.methods.length);
  const { openDialog } = useShell.getState();
  const name = species === 'any' ? t('app.pill.any') : speciesName(i18n, species);
  const pill = t(`app.pill.${mode}`, { species: name });
  return (
    <div className="app-controls" role="group" aria-label={t('app.region.controls')}>
      <Chip opens="dialog" onClick={() => openDialog('species')}>
        {filters > 0 ? t('app.pill.filters', { pill, count: filters }) : pill}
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
