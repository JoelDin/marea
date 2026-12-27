import {
  type AppError,
  type CatchEntry,
  type Favourite,
  type MethodId,
  METHOD_IDS,
  SPECIES_IDS,
} from '@marea/shared';
import { regulationsFor } from '@marea/config';
import { type ChangeEvent, type Ref, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { scoreQuery } from '../app/selectors.ts';
import { useServices } from '../app/services.ts';
import { useApp } from '../app/store.ts';
import { useFormat, useI18n } from '../i18n/index.ts';
import { setBusy } from '../offline/busy.ts';
import { preparePhoto } from '../offline/photo.ts';
import {
  Button,
  Chip,
  ConfirmDialog,
  Dialog,
  ErrorNote,
  Field,
  Icon,
  IconButton,
  Segmented,
  Switch,
  showToast,
} from '../ui/index.tsx';
import { ConditionsBox } from './Conditions.tsx';
import {
  type FieldName,
  type FormErrors,
  type FormPhoto,
  type FormValues,
  check,
  fromDraft,
  fromEntry,
  fromField,
  toEntry,
  toNumber,
  usable,
} from './formState.ts';
import { type Open, closeForm, useFormHost } from './host.ts';
import { declareRule, sizeAdvice } from './legal.ts';
import { methodName, speciesName } from './names.ts';
import { DeclareNote, SizeAdviceBox } from './SizeAdvice.tsx';
import { useConditions } from './useConditions.ts';
import { removeWithUndo, usePhoto } from './useLog.ts';
import './log.css';

const MAX_PHOTOS = 6;

/** Mounted once by the shell. */
export function CatchFormHost() {
  const { open, serial } = useFormHost();
  return open && <CatchForm key={serial} open={open} />;
}

function CatchForm({ open }: { readonly open: Open }) {
  const { t } = useI18n();
  const f = useFormat();
  const { device } = useServices();
  const now = useApp((s) => s.now);
  const settings = useApp((s) => s.settings);
  const entry = open.kind === 'edit' ? open.entry : null;
  const [start] = useState<FormValues>(() =>
    open.kind === 'edit'
      ? // As many decimals as it was written with.
        fromEntry(open.entry, (v) => f.number(v, `${v}`.split('.')[1]?.length ?? 0).replace(/\s/g, ''))
      : fromDraft(open.draft, {
          now,
          mode: settings.mode ?? 'shore',
          species: settings.species === 'any' ? null : settings.species,
        }),
  );
  const [v, setV] = useState(start);
  const [errors, setErrors] = useState<FormErrors>({});
  const [failure, setFailure] = useState<AppError | null>(null);
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const set = (patch: Partial<FormValues>) => setV((old) => ({ ...old, ...patch }));
  const dirty = v !== start && JSON.stringify(v) !== JSON.stringify(start);

  // An update of the app waits, and the browser asks, while there is something to lose.
  useEffect(() => {
    setBusy('form', dirty);
    if (!dirty) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', ask);
    return () => {
      removeEventListener('beforeunload', ask);
      setBusy('form', false);
    };
  }, [dirty]);

  const caughtAt = fromField(v.when, entry?.caughtAt);
  const query = scoreQuery({ settings, now });
  const conditions = useConditions(
    {
      point: v.point,
      t: caughtAt,
      query: {
        ...query,
        species: v.species && v.species !== 'other' ? v.species : 'any',
        mode: v.mode,
        methods: v.method ? [v.method] : [],
      },
    },
    open.kind === 'edit' ? open.entry.conditions : usable(open.draft.conditions, now),
    entry !== null,
  );

  const whenRef = useRef<HTMLInputElement>(null);
  const lengthRef = useRef<HTMLInputElement>(null);
  const weightRef = useRef<HTMLInputElement>(null);
  const [more, setMore] = useState(entry !== null);
  const save = async () => {
    const found = check(v, now, entry?.caughtAt);
    setErrors(found);
    const first = (['length', 'when', 'weight'] satisfies FieldName[]).find((name) => found[name]);
    if (first) {
      setMore(true);
      // After the folded part has opened.
      const field = { when: whenRef, length: lengthRef, weight: weightRef }[first];
      setTimeout(() => field.current?.focus());
      return;
    }
    setSaving(true);
    setFailure(null);
    const next = toEntry(v, {
      id: entry?.id ?? crypto.randomUUID(),
      now,
      before: entry,
      conditions: await conditions.settle(),
    });
    const fresh = new Map(v.photos.flatMap((p) => (p.blob ? [[p.id, p.blob] as const] : [])));
    const r = await device.saveCatch(next, fresh);
    setSaving(false);
    if (!r.ok) return setFailure(r.error);
    setBusy('form', false);
    closeForm();
    showToast({ message: t(next.outcome === 'blank' ? 'log.form.savedBlank' : 'log.form.saved') });
  };
  const remove = async (gone: CatchEntry) => {
    setSaving(true);
    const r = await removeWithUndo(device, gone);
    setSaving(false);
    if (!r.ok) return setFailure(r.error);
    setBusy('form', false);
    closeForm();
    const undo = () =>
      void r.value().then((back) => {
        if (!back.ok) showToast({ message: t('log.form.undoFailed') });
      });
    showToast({ message: t('log.form.deleted'), action: { label: t('log.form.undo'), run: undo } });
  };
  const leave = () => (dirty ? setLeaving(true) : closeForm());

  const fish = v.outcome === 'catch';
  const advice = useMemo(
    () =>
      sizeAdvice(
        {
          outcome: v.outcome,
          species: v.species === 'other' ? null : v.species,
          otherSpecies: v.species === 'other' ? v.otherSpecies || '?' : null,
          lengthCm: toNumber(v.length),
          weightKg: toNumber(v.weight),
          mode: v.mode,
          point: v.point,
        },
        caughtAt ?? now,
        regulationsFor,
      ),
    [v, caughtAt, now],
  );
  const declare = declareRule(
    { ...v, species: v.species === 'other' ? null : v.species },
    caughtAt ?? now,
    regulationsFor,
  );
  const needsWeight = advice.kind === 'rules' && advice.checks.some((c) => c.rule.rule.unit === 'kg');
  const byMantle = advice.kind === 'rules' && advice.checks.some((c) => c.rule.rule.unit === 'cmMantle');
  const message = (name: FieldName) => (errors[name] ? t(errors[name]) : null);
  const weightField = (
    <Field
      ref={weightRef}
      label={t('log.form.weight')}
      unit="kg"
      inputMode="decimal"
      autoComplete="off"
      value={v.weight}
      error={message('weight')}
      onChange={(e) => set({ weight: e.target.value })}
    />
  );

  return (
    <>
      <Dialog
        size="full"
        title={t(entry ? 'log.form.titleEdit' : 'log.form.titleNew')}
        onClose={leave}
        footer={
          <Button tone="primary" wide busy={saving} onClick={() => void save()}>
            {t(saving ? 'log.form.saving' : 'log.form.save')}
          </Button>
        }
      >
        <div className="log-form">
          {failure && (
            <div className="log-failure">
              <ErrorNote code={failure.code} />
            </div>
          )}
          <Segmented
            label={t('log.form.outcome')}
            value={v.outcome}
            options={[
              { value: 'catch', label: t('log.outcome.catch'), icon: 'fish' },
              { value: 'blank', label: t('log.outcome.blank') },
            ]}
            onChange={(outcome) => set({ outcome })}
          />
          <Photos photos={v.photos} onChange={(photos) => set({ photos })} />
          <SpeciesField v={v} set={set} />
          {fish && (
            <Stepper
              label={t(byMantle ? 'log.form.lengthMantle' : 'log.form.length')}
              value={v.length}
              error={message('length')}
              inputRef={lengthRef}
              onChange={(length) => set({ length })}
            />
          )}
          {fish && needsWeight && weightField}
          {fish && <SizeAdviceBox advice={advice} released={v.released} />}
          {declare && <DeclareNote rule={declare} />}
          {fish && (
            <Switch
              label={t('log.form.released')}
              checked={v.released}
              onChange={(released) => set({ released })}
            />
          )}

          <Field
            ref={whenRef}
            type="datetime-local"
            label={t('log.form.when')}
            required
            help={t('log.form.whenHelp')}
            error={message('when')}
            value={v.when}
            onChange={(e) => set({ when: e.target.value })}
          />
          <PlaceField v={v} set={set} />

          <details className="log-more" open={more} onToggle={(e) => setMore(e.currentTarget.open)}>
            <summary>
              {t('log.form.more')}
              <Icon name={more ? 'chevronUp' : 'chevronDown'} size={20} />
            </summary>
            <div className="log-form">
              {fish && !needsWeight && weightField}
              <Segmented
                label={t('log.form.mode')}
                value={v.mode}
                options={[
                  { value: 'shore', label: t('log.form.shore'), icon: 'shore' },
                  { value: 'boat', label: t('log.form.boat'), icon: 'boat' },
                ]}
                onChange={(mode) => set({ mode })}
              />
              <Select
                label={t('log.form.method')}
                value={v.method ?? ''}
                onChange={(method) => set({ method: (method || null) as MethodId | null })}
                options={[
                  ['', t('log.form.notSaid')],
                  ...METHOD_IDS.map((id) => [id, methodName(t, id)] as const),
                ]}
              />
              <Notes value={v.notes} onChange={(notes) => set({ notes })} />
            </div>
          </details>
          <ConditionsBox state={conditions.state} />
          {entry && (
            <Button tone="danger" icon="trash" wide disabled={saving} onClick={() => void remove(entry)}>
              {t('log.form.delete')}
            </Button>
          )}
        </div>
      </Dialog>
      {leaving && (
        <ConfirmDialog
          title={t(entry ? 'log.form.leaveTitleEdit' : 'log.form.leaveTitle')}
          confirmLabel={t('log.form.discard')}
          cancelLabel={t('log.form.keepEditing')}
          onCancel={() => setLeaving(false)}
          onConfirm={() => {
            setBusy('form', false);
            closeForm();
          }}
        >
          <p>{t('log.form.leaveBody')}</p>
        </ConfirmDialog>
      )}
    </>
  );
}

interface PartProps {
  readonly v: FormValues;
  readonly set: (patch: Partial<FormValues>) => void;
}

function Select({
  label,
  value,
  options,
  onChange,
}: {
  // prettier-ignore
  readonly label: string;
  readonly value: string;
  readonly options: readonly (readonly [value: string, label: string])[];
  readonly onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="log-select">
      <label htmlFor={id}>{label}</label>
      <span>
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
          {options.map(([key, text]) => (
            <option key={key} value={key}>
              {text}
            </option>
          ))}
        </select>
        <Icon name="chevronDown" size={20} />
      </span>
    </div>
  );
}

function SpeciesField({ v, set }: PartProps) {
  const { t } = useI18n();
  return (
    <>
      <Select
        label={t(v.outcome === 'blank' ? 'log.form.speciesSought' : 'log.form.species')}
        value={v.species ?? ''}
        onChange={(id) => set({ species: (id || null) as FormValues['species'] })}
        options={[
          ['', t(v.outcome === 'blank' ? 'log.form.speciesAny' : 'log.form.notSaid')],
          ...SPECIES_IDS.map((id) => [id, speciesName(t, id)] as const),
          ['other', t('log.form.speciesOther')],
        ]}
      />
      {v.species === 'other' && (
        <Field
          label={t('log.form.otherName')}
          maxLength={80}
          value={v.otherSpecies}
          onChange={(e) => set({ otherSpecies: e.target.value })}
        />
      )}
    </>
  );
}

/** A number with − and +, to fill in with one wet thumb. */
function Stepper({
  label,
  value,
  error,
  onChange,
  inputRef,
}: {
  // prettier-ignore
  readonly label: string;
  readonly value: string;
  readonly error: string | null;
  readonly onChange: (value: string) => void;
  readonly inputRef: Ref<HTMLInputElement>;
}) {
  const { t } = useI18n();
  const f = useFormat();
  const by = (step: number) => {
    const n = toNumber(value);
    // From empty, a size near the usual minimum: fewer presses than from zero.
    const next = n === null || Number.isNaN(n) ? 30 : Math.min(400, Math.max(1, n + step));
    onChange(f.number(next, Number.isInteger(next) ? 0 : 1));
  };
  return (
    <div className="log-stepper">
      <Field
        ref={inputRef}
        label={label}
        unit="cm"
        inputMode="decimal"
        autoComplete="off"
        value={value}
        error={error}
        onChange={(e) => onChange(e.target.value)}
      />
      <IconButton icon="minus" label={t('log.form.less')} onClick={() => by(-1)} />
      <IconButton icon="plus" label={t('log.form.more1')} onClick={() => by(1)} />
    </div>
  );
}

function PlaceField({ v, set }: PartProps) {
  const { t } = useI18n();
  const f = useFormat();
  const { device } = useServices();
  const userLocation = useApp((s) => s.userLocation);
  const [favourites, setFavourites] = useState<readonly Favourite[]>([]);
  const [locating, setLocating] = useState<'no' | 'busy' | 'failed'>('no');
  useEffect(() => {
    let mounted = true;
    void device.favourites().then((r) => mounted && r.ok && setFavourites(r.value));
    return () => {
      mounted = false;
    };
  }, [device]);
  const locate = () => {
    if (userLocation) return set({ point: userLocation });
    if (!('geolocation' in navigator)) return setLocating('failed');
    setLocating('busy');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        // To about 10 m: the log does not need more. It stays in the form; the rest of the app is not told, so
        // no search or ranking is ever asked for around it.
        const point = { lat: Number(coords.latitude.toFixed(4)), lon: Number(coords.longitude.toFixed(4)) };
        setLocating('no');
        set({ point });
      },
      () => setLocating('failed'),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  };
  return (
    <fieldset className="log-place">
      <legend className="ui-hidden">{t('log.form.place')}</legend>
      <Field
        label={t('log.form.placeName')}
        maxLength={120}
        value={v.placeName}
        onChange={(e) => set({ placeName: e.target.value })}
      />
      {v.point ? (
        <p className="log-point">
          <Icon name="locate" size={20} />
          <span>{t('log.form.point', { lat: f.number(v.point.lat, 3), lon: f.number(v.point.lon, 3) })}</span>
          <IconButton
            icon="close"
            look="bare"
            label={t('log.form.pointRemove')}
            onClick={() => set({ point: null })}
          />
        </p>
      ) : (
        <div className="log-chips">
          <Chip icon="locate" onClick={locate}>
            {t(locating === 'busy' ? 'log.form.locating' : 'log.form.useLocation')}
          </Chip>
          {favourites.slice(0, 5).map((place) => (
            <Chip
              key={place.id}
              icon="favouriteOn"
              onClick={() => set({ point: { lat: place.lat, lon: place.lon }, placeName: place.name })}
            >
              {place.name}
            </Chip>
          ))}
        </div>
      )}
      {locating === 'failed' && !v.point && <p role="alert">{t('log.form.locateFailed')}</p>}
    </fieldset>
  );
}

