import { type AppError, DEFAULT_SETTINGS, toCivilDate } from '@marea/shared';
import { type ChangeEvent, useId, useState } from 'react';
import { useServices } from '../app/services.ts';
import { useApp } from '../app/store.ts';
import { useFormat, useI18n } from '../i18n/index.ts';
import { setBusy } from '../offline/busy.ts';
import { eraseUserData } from '../offline/device.ts';
import { exportFiles, readImportFile } from '../offline/transfer.ts';
import { Button, ConfirmDialog, ErrorNote, Icon, Notice, showToast } from '../ui/index.tsx';
import './log.css';

/** Hands files to the browser's own download. Nothing goes through the network. */
function download(files: readonly Blob[], name: (part: number | null) => string): void {
  files.forEach((file, i) => {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = name(files.length === 1 ? null : i + 1);
    a.click();
    // Some browsers read the address after the click has returned.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  });
}

type Outcome =
  | { readonly kind: 'error'; readonly error: AppError }
  | { readonly kind: 'imported'; readonly added: number; readonly updated: number; readonly same: number };

/** Copy out, copy in and, in the settings, delete everything. */
export function DataControls({ erase = false }: { readonly erase?: boolean }) {
  const { t, plural } = useI18n();
  const f = useFormat();
  const { device } = useServices();
  const id = useId();
  const [working, setWorking] = useState<'export' | 'import' | 'erase' | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [asking, setAsking] = useState(false);

  const run = async (what: 'export' | 'import' | 'erase', work: () => Promise<void>) => {
    if (working) return;
    setWorking(what);
    setOutcome(null);
    setBusy('data', true);
    try {
      await work();
    } catch {
      setOutcome({ kind: 'error', error: { code: 'internal', retryable: true } });
    } finally {
      setBusy('data', false);
      setWorking(null);
    }
  };
  const exportAll = () =>
    run('export', async () => {
      const r = await device.exportCatches();
      if (!r.ok) return setOutcome({ kind: 'error', error: r.error });
      const files = exportFiles(r.value);
      const day = toCivilDate(useApp.getState().now);
      download(files, (part) => `marea-${day}${part === null ? '' : `-${part}`}.json`);
      const size = f.bytes(files.reduce((n, b) => n + b.size, 0));
      showToast({ message: plural('log.data.exported', r.value.entries.length, { size }) });
    });
  const importOne = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void run('import', async () => {
      const read = await readImportFile(file);
      const r = read.ok ? await device.importCatches(read.value) : read;
      if (!r.ok) return setOutcome({ kind: 'error', error: r.error });
      const { added, updated } = r.value;
      const total = read.ok ? read.value.entries.length : 0;
      setOutcome({ kind: 'imported', added, updated, same: total - added - updated });
    });
  };
  const eraseAll = () =>
    run('erase', async () => {
      const r = await eraseUserData();
      setAsking(false);
      if (!r.ok) return setOutcome({ kind: 'error', error: r.error });
      // These say where somebody goes as much as the catches do.
      useApp.getState().updateSettings({ recentSearches: [], lastPoint: DEFAULT_SETTINGS.lastPoint });
      showToast({ message: t('log.data.erased') });
    });

  return (
    <div className="log-data">
      <p>{t('log.data.about')}</p>
      <div className="ui-actions">
        <Button icon="export" busy={working === 'export'} onClick={() => void exportAll()}>
          {t(working === 'export' ? 'log.data.exporting' : 'log.data.export')}
        </Button>
        <input
          id={id}
          className="ui-hidden"
          type="file"
          accept=".json,application/json"
          disabled={working !== null}
          onChange={importOne}
        />
        <label className="ui-button log-file" htmlFor={id} data-tone="plain">
          <Icon name="import" size={20} />
          <span>{t(working === 'import' ? 'log.data.importing' : 'log.data.import')}</span>
        </label>
      </div>
      <p className="log-quiet">{t('log.data.warning')}</p>
      {outcome?.kind === 'error' && <ErrorNote code={outcome.error.code} />}
      {outcome?.kind === 'imported' && (
        <div role="status">
          <Notice title={t('log.data.imported')} icon="check">
            <p>
              {t('log.data.importedDetail', {
                added: f.number(outcome.added),
                updated: f.number(outcome.updated),
                same: f.number(outcome.same),
              })}
            </p>
          </Notice>
        </div>
      )}
      {erase && (
        <Button tone="danger" icon="trash" onClick={() => setAsking(true)}>
          {t('log.data.erase')}
        </Button>
      )}
      {asking && (
        <ConfirmDialog
          title={t('log.data.eraseTitle')}
          confirmLabel={t(working === 'erase' ? 'log.data.erasing' : 'log.data.eraseConfirm')}
          busy={working === 'erase'}
          onCancel={() => setAsking(false)}
          onConfirm={() => void eraseAll()}
        >
          <p>{t('log.data.eraseBody')}</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
