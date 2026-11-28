#!/usr/bin/env node
// Гейт полноты e2e (Step 13a, решение D11).
//
// Зачем: «все процессы покрыты» — утверждение, которое разваливается при добавлении
// 12-го процесса или 46-го узла, если спеки не параметризованы по модели.
// Скрипт делает полноту проверяемой: он падает, если покрытие сузили или захардкодили.
//
// Проверяет:
//   1) узлы параметризованы по модели (process-nodes.spec.ts: for (const node of allNodes));
//   2) процессы параметризованы по модели (process-scenarios.spec.ts: for (const scenario of allScenarios));
//   3) ни в одном спеке нет хардкод-списка id узлов/процессов (это сузило бы покрытие молча);
//   4) расхождение моделей (node-map ↔ domain-model) отсутствует;
//   5) печатает фактические числа для отчёта.
//
// Выход 0 — покрытие полное; 1 — есть пробел (CI красный).

import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');

const read = rel => readFileSync(join(ROOT, rel), 'utf8');
const readJson = rel => JSON.parse(read(rel));

const domain = readJson('docs/migration/ddd/domain-model.json');
const nodeMap = readJson('docs/migration/ddd/node-map.json');

const E2E = 'pwa/e2e';
const nodesSpec = read(`${E2E}/process-nodes.spec.ts`);
const scenariosSpec = read(`${E2E}/process-scenarios.spec.ts`);
const paritySpec = read(`${E2E}/parity.spec.ts`);

const errors = [];
const notes = [];

// 1. Параметризация по модели
if (!/for \(const node of allNodes\)/.test(nodesSpec)) {
  errors.push(`${E2E}/process-nodes.spec.ts: нет параметризации «for (const node of allNodes)» — ` +
    `новые узлы модели не будут покрыты`);
}
if (!/for \(const scenario of allScenarios\)/.test(scenariosSpec)) {
  errors.push(`${E2E}/process-scenarios.spec.ts: нет параметризации «for (const scenario of allScenarios)» — ` +
    `новые процессы не будут покрыты`);
}
if (!/KNOWN_UI_ONLY_NODES/.test(paritySpec)) {
  notes.push(`${E2E}/parity.spec.ts: известное расхождение UI→модель больше не зафиксировано`);
}

// 2. Хардкод-списки id узлов и процессов в спеках
const nodeIds = domain.nodes.map(n => n.id);
const scenarioIds = domain.scenarios.map(s => s.id);
const specFiles = readdirSync(join(ROOT, E2E), { withFileTypes: true })
  .filter(d => d.isFile() && d.name.endsWith('.ts'))
  .map(d => `${E2E}/${d.name}`);

// Производные числа считаем ДО проверок: они нужны и проверке хардкода, и отчёту.
const stepsTotal = domain.scenarios.reduce((a, s) => a + s.steps.length, 0);
const inScenarios = new Set(domain.scenarios.flatMap(s => s.steps.flatMap(st => st.nodes)));
const orphanNodes = nodeIds.filter(id => !inScenarios.has(id));

// Список сирот — ЗАКОННЫЙ пин: он утверждает инвариант «вне процессов ровно эти узлы»
// (C11) и не сужает покрытие (сироты покрываются поузлово). Разрешаем литерал,
// только если он В ТОЧНОСТИ равен вычисленному множеству сирот: любой другой
// хардкод-список id — сужение покрытия и должен ломать гейт.
const orphanSetKey = [...orphanNodes].sort().join(',');

const hardcoded = [];
for (const file of specFiles) {
  const src = read(file);
  // Ищем литеральный массив из 2+ id узлов, например ['N1', 'N2a']
  const literal = src.match(/\[(?:\s*'(?:[A-Z]{1,3}\d+[a-z]?)'\s*,){1,}\s*'(?:[A-Z]{1,3}\d+[a-z]?)'\s*\]/g) ?? [];
  for (const lit of literal) {
    const ids = lit.match(/'([A-Z]{1,3}\d+[a-z]?)'/g)?.map(s => s.replace(/'/g, '')) ?? [];
    const known = ids.filter(id => nodeIds.includes(id));
    if (known.length < 2) continue;
    if ([...known].sort().join(',') === orphanSetKey) {
      notes.push(`${file}: литерал сирот [${known.join(', ')}] — законный пин инварианта C11`);
      continue;
    }
    hardcoded.push(`${file}: хардкод-список узлов ${lit} — сужает покрытие; ` +
      `берите узлы из модели (fixtures/nodes.ts)`);
  }
  const litScen = scenarioIds.filter(id => new RegExp(`'${id}'`).test(src) && /\[[^\]]*'happy'[^\]]*\]/.test(src));
  if (litScen.length && /\[\s*'[a-z_]+'\s*,\s*'[a-z_]+'\s*\]/.test(src) && file.includes('process-scenarios')) {
    // допустимо только в явных исключениях; здесь просто фиксируем
    notes.push(`${file}: содержит литеральный список строк — проверьте, что это не сужение процессов`);
  }
}
if (hardcoded.length) errors.push(...hardcoded);

// 3. Согласованность моделей
const dmIds = new Set(nodeIds);
const onlyNodes = Object.keys(nodeMap.nodes).filter(id => !dmIds.has(id));
const onlyDomain = nodeIds.filter(id => !(id in nodeMap.nodes));
if (onlyNodes.length || onlyDomain.length) {
  errors.push(`модели разошлись: только в node-map [${onlyNodes.join(', ')}], ` +
    `только в domain-model [${onlyDomain.join(', ')}]`);
}

// 4. Числа для отчёта (stepsTotal/inScenarios/orphanNodes посчитаны выше)
const nodeTests = nodeIds.length + 1;            // узлы + 1 тест дорожек
const scenarioTests = domain.scenarios.length + 3; // процессы + 3 инварианта

console.log('=== Покрытие e2e по модели ===');
console.log(`узлов в модели            : ${nodeIds.length}`);
console.log(`  из них в процессах      : ${inScenarios.size}`);
console.log(`  вне процессов (сироты)  : ${orphanNodes.length} [${orphanNodes.join(', ')}]`);
console.log(`процессов                 : ${domain.scenarios.length}`);
console.log(`шагов суммарно            : ${stepsTotal}`);
console.log(`UI-переходов              : ${domain.uiTransitions.length}`);
console.log(`серверных переходов FSM    : ${domain.transitions.length}`);
console.log(`тестов в process-nodes     : ~${nodeTests}`);
console.log(`тестов в process-scenarios : ~${scenarioTests}`);

if (notes.length) {
  console.log('\nзамечания:');
  notes.forEach(n => console.log(`  • ${n}`));
}

if (errors.length) {
  console.error('\nПОКРЫТИЕ НЕПОЛНОЕ:');
  errors.forEach(e => console.error(`  ✗ ${e}`));
  process.exit(1);
}

console.log('\nпокрытие полное: каждый узел и каждый процесс покрыты тестом.');