function Notes({ value, onChange }: { readonly value: string; readonly onChange: (v: string) => void }) {
  const { t } = useI18n();
  const id = useId();
  return (
    <div className="log-notes">
      <label htmlFor={id}>{t('log.form.notes')}</label>
      <textarea id={id} rows={3} maxLength={2000} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function Photos({
  photos,
  onChange,
}: {
  readonly photos: readonly FormPhoto[];
  readonly onChange: (p: readonly FormPhoto[]) => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const [state, setState] = useState<'idle' | 'reading' | 'failed'>('idle');
  const latest = useRef(photos);
  useEffect(() => {
    latest.current = photos;
  }, [photos]);
  const add = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])].slice(0, MAX_PHOTOS - photos.length);
    // The same file can then be chosen again.
    e.target.value = '';
    if (files.length === 0) return;
    setState('reading');
    const ready: FormPhoto[] = [];
    let failed = false;
    for (const file of files) {
      const r = await preparePhoto(file);
      if (r.ok) ready.push({ id: crypto.randomUUID(), blob: r.value });
      else failed = true;
    }
    if (ready.length > 0) onChange([...latest.current, ...ready]);
    setState(failed ? 'failed' : 'idle');
  };
  return (
    <div className="log-photos">
      {photos.length > 0 && (
        <ul role="list">
          {photos.map((p, i) => (
            <li key={p.id}>
              <Photo photo={p} alt={t('log.form.photoAlt', { n: i + 1 })} />
              <IconButton
                icon="close"
                label={t('log.form.photoRemove', { n: i + 1 })}
                onClick={() => onChange(photos.filter((o) => o !== p))}
              />
            </li>
          ))}
        </ul>
      )}
      {photos.length < MAX_PHOTOS && (
        <>
          <input
            id={id}
            className="ui-hidden"
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => void add(e)}
          />
          <label htmlFor={id} className="log-photo-button" data-small={photos.length > 0 || undefined}>
            <Icon name="camera" />
            <span>
              {t(
                state === 'reading'
                  ? 'log.form.photoReading'
                  : photos.length > 0
                    ? 'log.form.photoMore'
                    : 'log.form.photo',
              )}
            </span>
          </label>
        </>
      )}
      {state === 'failed' && <p role="alert">{t('log.form.photoFailed')}</p>}
      <p className="log-quiet">{t('log.form.photoPrivacy')}</p>
    </div>
  );
}

function Photo({ photo, alt }: { readonly photo: FormPhoto; readonly alt: string }) {
  const { blob } = photo;
  const stored = usePhoto(blob ? null : photo.id);
  const draw = useCallback(
    (el: HTMLImageElement | null) => {
      if (!el || !blob) return;
      const url = URL.createObjectURL(blob);
      el.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [blob],
  );
  if (blob) return <img ref={draw} alt={alt} />;
  return stored ? <img src={stored} alt={alt} /> : <span className="ui-skeleton" />;
}
