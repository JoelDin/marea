/** Development only, at /galeria: every shared control in every state. Its texts are samples and are not translated. */
import {
  type Freshness,
  type Loadable,
  DEFAULT_SETTINGS,
  EMPTY_REASONS,
  ERROR_CODES,
  appError,
  utcMs,
} from '@marea/shared';
import { type ReactNode, useEffect, useState } from 'react';
import { type SheetPosition } from '../contracts.ts';
import { loadMessages } from '../i18n/index.ts';
import {
  Age,
  Announcer,
  Button,
  Chip,
  Confidence,
  ConfirmDialog,
  Dialog,
  EmptyNote,
  ErrorNote,
  ExternalLink,
  Field,
  ICON_NAMES,
  Icon,
  IconButton,
  List,
  ListRow,
  LoadableView,
  Notice,
  Plate,
  PlateAnswer,
  PlateDanger,
  RadioList,
  SafetyLine,
  ScoreBadge,
  Section,
  Segmented,
  Sheet,
  SheetHead,
  Skeleton,
  Switch,
  ToastHost,
  showToast,
} from '../ui/index.tsx';
import { HomeSheet } from './HomeSheet.tsx';
import { Shell } from './Shell.tsx';
import { useApp } from './store.ts';
import { applyLook } from './theme.ts';
import './gallery.css';

const H = 3_600_000;
const freshness = (level: Freshness['level'], ageMs: number): Freshness => ({
  level,
  ageMs,
  fetchedAt: utcMs(1_798_365_600_000 - ageMs),
  via: 'network',
});
const FRESH = freshness('fresh', 40 * 60_000);
const STALE = freshness('stale', 9 * H);
const OLD = freshness('expired', 74 * H);
const ready = (f: Freshness, more: object = {}): Loadable<string> => ({
  status: 'ready', value: 'Olas de 1,4 m', freshness: f, refreshing: false, ...more,
}); // prettier-ignore

const line = (
  <>
    <Confidence band="medium" />
    <span>Marea subiendo</span>
  </>
);
const PLATES = {
  dentro: (
    <Plate
      spoken="Mejor hoy, de 16 a 18 horas, en Cabo de San Cibrao. Confianza media."
      safety={
        <SafetyLine level="ok" age={<Age freshness={FRESH} />}>
          Mar dentro del límite: 1,4 m
        </SafetyLine>
      }
      open={{ label: 'Mejor hoy, 16–18 h, Cabo de San Cibrao. Ver la zona', onClick: () => undefined }}
    >
      <PlateAnswer when="16–18 h" label="Mejor hoy" place="Cabo de San Cibrao" line={line} />
    </Plate>
  ),
  precaucion: (
    <Plate
      spoken="Quizá hoy, de 8 a 10 horas, en Praia de Esteiro e Punta Roncadoira. Confianza baja."
      safety={
        <SafetyLine level="caution" age={<Age freshness={FRESH} />}>
          Precaución: olas de 1,6 m cada 12 s
        </SafetyLine>
      }
    >
      <PlateAnswer
        when="≈8–10 h"
        label="Quizá hoy"
        place="Praia de Esteiro e Punta Roncadoira de Viveiro"
        line={
          <>
            <Confidence band="low" />
            <span>Marea bajando</span>
          </>
        }
      />
    </Plate>
  ),
  desconocida: (
    <Plate
      spoken="Nada que recomendar."
      safety={
        <SafetyLine level="unknown" age={<Age freshness={STALE} />}>
          Seguridad sin comprobar: falta el oleaje
        </SafetyLine>
      }
    >
      <PlateAnswer when="Nada que recomendar" line="No podemos comprobar el mar en ninguna zona." />
    </Plate>
  ),
  peligro: (
    <Plate
      tone="danger"
      spoken="Esta semana no recomendamos pescar desde costa."
      safety={
        <SafetyLine level="danger" age={<Age freshness={FRESH} />}>
          Peligro ahora
        </SafetyLine>
      }
      open={{
        label: 'Esta semana no recomendamos pescar desde costa. Ver el mar día a día',
        onClick: () => undefined,
      }}
    >
      <PlateDanger
        headline="Esta semana no recomendamos pescar desde costa"
        cause="Olas de hasta 5,7 m. Nuestro límite, no oficial, es 2,5 m."
      />
    </Plate>
  ),
  cargando: (
    <Plate
      spoken="Cargando la previsión…"
      safety={<SafetyLine level="unknown">Comprobando el mar…</SafetyLine>}
    >
      <Skeleton width="200px" height="48px" />
      <Skeleton width="260px" height="18px" />
    </Plate>
  ),
} satisfies Record<string, ReactNode>;

