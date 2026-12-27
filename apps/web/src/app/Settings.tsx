import { type Locale, LOCALES } from '@marea/shared';
import { useFormat, useI18n } from '../i18n/index.ts';
import { DataControls } from '../log/DataControls.tsx';
import { SavedAreas } from '../offline/SavedAreas.tsx';
import { List, ListRow, Section, Segmented, Switch } from '../ui/index.tsx';
import { ThemePicker } from './Dialogs.tsx';
import { modeName, speciesName } from './names.ts';
import { useShell } from './shell.ts';
import { useApp } from './store.ts';

/** Each language in its own words, so that anybody finds theirs. Not a translation, and the same everywhere. */
const LANGUAGE: Record<Locale, string> = { es: 'Español', gl: 'Galego', en: 'English' };

export function SettingsView() {
  const i18n = useI18n();
  const f = useFormat();
  const { t } = i18n;
  const settings = useApp((s) => s.settings);
  const update = useApp((s) => s.updateSettings);
  const { openDialog } = useShell.getState();
  const place = [
    speciesName(i18n, settings.species),
    modeName(i18n, settings.mode ?? 'shore'),
    settings.maxDistanceKm === null ? t('app.species.noLimit') : f.distance(settings.maxDistanceKm),
  ].join(' · ');
  return (
    <>
      <Section title={t('settings.fishing')}>
        <List>
          <ListRow
            icon="fish"
            title={t('settings.fishing.change')}
            detail={place}
            onClick={() => openDialog('species')}
          />
          <ListRow
            icon="layers"
            title={t('settings.layers.change')}
            detail={i18n.plural('settings.layers.on', settings.layers.length)}
            onClick={() => openDialog('layers')}
          />
        </List>
      </Section>
      <Section title={t('settings.theme')}>
        <ThemePicker hideLabel />
      </Section>
      <Section title={t('settings.language')}>
        <Segmented
          label={t('settings.language')}
          hideLabel
          value={settings.locale}
          onChange={(locale) => update({ locale })}
          options={LOCALES.map((l) => ({ value: l, label: LANGUAGE[l], lang: l }))}
        />
      </Section>
      <Section title={t('settings.wind')}>
        <Segmented
          label={t('settings.wind')}
          hideLabel
          value={settings.windUnit}
          onChange={(windUnit) => update({ windUnit })}
          options={(['kmh', 'knots', 'ms'] as const).map((u) => ({
            value: u,
            label: t(`settings.wind.${u}`),
          }))}
        />
      </Section>
      <Section title={t('settings.motion')}>
        <Switch
          label={t('settings.motion.reduce')}
          detail={t('settings.motion.note')}
          checked={settings.reducedMotion === 'on'}
          onChange={(on) => update({ reducedMotion: on ? 'on' : 'system' })}
        />
      </Section>
      <Section title={t('settings.alerts')}>
        <Switch
          label={t('settings.alerts.on')}
          detail={t('settings.alerts.note')}
          checked={settings.alertsEnabled}
          onChange={(alertsEnabled) => update({ alertsEnabled })}
        />
      </Section>
      <Section title={t('settings.areas')}>
        <SavedAreas />
      </Section>
      <Section title={t('settings.data')}>
        <DataControls erase />
      </Section>
    </>
  );
}
