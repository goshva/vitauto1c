import { domain, type Scenario } from './domain';
import { allNodes } from './nodes';

// 11 процессов (сценариев) — «от начала до конца» (D10).
// Источник: domain-model.json.scenarios, шаг = { nodes[], note, status }.

export const allScenarios: Scenario[] = domain.scenarios;

/** 121 шаг суммарно по 11 процессам. */
export const stepsTotal: number = allScenarios.reduce((a, s) => a + s.steps.length, 0);

/** Узлы, задействованные хотя бы в одном процессе. */
export const nodesInScenarios: Set<string> = new Set(
  allScenarios.flatMap(s => s.steps.flatMap(st => st.nodes)),
);

/**
 * Узлы модели, не входящие НИ В ОДИН процесс (C11).
 * Их сквозной прогон не покроет принципиально — они покрываются поузлово
 * (process-nodes.spec.ts). Ожидается ровно 9: M2a, M18, A1, A2, A5, A0, G2, G7, G8.
 */
export const orphanNodes: string[] = allNodes
  .map(n => n.id)
  .filter(id => !nodesInScenarios.has(id))
  .sort();

/** Шаги с несколькими узлами (параллельные ветки) — 10 штук. */
export const parallelSteps: number = allScenarios.reduce(
  (a, s) => a + s.steps.filter(st => st.nodes.length > 1).length, 0,
);

/** Цепочка узлов процесса в порядке шагов. */
export const chainOf = (s: Scenario): string[] => s.steps.flatMap(st => st.nodes);
