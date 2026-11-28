// Шаг 7: один тест на узел модели — 45 тестов + 1 на дорожки (гейт G2: ≥45).
//
// Что проверяем и почему именно так:
//   • узел отрисован            — [data-id] появляется в рантайме (process.html:975)
//   • название совпадает        — .ntitle против title модели
//   • покрытие совпадает        — класс cov-ok/part/no против cov модели
//   • роль совпадает            — C12: роль выводится из дорожки,
//                                 lane.className = 'lane ' + role.id (process.html:953)
//
// НЕ проверяем «узел виден для роли» (C9): process.html рендерит ВСЕ 45 узлов
// всем, а фильтр по роли лишь добавляет .dim. Такой тест был бы всегда зелёным.
import { type Locator } from '@playwright/test';
import { test, expect } from '@playwright/test';
import { allNodes, rolesWithLanes } from './fixtures/nodes';
import { guardStand } from './fixtures/guard';

guardStand();

/** Роль узла = класс дорожки, в которой он лежит. */
const laneRole = (el: Locator): Promise<string> =>
  el.evaluate(e => {
    const lane = e.closest('.lane');
    if (!lane) throw new Error('узел не находится внутри .lane');
    return lane.className.split(/\s+/).find(c => c !== 'lane' && c !== 'dim') ?? '';
  });

for (const node of allNodes) {
  test(`node ${node.id}: rendered with model role, title and coverage`, async ({ page }) => {
    await page.goto('/process.html');

    const el = page.locator(`[data-id="${node.id}"]`);
    await expect(el, `узел ${node.id} («${node.title}») из модели не отрисован в process.html`)
      .toBeVisible();

    await expect(el.locator('.ntitle'), `название узла ${node.id}`).toHaveText(node.title);

    await expect(el, `покрытие узла ${node.id}`).toHaveClass(new RegExp(`\\bcov-${node.cov}\\b`));

    expect(await laneRole(el), `узел ${node.id} лежит не в дорожке своей роли ${node.role}`)
      .toBe(node.role);
  });
}

// Самосогласованность дорожек — проверка, НЕ зависящая от модели.
// Сравнение множества узлов дорожки с roles[].lanes живёт в parity.spec.ts:
// там же зафиксировано известное расхождение (узел MOV есть в UI, но не в модели).
test('every rendered node sits in exactly one lane', async ({ page }) => {
  await page.goto('/process.html');

  const lanes = rolesWithLanes.filter(r => r.inProcess).map(r => r.id);
  expect(await page.locator('.lane').count(), 'число дорожек = число ролей процесса')
    .toBe(lanes.length);

  const seen = new Map<string, number>();
  for (const role of lanes) {
    const ids = await page.locator(`.lane.${role} [data-id]`).evaluateAll(
      els => els.map(e => e.getAttribute('data-id')!),
    );
    for (const id of ids) seen.set(id, (seen.get(id) ?? 0) + 1);
  }

  const duplicated = [...seen.entries()].filter(([, n]) => n > 1).map(([id]) => id);
  const unplaced = await page.locator('[data-id]').evaluateAll(
    els => els.map(e => e.getAttribute('data-id')!),
  );
  const notInLane = unplaced.filter(id => !seen.has(id));

  expect(duplicated, `узлы более чем в одной дорожке: ${duplicated.join(', ')}`).toEqual([]);
  expect(notInLane, `узлы вне дорожек: ${notInLane.join(', ')}`).toEqual([]);
});