function SampleHome() {
  return (
    <HomeSheet>
      <SheetHead lead="81" title="Cabo de San Cibrao" detail="Índice · confianza media" />
      <p>Contenido de la hoja de inicio.</p>
      {Array.from({ length: 12 }, (_, i) => (
        <p key={i}>Fila {i + 1}</p>
      ))}
    </HomeSheet>
  );
}

/** `query` is the address as it was opened: the router soon writes its own. */
export default function Gallery({ query }: { readonly query: string }) {
  const asked = new URLSearchParams(query);
  const wanted = asked.get('pantalla');
  // `&demo` shows the strip of the demo mode without a server.
  const demo = asked.has('demo');
  useEffect(() => {
    void loadMessages();
    const now = utcMs(1_798_365_600_000);
    if (demo)
      useApp.getState().setMeta({
        version: '0', mode: 'demo', now, fixedNow: now, budgetExhausted: false, basemapTiles: '',
      }); // prettier-ignore
  }, [demo]);
  if (wanted === 'error') return <Shell answer={<Broken />} />;
  if (wanted !== null && Object.hasOwn(PLATES, wanted))
    return (
      <Shell
        answer={
          <>
            {PLATES[wanted as keyof typeof PLATES]}
            <SampleHome />
          </>
        }
      />
    );
  return <Controls />;
}
function Broken(): ReactNode {
  throw new Error('Fallo de prueba');
}

