import { type Locator } from '@playwright/test';
import {
  answer,
  at,
  choose,
  days,
  DETAIL,
  dialog,
  dock,
  expect,
  expectSeen,
  controls,
  hand,
  markNames,
  marks,
  minutes,
  open,
  openFromMenu,
  panel,
  plate,
  proposal,
  spoken,
  SPOT,
  spotRows,
  test,
  textOf,
} from './support/app.ts';

const firstName = async (row: Locator): Promise<string> =>
  /Puesto 1(\D+)\d/.exec(await textOf(row))?.[1]?.trim() ?? 'no name';

test.describe('a week with good hours', () => {
  test('safety, time, place, confidence and tide are read without a tap @layout', async ({ page }) => {
    await open(page);
    const best = await proposal(page);
    await expectSeen(plate(page).getByText(/^Mar dentro del límite: 0,\d\sm$/));
    await expectSeen(plate(page).getByText(new RegExp(`^≈?${best.from}–${best.to}\\sh$`)));
    await expectSeen(
      plate(page)
        .getByText(new RegExp(`^${best.sure} (hoy|el )`))
        .last(),
    );
    await expectSeen(plate(page).getByText(best.spot, { exact: true }));
    await expectSeen(plate(page).getByText(best.confidence, { exact: true }));
    await expectSeen(plate(page).getByText(/^Entonces, marea (subiendo|bajando)$/));
    await expectSeen(plate(page).getByText(/^hace 1\smin$/));
    await expectSeen(dock(page).getByText('11:00', { exact: true }));
    await expectSeen(dock(page).getByText(/^Marea bajando, 1,1\sm$/));
    await expectSeen(page.getByText('Datos de ejemplo, 27 dic 2026.'));
  });

  test('a window that begins in the dark says so in the weekly list', async ({ page }) => {
    await open(page, '/zonas/semana');
    const rows = spotRows(panel(page, 'Mejor momento de la semana')).filter({ hasText: /\s6–\d+\sh/ });
    await expect(rows.first()).toBeVisible();
    for (const row of await rows.all()) await expect(row).toContainText('Con precaución');
  });

  test('the plate, the lists and the map propose the same spot and hours', async ({ page }) => {
    await open(page);
    const best = await proposal(page);
    await openFromMenu(page, 'Mejores zonas');
    await expect(spotRows(panel(page, 'Mejores zonas ahora')).first()).toBeVisible();
    await panel(page, 'Mejores zonas ahora')
      .getByRole('button', { name: /^Ver .*más/ })
      .click();
    const equals: string[] = [];
    for (const row of await spotRows(panel(page, 'Mejores zonas ahora')).all()) {
      const name = await firstName(row);
      if (name !== 'no name') equals.push(name);
    }
    expect(equals.length).toBeGreaterThan(0);
    await panel(page, 'Mejores zonas ahora').getByRole('button', { name: 'Cerrar' }).click();
    // The map marks the present hour, like the first list: what is first there is first here. Not all fit, and the
    // pennant of the proposal, which is for another hour, goes before them.
    await expect(marks(page).first()).toBeVisible();
    const firstOnMap = async () =>
      (await markNames(page)).flatMap((n) => /1\.º, (.+), índice/.exec(n)?.[1] ?? []);
    await expect.poll(async () => (await firstOnMap()).length).toBeGreaterThan(0);
    for (const name of await firstOnMap()) expect(equals).toContain(name);

    await openFromMenu(page, 'Mejores zonas');
    await choose(panel(page, 'Mejores zonas ahora'), 'Esta semana');
    const week = panel(page, 'Mejor momento de la semana');
    await expect(spotRows(week).first()).toBeVisible();
    const top = await textOf(spotRows(week).first());
    expect(top).toContain(best.spot);
    expect(top).toContain(best.day);
    expect(top).toContain(`${best.from}–${best.to} h`);

    await week.getByRole('button', { name: 'Cerrar' }).click();
    await plate(page).getByRole('button').click();
    await expect(panel(page, best.spot)).toBeVisible();
    // It goes to the best hour of the window, which is not always its first.
    const hourShown = async () =>
      Number(new RegExp(`${best.day}, (\\d\\d):00\\.`).exec(await spoken(page))?.[1]);
    await expect.poll(hourShown).toBeGreaterThanOrEqual(Number(best.from));
    expect(await hourShown()).toBeLessThan(Number(best.to));
    await expect.poll(async () => (await markNames(page)).join('\n')).toContain(`1.º, ${best.spot},`);
  });

  for (const trust of ['suficiente', 'baja'])
    test(`a spot has the same index on the map and in its detail, confidence ${trust}`, async ({ page }) => {
      await open(page);
      // The proposal for another hour carries the index of that hour, and says which.
      const mark = page
        .getByRole('button', { name: new RegExp(`^(?!Propuesta).*índice \\d+, confianza ${trust}`) })
        .first();
      await expect(marks(page).first()).toBeVisible();
      await hand(page).focus();
      // Some hour of the week has a spot of each kind in view.
      await expect(async () => {
        if ((await mark.count()) === 0) await page.keyboard.press('PageUp');
        await expect(mark.locator('.map-mark-label')).toHaveText(/^≈?\d+/, { timeout: 1000 });
      }).toPass();
      const spot = /(?:º, |\. |^)([^,.]+), índice/.exec(
        (await mark.locator('.ui-hidden').textContent())!,
      )![1]!;
      await mark.click();
      const sheet = panel(page, spot);
      const title = sheet.getByText(/^Índice ≈?\d+$/).first();
      await expect(title).toBeAttached();
      await expect(sheet.getByText(/^Condiciones del/)).toBeVisible();
      await expect(marks(page).and(page.locator('[aria-current]'))).toHaveAccessibleName(
        new RegExp(`${trust}$`),
      );
      const said = (await textOf(title)).replace('Índice ', '');
      const [current] = (await markNames(page)).filter((n) => n.includes(`, ${spot}, `));
      expect(/índice (\d+)/.exec(current!)?.[1], 'index on the map and in the detail').toBe(
        said.replace('≈', ''),
      );
    });
});

