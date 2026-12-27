import { type AppError, type Favourite } from '@marea/shared';
import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useServices } from '../../app/services.ts';
import { useApp } from '../../app/store.ts';
import { type SearchComponent } from '../../contracts.ts';
import { useFormat, useI18n } from '../../i18n/index.ts';
import { EmptyNote, Icon, IconButton } from '../../ui/index.tsx';
import { useMap } from '../engine/state.ts';
import { type Hit, type PlaceIndex, indexPlaces, nearbyPlaces, onlineHits, searchPlaces } from './match.ts';

const PAUSE_MS = 300;
const MIN_LETTERS = 3;

interface Group {
  readonly title: string | null;
  readonly icon: 'favouriteOn' | 'clock' | null;
  readonly hits: readonly Hit[];
}

/** A combobox: the focus stays in the field and the arrows walk the list. */
export const Search: SearchComponent = ({ onChoose }) => {
  const { t, plural } = useI18n();
  const f = useFormat();
  const id = useId();
  const { data, device } = useServices();
  const online = useApp((s) => s.online);
  const recent = useApp((s) => s.settings.recentSearches);
  const near = useMap((s) => s.centre);
  const [text, setText] = useState('');
  const [index, setIndex] = useState<PlaceIndex | null>(null);
  const [favourites, setFavourites] = useState<readonly Favourite[]>([]);
  const [remote, setRemote] = useState<{
    readonly q: string;
    readonly hits: readonly Hit[];
    readonly error: AppError | null;
  } | null>(null);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    void data.gazetteer().then((r) => live && r.ok && setIndex(indexPlaces(r.value)));
    void device.favourites().then((r) => live && r.ok && setFavourites(r.value));
    input.current?.focus();
    return () => void (live = false);
  }, [data, device]);

  const query = text.trim();
  const own = useMemo(() => (index && query ? searchPlaces(index, query, near) : []), [index, query, near]);
  const around = useMemo(() => (index ? nearbyPlaces(index, near) : []), [index, near]);
  const ask = online && query.length >= MIN_LETTERS;
  useEffect(() => {
    if (!ask) return;
    const abort = new AbortController();
    const timer = setTimeout(() => {
      void data.geocode(query, near, abort.signal).then((r) => {
        if (abort.signal.aborted) return;
        setRemote({
          q: query,
          hits: r.ok ? onlineHits(r.value, own, near) : [],
          error: r.ok ? null : r.error,
        });
      });
    }, PAUSE_MS);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [ask, query, near, own, data]);
  const answer = ask && remote?.q === query ? remote : null;
  const waiting = ask && !answer;

  const groups: readonly Group[] = query
    ? [
        { title: null, icon: null, hits: own },
        { title: own.length > 0 ? t('search.more') : null, icon: null, hits: answer?.hits ?? [] },
      ]
    : [
        {
          title: t('search.favourites'),
          icon: 'favouriteOn',
          hits: favourites.map((x) => ({
            key: `f ${x.id}`,
            name: x.name,
            kind: null,
            near: null,
            point: { lat: x.lat, lon: x.lon },
            km: 0,
          })),
        },
        {
          title: t('search.recent'),
          icon: 'clock',
          hits: recent.map((x, i) => ({
            key: `r ${i}`,
            name: x.name,
            kind: null,
            near: null,
            point: { lat: x.lat, lon: x.lon },
            km: 0,
          })),
        },
        { title: t('search.nearby'), icon: null, hits: around },
      ];
  const flat = groups.flatMap((g) => g.hits);
  const at = active < flat.length ? active : -1;
  const empty = query !== '' && flat.length === 0 && !waiting && index !== null;

  const choose = (h: Hit) => {
    const { settings, updateSettings } = useApp.getState();
    const entry = { name: h.name, ...h.point };
    const others = settings.recentSearches.filter(
      (r) => r.name !== h.name || Math.abs(r.lat - h.point.lat) > 0.01,
    );
    updateSettings({ recentSearches: [entry, ...others].slice(0, 5) });
    onChoose(h.point, h.name);
  };
  const go = (to: number) => {
    setActive(to);
    list.current?.querySelectorAll('[role="option"]')[to]?.scrollIntoView?.({ block: 'nearest' });
  };
  const clear = () => {
    setText('');
    setActive(-1);
    input.current?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    const n = flat.length;
    if (e.key === 'ArrowDown' && n) go((at + 1) % n);
    else if (e.key === 'ArrowUp' && n) go(at <= 0 ? n - 1 : at - 1);
    else if (e.key === 'Enter') {
      const hit = flat[Math.max(0, at)];
      if (hit && (query || at >= 0)) choose(hit);
    } else if (e.key === 'Escape' && text) clear();
    else return;
    // An Escape with text empties the field; the next one closes the dialog.
    e.preventDefault();
    e.stopPropagation();
  };
  const detail = (h: Hit): string =>
    [
      h.kind && h.kind !== 'other' ? t(`search.kind.${h.kind}`) : null,
      h.near,
      h.km > 0 ? f.distance(h.km) : null,
    ]
      .filter(Boolean)
      .join(' · ');

  let position = -1;
  return (
    <div className="map-search">
      {/* The dialog around it shows the same words as its title. */}
      <label className="ui-hidden" htmlFor={`${id}-field`}>
        {t('search.label')}
      </label>
      <div className="map-search-field">
        <Icon name="search" />
        <input
          ref={input}
          id={`${id}-field`}
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          maxLength={80}
          role="combobox"
          aria-expanded={flat.length > 0}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={at >= 0 ? `${id}-${at}` : undefined}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setActive(-1);
          }}
          onKeyDown={onKey}
        />
        {text !== '' && <IconButton icon="close" look="bare" label={t('search.clear')} onClick={clear} />}
      </div>
      <div id={`${id}-list`} ref={list} role="listbox" aria-label={t('search.results')}>
        {groups
          .filter((g) => g.hits.length > 0)
          .map((g, i) => (
            <div key={g.title ?? i} role="group" aria-label={g.title ?? t('search.results')}>
              {g.title && (
                <p className="map-search-title" aria-hidden="true">
                  {g.title}
                </p>
              )}
              {g.hits.map((h) => {
                const n = ++position;
                const under = detail(h);
                return (
                  <div
                    key={h.key}
                    id={`${id}-${n}`}
                    className="map-search-row"
                    role="option"
                    aria-selected={n === at}
                    onClick={() => choose(h)}
                  >
                    {g.icon && <Icon name={g.icon} size={20} />}
                    <span>
                      <b>{h.name}</b>
                      {under && <span>{under}</span>}
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
      </div>
      <p className="map-search-state" role="status">
        {waiting && t('search.searching')}
        {query !== '' && !online && t('search.offline')}
        {answer?.error && t('search.failed')}
        {!waiting && query !== '' && flat.length > 0 && (
          <span className="ui-hidden">{plural('search.count', flat.length)}</span>
        )}
      </p>
      {empty && <EmptyNote reason="noSearchResults" />}
    </div>
  );
};
