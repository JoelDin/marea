import { safetyConfig } from '@marea/config';
import { useFormat, useI18n } from '../i18n/index.ts';
import { ExternalLink, List, ListRow, Notice, Section } from '../ui/index.tsx';
import { WITHOUT_SERVER, sitePath } from './site.ts';
import { useApp } from './store.ts';

const AEMET = 'https://www.aemet.es/es/eltiempo/prediccion/avisos';
/** Checked on 2026-12-27 against docs/DATA_SOURCES.md. Names and credits are written as their owners ask. */
const SOURCES = [
  ['openMeteo', 'Open-Meteo', 'https://open-meteo.com/', { key: 'app.about.licence.nonCommercial' }],
  [
    'copernicus',
    'Generated using E.U. Copernicus Marine Service Information',
    'https://marine.copernicus.eu/',
    { key: 'app.about.licence.free' },
  ],
  [
    'meteogalicia',
    'MeteoGalicia (Xunta de Galicia)',
    'https://www.meteogalicia.gal/',
    { key: 'app.about.licence.reuse' },
  ],
  [
    'emodnet',
    'EMODnet Bathymetry Consortium (2024), EMODnet DTM; EMODnet Geology',
    'https://doi.org/10.12770/cf51df64-56f9-4a99-b1aa-36b8d7b743a1',
    'CC BY 4.0',
  ],
  [
    'gebco',
    'GEBCO Compilation Group (2026), GEBCO_2026 Grid',
    'https://www.gebco.net/',
    { key: 'app.about.licence.publicDomain' },
  ],
  ['osm', '© OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright', 'ODbL 1.0'],
  [
    'openFreeMap',
    'OpenFreeMap © OpenMapTiles Data from OpenStreetMap',
    'https://openfreemap.org/',
    'ODbL 1.0, CC BY 4.0',
  ],
  ['ign', 'Instituto Geográfico Nacional, ign.es', 'https://www.ign.es/', 'CC BY 4.0'],
  ['photon', 'Photon, komoot', 'https://photon.komoot.io/', 'ODbL 1.0'],
  [
    'noaa',
    'NOAA CoastWatch. Contains modified Copernicus Sentinel data',
    'https://coastwatch.noaa.gov/',
    { key: 'app.about.licence.free' },
  ],
  [
    'jpl',
    'NASA JPL MUR SST',
    'https://coastwatch.pfeg.noaa.gov/erddap/info/jplMURSST41/index.html',
    { key: 'app.about.licence.free' },
  ],
  ['aemet', '© AEMET', AEMET, { key: 'app.about.licence.reuse' }],
  ['meteoalarm', 'EUMETNET MeteoAlarm', 'https://meteoalarm.org/', { key: 'app.about.licence.reuse' }],
  ['obis', 'OBIS', 'https://obis.org/', { key: 'app.about.licence.perRecord' }],
  ['gbif', 'GBIF.org', 'https://www.gbif.org/', { key: 'app.about.licence.perRecord' }],
] as const;
const SOFTWARE = [
  ['MapLibre GL JS', 'BSD-3-Clause', 'https://maplibre.org/'],
  ['React', 'MIT', 'https://react.dev/'],
  ['Zustand', 'MIT', 'https://github.com/pmndrs/zustand'],
  ['Zod', 'MIT', 'https://zod.dev/'],
  ['SunCalc', 'BSD-2-Clause', 'https://github.com/mourner/suncalc'],
  ['idb', 'ISC', 'https://github.com/jakearchibald/idb'],
] as const;
const DUTIES = ['licence', 'seasons', 'sizes', 'quotas'] as const;
const PRIVACY = WITHOUT_SERVER
  ? (['device', 'map', 'searchDirect', 'direct'] as const)
  : (['device', 'map', 'search'] as const);
const LIMITS = ['waves', 'depth', 'tide', 'access', 'zones'] as const;

export function AboutView() {
  const { t } = useI18n();
  const f = useFormat();
  const newTab = t('ui.newTab');
  const version = useApp((s) => s.meta?.version);
  const danger = safetyConfig();
  return (
    <div className="app-prose">
      <p className="app-lead">{t('app.about.lead')}</p>
      <Notice
        tone="danger"
        title={t('app.about.warning.title')}
        actions={
          <ExternalLink href={AEMET} newTab={newTab}>
            {t('app.about.warning.aemet')}
          </ExternalLink>
        }
      >
        {t('app.about.warning.body')}
      </Notice>
      <Section title={t('app.about.duty.title')}>
        <p>{t('app.about.duty.body')}</p>
        <ul className="app-points">
          {DUTIES.map((d) => (
            <li key={d}>{t(`app.about.duty.${d}`)}</li>
          ))}
        </ul>
        <ExternalLink href="https://sede.xunta.gal/detalle-procedemento?codtram=PE405A" newTab={newTab}>
          {t('app.about.duty.link')}
        </ExternalLink>
      </Section>
      <Section title={t('app.about.method.title')}>
        <p>{t('app.about.method.index')}</p>
        <p>{t('app.about.method.factors')}</p>
        <p>{t('app.about.method.evidence')}</p>
        <p>{t('app.about.method.confidence')}</p>
        <p>{t('app.about.method.missing')}</p>
      </Section>
      <Section title={t('app.about.safety.title')}>
        <p>{t('app.about.safety.body')}</p>
        <table className="app-table">
          <caption>{t('app.about.safety.waves')}</caption>
          <tbody>
            {(['shore', 'shoreExposed', 'boat'] as const).map((k) => (
              <tr key={k}>
                <th scope="row">{t(`app.about.safety.${k}`)}</th>
                <td>{t('app.about.safety.from', { height: f.height(danger[k].waveHeightM.danger) })}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>{t('app.about.safety.also')}</p>
      </Section>
      <Section title={t('app.about.limits.title')}>
        <ul className="app-points">
          {LIMITS.map((l) => (
            <li key={l}>{t(`app.about.limits.${l}`)}</li>
          ))}
        </ul>
      </Section>
      <Section title={t('app.about.sources.title')}>
        <p>{t('app.about.sources.note')}</p>
        <List>
          {SOURCES.map(([id, credit, href, licence]) => (
            <ListRow
              key={id}
              href={href}
              title={credit}
              detail={`${t(`app.about.source.${id}`)}. ${typeof licence === 'string' ? licence : t(licence.key)}.`}
            />
          ))}
        </List>
      </Section>
      <Section title={t('app.about.privacy.title')}>
        <ul className="app-points">
          {PRIVACY.map((p) => (
            <li key={p}>{t(`app.about.privacy.${p}`)}</li>
          ))}
        </ul>
      </Section>
      <Section title={t('app.about.software.title')}>
        <p>{t('app.about.software.body')}</p>
        <List>
          {SOFTWARE.map(([name, licence, href]) => (
            <ListRow key={name} title={name} detail={licence} href={href} />
          ))}
          <ListRow
            title={t('app.about.software.font')}
            detail="SIL OFL 1.1"
            href={sitePath('/fonts/OFL.txt')}
          />
        </List>
      </Section>
      {version && <p className="app-help">{t('app.about.version', { version })}</p>}
    </div>
  );
}
