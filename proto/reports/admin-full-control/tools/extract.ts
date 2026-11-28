/**
 * ЭТАП 0 · Разбор эталонов index.html / process.html.
 * Чтение литералов — через свой безопасный читатель (`js-literal.ts`), без eval.
 * Запуск из proto/: bun run reports/admin-full-control/tools/extract.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { readLiteral, selfTest } from './js-literal.ts';
import { pool } from '../../../src/db.ts';

const TARGETS = ['COLUMNS', 'ROLES', 'NODES', 'SCENARIO_GROUPS', 'SCENARIOS'] as const;
type Target = (typeof TARGETS)[number];

const unsupported: string[] = [];

/** Все целевые объявления файла. Неподдерживаемые конструкции — в `unsupported`. */
function extract(file: string): Record<Target, unknown> {
  const src = readFileSync(file, 'utf8');
  const out = {} as Record<Target, unknown>;
  for (const name of TARGETS) {
    const r = readLiteral(src, name);
    out[name] = r.value ?? undefined;
    for (const pr of r.problems) unsupported.push(`${file}: ${name}: ${pr}`);
  }
  return out;
}

// ── Самотесты читателя (§9 задания) ─────────────────────────────────────────────────
const st = selfTest();
console.log(`САМОТЕСТЫ читателя литералов: ${st.passed} пройдено, ${st.failed.length} провалено`);
for (const f of st.failed) console.log(`  FAIL: ${f}`);
// ── Извлечение эталонов ─────────────────────────────────────────────────────────────
const idx = extract('../index.html');
const prc = extract('../process.html');
console.log(`\nИЗВЛЕЧЕНО: COLUMNS=${(idx.COLUMNS as unknown[])?.length ?? 'НЕТ'}`
  + `, ROLES=${(prc.ROLES as unknown[])?.length ?? 'НЕТ'}`
  + `, NODES=${(prc.NODES as unknown[])?.length ?? 'НЕТ'}`
  + `, SCENARIOS=${(prc.SCENARIOS as unknown[])?.length ?? 'НЕТ'}`
  + `, SCENARIO_GROUPS=${(prc.SCENARIO_GROUPS as unknown[])?.length ?? 'НЕТ'}`);
if (unsupported.length) console.log(`НЕПОДДЕРЖАННЫХ КОНСТРУКЦИЙ: ${unsupported.length}`);

type Col = Record<string, unknown>;
type Node_ = Record<string, unknown>;
type Step = Record<string, unknown>;
type Scen = Record<string, unknown>;

const cols = (idx.COLUMNS as Col[]) ?? [];
const colIds = cols.map((c) => String(c.id ?? c.key ?? '')).filter(Boolean);
const dupCols = colIds.filter((x, i) => colIds.indexOf(x) !== i);
console.log(`\nКОЛОНКИ: ${cols.length}, ID ${colIds.length}, уникальных ${new Set(colIds).size},`
  + ` дубли ${[...new Set(dupCols)].join(',') || 'нет'}, пустых ID ${cols.length - colIds.length}`);
console.log(`  свойства первой колонки: ${Object.keys(cols[0] ?? {}).join(', ')}`);
const groups = new Map<string, number>();
for (const c of cols) groups.set(String(c.group ?? '—'), (groups.get(String(c.group ?? '—')) ?? 0) + 1);
console.log(`  группы: ${[...groups].map(([g, n]) => `${g}=${n}`).join(', ')}`);

const nodesArr = (prc.NODES as Node_[]) ?? [];
const nodeMap = new Map(nodesArr.map((n) => [String(n.id), n]));
const dupNodes = nodesArr.map((n) => String(n.id)).filter((x, i, a) => a.indexOf(x) !== i);
console.log(`\nУЗЛЫ: ${nodesArr.length}, уникальных ID ${nodeMap.size}, дубли ${[...new Set(dupNodes)].join(',') || 'нет'}`);

const scenArr = (prc.SCENARIOS as Scen[]) ?? [];
const scenMap = new Map(scenArr.map((s) => [String(s.id), s]));
console.log(`СЦЕНАРИИ: ${scenArr.length}, уникальных ID ${scenMap.size}`);
const groupsArr = (prc.SCENARIO_GROUPS as Record<string, unknown>[]) ?? [];
const groupIds = new Set(groupsArr.map((g) => String(g.id ?? g.key ?? '')));
console.log(`ГРУППЫ СЦЕНАРИЕВ: ${groupsArr.length}`);

// Ссылки: узлы из шагов и из переходов
const stepNodes = (s: Scen): string[] => {
  const out: string[] = [];
  for (const raw of (s.steps as Step[]) ?? []) {
    const one = raw.node ? [String(raw.node)] : [];
    const many = Array.isArray(raw.nodes) ? (raw.nodes as unknown[]).map(String) : [];
    out.push(...one, ...many);
  }
  return out;
};
const usedNodes = new Set<string>();
const brokenStep: string[] = [];
const withNodesField = new Set<string>();
for (const s of scenArr) {
  for (const raw of (s.steps as Step[]) ?? []) {
    if (Array.isArray(raw.nodes) && raw.nodes.length) withNodesField.add(String(raw.id));
  }
  for (const n of stepNodes(s)) {
    usedNodes.add(n);
    if (!nodeMap.has(n)) brokenStep.push(`${s.id} → ${n}`);
  }
}
let brokenNext = 0; let noOut: string[] = [];
for (const [, n] of nodeMap) {
  const next = (n.next as Record<string, unknown>[]) ?? [];
  if (!next.length) noOut.push(String(n.id));
  for (const t of next) {
    const to = String(t.to ?? '');
    if (to && !nodeMap.has(to)) brokenNext++;
  }
}
const unusedNodes = [...nodeMap.keys()].filter((n) => !usedNodes.has(n));
console.log(`\nССЫЛКИ: шаги ссылаются на ${usedNodes.size} узлов, битых ${brokenStep.length}`
  + `${brokenStep.length ? ' → ' + brokenStep.slice(0, 8).join('; ') : ''}`);
