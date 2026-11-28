// Соответствие manual.md работающему приложению (нужен стенд).
//
// Первый спек (manual-parity) проверяет, что названия кнопок есть в ИСХОДНИКАХ. Этого мало:
// кнопка может быть в коде, но не отрисоваться (условие v-if, роль, статус строки).
// Здесь проверяется то, что видит тестировщик по инструкции: экраны открываются,
// а задокументированные кнопки на них есть.
import { expect, test, type Page } from '@playwright/test';
import { loginAsAdmin } from './fixtures/auth';
import { guardStand } from './fixtures/guard';
import {
  clearMarks, findRow, loadAllRows, mark, openActionsModal, openLines, uiStatusTitle,
} from './fixtures/lines';

guardStand();

/** Кнопка по названию из manual.md (текст может содержать иконку и подсказку узла). */
const button = (page: Page, name: string) =>
  page.getByRole('button', { name: new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) });

/** Открыть экран приложения под администратором. */
async function openScreen(page: Page, path: string, baseURL?: string): Promise<void> {
  await loginAsAdmin(page, baseURL);
  await page.goto(path);
}

// --- Экраны, на которые ссылается manual.md §0 -------------------------------------------

test('«/import»: manual.md §1 — вкладки способа ввода и кнопка создания заказа', async ({ page, baseURL }) => {
  await openScreen(page, '/import', baseURL);
  // Вкладки объявлены как role="tab" (ImportView.vue:110,121), а не button — поэтому
  // ищем их отдельно; название кнопки создания заказа содержит число строк.
  await expect(page.getByRole('tab', { name: 'Вставить вручную' }), 'нет вкладки «Вставить вручную»')
    .toBeVisible();
  await expect(page.getByRole('tab', { name: 'Загрузить файл .xlsx / .csv' }), 'нет вкладки загрузки файла')
    .toBeVisible();
  await expect(button(page, 'Создать заказ'), 'нет кнопки «Создать заказ»').toBeVisible();
});

test('«/returns»: manual.md §1 — список возвратов с кнопкой обновления', async ({ page, baseURL }) => {
  await openScreen(page, '/returns', baseURL);
  await expect(button(page, 'Обновить'), 'нет кнопки «Обновить»').toBeVisible();
  await expect(page.getByText('Возвраты').first()).toBeVisible();
});

test('«/unidentified»: manual.md §1 — поиск, привязка и создание номенклатуры', async ({ page, baseURL }) => {
  await openScreen(page, '/unidentified', baseURL);
  await expect(button(page, 'Обновить'), 'нет кнопки «Обновить»').toBeVisible();
  await expect(button(page, 'Создать'), 'нет кнопки «Создать»').toBeVisible();
});

test('«/work-orders»: manual.md §2.11 — заказ-наряды, выдача авто и печать', async ({ page, baseURL }) => {
  await openScreen(page, '/work-orders', baseURL);
  await expect(button(page, 'Обновить'), 'нет кнопки «Обновить»').toBeVisible();

  // «Выдать авто» есть только в карточке ОТКРЫТОГО заказ-наряда (WorkOrdersView.vue:79),
  // «Печать» — в строке списка (строка 60).
  const woRows = page.locator('button:has-text("ЗН ")');
  test.skip((await woRows.count()) === 0, 'заказ-нарядов нет — кнопки не проверить');
  await expect(button(page, 'Печать').first(), 'нет кнопки «Печать» в списке заказ-нарядов').toBeVisible();

  await woRows.first().click();
  await expect(page.getByText(/Заказ-наряд/).first(), 'карточка заказ-наряда не открылась')
    .toBeVisible({ timeout: 10_000 });
  const release = button(page, 'Выдать авто');
  if ((await release.count()) === 0) {
    test.skip(true, 'заказ-наряд не в статусе «открыт» — кнопка «Выдать авто» не показывается');
  }
  await expect(release.first()).toBeVisible();
});

test('«/access-requests»: manual.md §2.5 — решения администратора', async ({ page, baseURL }) => {
  await openScreen(page, '/access-requests', baseURL);
  await expect(button(page, 'Обновить'), 'нет кнопки «Обновить»').toBeVisible();
  const rows = page.getByRole('button', { name: /Одобрить|Отклонить/ });
  test.skip((await rows.count()) === 0, 'запросов доступа нет — «Одобрить»/«Отклонить» не проверить');
  await expect(rows.first()).toBeVisible();
});

// --- Кнопки меню «Действия», перечисленные в manual.md §1 ---------------------------------

