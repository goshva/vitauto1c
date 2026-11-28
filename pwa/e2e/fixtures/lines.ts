import { expect, type Locator, type Page, type APIRequestContext } from '@playwright/test';
import { loginAsAdmin } from './auth';
import { readUiStatusTitles } from './model';

// Карта, которой UI РИСУЕТ чип статуса (pwa/src/lib/columns.js:67), прочитанная из исходника.
// Берём именно её, а не title из модели: они расходятся для 3 из 15 статусов (C17),
// и поиск строки по тексту из модели не нашёл бы «Комплектуется»/«Приёмка»/«Заказано».
const UI_TITLES = readUiStatusTitles();

// Работа со списком строк АРМ. Селекторы — СУЩЕСТВУЮЩИЕ хуки разметки, без правок pwa/src:
//   • строка с отметкой : input[type=checkbox] с @click.prevent="toggleMark" (LinesView.vue:868)
//   • меню действий     : AppModal v-if="actionsOpen" (LinesView.vue:924), открывается
//                         кнопкой aria-label="Действия" (LinesView.vue:768)
//   • кнопки процесса   : [data-transition] (LinesView.vue:947), текст = title модели
//   • форма резерва     : AppModal role=dialog aria-label="Резерв: зона склада" (LinesView.vue:1115)

/** Строки данных (не группы заказов): те, у которых есть чекбокс отметки. */
export const dataRows = (page: Page): Locator =>
  page.locator('table tbody tr:has(input[type="checkbox"])');

/** Статус строки — первый чип в строке. */
export const rowStatus = (row: Locator): Promise<string> =>
  row.locator('.chip').first().innerText().then(s => s.trim());

/** Код статуса → текст, которым UI рисует чип. Этим текстом ищем строки в DOM. */
export const uiStatusTitle = (code: string): string | undefined => UI_TITLES[code];

/** Текст чипа → код статуса (обратное преобразование для проверок модели). */
export const statusCodeByTitle = (title: string): string | undefined =>
  Object.entries(UI_TITLES).find(([, t]) => t === title)?.[0];

export const checkedCount = (page: Page): Promise<number> =>
  page.locator('table tbody input[type="checkbox"]')
    .evaluateAll(els => els.filter(e => (e as HTMLInputElement).checked).length);

export async function openLines(page: Page, view = 'sales'): Promise<void> {
  await loginAsAdmin(page, page.context()._options.baseURL);
  await page.goto(`/lines/${view}`);
  await expect(dataRows(page).first(), 'строки списка не загрузились')
    .toBeVisible({ timeout: 20_000 });
}

/**
 * Первая строка с указанным статусом, ОТМЕТКА КОТОРОЙ СНЯТА и разрешена.
 *
 * Уже отмеченную строку пропускаем намеренно: отметка — переключатель, поэтому клик по
 * ней СНИМАЕТ отметку, и действие выполнилось бы без отметок.
 */
export async function findRow(page: Page, status: string): Promise<Locator | null> {
  const rows = dataRows(page);
  for (let i = 0; i < await rows.count(); i++) {
    const row = rows.nth(i);
    if ((await rowStatus(row)) !== status) continue;
    const cb = row.locator('input[type="checkbox"]').first();
    if (!(await cb.isEnabled())) continue;
    if (await cb.isChecked()) continue;
    return row;
  }
  return null;
}

/**
 * Отметить строку. Проверяем ЧИСЛО отмеченных, а не конкретный флажок: после ответа
 * сервера список перерисовывается (инвалидация по WS), и позиционный локатор nth(i)
 * может указывать уже на другую строку.
 */
export async function mark(row: Locator): Promise<void> {
  const page = row.page();
  const before = await checkedCount(page);
  await row.locator('input[type="checkbox"]').first().click();
  await expect.poll(() => checkedCount(page), {
    message: 'отметка не появилась: сервер не подтвердил (число отмеченных не выросло)',
    timeout: 10_000,
  }).toBeGreaterThan(before);
}