console.log(`  переходы: битых ${brokenNext}; узлов без исходящих переходов ${noOut.length}`
  + `${noOut.length ? ' → ' + noOut.slice(0, 12).join(', ') : ''}`);
console.log(`  объявлено, но не использовано в сценариях: ${unusedNodes.length}`
  + `${unusedNodes.length ? ' → ' + unusedNodes.join(', ') : ''}`);
console.log(`  шагов с полем nodes (параллельные): в сценариях ${withNodesField.size}`);

// ── Сверка с картой proto ───────────────────────────────────────────────────────────
type MapScen = { id: string; steps: { nodes: string[]; status: string }[] };
const rawMap = JSON.parse(readFileSync('db/process-map.json', 'utf8')) as MapScen[] | { scenarios: MapScen[] };
const mapScens: MapScen[] = Array.isArray(rawMap) ? rawMap : rawMap.scenarios;
const mapNodes = new Map(mapScens.map((s) => [s.id, new Set(s.steps.flatMap((st) => st.nodes))]));

console.log('\n| Процесс | Узлов в эталоне | Узлов в карте | Отсутствуют | Лишние | Вердикт |');
console.log('|---|---:|---:|---|---|---|');
let fail = 0;
for (const s of scenArr) {
  const id = String(s.id);
  const ref = [...new Set(stepNodes(s))].sort();
  const mine = mapNodes.get(id);
  if (!mine) { console.log(`| ${id} | ${ref.length} | — | НЕТ В КАРТЕ | — | FAIL |`); fail++; continue; }
  const missing = ref.filter((n) => !mine.has(n));
  const extra = [...mine].filter((n) => !ref.includes(n));
  if (missing.length) fail++;
  console.log(`| ${id} | ${ref.length} | ${mine.size} | ${missing.join(', ') || '—'} | ${extra.join(', ') || '—'} | ${missing.length ? 'FAIL' : 'PASS'} |`);
}
const onlyMap = mapScens.map((s) => s.id).filter((id) => !scenMap.has(id));
if (onlyMap.length) console.log(`\nпроцессы только в карте: ${onlyMap.join(', ')}`);

// ── Общие узлы ──────────────────────────────────────────────────────────────────────
const nodeScens = new Map<string, string[]>();
for (const [id, set] of mapNodes) for (const n of set) nodeScens.set(n, [...(nodeScens.get(n) ?? []), id]);
const shared = [...nodeScens].filter(([, s]) => s.length > 1);
const pairs = new Set<string>();
for (const [, s] of shared) for (const a of s) for (const b of s) if (a < b) pairs.add([a, b].sort().join('|'));
console.log(`\nОБЩИЕ УЗЛЫ: ${shared.length}; пар процессов с пересечением: ${pairs.size}`
  + ` из ${mapScens.length * (mapScens.length - 1) / 2}`);

// ── Колонки: эталон ↔ line_view (фактический DTO реестра) ────────────────────────────
const view = await pool.query<{ column_name: string }>(
  `select column_name from information_schema.columns where table_name = 'line_view'`);
const viewCols = view.rows.map((r) => r.column_name);
const lower = new Map(viewCols.map((c) => [c.toLowerCase(), c]));
const missingInView = colIds.filter((id) => !lower.has(id.toLowerCase().replace(/[_\s-]/g, '')));
console.log(`\nКОЛОНКИ: эталон ${colIds.length}, line_view ${viewCols.length},`
  + ` не найдено в реестре ${missingInView.length}${missingInView.length ? ' → ' + missingInView.slice(0, 20).join(', ') : ''}`);

// ── Фактическое состояние БД (только SELECT) ────────────────────────────────────────
const dbLine = await pool.query<{ n: string }>(`select count(*)::text n from line`);
const dbProc = await pool.query<{ n: string }>(
  `select count(distinct process_id)::text n from line where process_id is not null`);
console.log(`БД: строк ${dbLine.rows[0]!.n}, различных process_id в строках ${dbProc.rows[0]!.n}`);

writeFileSync('reports/admin-full-control/00-reference-snapshot.json', JSON.stringify({
  extractedAt: new Date().toISOString(),
  counts: { columns: cols.length, roles: ((prc.ROLES as unknown[]) ?? []).length,
    nodes: nodesArr.length, scenarios: scenArr.length, groups: groupsArr.length },
  nodeIds: [...nodeMap.keys()].sort(),
  scenarioIds: [...scenMap.keys()].sort(),
  columnIds: colIds,
  brokenStepLinks: brokenStep, brokenNextLinks: brokenNext, nodesWithoutNext: noOut,
  unusedNodes, sharedNodes: shared.map(([n, s]) => ({ node: n, scenarios: s })),
  unsupported,
}, null, 2), 'utf8');
console.log('\nснимок эталонов: reports/admin-full-control/00-reference-snapshot.json');
console.log(`\nИТОГ ЭТАПА 0: ${fail === 0 && brokenStep.length === 0 && brokenNext === 0 ? 'PASS' : 'FAIL'}`);
await pool.end();
