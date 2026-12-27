import { type SpeciesChoice, FISHING_MODES, SPECIES_IDS } from '@marea/shared';
import { modeName, speciesName } from '../app/names.ts';
import { useApp } from '../app/store.ts';
import { useI18n } from '../i18n/index.ts';
import { Chip, Segmented, announce } from '../ui/index.tsx';

/** First use: from where and what for. It is a part of the sheet, not a wizard; everything else already works. */
export function Question({ onDone }: { readonly onDone: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const mode = useApp((s) => s.settings.mode ?? 'shore');
  const { updateSettings } = useApp.getState();
  const choose = (species: SpeciesChoice) => {
    updateSettings({ species, speciesChosen: true, mode });
    announce(t('home.first.done', { species: speciesName(i18n, species), mode: modeName(i18n, mode) }));
    onDone();
  };
  return (
    <section className="home-part home-first" aria-labelledby="home-first">
      <h3 id="home-first">{t('home.first.title')}</h3>
      <Segmented
        label={t('app.species.mode')}
        hideLabel
        value={mode}
        onChange={(m) => updateSettings({ mode: m })}
        options={FISHING_MODES.map((m) => ({ value: m, label: modeName(i18n, m), icon: m }))}
      />
      <div className="home-chips" role="group" aria-label={t('app.species.list')}>
        {(['any', ...SPECIES_IDS] as const).map((id) => (
          <Chip key={id} onClick={() => choose(id)}>
            {id === 'any' ? t('home.first.any') : speciesName(i18n, id)}
          </Chip>
        ))}
      </div>
      <p className="home-note">{t('home.first.note')}</p>
    </section>
  );
}