function Controls() {
  const theme = useApp((s) => s.settings.theme);
  const locale = useApp((s) => s.settings.locale);
  const reducedMotion = useApp((s) => s.settings.reducedMotion);
  const update = useApp((s) => s.updateSettings);
  const [dialog, setDialog] = useState<'plain' | 'confirm' | 'full' | null>(null);
  const [on, setOn] = useState(true);
  const [pick, setPick] = useState('b');
  const [filter, setFilter] = useState(true);
  const [text, setText] = useState('');
  const [position, setPosition] = useState<SheetPosition>('half');
  const [star, setStar] = useState(false);
  useEffect(
    () => applyLook({ ...DEFAULT_SETTINGS, theme, locale, reducedMotion }),
    [theme, locale, reducedMotion],
  );
  const nothing = () => undefined;
  return (
    <main className="app-gallery">
      <h1>Galería de controles</h1>
      <h2 className="ui-hidden">Todos los estados</h2>
      <div className="app-gallery-row">
        <Segmented
          label="Pantalla"
          value={theme}
          onChange={(v) => update({ theme: v })}
          options={[
            { value: 'light', label: 'Clara', icon: 'sun' },
            { value: 'dark', label: 'Oscura', icon: 'moon' },
            { value: 'night', label: 'Roja', icon: 'themeNight' },
          ]}
        />
        <Segmented
          label="Idioma"
          value={locale}
          onChange={(v) => update({ locale: v })}
          options={[
            { value: 'es', label: 'ES' },
            { value: 'gl', label: 'GL' },
            { value: 'en', label: 'EN' },
          ]}
        />
        <Switch
          label="Reducir movimiento"
          checked={reducedMotion === 'on'}
          onChange={(v) => update({ reducedMotion: v ? 'on' : 'system' })}
        />
      </div>
      <Section title="Botones">
        <div className="app-gallery-row">
          <Button tone="primary" onClick={nothing}>
            Guardar
          </Button>
          <Button onClick={nothing} icon="share">
            Compartir
          </Button>
          <Button tone="danger" onClick={nothing} icon="trash">
            Borrar
          </Button>
          <Button tone="danger" final onClick={nothing}>
            Borrar todo
          </Button>
          <Button disabled onClick={nothing}>
            Comparar
          </Button>
          <Button busy onClick={nothing}>
            Guardando…
          </Button>
        </div>
        <div className="app-gallery-row">
          <Chip opens="dialog" onClick={nothing}>
            Lubina · costa
          </Chip>
          <Chip pressed={filter} onClick={() => setFilter(!filter)}>
            Spinning
          </Chip>
          <IconButton icon="layers" label="Capas" onClick={nothing} />
          <IconButton icon="favouriteOn" pressed label="Guardado" onClick={nothing} />
          <IconButton icon="close" look="bare" label="Cerrar" onClick={nothing} />
          <IconButton icon="minus" disabled label="Alejar" onClick={nothing} />
          <ExternalLink href="https://www.aemet.es/" newTab="se abre en otra pestaña">
            Avisos de AEMET
          </ExternalLink>
        </div>
      </Section>
      <Section title="Elegir">
        <div className="app-gallery-columns">
          <RadioList
            label="Especie"
            value={pick}
            onChange={setPick}
            options={[
              { value: 'a', label: 'Cualquier especie', detail: 'La mejor de cada hora' },
              { value: 'b', label: 'Lubina', icon: 'fish' },
              { value: 'c', label: 'Pulpo', icon: 'fish', disabled: true, detail: 'No disponible ahora' },
            ]}
          />
          <div>
            <Switch label="Profundidad" checked={on} onChange={setOn} />
            <Switch
              label="Avisos"
              detail="Solo con la app abierta"
              checked={!on}
              onChange={(v) => setOn(!v)}
            />
            <Switch label="Sin permiso" checked={false} disabled onChange={nothing} />
          </div>
          <Field
            label="Longitud"
            unit="cm"
            inputMode="decimal"
            value={text}
            help="Desde el morro hasta la cola"
            onChange={(e) => setText(e.target.value)}
          />
          <Field label="Hora" value="25:70" readOnly error="Escribe una hora entre 00:00 y 23:59." />
        </div>
      </Section>
      <Section title="Listas">
        <List label="Zonas">
          <ListRow
            lead={<b>1</b>}
            title="Cabo de San Cibrao"
            detail="Marea subiendo, olas de 1,4 m · 4 km"
            figure={<ScoreBadge score={81} band="medium" blocked={false} />}
            onClick={nothing}
            current
          />
          <ListRow
            lead={<b>2</b>}
            title="Punta Fontáns"
            detail="Marea subiendo · 9 km"
            figure={<ScoreBadge score={77} band="low" blocked={false} />}
            onClick={nothing}
          />
          <ListRow
            icon="shore"
            title="Punta de Roncadoira"
            detail="Olas de 3,2 m"
            figure={<ScoreBadge score={71} band="medium" blocked />}
            onClick={nothing}
            actions={<IconButton icon="more" look="bare" label="Opciones" onClick={nothing} />}
          />
        </List>
      </Section>
      <Section title="Placa y línea de seguridad">
        <div className="app-gallery-columns">
          {Object.entries(PLATES).map(([name, plate]) => (
            <div key={name} className="app-gallery-plate">
              {plate}
            </div>
          ))}
        </div>
      </Section>
      <h2 className="ui-hidden">Más estados</h2>
      <Section title="Índice y confianza">
        <div className="app-gallery-row">
          <ScoreBadge size="large" score={81} band="medium" blocked={false} />
          <ScoreBadge size="large" score={77} band="low" blocked={false} />
          <ScoreBadge size="large" score={77} band="low" blocked />
          <ScoreBadge score={null} band={null} blocked={false} />
          <Confidence band="high" />
          <Confidence band="medium" />
          <Confidence band="low" cause="el oleaje se calcula a 17 km de aquí" />
          <Confidence band="medium" size="large" />
        </div>
      </Section>
      <Section title="Notas y estados">
        <div className="app-gallery-columns">
          <Notice title="Antes de empezar">Marea estima condiciones, no capturas.</Notice>
          <Notice tone="caution" title="Precaución">
            Olas de 1,6 m cada 12 s.
          </Notice>
          <Notice tone="danger" title="No recomendado">
            Olas de 3,2 m. Mantente lejos de la orilla.
          </Notice>
          <LoadableView
            state={{ status: 'loading' }}
            skeleton={
              <>
                <Skeleton height="28px" width="60%" />
                <Skeleton height="60px" />
              </>
            }
          >
            {() => null}
          </LoadableView>
          <LoadableView state={ready(FRESH)} skeleton={null}>
            {(v) => <p>{v}</p>}
          </LoadableView>
          <LoadableView state={ready(STALE)} skeleton={null}>
            {(v) => <p>{v}</p>}
          </LoadableView>
          <LoadableView state={ready(OLD)} skeleton={null}>
            {(v) => <p>{v}</p>}
          </LoadableView>
          <LoadableView state={ready(STALE, { refreshing: true })} skeleton={null}>
            {(v) => <p>{v}</p>}
          </LoadableView>
          <LoadableView state={ready(STALE, { refreshError: appError('timeout') })} skeleton={null}>
            {(v) => <p>{v}</p>}
          </LoadableView>
          <p>
            <Age freshness={STALE} offline />
          </p>
          {ERROR_CODES.map((code) => (
            <ErrorNote key={code} code={code} {...(appError(code).retryable ? { onRetry: nothing } : {})} />
          ))}
          {EMPTY_REASONS.map((reason) => (
            <EmptyNote
              key={reason}
              reason={reason}
              actions={<Button onClick={nothing}>Quitar filtros</Button>}
            />
          ))}
        </div>
      </Section>
      <Section title="Diálogos y avisos breves">
        <div className="app-gallery-row">
          <Button onClick={() => setDialog('plain')}>Abrir diálogo</Button>
          <Button onClick={() => setDialog('full')}>Abrir búsqueda</Button>
          <Button onClick={() => setDialog('confirm')}>Abrir confirmación</Button>
          <Button onClick={() => showToast({ message: 'Zona guardada' })}>Aviso</Button>
          <Button
            onClick={() =>
              showToast({
                message: 'Borrado: Cabo de San Cibrao',
                action: { label: 'Deshacer', run: nothing },
              })
            }
          >
            Aviso con deshacer
          </Button>
        </div>
      </Section>
      <Section title="Hoja">
        <div className="app-gallery-stage">
          <Sheet
            title="Punto en el mar"
            position={position}
            onPosition={setPosition}
            onClose={() => setPosition('low')}
          >
            <SheetHead
              lead="81"
              title="Cabo de San Cibrao"
              detail="Cabo rocoso · acceso no comprobado"
              actions={
                <IconButton
                  icon={star ? 'favouriteOn' : 'favourite'}
                  pressed={star}
                  look="bare"
                  label="Guardar"
                  onClick={() => setStar(!star)}
                />
              }
            />
            {Array.from({ length: 20 }, (_, i) => (
              <p key={i}>Contenido, línea {i + 1}</p>
            ))}
          </Sheet>
        </div>
      </Section>
      <Section title="Iconos">
        <ul className="app-gallery-icons">
          {ICON_NAMES.map((name) => (
            <li key={name}>
              <Icon name={name} />
              <Icon name={name} size={20} />
              <span>{name}</span>
            </li>
          ))}
        </ul>
      </Section>
      <div className="app-gallery-toasts">
        <ToastHost />
      </div>
      <Announcer />
      {dialog === 'confirm' && (
        <ConfirmDialog
          title="¿Descartar esta captura?"
          confirmLabel="Descartar"
          cancelLabel="Seguir editando"
          onCancel={() => setDialog(null)}
          onConfirm={() => setDialog(null)}
        >
          No se guardará nada.
        </ConfirmDialog>
      )}
      {(dialog === 'plain' || dialog === 'full') && (
        <Dialog
          title="Qué pescas"
          size={dialog === 'full' ? 'full' : 'fit'}
          onClose={() => setDialog(null)}
          footer={
            <Button tone="primary" onClick={() => setDialog(null)}>
              Guardar
            </Button>
          }
        >
          {Array.from({ length: 30 }, (_, i) => (
            <p key={i}>Línea {i + 1}</p>
          ))}
        </Dialog>
      )}
    </main>
  );
}
