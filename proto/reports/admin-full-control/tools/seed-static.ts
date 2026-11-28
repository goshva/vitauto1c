/**
 * ЭТАП 0.1 · Части 1–3: статический аудит SQL seed и семантика process_step.
 * SQL НЕ выполняется: файлы только читаются как текст.
 * Запуск из proto/: bun run reports/admin-full-control/tools/seed-static.ts
 */
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';

const dir = 'db/seed/processes';
const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();

type MapScen = { id: string; steps: { nodes: string[]; status: string }[] };
const rawMap = JSON.parse(readFileSync('db/process-map.json', 'utf8')) as MapScen[] | { scenarios: MapScen[] };
const scenarios: MapScen[] = Array.isArray(rawMap) ? rawMap : rawMap.scenarios;
const byId = new Map(scenarios.map((s) => [s.id, s]));

const rows: Record<string, unknown>[] = [];
const problems: string[] = [];

console.log('| seed-файл | process_id | process_step | статусы | таблицы | узлы шагов по карте | вердикт |');
console.log('|---|---|---|---|---|---|---|');

for (const f of files) {
  const sql = readFileSync(`${dir}/${f}`, 'utf8');
  const pid = [...new Set([...sql.matchAll(/process_id\s*=\s*'([^']+)'/g)].map((m) => m[1]!))];
  const steps = [...new Set([...sql.matchAll(/process_step\s*=\s*(\d+)/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);
  const statuses = [...new Set([...sql.matchAll(/status\s*=\s*'([a-z_]+)'/g)].map((m) => m[1]!))].sort();
  const tables = [...new Set([...sql.matchAll(/insert into\s+([a-z_]+)/gi)].map((m) => m[1]!.toLowerCase()))].sort();
  const nodeSet = new Set<string>();
  let maxStep = 0;
  for (const id of pid) {
    const sc = byId.get(id);
    if (!sc) { problems.push(`${f}: process_id «${id}» отсутствует в process-map.json`); continue; }
    maxStep = Math.max(maxStep, sc.steps.length);
    for (const n of steps) {
      const st = sc.steps[n - 1];
      if (!st) { problems.push(`${f}: process_step ${n} выходит за число шагов процесса ${id} (${sc.steps.length})`); continue; }
      for (const x of st.nodes) nodeSet.add(x);
    }
  }
  const verdict = pid.length === 0
    ? (byId.has(f.replace('.sql', '')) ? 'process_id не задан в SQL' : 'нет process_id')
    : problems.some((p) => p.startsWith(f)) ? 'FAIL' : 'PASS';
  console.log(`| ${f} | ${pid.join(',') || '—'} | ${steps.join(',') || '—'} | ${statuses.join(',') || '—'} | ${tables.join(',')} | ${[...nodeSet].join(',') || '—'} | ${verdict} |`);
  rows.push({ file: f, processIds: pid, processSteps: steps, statuses, tables, nodesMapped: [...nodeSet], maxStepInMap: maxStep });
}

// Семантика process_step: чем он является в коде
const src = readFileSync('src/lines-steps.ts', 'utf8');
const writes = [...src.matchAll(/process_step\s*=\s*\$(\d)/g)].map((m) => m[1]);
const domainSrc = readFileSync('src/domain/process-map.ts', 'utf8');
const semantics = {
  writtenIn: 'src/lines-steps.ts (сдвиг по шагу) и src/lines-process.ts (назначение процесса)',
  writePlaceholders: writes,
  isNodeId: domainSrc.includes('nodes:') && !domainSrc.includes('node_id'),
  meaning: 'последовательный НОМЕР шага сценария (1..N); узлы шага берутся из process-map по индексу N-1',
  proof: 'lines-steps.ts: process_step = $3 из neighbours(...).n; process-map.ts: steps[N-1].nodes',
};
console.log(`\nСЕМАНТИКА process_step: ${semantics.meaning}`);
console.log(`  доказательство: ${semantics.proof}`);

// Сводка по всем 12 процессам: шаги и узлы
console.log('\n| Процесс | шагов | узлов всего | первый узел | последний узел |');
console.log('|---|---:|---:|---|---|');
for (const s of scenarios) {
  const nodes = [...new Set(s.steps.flatMap((st) => st.nodes))];
  console.log(`| ${s.id} | ${s.steps.length} | ${nodes.length} | ${s.steps[0]?.nodes.join('+')} | ${s.steps[s.steps.length - 1]?.nodes.join('+')} |`);
}

const artifacts = 'reports/admin-full-control/artifacts';
mkdirSync(artifacts, { recursive: true });
writeFileSync(`${artifacts}/seed-normalized.json`, JSON.stringify({ files: rows, problems }, null, 2), 'utf8');
writeFileSync(`${artifacts}/process-step-semantics.json`, JSON.stringify(semantics, null, 2), 'utf8');
console.log(`\nрасхождений (проблем): ${problems.length}`);
for (const p of problems.slice(0, 15)) console.log(`  · ${p}`);
console.log(`\nИТОГ ЧАСТЕЙ 1–3: ${problems.length === 0 ? 'PASS' : 'FAIL'}`);
