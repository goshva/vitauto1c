// Шаг 10 (аудит 10.1): вкладка «Редактирование процесса» в process.html
// (check.md §1.2, шаги 4–8: правка узлов, «+ Узел», «Сбросить к исходному», экспорт/импорт).
//
// Разметка (аудит 10.1, process.html):
//   • вкладка            : [data-view="edit"]                        (214), панель #editView (275)
//   • список узлов       : fieldset.edit-node[data-i]                (1198)
//   • название узла      : input[data-f="title"]                     (1202)
//   • роль / покрытие    : select[data-f="role"], select[data-f="cov"](1201, 1203)
//   • «+ Узел»           : #editAdd → добавляет NEW1 «Новый узел»     (1219)
//   • «Сохранить»        : #editSave → localStorage vitauto.process.nodes.v1 (1249)
//   • «Сбросить»         : #editReset → confirm(), затем сброс        (1257)
//   • «Экспорт JSON»     : #editExport → скачивает process-nodes.json (1267)
//   • «Импорт JSON»      : #editImport (скрытый input[type=file])     (1280)
//   • статус             : #editStatus                                (1253)
//
// Обратимость: правки живут ТОЛЬКО в localStorage (check.md:65), поэтому afterEach
// очищает хранилище, и сервер не затрагивается вообще.
import { expect, test, type Page } from '@playwright/test';
import { guardStand } from './fixtures/guard';
import { nodeMap } from './fixtures/nodes';

guardStand();

const EDIT_KEY = 'vitauto.process.nodes.v1';
const fieldSets = (page: Page) => page.locator('fieldset.edit-node');

/** Открыть вкладку редактирования схемы. */
async function openEditor(page: Page): Promise<void> {
  await page.goto('/process.html');
  await page.click('[data-view="edit"]');
  await expect(page.locator('#editView')).toBeVisible();
  await expect(fieldSets(page).first(), 'редактор не отрисовал узлы').toBeVisible();
}

test.afterEach(async ({ page }) => {
  // Правки в localStorage переживают перезагрузку — иначе они «протекут» в следующий тест
  // и в остальные спеки, которые читают тот же process.html.
  await page.evaluate(key => { try { localStorage.removeItem(key); } catch { /* приватный режим */ } }, EDIT_KEY);
});

test('editor lists every node of the schema', async ({ page }) => {
  await openEditor(page);

  const ids = await fieldSets(page).locator('legend code').allTextContents();
  // В схеме 45 узлов модели + MOV, которого нет в модели (C16, process.html:370).
  expect(ids.length, 'редактор показал не все узлы схемы').toBe(Object.keys(nodeMap.nodes).length + 1);
  expect(ids, 'редактор не показал узел MOV').toContain('MOV');

  // Каждому узлу модели соответствует поле ввода названия.
  for (const id of Object.keys(nodeMap.nodes)) {
    const set = fieldSets(page).filter({ has: page.locator(`legend code:text-is("${id}")`) });
    await expect(set.locator('input[data-f="title"]'), `у узла ${id} нет поля названия`).toHaveCount(1);
  }
});

test('editing a title and saving survives a reload', async ({ page }) => {
  await openEditor(page);

  const first = fieldSets(page).first();
  const id = (await first.locator('legend code').innerText()).trim();
  const title = first.locator('input[data-f="title"]');
  const original = await title.inputValue();
  const changed = `${original} · ПРАВКА E2E`;

  await title.fill(changed);
  await page.click('#editSave');
  await expect(page.locator('#editStatus'), 'сохранение не подтверждено').toContainText('Сохранено');

  await page.reload();
  await page.click('[data-view="edit"]');
  const reloaded = fieldSets(page).filter({ has: page.locator(`legend code:text-is("${id}")`) });
  await expect(reloaded.locator('input[data-f="title"]'), 'правка не пережила перезагрузку')
    .toHaveValue(changed);
});

test('«+ Узел» adds a node and saving persists it', async ({ page }) => {
  await openEditor(page);
  const before = await fieldSets(page).count();

  await page.click('#editAdd');
  await expect(page.locator('#editStatus')).toContainText('Добавлен узел NEW1');
  await expect(fieldSets(page), 'узел не появился в редакторе').toHaveCount(before + 1);

  await page.click('#editSave');
  await page.reload();
  await page.click('[data-view="edit"]');
  await expect(fieldSets(page), 'добавленный узел не сохранился').toHaveCount(before + 1);
  await expect(fieldSets(page).locator('legend code'), 'нет узла NEW1').toContainText(['NEW1']);
});

test('«Сбросить к исходному» restores the baseline configuration', async ({ page }) => {
  await openEditor(page);
  const baseline = await fieldSets(page).count();

  // Сначала что-то меняем, иначе сбрасывать нечего и тест ничего не проверяет.
  await page.click('#editAdd');
  await expect(fieldSets(page)).toHaveCount(baseline + 1);

  // resetEditor использует confirm() — подтверждаем диалог.
  page.on('dialog', d => d.accept());
  await page.click('#editReset');

  await expect(page.locator('#editStatus')).toContainText('Сброшено к исходному');
  await expect(fieldSets(page), 'сброс не вернул исходное число узлов').toHaveCount(baseline);
  // И хранилище очищено, а не просто перерисовано.
  expect(await page.evaluate(key => localStorage.getItem(key), EDIT_KEY),
    'после сброса в localStorage остались правки').toBeNull();
});

test('export/import round-trip loses nothing', async ({ page }) => {
  await openEditor(page);

  // 1. Правим узел и сохраняем — это состояние будем экспортировать.
  const first = fieldSets(page).first();
  const id = (await first.locator('legend code').innerText()).trim();
  const title = first.locator('input[data-f="title"]');
  const changed = `${await title.inputValue()} · ЭКСПОРТ E2E`;
  await title.fill(changed);
  const nodeCount = await fieldSets(page).count();
  await page.click('#editSave');

  // 2. Экспорт: файл process-nodes.json (exportEditor, process.html:1267).
  const download = await Promise.all([
    page.waitForEvent('download'),
    page.click('#editExport'),
  ]).then(([d]) => d);
  const path = await download.path();
  expect(download.suggestedFilename()).toBe('process-nodes.json');

  // 3. Сбрасываем к исходному и убеждаемся, что правки исчезли.
  page.on('dialog', d => d.accept());
  await page.click('#editReset');
  const reset = fieldSets(page).filter({ has: page.locator(`legend code:text-is("${id}")`) });
  await expect(reset.locator('input[data-f="title"]'), 'сброс не убрал правку').not.toHaveValue(changed);

  // 4. Импорт того же файла возвращает правку.
  await page.setInputFiles('#editImport', path!);
  await expect(page.locator('#editStatus'), 'импорт не подтверждён').toContainText('Импорт');
  await expect(fieldSets(page), 'импорт вернул не то число узлов').toHaveCount(nodeCount);
  const imported = fieldSets(page).filter({ has: page.locator(`legend code:text-is("${id}")`) });
  await expect(imported.locator('input[data-f="title"]'), 'импорт не восстановил правку')
    .toHaveValue(changed);
});
