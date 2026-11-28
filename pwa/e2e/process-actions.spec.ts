// Действия процесса, ВЫПОЛНЯЕМЫЕ В ПРИЛОЖЕНИИ (не на странице схемы process.html).
//
// Оператор работает в АРМ на /lines/<вид>; схема процесса — это описание (ТЗ), а не рабочее
// место. Здесь проверяется именно исполнение: отметить строку → меню «Действия» → переход →
// эффект подтверждается ПО API (статусы строк), а не текстом на экране.
//
// Логин один — администратор (D9): он входит во все 7 uiTransitions.
//
// Селекторы — существующие хуки разметки, без правок pwa/src (подробности в fixtures/lines.ts).
//
// Мутации: отметки и статусы строк меняются, поэтому describe идёт ПОСЛЕДОВАТЕЛЬНО, а файл
// запускается с `--workers=1` (npm run e2e:mutation): два мутирующих файла делят серверные
// отметки и мешают друг другу. Данные после прогона сдвигаются — для этого нужен
// отдельный тестовый стек.
import { expect, test } from '@playwright/test';
import { guardStand } from './fixtures/guard';
import { uiTransitions, candidatesFor } from './fixtures/transitions';
import { domain } from './fixtures/domain';
import {
  clearMarks, dataRows, findRow, mark, openActionsModal, openLines,
  firstWithData, loadAllRows, rowStatus, sessionToken, statusCounts, uiStatusTitle,
} from './fixtures/lines';

guardStand();



/** Переходы, разрешённые администратору из указанного статуса (по модели). */
const allowedFromStatus = (statusCode: string): string[] =>
  uiTransitions
    .filter(t => t.rules.some(r => r.roles.includes('admin') && r.from.includes(statusCode)))
    .map(t => t.title);

test('admin logs in and reaches the sales lines list', async ({ page }) => {
  await openLines(page);
  expect(await dataRows(page).count(), 'в списке продаж нет строк').toBeGreaterThan(0);
});

