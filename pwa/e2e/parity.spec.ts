// Шаг 8: сторож модели — главный артефакт (метрика успеха задания §11).
// Расхождение модели и UI обязано ломать сборку в ОБА направления.
//
// Три направления:
//   1) model ↔ model : node-map.json (рукописный) против domain-model.json (сгенерированный)
//   2) model → UI    : каждый узел модели отрисован
//   3) UI → model    : каждый отрисованный узел объявлен в модели
//
// Направление (1) появилось потому, что модель — это ДВА файла: node-map.json пишется
// руками, domain-model.json извлекается из process.html (tools/migration/extract-domain.mjs:52).
// Их расхождение не видно ни одному из UI-направлений.
import { test, expect } from '@playwright/test';
import { allNodes, nodesMissingMeta, metaWithoutNode } from './fixtures/nodes';
import { guardStand } from './fixtures/guard';

guardStand();

/**
 * ИЗВЕСТНОЕ расхождение UI → модель, найденное этим сторожем.
 *
 * process.html:370 объявляет узел `{id:'MOV', role:'admin', title:'Колонки движения'}`
 * (ФТ п.4, «5 колонок движения», упомянут в check.md §3). Его НЕТ ни в
 * domain-model.json, ни в node-map.json — то есть UI опережает модель на один узел.
 *
 * Тест НЕ подавляет расхождение: он фиксирует его точный состав. Любое НОВОЕ
 * расхождение (или исчезновение известного) — красный. Решение «добавить MOV в модель
 * или убрать из UI» принимает владелец модели; править модель тестом запрещено (P1).
 */
const KNOWN_UI_ONLY_NODES = ['MOV'];

test('model ↔ model: node-map.json and domain-model.json agree on node ids', async () => {
  expect(nodesMissingMeta, 'узлы domain-model без записи в node-map.json').toEqual([]);
  expect(metaWithoutNode, 'записи node-map.json без узла в domain-model.json').toEqual([]);
  expect(allNodes.length).toBe(45);
});

test('model → UI: every node of the model is rendered in process.html', async ({ page }) => {
  await page.goto('/process.html');

  const rendered = new Set(
    await page.locator('[data-id]').evaluateAll(els => els.map(e => e.getAttribute('data-id')!)),
  );
  const missing = allNodes.map(n => n.id).filter(id => !rendered.has(id));

  expect(
    missing,
    `узлы модели не отрисованы: ${missing.join(', ')}. ` +
    `Добавьте узел в process.html (и pwa/public/process.html) или удалите из модели.`,
  ).toEqual([]);
});

test('UI → model: rendered nodes are declared in the model (known divergence pinned)', async ({ page }) => {
  await page.goto('/process.html');

  const rendered = [...new Set(
    await page.locator('[data-id]').evaluateAll(els => els.map(e => e.getAttribute('data-id')!)),
  )].sort();
  const declared = new Set(allNodes.map(n => n.id));
  const uiOnly = rendered.filter(id => !declared.has(id));

  expect(
    uiOnly,
    `узлы отрисованы, но отсутствуют в модели: ${uiOnly.join(', ')}. ` +
    `Известное расхождение — ${KNOWN_UI_ONLY_NODES.join(', ')} (process.html:370, «Колонки движения»). ` +
    `Новое расхождение: добавьте узел в node-map.json и domain-model.json ` +
    `(node tools/migration/extract-domain.mjs) или удалите его из process.html.`,
  ).toEqual(KNOWN_UI_ONLY_NODES);

  expect(rendered.length, 'в UI должно быть 45 узлов модели + известное расхождение')
    .toBe(allNodes.length + KNOWN_UI_ONLY_NODES.length);
});

test('UI → model: titles of rendered nodes match the model', async ({ page }) => {
  await page.goto('/process.html');

  const mismatches: string[] = [];
  for (const node of allNodes) {
    const title = await page.locator(`[data-id="${node.id}"] .ntitle`).textContent();
    if (title?.trim() !== node.title) mismatches.push(`${node.id}: UI «${title}» ≠ модель «${node.title}»`);
  }
  expect(mismatches, `названия разошлись: ${mismatches.join('; ')}`).toEqual([]);
});