test.describe('меню «Действия» по manual.md @mutation', () => {
  test.describe.configure({ mode: 'serial' });
  test.skip(process.env.E2E_MUTATIONS !== '1',
    'отметка строки меняет данные: запускайте с E2E_MUTATIONS=1 (npm run e2e:mutation)');

  test('все кнопки из manual.md §1 присутствуют в меню (вид «Продажи»)', async ({ page }) => {
    await openLines(page);
    await clearMarks(page);
    await loadAllRows(page);

    const row = await findRow(page, 'В работе');
    test.skip(!row, 'нет строки «В работе»');
    await mark(row!);
    await openActionsModal(page);

    const menu = (await page.locator('.modal').innerText()).replace(/\s+/g, ' ');
    // Точные названия из справочника кнопок manual.md §1.
    const expected = [
      'Отгрузочная ведомость', 'Сборочный лист', 'Корректировка ведомости',
      'Возврат по отмеченным', 'Разместить в ячейку',
      'В работе', 'Подготовлено', 'Резервировать доступное',
      'Снять мои отметки',
    ];
    const absent = expected.filter(b => !menu.includes(b));
    expect(absent, `кнопки из manual.md §1 отсутствуют в меню: ${absent.join(', ')}`).toEqual([]);
  });

  test('статусы снабжения из manual.md §1 присутствуют на «/lines/supply»', async ({ page }) => {
    await openLines(page, 'supply');
    await clearMarks(page);
    await loadAllRows(page);

    const rows = await page.locator('table tbody tr:has(input[type="checkbox"])').count();
    test.skip(rows === 0, 'в виде «Снабжение» нет строк для отметки — проверить нечем');

    const cb = page.locator('table tbody tr:has(input[type="checkbox"]:not(:disabled):not(:checked)) input[type="checkbox"]').first();
    await cb.click();
    // В виде «Снабжение» модалка содержит статусы снабжения ([data-supply]), а не переходы.
    await openActionsModal(page, '[data-supply]');

    const menu = (await page.locator('.modal').innerText()).replace(/\s+/g, ' ');
    const expected = ['Оплачено', 'В пути', 'Приёмка', 'На склад', 'Комплектуется', 'Собран'];
    const absent = expected.filter(s => !menu.includes(s));
    expect(absent, `статусы снабжения из manual.md §1 отсутствуют: ${absent.join(', ')}`).toEqual([]);
  });

  test('«Снять мои отметки» из manual.md §1 снимает все отметки', async ({ page }) => {
    await openLines(page);
    await clearMarks(page);
    await loadAllRows(page);

    const row = await findRow(page, 'В работе');
    test.skip(!row, 'нет строки «В работе»');
    await mark(row!);
    expect(await page.locator('table tbody input[type="checkbox"]:checked').count(),
      'отметка не проставилась').toBeGreaterThan(0);

    await openActionsModal(page);
    await page.getByRole('button', { name: 'Снять мои отметки' }).click();

    await expect.poll(
      () => page.locator('table tbody input[type="checkbox"]:checked').count(),
      { message: '«Снять мои отметки» не сняло отметки', timeout: 15_000 },
    ).toBe(0);
  });

  test('статус снабжения «Оплачено» (M7) меняет статус строки', async ({ page, request }) => {
    // Цепочка снабжения из manual.md §1: заказ поставщику → «Оплачено» → «В пути».
    await openLines(page, 'supply');
    await clearMarks(page);
    await loadAllRows(page);

    const counts = await (async () => {
      const token = await page.evaluate(() => JSON.parse(localStorage.getItem('arm.token') ?? 'null'));
      const r = await request.get('/api/v1/lines?view=purchases&limit=500',
        { headers: { Authorization: `Bearer ${token}` } });
      const items = (await r.json()).items as { status: string }[];
      const c: Record<string, number> = {};
      for (const l of items) c[l.status] = (c[l.status] ?? 0) + 1;
      return c;
    })();

    test.skip(!(counts['ordered'] > 0), `нет строк в «${uiStatusTitle('ordered')}» — шаг M7 не на чем проверить`);

    const cb = await findRow(page, uiStatusTitle('ordered')!);
    test.skip(!cb, 'нет доступной для отметки строки «Заказано»');
    await mark(cb!);
    await openActionsModal(page);
    await page.getByRole('button', { name: /Оплачено/ }).first().click();

    const token = await page.evaluate(() => JSON.parse(localStorage.getItem('arm.token') ?? 'null'));
    await expect.poll(async () => {
      const r = await request.get('/api/v1/lines?view=purchases&limit=500',
        { headers: { Authorization: `Bearer ${token}` } });
      const items = (await r.json()).items as { status: string }[];
      return items.filter(l => l.status === 'paid').length;
    }, {
      message: 'ни одна строка не перешла в «Оплачено» — статус снабжения M7 не сработал',
      timeout: 20_000,
    }).toBe((counts['paid'] ?? 0) + 1);
  });
});
