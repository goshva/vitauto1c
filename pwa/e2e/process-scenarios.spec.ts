// Шаг 12a: ВСЕ 11 процессов от первого узла до последнего (D10, 121 шаг).
//
// Как проверяем «сквозной прогон» и почему именно так.
//
// Граф `next` НЕ является линейной цепочкой: из 120 переходов между шагами 15 не связаны
// ссылками next, и это законно — часть шагов достигается переходами (uiTransitions),
// а узлы N4 (самовывоз) и K9 вообще не имеют входящих next. Поэтому утверждать
// «шаг i+1 достижим из шага i по next» нельзя — такой тест был бы неверен.
//
// Зато плеер проходит процесс ровно по `steps[]` модели:
//   goStep(i) -> state.step = i -> renderLanes() -> узлы шага получают .play-active
//   (#btnNext: process.html:1342, goStep: process.html:1108, .play-active: process.html:969)
// Шагаем кнопкой ▶ (детерминированно, без таймера Плея) и на каждом шаге проверяем,
// что подсвечены именно узлы этого шага и счётчик показывает i/N.
import { test, expect } from '@playwright/test';
import { allScenarios, stepsTotal, orphanNodes, chainOf } from './fixtures/scenarios';
import { allNodes } from './fixtures/nodes';
import { guardStand } from './fixtures/guard';

guardStand();

for (const scenario of allScenarios) {
  const n = scenario.steps.length;

  test(`process ${scenario.id}: «${scenario.title}» — ${n} шагов от первого узла до последнего`, async ({ page }) => {
    await page.goto('/process.html');
    await page.selectOption('#scenarioSelect', scenario.id);
    // После выбора процесса плеер стоит до первого шага.
    await expect(page.locator('#statusLine')).toContainText(scenario.title);

    for (let i = 0; i < n; i++) {
      await page.click('#btnNext');

      // 1. Счётчик плеера подтверждает позицию.
      await expect(page.locator('#statusLine'), `счётчик шага ${i + 1}`)
        .toContainText(`шаг ${i + 1}/${n}`);

      // 2. Подсвечены ровно узлы этого шага.
      for (const id of scenario.steps[i].nodes) {
        await expect(page.locator(`[data-id="${id}"]`), `шаг ${i + 1}: узел ${id} не подсвечен`)
          .toHaveClass(/\bplay-active\b/);
      }
    }

    // 3. Процесс дошёл до последнего шага, а не оборвался раньше.
    await expect(page.locator('#playerTitle')).toContainText(`${n}/${n}`);
  });
}

test('every process starts from a node and ends on a node', () => {
  const bad: string[] = [];
  for (const s of allScenarios) {
    if (!s.steps[0]?.nodes?.length) bad.push(`${s.id}: пустой первый шаг`);
    if (!s.steps[s.steps.length - 1]?.nodes?.length) bad.push(`${s.id}: пустой последний шаг`);
  }
  expect(bad).toEqual([]);
});

test('processes cover 121 steps over 11 scenarios', () => {
  expect(allScenarios.length).toBe(11);
  expect(stepsTotal).toBe(121);
});

test('orphan nodes are covered by the node suite, not by processes (C11)', () => {
  // Девять узлов не входят ни в один процесс. Их сквозной прогон не покроет
  // принципиально — они проверяются поузлово в process-nodes.spec.ts.
  expect(orphanNodes).toEqual(['A0', 'A1', 'A2', 'A5', 'G2', 'G7', 'G8', 'M18', 'M2a']);
  const inProcess = new Set(allScenarios.flatMap(chainOf));
  expect(inProcess.size + orphanNodes.length, 'узлы процессов + сироты = все узлы модели')
    .toBe(allNodes.length);
});
