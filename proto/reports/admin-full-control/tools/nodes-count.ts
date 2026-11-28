/**
 * A6 · Происхождение чисел 46 / 45 / 36 (узлы).
 * Читает NODES из process.html безопасным читателем и сравнивает с каталогом карты.
 * Запуск из proto/: bun run reports/admin-full-control/tools/nodes-count.ts
 */
import { readFileSync } from 'node:fs';
import { readLiteral } from './js-literal.ts';

const html = readFileSync('../process.html', 'utf8');
const nodes = (readLiteral<Record<string, unknown>[]>(html, 'NODES').value ?? []);
const declared = nodes.map((n) => String(n.id ?? ''));
const declaredUnique = [...new Set(declared)];

const rawMap = JSON.parse(readFileSync('db/process-map.json', 'utf8')) as {
  scenarios?: { id: string; steps: { nodes: string[] }[] }[];
  generated?: { nodes?: unknown[] };
};
const scenarios = rawMap.scenarios ?? [];
const genRaw = rawMap.generated?.nodes as unknown;
// Форма `generated.nodes` заранее неизвестна: массив, объект-карта или иное — фиксируем факт.
const genIds = Array.isArray(genRaw)
  ? genRaw.map((n) => String((n as Record<string, unknown>).id ?? ''))
  : (genRaw && typeof genRaw === 'object' ? Object.keys(genRaw as Record<string, unknown>) : []);
console.log(`  форма generated.nodes: ${Array.isArray(genRaw) ? 'массив' : typeof genRaw}`);

const usedInSteps = [...new Set(scenarios.flatMap((s) => s.steps.flatMap((st) => st.nodes)))];
const notUsed = declaredUnique.filter((n) => !usedInSteps.includes(n));
const inCatalog = new Set(genIds);

console.log(`A6 · ЧИСЛА УЗЛОВ`);
console.log(`  NODES в process.html: объявлений ${declared.length}, уникальных ID ${declaredUnique.length}`);
console.log(`  generated.nodes в process-map.json: ${genIds.length}`);
console.log(`  уникальных узлов в шагах сценариев: ${usedInSteps.length}`);
console.log(`  объявлены, но не в сценариях (${notUsed.length}): ${notUsed.join(', ')}`);
const onlyDeclared = declaredUnique.filter((n) => !inCatalog.has(n));
const onlyCatalog = genIds.filter((n) => !declaredUnique.includes(n));
console.log(`  есть в process.html, нет в generated.nodes (${onlyDeclared.length}): ${onlyDeclared.join(', ') || '—'}`);
console.log(`  есть в generated.nodes, нет в process.html (${onlyCatalog.length}): ${onlyCatalog.join(', ') || '—'}`);
console.log(`  в шагах, но не в каталоге: ${usedInSteps.filter((n) => !inCatalog.has(n)).join(', ') || '—'}`);

// Головной комментарий карты: упоминания устаревших чисел
const mapSrc = readFileSync('src/domain/process-map.ts', 'utf8');
const stale = [...mapSrc.matchAll(/(\d+)\s*(процесс|шаг|сценари)/g)].slice(0, 10).map((m) => m[0]);
console.log(`\nA7 · упоминания чисел в src/domain/process-map.ts: ${stale.join(' | ') || 'нет'}`);
console.log(`  фактически: процессов ${scenarios.length}, шагов ${scenarios.reduce((a, s) => a + s.steps.length, 0)}, узлов в шагах ${usedInSteps.length}`);