/**
 * Открыть модалку «Действия с отмеченными».
 *
 * `marker` — что именно ждать внутри: в виде «Продажи» это кнопки процесса
 * `[data-transition]` (LinesView.vue:947), а в виде «Снабжение» — статусы снабжения
 * `[data-supply]` (LinesView.vue:929). Раньше маркер был один, и на снабжении
 * ожидание никогда не срабатывало.
 */
export async function openActionsModal(page: Page, marker?: string): Promise<void> {
  await page.locator('button[aria-label="Действия"]').click();
  await expect(page.getByText('Действия с отмеченными'), 'модалка действий не открылась')
    .toBeVisible({ timeout: 10_000 });
  if (marker) {
    await expect(page.locator(marker).first(), `в модалке нет элементов ${marker}`)
      .toBeVisible({ timeout: 10_000 });
  }
}

/**
 * Снять ВСЕ свои отметки.
 *
 * Отметки хранятся НА СЕРВЕРЕ (arm.line.marked_by) и переживают прогон. Без очистки
 * `canRun` (LinesView.vue:554) видит отмеченные строки прошлых прогонов с чужими
 * статусами и предлагает лишние переходы, а `findRow` возвращает уже отмеченную строку.
 */
export async function clearMarks(page: Page): Promise<void> {
  if ((await checkedCount(page)) === 0) {
    const seed = dataRows(page).first().locator('input[type="checkbox"]:not(:disabled)').first();
    if ((await seed.count()) === 0) return;
    await seed.click();
    await expect.poll(() => checkedCount(page), { timeout: 10_000 }).toBeGreaterThan(0);
  }
  // Маркер не задаём: «Снять мои отметки» есть в модалке любого вида («Продажи» и «Снабжение»).
  await openActionsModal(page);
  await page.getByRole('button', { name: 'Снять мои отметки' }).click();
  await expect.poll(() => checkedCount(page), {
    message: '«Снять мои отметки» не сработало: на странице остались отмеченные строки',
    timeout: 15_000,
  }).toBe(0);
  await page.reload();
  await expect(dataRows(page).first()).toBeVisible({ timeout: 20_000 });
}

/** Токен сессии из localStorage — ключ 'arm.token' (pwa/src/storage.js:4). */
export const sessionToken = (page: Page): Promise<string> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('arm.token') ?? 'null'));

/**
 * Число строк вида по статусам — по API, а не по видимой странице.
 *
 * Фильтр `?status=` НЕ используется: он принимает не все коды (для `reserve` вернул весь
 * список, то есть молча игнорируется) и дал бы ложное «ничего не изменилось». Считаем по
 * полю `status` полученных строк.
 */
/**
 * Догрузить все страницы списка кнопкой «Загрузить ещё».
 *
 * Стор держит только первую страницу (`limit: 100`, pwa/src/stores/lines.js:31,47), поэтому
 * `findRow` видит лишь первые 100 строк. Статус может быть в данных, но не на отрисованной
 * странице — тогда тест молча уходил бы в SKIP. Догрузка это снимает.
 */
export async function loadAllRows(page: Page, maxClicks = 20): Promise<void> {
  const more = page.getByRole('button', { name: /Загрузить ещё/ });
  for (let i = 0; i < maxClicks; i++) {
    if ((await more.count()) === 0) return;
    const before = await dataRows(page).count();
    await more.first().click();
    await expect.poll(() => dataRows(page).count(), {
      message: '«Загрузить ещё» не добавило строк',
      timeout: 15_000,
    }).toBeGreaterThan(before);
  }
}

/** Первый статус из кандидатов, в котором реально есть строки (иначе null). */
export const firstWithData = (
  counts: Record<string, number>, candidates: string[],
): string | null => candidates.find(c => (counts[c] ?? 0) > 0) ?? null;

export async function statusCounts(
  request: APIRequestContext, token: string, view = 'sales',
): Promise<Record<string, number>> {
  const r = await request.get(`/api/v1/lines?view=${view}&limit=500`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(r.ok(), `GET /lines?view=${view} → ${r.status()}`).toBeTruthy();
  const items = (await r.json()).items as { status: string }[];
  const c: Record<string, number> = {};
  for (const l of items) c[l.status] = (c[l.status] ?? 0) + 1;
  return c;
}
