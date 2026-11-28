// Проверки модели переходов и процессов (Step 6). Стенд не нужен.
import { test, expect } from '@playwright/test';
import {
  uiTransitions, serverTransitions, adminTransitions, allowedFrom,
} from './fixtures/transitions';
import {
  allScenarios, stepsTotal, orphanNodes, parallelSteps, chainOf, nodesInScenarios,
} from './fixtures/scenarios';
import { allNodes, nodeById } from './fixtures/nodes';
import { domain } from './fixtures/domain';
// Подписи статусов, которыми UI рисует чип (pwa/src/lib/columns.js:67) — из исходника.
// Импортировать модуль из pwa/src нельзя: загрузчик Playwright на нём зависает.
import { readUiStatusTitles } from './fixtures/model';

test('ui transitions are 7 (buttons), server transitions are 10 (FSM table)', () => {
  expect(uiTransitions.length, 'кнопки интерфейса (uiTransitions)').toBe(7);
  expect(serverTransitions.length, 'таблица FSM сервера (transitions)').toBe(10);
  // Это разные наборы: если их когда-нибудь сведут к одному — тест заметит.
  expect(uiTransitions.length).not.toBe(serverTransitions.length);
});

test('admin is present in all 7 ui transitions (D9)', () => {
  const missing = uiTransitions.filter(t => !t.roles.includes('admin')).map(t => t.to);
  expect(adminTransitions.length).toBe(uiTransitions.length);
  expect(missing, `переходы без админа: ${missing.join(', ')}`).toEqual([]);
});

test('every ui transition has a title, a node and at least one rule', () => {
  const bad = uiTransitions
    .filter(t => !t.title || !t.node || !t.rules?.length)
    .map(t => t.to);
  expect(bad).toEqual([]);
});

test('every ui transition node exists in the model', () => {
  // node — строка вида "M3" или "M9 · G3" (несколько узлов через разделитель)
  const dangling: string[] = [];
  for (const t of uiTransitions) {
    for (const id of t.node.split('·').map(s => s.trim()).filter(Boolean)) {
      if (!nodeById(id)) dangling.push(`${t.to} → ${id}`);
    }
  }
  expect(dangling, `переходы ссылаются на несуществующие узлы: ${dangling.join(', ')}`).toEqual([]);
});

test('admin has allowed source statuses for every transition it can run', () => {
  const noStatuses = uiTransitions.filter(t => allowedFrom(t, 'admin').length === 0).map(t => t.to);
  expect(noStatuses, `у переходов нет статусов для админа: ${noStatuses.join(', ')}`).toEqual([]);
});

test('scenarios are 11 and cover 121 steps', () => {
  expect(allScenarios.length, 'процессов в модели').toBe(11);
  expect(stepsTotal, 'шагов суммарно').toBe(121);
});

test('every scenario has an id, a title and non-empty steps', () => {
  const bad = allScenarios.filter(s => !s.id || !s.title || !s.steps?.length).map(s => s.id);
  expect(bad).toEqual([]);
  const emptySteps = allScenarios.flatMap(s =>
    s.steps.filter(st => !st.nodes?.length).map((_, i) => `${s.id}#${i + 1}`));
  expect(emptySteps, `шаги без узлов: ${emptySteps.join(', ')}`).toEqual([]);
});

test('every node referenced by a scenario exists in the model', () => {
  const ids = new Set(allNodes.map(n => n.id));
  const dangling: string[] = [];
  for (const s of allScenarios) {
    for (const id of chainOf(s)) if (!ids.has(id)) dangling.push(`${s.id} → ${id}`);
  }
  expect(dangling, `процессы ссылаются на несуществующие узлы: ${dangling.join(', ')}`).toEqual([]);
});

test('orphan nodes are exactly the 9 known ones (C11)', () => {
  // Не все узлы входят в процессы: их покрывает поузловый спек, а не сквозной.
  expect(orphanNodes).toEqual(['A0', 'A1', 'A2', 'A5', 'G2', 'G7', 'G8', 'M18', 'M2a']);
  expect(nodesInScenarios.size, 'узлов внутри процессов').toBe(36);
});

test('parallel steps are the known 10', () => {
  expect(parallelSteps).toBe(10);
});

test('model status titles differ from UI status titles only in the 3 known cases (C17)', async () => {
  // Найдено при написании шага 11: модель и UI по-разному подписывают 3 статуса из 15.
  // Для тестов это важно: строку в DOM ищут по ТЕКСТУ чипа, а он берётся из
  // pwa/src/lib/columns.js:67 (STATUS_TITLES), не из модели. Поэтому фикстуры используют
  // карту UI, а расхождение зафиксировано здесь — любое НОВОЕ станет красным.
  const ui = readUiStatusTitles();

  const diverged = domain.statuses
    .filter(s => ui[s.id] !== undefined && ui[s.id] !== s.title)
    .map(s => `${s.id}: модель «${s.title}» ≠ UI «${ui[s.id]}»`)
    .sort();

  expect(diverged).toEqual([
    'acceptance: модель «Приемка» ≠ UI «Приёмка»',
    'assembly: модель «Комплектация» ≠ UI «Комплектуется»',
    'ordered: модель «Заказано у поставщика» ≠ UI «Заказано»',
  ]);

  // И ни один статус модели не должен отсутствовать в карте UI — иначе чип покажет код.
  const missing = domain.statuses.filter(s => ui[s.id] === undefined).map(s => s.id);
  expect(missing, `статусы без подписи в UI: ${missing.join(', ')}`).toEqual([]);
});