test.describe('process actions in the application @mutation', () => {
  test.describe.configure({ mode: 'serial' });
  test.skip(process.env.E2E_MUTATIONS !== '1',
    'действия процесса меняют данные: запускайте с E2E_MUTATIONS=1 (npm run e2e:mutation)');

  test('admin is offered EXACTLY the transitions the model allows from the line status', async ({ page }) => {
    // UI фильтрует кнопки процесса через canRun (LinesView.vue:556): предлагаются только
    // переходы, разрешённые из ТЕКУЩЕГО статуса отмеченных строк. Поэтому «все 7 сразу» —
    // неверное ожидание; верное — «ровно те, что разрешены из статуса строки».
    await openLines(page);
    await clearMarks(page);
    const row = await findRow(page, 'В работе');
    test.skip(!row, 'нет строки «В работе» — нужен стенд с данными');

    const statusTitle = await rowStatus(row!);
    const statusCode = domain.statuses.find(s => s.title === statusTitle)?.id;
    expect(statusCode, `статус «${statusTitle}» не найден в модели`).toBeTruthy();

    await mark(row!);
    await openActionsModal(page);

    const offered = (await page.locator('[data-transition]').allTextContents())
      .map(t => t.replace(/\s+/g, ' ').trim());
    const expected = allowedFromStatus(statusCode!);

    for (const title of expected) {
      expect(offered.some(o => o.includes(title)), `переход «${title}» не предложен`).toBe(true);
    }
    expect(offered.length, `предложено ${offered.length}, модель разрешает ${expected.length}`)
      .toBe(expected.length);
  });

  // По одному тесту на каждый переход модели: он ДОЛЖЕН быть исполним оператором.
  for (const t of uiTransitions) {
    test(`admin executes «${t.title}» (${t.to}) in the app and the status really changes`, async ({ page, request }) => {
      const candidates = candidatesFor(t.to);
      expect(candidates.length, `ни один кандидат ${t.to} не разрешён моделью`).toBeGreaterThan(0);

      await openLines(page);
      await clearMarks(page);
      // Стор держит только первую страницу (limit 100, stores/lines.js:31) — догружаем
      // остальные, иначе статус есть в данных, но не на отрисованной странице, и SKIP.
      await loadAllRows(page);

      const token = await sessionToken(page);
      const before = await statusCounts(request, token);

      // Берём первый статус-источник, в котором реально есть строки.
      const fromCode = firstWithData(before, candidates);
      test.skip(!fromCode, `нет строк ни в одном из статусов [${candidates.join(', ')}] — ` +
        `переход ${t.to} не на чем выполнить`);

      const fromTitle = uiStatusTitle(fromCode!);
      const row = await findRow(page, fromTitle!);
      test.skip(!row, `нет доступной для отметки строки в «${fromTitle}»`);

      await mark(row!);

      // Ровно одна строка: переход действует на ВСЕ отмеченные, иначе эффект не «+1».
      const checked = page.locator('table tbody tr:has(input[type="checkbox"]:checked)');
      expect(await checked.count(), 'отмечено не ровно одна строка — проверка недостоверна').toBe(1);

      await openActionsModal(page);
      const button = page.locator('[data-transition]').filter({ hasText: t.title });
      await expect(button, `кнопка «${t.title}» не найдена в меню действий`).toHaveCount(1);
      await button.click();

      // «Зарезервировать» — двухшаговое действие: transition() для reserve открывает форму
      // выбора зоны склада (LinesView.vue:574 → openReserve), и только кнопка в форме
      // выполняет POST /lines/transition (saveReserve, LinesView.vue:570).
      if (t.to === 'reserve') {
        const zoneDialog = page.getByRole('dialog', { name: 'Резерв: зона склада' });
        await expect(zoneDialog, 'форма выбора зоны склада не открылась').toBeVisible({ timeout: 10_000 });
        await zoneDialog.getByRole('button', { name: 'Зарезервировать' }).click();
      }

      // Эффект — по API: ровно одна строка ушла из «from» в «to».
      await expect.poll(async () => (await statusCounts(request, token))[t.to] ?? 0, {
        message: `ни одна строка не перешла «${fromTitle}» → «${uiStatusTitle(t.to)}»: ` +
          `действие процесса ${t.to} не выполнено`,
        timeout: 25_000,
      }).toBe((before[t.to] ?? 0) + 1);

      const after = await statusCounts(request, token);
      expect(after[fromCode!] ?? 0, `из «${fromTitle}» ушла не ровно одна строка`)
        .toBe((before[fromCode!] ?? 0) - 1);
    });
  }

  test('«Зарезервировать» не обрабатывает строку в «Частично заказано» (UI и бэкенд расходятся)', async ({ page, request }) => {
    // НАЙДЕНО при написании этих тестов. Кнопка перехода строится по таблице в
    // pwa/src/views/LinesView.vue:529-530, где для reserve указано from
    // ['new','in_work','partially_ordered'], — и модель повторяет это
    // (domain-model.json.uiTransitions). А таблица бэкенда arm/matrix.go:451 знает только
    // ['new','in_work']. Итог: строка в «Частично заказано» показывает кнопку
    // «Зарезервировать», но POST /lines/transition пропускает её (arm/lines.go:744-746,
    // «из «partially_ordered» нельзя») и обрабатывает 0 из 1.
    //
    // Тест фиксирует это как ИЗВЕСТНОЕ расхождение: он проверяет, что статус НЕ меняется.
    // Если расхождение исправят (кнопку уберут или бэкенд научат), тест станет красным —
    // тогда его надо переписать на ожидание успеха.
    const statusCode = 'partially_ordered';
    const statusTitle = uiStatusTitle(statusCode);

    await openLines(page);
    await clearMarks(page);

    const token = await sessionToken(page);
    const before = await statusCounts(request, token);
    test.skip((before[statusCode] ?? 0) === 0,
      `нет строк в «${statusTitle}» — расхождение не на чем проверить`);

    const row = await findRow(page, statusTitle!);
    test.skip(!row, `нет доступной для отметки строки в «${statusTitle}»`);
    await mark(row!);

    await openActionsModal(page);
    const button = page.locator('[data-transition]').filter({ hasText: 'Зарезервировать' });
    // UI предлагает переход — это и есть первая половина расхождения.
    await expect(button, 'UI перестал предлагать reserve из partially_ordered — расхождение изменилось')
      .toHaveCount(1);
    await button.click();
    const zoneDialog = page.getByRole('dialog', { name: 'Резерв: зона склада' });
    await expect(zoneDialog).toBeVisible({ timeout: 10_000 });
    await zoneDialog.getByRole('button', { name: 'Зарезервировать' }).click();

    // Даём запросу завершиться и убеждаемся, что НИ ОДНА строка не перешла в резерв.
    await page.waitForTimeout(1500);
    const after = await statusCounts(request, token);
    expect(after['reserve'] ?? 0, 'бэкенд всё-таки обработал partially_ordered — ' +
      'расхождение исправлено, перепишите тест на ожидание успеха').toBe(before['reserve'] ?? 0);
    expect(after[statusCode] ?? 0, 'статус строки изменился, хотя бэкенд должен был её пропустить')
      .toBe(before[statusCode] ?? 0);
  });
});
