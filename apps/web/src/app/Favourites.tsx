import { type AppError, type Favourite } from '@marea/shared';
import { useCallback, useEffect, useState } from 'react';
import { useFormat, useI18n } from '../i18n/index.ts';
import {
  Button,
  Chip,
  Dialog,
  EmptyNote,
  ErrorNote,
  Field,
  IconButton,
  List,
  ListRow,
  Loading,
  Skeleton,
  showToast,
} from '../ui/index.tsx';
import { useServices } from './services.ts';
import { useApp } from './store.ts';

/** Reads again whenever anything changes on the device, also from another part of the app. */
export function useFavourites(): readonly Favourite[] | AppError | null {
  const { device } = useServices();
  const [list, setList] = useState<readonly Favourite[] | AppError | null>(null);
  const read = useCallback(() => {
    void device.favourites().then((r) => setList(r.ok ? r.value : r.error));
  }, [device]);
  useEffect(() => {
    read();
    return device.subscribe(read);
  }, [device, read]);
  return list;
}

const LEVELS = [null, 60, 75, 85] as const;

export function FavouritesDialog({ onClose }: { readonly onClose: () => void }) {
  const { t } = useI18n();
  const { device } = useServices();
  const list = useFavourites();
  const [editing, setEditing] = useState<Favourite | null>(null);
  const { openPanel, flyTo } = useApp.getState();

  const remove = async (f: Favourite) => {
    const r = await device.removeFavourite(f.id);
    setEditing(null);
    if (!r.ok) return showToast({ message: t(`error.${r.error.code}.title`) });
    showToast({
      message: t('app.favourites.deleted', { name: f.name }),
      action: { label: t('app.favourites.undo'), run: () => void device.saveFavourite(f) },
    });
  };
  if (editing)
    return (
      <EditFavourite
        favourite={editing}
        onDone={() => setEditing(null)}
        onDelete={() => void remove(editing)}
      />
    );
  return (
    <Dialog title={t('app.favourites.title')} onClose={onClose}>
      {list === null ? (
        <Loading>
          <Skeleton height="48px" />
          <Skeleton height="48px" />
        </Loading>
      ) : 'code' in list ? (
        <ErrorNote code={list.code} />
      ) : list.length === 0 ? (
        <EmptyNote reason="noFavourites" />
      ) : (
        <List>
          {list.map((f) => (
            <ListRow
              key={f.id}
              icon="favouriteOn"
              title={f.name}
              detail={
                f.alertFrom === null
                  ? t('app.favourites.noAlert')
                  : t('app.favourites.alert', { score: f.alertFrom })
              }
              onClick={() => {
                onClose();
                const point = { lat: f.lat, lon: f.lon };
                flyTo(point);
                openPanel({ kind: 'place', point, name: f.name });
              }}
              actions={
                <IconButton
                  icon="edit"
                  look="bare"
                  label={t('app.favourites.manage', { name: f.name })}
                  onClick={() => setEditing(f)}
                />
              }
            />
          ))}
        </List>
      )}
    </Dialog>
  );
}

function EditFavourite({
  favourite,
  onDone,
  onDelete,
}: {
  readonly favourite: Favourite;
  readonly onDone: () => void;
  readonly onDelete: () => void;
}) {
  const { t } = useI18n();
  const f = useFormat();
  const { device } = useServices();
  const [name, setName] = useState(favourite.name);
  const [alertFrom, setAlertFrom] = useState(favourite.alertFrom);
  const [failure, setFailure] = useState<string | null>(null);
  const save = async () => {
    const clean = name.trim();
    if (!clean) return setFailure(t('app.favourites.renameError'));
    const r = await device.saveFavourite({ ...favourite, name: clean, alertFrom });
    if (!r.ok) return setFailure(t(`error.${r.error.code}.title`));
    // Choosing an alert turns the alerts on: otherwise it would never arrive, and nothing would say why.
    if (alertFrom !== null) useApp.getState().updateSettings({ alertsEnabled: true });
    onDone();
  };
  return (
    <Dialog
      title={favourite.name}
      onClose={onDone}
      footer={
        <>
          <Button tone="danger" icon="trash" onClick={onDelete}>
            {t('app.favourites.delete')}
          </Button>
          <Button tone="primary" onClick={() => void save()}>
            {t('app.favourites.save')}
          </Button>
        </>
      }
    >
      <div className="app-stack" data-loose>
        <Field
          label={t('app.favourites.rename')}
          value={name}
          maxLength={120}
          error={failure}
          onChange={(e) => {
            setName(e.target.value);
            setFailure(null);
          }}
        />
        <fieldset>
          <legend className="app-legend">{t('app.favourites.alertLabel')}</legend>
          <div className="app-chips">
            {LEVELS.map((n) => (
              <Chip key={n} pressed={alertFrom === n} onClick={() => setAlertFrom(n)}>
                {n === null ? t('app.favourites.never') : f.number(n)}
              </Chip>
            ))}
          </div>
          <p className="app-help">{t('app.favourites.alertNote')}</p>
        </fieldset>
      </div>
    </Dialog>
  );
}
