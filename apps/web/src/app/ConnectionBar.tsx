import { useFormat, useI18n } from '../i18n/index.ts';
import { useConnection, useWarningTitle } from '../offline/useConnection.ts';
import { Button, hasSidePanel, useLayout } from '../ui/index.tsx';
import { Bar } from './Bars.tsx';
import { useShell } from './shell.ts';

/**
 * One line under the answer for what must not be missed: an official warning, or a forecast that no longer
 * helps. The whole of it is `ConnectionNote`, first in every panel.
 */
export function ConnectionBar() {
  const { t } = useI18n();
  const f = useFormat();
  const side = hasSidePanel(useLayout());
  const { status, warnings } = useConnection();
  const titleOf = useWarningTitle();
  const [warning] = warnings;
  const text = warning
    ? titleOf(warning)
    : status.age?.level === 'expired'
      ? t(status.key, { age: f.age(status.age.ageMs) })
      : null;
  // The status is there before its text: a screen reader announces only what changes inside.
  return (
    <div role="status">
      {text && (
        <Bar
          kind="connection"
          icon={warning ? 'warning' : 'clock'}
          actions={
            !side && (
              <Button
                onClick={() => {
                  if (useShell.getState().sheet === 'low') useShell.getState().setSheet('half');
                  document.querySelector('.ui-sheet-body')?.scrollTo(0, 0);
                }}
              >
                {t('app.connection.see')}
              </Button>
            )
          }
        >
          {text}
        </Bar>
      )}
    </div>
  );
}