test.describe('the real week, with a storm swell', () => {
  test.use({ scenario: 'normal' });

  test('danger goes first, and no day hides it', async ({ page }) => {
    await open(page);
    await expectSeen(
      plate(page)
        .getByText(/^(Hoy|Esta semana) no recomendamos pescar desde costa$/)
        .last(),
    );
    await expectSeen(
      plate(page).getByText(/^Olas de (hasta )?\d,\d\sm\. Nuestro límite, no oficial, es \d,\d\sm\.$/),
    );
    const smaller = page.getByRole('button', { name: 'Reducir el detalle' });
    if (await smaller.isVisible()) await smaller.click();
    await expect(days(page)).toHaveCount(7);
    for (const day of await days(page).all())
      await expect(day).toHaveAccessibleName(/Peligro, no recomendado/);
  });

  test('by boat nothing is proposed all week', async ({ page }) => {
    await open(page, '/?s=lubina&m=boat');
    await expect(answer(page)).toHaveText(/^Esta semana no recomendamos salir en barco\./);
    await expect(answer(page)).not.toHaveText(/Mejor|Quizá/);
  });
});

test.describe('a storm', () => {
  test.use({ scenario: 'storm' });

  test('the warning is read without scrolling @layout', async ({ page }) => {
    await open(page);
    await expectSeen(
      plate(page).getByText('Esta semana no recomendamos pescar desde costa', { exact: true }).last(),
    );
    await expectSeen(
      plate(page).getByText(/^Olas de hasta 9,1\sm\. Nuestro límite, no oficial, es \d,\d\sm\.$/),
    );
    await expectSeen(plate(page).getByText(/^Peligro ahora/));
    await expect(panel(page, 'El mar, día a día')).toContainText(
      'Ninguna hora dentro de los límites en los próximos 7 días.',
    );
  });

  for (const [mode, headline] of [
    ['shore', 'Esta semana no recomendamos pescar desde costa'],
    ['boat', 'Esta semana no recomendamos salir en barco'],
  ] as const) {
    test(`no list, plate or mark recommends a spot, ${mode}`, async ({ page }) => {
      await open(page, `/?s=lubina&m=${mode}`);
      await expect(answer(page)).toContainText(headline);
      await expect(answer(page)).not.toHaveText(/Mejor|Quizá|Después|Índice/);
      await expect(page.getByText(/Índice ≈?\d/)).toHaveCount(0);

      await page.getByRole('button', { name: 'Reducir el detalle' }).click();
      await expect(marks(page).first()).toBeVisible();
      // Until the safety of its cell is worked out, a mark says that it is not known, and nothing better.
      const early = await markNames(page);
      expect(early.filter((n) => !/\. (Peligro, no recomendado|Seguridad sin comprobar)$/.test(n))).toEqual(
        [],
      );
      await expect
        .poll(async () => (await markNames(page)).filter((n) => !n.endsWith('. Peligro, no recomendado')))
        .toEqual([]);
      expect((await markNames(page)).length).toBeGreaterThan(0);

      await openFromMenu(page, 'Mejores zonas');
      const list = panel(page, 'Mejores zonas ahora');
      await expect(list).toContainText('Ninguna zona que recomendar ahora');
      await expect(spotRows(list)).toHaveCount(0);
      await choose(list, 'Esta semana');
      const week = panel(page, 'Mejor momento de la semana');
      await expect(week).toContainText('Ninguna zona que recomendar');
      await expect(spotRows(week)).toHaveCount(0);
    });
  }

  test('from the shore, nothing suggests going by boat', async ({ page }) => {
    await open(page);
    await expect(panel(page, 'El mar, día a día')).toContainText('Lo que sigue valiendo');
    await page.getByText('Zonas menos expuestas al oleaje').click();
    await expect(page.getByText(/^Esto no es una recomendación\./)).toBeVisible();
    // The only mention is the choice itself, on the map.
    for (const part of [plate(page), panel(page, 'El mar, día a día'), dock(page)])
      await expect(part).not.toContainText(/barco|embarcaci/i);
  });

  // DESIGN 1.3: "coast hatched, danger mark on each spot" in the part of the map the sheet leaves free.
  test('the map shows the danger beside the outlook, before anything is moved @layout', async ({ page }) => {
    await open(page);
    await expect(panel(page, 'El mar, día a día')).toContainText('Ninguna hora dentro');
    await expect(marks(page).first()).toBeVisible();
    await expect(marks(page).first()).toHaveAccessibleName(/Peligro, no recomendado$/);
  });

  test('sharing a spot carries the danger and no index', async ({ page }) => {
    await page.addInitScript(() => {
      navigator.share = (data) => {
        document.documentElement.dataset['shared'] = JSON.stringify(data);
        return Promise.resolve();
      };
    });
    await open(page, DETAIL);
    await expect(panel(page, SPOT.name)).toContainText('Mantente lejos de la orilla.');
    await page.getByRole('button', { name: 'Compartir' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-shared', /./);
    const shared = JSON.parse((await page.locator('html').getAttribute('data-shared'))!) as {
      text: string;
      url: string;
    };
    expect(shared.text).toBe(`${SPOT.name}, domingo 27 a las 11:00. No recomendado por peligro.`);
    expect(shared.url).toContain(`p=${at(SPOT)}`);
    expect(shared.text + shared.url).not.toMatch(/índice|index|score/i);
  });
});

test.describe('the first visit', () => {
  test.use({ saved: null });

  test('asks what to fish for, and remembers it', async ({ page }) => {
    await open(page);
    const question = page.getByRole('region', { name: '¿Qué quieres pescar?' });
    await expect(question).toBeVisible();
    await expect(controls(page).getByRole('button', { name: 'Cualquiera', exact: true })).toBeVisible();
    await expect(
      page.getByText(/^Marea estima condiciones, no capturas\. No sirve para navegar\./),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Entendido' }).click();
    await question.getByRole('button', { name: 'Sargo' }).click();
    await expect(question).toHaveCount(0);
    await expect(controls(page).getByRole('button', { name: 'Sargo', exact: true })).toBeVisible();

    await page.reload();
    await expect(controls(page).getByRole('button', { name: 'Sargo', exact: true })).toBeVisible();
    await expect(answer(page)).toHaveText(/ en .+\. Confianza/);
    await expect(question).toHaveCount(0);
    await expect(page.getByText('Antes de empezar')).toHaveCount(0);
  });

  test('works before the question is answered', async ({ page }) => {
    await open(page);
    await expect(answer(page)).toHaveText(/ en .+\. .+\. Confianza/);
    await page.getByRole('button', { name: 'Reducir el detalle' }).click();
    await hand(page).press('Shift+ArrowRight');
    await expect.poll(() => minutes(page)).toBe(60);
    await controls(page).getByRole('button', { name: 'Cualquiera', exact: true }).click();
    await expect(dialog(page, 'Qué pescas').getByRole('radio', { name: /Lubina/ })).not.toBeChecked();
  });
});
