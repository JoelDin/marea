import {
  type MapLayer,
  type MethodId,
  FISHING_MODES,
  METHOD_IDS,
  SPECIES_IDS,
  type SpeciesChoice,
} from '@marea/shared';
import { type IconName } from '../contracts.ts';
import { useFormat, useI18n } from '../i18n/index.ts';
import { Chip, Dialog, List, ListRow, RadioList, Section, Segmented, Switch } from '../ui/index.tsx';
import { install, useInstallWay } from './install.ts';
import { COLOUR_LAYERS, LINE_LAYERS, MOVEMENT_LAYERS, chooseLayer, toggleLayer } from './layers.ts';
import { methodName, modeName, speciesName } from './names.ts';
import { useApp } from './store.ts';
import { useShell } from './shell.ts';

interface Closable {
  readonly onClose: () => void;
}

/** One list of species with "any" first. The first-use question draws the same one. */
export function SpeciesPicker({ onChosen }: { readonly onChosen?: () => void }) {
  const i18n = useI18n();
  const species = useApp((s) => s.settings.species);
  const chosen = useApp((s) => s.settings.speciesChosen);
  const update = useApp((s) => s.updateSettings);
  const options: readonly SpeciesChoice[] = ['any', ...SPECIES_IDS];
  return (
    <RadioList<SpeciesChoice>
      label={i18n.t('app.species.list')}
      value={chosen ? species : null}
      onChange={(value) => {
        update({ species: value, speciesChosen: true });
        onChosen?.();
      }}
      options={options.map((id) => ({
        value: id,
        label: speciesName(i18n, id),
        ...(id === 'any' ? { detail: i18n.t('app.species.anyNote') } : {}),
      }))}
    />
  );
}
/** Shore or boat. Until the first choice the app behaves as shore, and says so. */
export function ModePicker() {
  const i18n = useI18n();
  const mode = useApp((s) => s.settings.mode);
  const update = useApp((s) => s.updateSettings);
  return (
    <div className="app-stack">
      <Segmented
        label={i18n.t('app.species.mode')}
        value={mode ?? 'shore'}
        onChange={(value) => update({ mode: value })}
        options={FISHING_MODES.map((m) => ({ value: m, label: modeName(i18n, m), icon: m }))}
      />
      <p className="app-help">{i18n.t('app.species.modeNote')}</p>
    </div>
  );
}

