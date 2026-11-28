// Шаг 11: переходы процесса в UI — по одному тесту на каждый из 7 uiTransitions.
//
// ВАЖНО (исправление плана, §11 ревью): UI предлагает НЕ все 7 переходов сразу, а только
// разрешённые из ТЕКУЩЕГО статуса отмеченных строк — `canRun` (LinesView.vue:554) внутри
// `transitions` (LinesView.vue:556). Поэтому тест параметризован по
// `uiTransitions[].rules[].from`: для каждого перехода берём статус, из которого модель его
// разрешает администратору, и требуем, чтобы предложенный набор БЫЛ РАВЕН набору модели.
//
// Отметка строки меняет данные (arm.line.marked_by), поэтому тесты помечены @mutation
// и идут последовательно. Запуск: E2E_MUTATIONS=1 npx playwright test --grep @mutation
import { expect, test } from '@playwright/test';
import { guardStand } from './fixtures/guard';
import { uiTransitions, candidatesFor } from './fixtures/transitions';
import { domain } from './fixtures/domain';
import { firstWithData, loadAllRows, sessionToken, statusCounts } from './fixtures/lines';
import {
  clearMarks, findRow, mark, openActionsModal, openLines, rowStatus, statusCodeByTitle, uiStatusTitle,
} from './fixtures/lines';

guardStand();

// Код статуса → текст чипа. Берём карту UI (columns.js), а не title из модели:
// они расходятся (C17), и по модели строка «Комплектуется» не нашлась бы.
const titleOf = (code: string) => uiStatusTitle(code);

/** Статусы, из которых администратору разрешён переход. */
const adminFrom = (to: string): string[] => {
  const t = uiTransitions.find(x => x.to === to)!;
  return t.rules.filter(r => r.roles.includes('admin')).flatMap(r => r.from);
};

/** Переходы, разрешённые администратору из указанного статуса. */
const allowedFromStatus = (statusCode: string): string[] =>
  uiTransitions
    .filter(t => t.rules.some(r => r.roles.includes('admin') && r.from.includes(statusCode)))
    .map(t => t.title);

test.describe('process transitions in UI @mutation', () => {
  test.describe.configure({ mode: 'serial' });
  test.skip(process.env.E2E_MUTATIONS !== '1',
    'отметка строки меняет данные: запускайте с E2E_MUTATIONS=1 на изолированном стенде');

  for (const t of uiTransitions) {
    test(`«${t.title}» (${t.to}) offered exactly from the statuses the model allows`, async ({ page, request }) => {
      // Источник выбираем по ДАННЫМ: берём первый кандидат, в котором есть строки.
      // Модельный «первый from» не годится — исполняющие тесты (process-actions) расходуют
      // редкие статусы, и проверка молча уходила бы в SKIP.
      await openLines(page);
      await clearMarks(page);
      // Стор держит только первую страницу (limit 100), поэтому догружаем остальные:
      // иначе статус есть в данных, но не на отрисованной странице, и тест уходит в SKIP.
      await loadAllRows(page);

      const token = await sessionToken(page);
      const counts = await statusCounts(request, token);
      const candidates = candidatesFor(t.to);
      expect(candidates.length, `у перехода ${t.to} нет кандидатов для администратора`).toBeGreaterThan(0);
      const fromCode = firstWithData(counts, candidates);
      test.skip(!fromCode, `нет строк ни в одном из статусов [${candidates.join(', ')}] — ` +
        `переход ${t.to} не на чем проверить`);

      const fromTitle = titleOf(fromCode!);
      expect(fromTitle, `статус ${fromCode} не найден в модели`).toBeTruthy();

      const row = await findRow(page, fromTitle!);
      test.skip(!row, `на стенде нет строки в статусе «${fromTitle}» — переход ${t.to} не проверить`);

      await mark(row!);

      // Статус берём у ФАКТИЧЕСКИ отмеченной строки, а не у той, что нашли до отметки:
      // позиционный локатор nth(i) устаревает после перерисовки списка. И требуем, чтобы
      // отмечена была РОВНО одна строка — `canRun` использует .some() по ВСЕМ отметкам
      // (LinesView.vue:554), поэтому лишняя отметка с другим статусом добавит лишние переходы
      // и сделает проверку недостоверной.
      const checked = page.locator('table tbody tr:has(input[type="checkbox"]:checked)');
      expect(await checked.count(), 'отмечено не ровно одна строка — проверка недостоверна').toBe(1);

      const markedTitle = await rowStatus(checked.first());
      const markedCode = statusCodeByTitle(markedTitle);
      expect(markedCode, `статус «${markedTitle}» не найден в модели`).toBeTruthy();

      await openActionsModal(page);
      const offered = (await page.locator('[data-transition]').allTextContents())
        .map(s => s.replace(/\s+/g, ' ').trim());
      const expected = allowedFromStatus(markedCode!);

      // Переход, ради которого тест, обязан быть предложен из статуса своей строки.
      expect(offered.some(o => o.includes(t.title)),
        `из статуса «${markedTitle}» не предложен переход «${t.title}»`).toBe(true);

      // И предложено ровно то, что разрешает модель — ни больше, ни меньше.
      expect(offered.length,
        `из «${markedTitle}» предложено [${offered.join(' | ')}], ` +
        `модель разрешает [${expected.join(' | ')}]`).toBe(expected.length);
      for (const title of expected) {
        expect(offered.some(o => o.includes(title)), `не предложен «${title}»`).toBe(true);
      }
    });
  }
});