const DISTANCES = [5, 10, 30, 60] as const;
export function SpeciesDialog({ onClose }: Closable) {
  const i18n = useI18n();
  const f = useFormat();
  const { t } = i18n;
  const methods = useApp((s) => s.settings.methods);
  const distance = useApp((s) => s.settings.maxDistanceKm);
  const update = useApp((s) => s.updateSettings);
  const toggle = (id: MethodId) =>
    update({ methods: methods.includes(id) ? methods.filter((m) => m !== id) : [...methods, id] });
  return (
    <Dialog title={t('app.species.title')} onClose={onClose}>
      <div className="app-stack" data-loose>
        <ModePicker />
        <fieldset>
          <legend className="app-legend">{t('app.species.distance')}</legend>
          <div className="app-chips">
            {[...DISTANCES, null].map((km) => (
              <Chip key={km} pressed={distance === km} onClick={() => update({ maxDistanceKm: km })}>
                {km === null ? t('app.species.noLimit') : f.distance(km)}
              </Chip>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="app-legend">{t('app.species.methods')}</legend>
          <div className="app-chips">
            {METHOD_IDS.map((id) => (
              <Chip key={id} pressed={methods.includes(id)} onClick={() => toggle(id)}>
                {methodName(i18n, id)}
              </Chip>
            ))}
          </div>
          <p className="app-help">{t('app.species.methodsNote')}</p>
        </fieldset>
        <SpeciesPicker />
      </div>
    </Dialog>
  );
}

const LAYER_ICON: Record<MapLayer, IconName> = {
  score: 'fish', temperature: 'temperature', seabed: 'seabed', photo: 'camera', currents: 'current', waves: 'wave',
  wind: 'wind', depth: 'depth', zones: 'zone',
}; // prettier-ignore
const DETAILED: readonly MapLayer[] = ['score', 'photo', 'currents', 'zones'];

/** Colour, movement and lines, with the rule of each group in its heading. Also used by the settings. */
export function LayerChoices() {
  const { t } = useI18n();
  const layers = useApp((s) => s.settings.layers);
  const night = useApp((s) => s.settings.theme === 'night');
  const update = useApp((s) => s.updateSettings);
  const set = (next: MapLayer[]) => update({ layers: next });
  const row = <T extends MapLayer>(layer: T) => ({
    value: layer,
    label: t(`app.layers.name.${layer}`),
    icon: LAYER_ICON[layer],
    disabled: layer === 'photo' && night,
    ...(DETAILED.includes(layer) ? { detail: t(`app.layers.detail.${layer}`) } : {}),
  });
  const group = <T extends MapLayer>(label: string, group: readonly T[]) => (
    <RadioList<T | 'none'>
      label={label}
      value={group.find((l) => layers.includes(l)) ?? 'none'}
      onChange={(value) => set(chooseLayer(layers, group, value === 'none' ? null : value))}
      options={[{ value: 'none', label: t('app.layers.none') }, ...group.map(row)]}
    />
  );
  return (
    <div className="app-stack" data-loose>
      {group(t('app.layers.colour'), COLOUR_LAYERS)}
      {group(t('app.layers.movement'), MOVEMENT_LAYERS)}
      <fieldset className="ui-radios">
        <legend>{t('app.layers.lines')}</legend>
        {LINE_LAYERS.map((layer) => (
          <Switch
            key={layer}
            label={t(`app.layers.name.${layer}`)}
            {...(DETAILED.includes(layer) ? { detail: t(`app.layers.detail.${layer}`) } : {})}
            checked={layers.includes(layer)}
            onChange={(on) => set(toggleLayer(layers, layer, on))}
          />
        ))}
      </fieldset>
    </div>
  );
}
export function LayersDialog({ onClose }: Closable) {
  const { t } = useI18n();
  return (
    <Dialog title={t('app.layers.title')} onClose={onClose}>
      <LayerChoices />
    </Dialog>
  );
}

export function ThemePicker({ hideLabel }: { readonly hideLabel?: boolean }) {
  const { t } = useI18n();
  const theme = useApp((s) => s.settings.theme);
  const update = useApp((s) => s.updateSettings);
  return (
    <RadioList
      label={t('settings.theme')}
      hideLabel={hideLabel ?? false}
      value={theme}
      onChange={(value) => update({ theme: value })}
      options={[
        { value: 'system', label: t('settings.theme.system'), icon: 'settings' },
        { value: 'light', label: t('settings.theme.light'), icon: 'sun' },
        { value: 'dark', label: t('settings.theme.dark'), icon: 'moon' },
        {
          value: 'night',
          label: t('settings.theme.night'),
          icon: 'themeNight',
          detail: t('settings.theme.nightNote'),
        },
      ]}
    />
  );
}

export function MoreDialog({ onClose }: Closable) {
  const { t } = useI18n();
  const way = useInstallWay();
  const { navigate, openPanel } = useApp.getState();
  const go = (run: () => void) => () => {
    onClose();
    run();
  };
  return (
    <Dialog title={t('app.title')} onClose={onClose}>
      <List>
        <ListRow
          icon="list"
          title={t('app.more.ranking')}
          onClick={go(() => openPanel({ kind: 'ranking', period: 'now' }))}
        />
        <ListRow
          icon="favourite"
          title={t('app.more.favourites')}
          onClick={() => useShell.getState().openDialog('favourites')}
        />
        <ListRow icon="log" title={t('app.more.log')} onClick={go(() => navigate('log'))} />
        <ListRow icon="settings" title={t('app.more.settings')} onClick={go(() => navigate('settings'))} />
        <ListRow icon="info" title={t('app.more.about')} onClick={go(() => navigate('about'))} />
        {way === 'button' && (
          <ListRow icon="download" title={t('app.more.install')} onClick={go(() => void install())} />
        )}
        {way === 'manual' && (
          <ListRow icon="download" title={t('app.more.install')} detail={t('app.install.ios')} />
        )}
      </List>
      <Section title={t('app.more.screen')}>
        <ThemePicker hideLabel />
      </Section>
    </Dialog>
  );
}
