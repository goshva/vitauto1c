/**
 * A2–A3 · Структурный аудит процессов: DDD-модель ↔ process-map.json.
 *
 * Сравниваются: наличие процесса, id, group, title, число шагов, порядок и номера шагов,
 * состав узлов каждого шага, параллельные группы, статус шага, роли шага (по каталогу узлов
 * модели), note. Только чтение; карта не перегенерируется.
 *
 * Запуск из proto/: bun run reports/admin-full-control/tools/process-structure-audit.ts
 */
import { readFileSync } from 'node:fs';

interface RawNode { id: string; role?: string; title?: string }
interface RawStep { node?: string; nodes?: string[]; status?: string; note?: string }
interface RawScenario { id: string; group?: string; title?: string; steps?: RawStep[] }
interface RawModel { scenarios?: RawScenario[]; nodes?: RawNode[] | Record<string, RawNode> }
interface MapStep { n: number; nodes: string[]; status: string | null; roles: string[]; note: string; titles: string[] }
interface MapScenario { id: string; group: string; title: string; steps: MapStep[] }

type Kind = 'MISSING_PROCESS' | 'EXTRA_PROCESS' | 'GROUP_MISMATCH' | 'TITLE_MISMATCH' |
  'STEP_COUNT' | 'STEP_NUMBER' | 'MISSING_NODE' | 'EXTRA_NODE' | 'PARALLEL_SPLIT' |
  'STATUS_MISMATCH' | 'ROLE_MISMATCH' | 'NOTE_MISMATCH';
interface Diff { process: string; step: number | null; field: string; model: string; map: string; kind: Kind }

/** Узлы шага: учитываются ОБА формата — `node` (одиночный) и `nodes` (параллельные). */
const stepNodes = (st: RawStep): string[] =>
  [...(st.node ? [st.node] : []), ...(st.nodes ?? [])];

const rolesOfStep = (nodes: string[], catalog: Map<string, RawNode>): string[] =>
  [...new Set(nodes.map((n) => catalog.get(n)?.role ?? '').filter(Boolean))].sort();

/** Сравнение одного процесса. Возвращает список расхождений. */
function compareProcess(
  id: string, model: RawScenario | undefined, mapped: MapScenario | undefined, catalog: Map<string, RawNode>,
): Diff[] {
  const d: Diff[] = [];
  if (!model) { d.push({ process: id, step: null, field: 'process', model: '—', map: 'есть', kind: 'EXTRA_PROCESS' }); return d; }
  if (!mapped) { d.push({ process: id, step: null, field: 'process', model: 'есть', map: '—', kind: 'MISSING_PROCESS' }); return d; }

  if ((model.group ?? '') !== mapped.group) {
    d.push({ process: id, step: null, field: 'group', model: model.group ?? '—', map: mapped.group || '—', kind: 'GROUP_MISMATCH' });
  }
  if ((model.title ?? id) !== mapped.title) {
    d.push({ process: id, step: null, field: 'title', model: model.title ?? id, map: mapped.title, kind: 'TITLE_MISMATCH' });
  }

  const ms = model.steps ?? [];
  if (ms.length !== mapped.steps.length) {
    d.push({ process: id, step: null, field: 'steps.length', model: String(ms.length), map: String(mapped.steps.length), kind: 'STEP_COUNT' });
  }
  const upto = Math.min(ms.length, mapped.steps.length);
  for (let i = 0; i < upto; i++) {
    const m = ms[i]!;
    const k = mapped.steps[i]!;
    const n = i + 1;
    if (k.n !== n) d.push({ process: id, step: n, field: 'step.number', model: String(n), map: String(k.n), kind: 'STEP_NUMBER' });

    const mn = stepNodes(m);
    const kn = k.nodes;
    const ms2 = [...mn].sort();
    const ks = [...kn].sort();
    if (mn.length > 1 && kn.length !== mn.length) {
      d.push({ process: id, step: n, field: 'parallel', model: mn.join('+'), map: kn.join('+'), kind: 'PARALLEL_SPLIT' });
    }
    for (const x of mn) if (!kn.includes(x)) d.push({ process: id, step: n, field: 'nodes', model: mn.join('+'), map: kn.join('+'), kind: 'MISSING_NODE' });
    for (const x of kn) if (!mn.includes(x)) d.push({ process: id, step: n, field: 'nodes', model: mn.join('+'), map: kn.join('+'), kind: 'EXTRA_NODE' });
    if (ms2.join() !== ks.join() && ms2.length === ks.length
        && mn.every((x) => kn.includes(x))) {
      d.push({ process: id, step: n, field: 'nodes.order', model: mn.join('+'), map: kn.join('+'), kind: 'MISSING_NODE' });
    }

    const mStatus = m.status ?? null;
    if (mStatus !== k.status) {
      d.push({ process: id, step: n, field: 'status', model: String(mStatus), map: String(k.status), kind: 'STATUS_MISMATCH' });
    }
    const mRoles = rolesOfStep(mn, catalog);
    if (mRoles.join(',') !== [...k.roles].sort().join(',')) {
      d.push({ process: id, step: n, field: 'roles', model: mRoles.join(',') || '—', map: [...k.roles].sort().join(',') || '—', kind: 'ROLE_MISMATCH' });
    }
    if ((m.note ?? '') !== k.note) {
      d.push({ process: id, step: n, field: 'note', model: m.note ?? '—', map: k.note || '—', kind: 'NOTE_MISMATCH' });
    }
  }
  return d;
}

// ── Самотесты компаратора на искусственных фикстурах (15 сценариев) ──────────────────
function fixture(): { passed: number; failed: string[] } {
  const catalog = new Map<string, RawNode>([['N1', { id: 'N1', role: 'manager' }], ['K7', { id: 'K7', role: 'storekeeper' }]]);
  const base = (): RawScenario => ({ id: 'p', group: 'g', title: 'T', steps: [{ nodes: ['N1'], status: 'new' }] });
  const mapOf = (s: RawScenario): MapScenario => ({
    id: s.id, group: s.group ?? '', title: s.title ?? s.id,
    steps: (s.steps ?? []).map((st, i) => ({
      n: i + 1, nodes: stepNodes(st), status: st.status ?? null,
      roles: rolesOfStep(stepNodes(st), catalog), note: st.note ?? '', titles: stepNodes(st),
    })),
  });
  const cases: [string, () => Diff[]][] = [
    ['идентичные процессы', () => compareProcess('p', base(), mapOf(base()), catalog)],
    ['пропущенный процесс', () => compareProcess('p', undefined, mapOf(base()), catalog)],
    ['лишний процесс', () => compareProcess('p', base(), undefined, catalog)],
    ['несовпадение группы', () => { const m = base(); const k = mapOf(m); k.group = 'x'; return compareProcess('p', m, k, catalog); }],
    ['несовпадение заголовка', () => { const m = base(); const k = mapOf(m); k.title = 'Z'; return compareProcess('p', m, k, catalog); }],
    ['пропущенный шаг', () => { const m = base(); m.steps!.push({ nodes: ['N1'] }); return compareProcess('p', m, mapOf(base()), catalog); }],
    ['лишний шаг', () => { const m = base(); const k = mapOf(m); k.steps.push({ n: 2, nodes: [], status: null, roles: [], note: '', titles: [] }); return compareProcess('p', m, k, catalog); }],
    ['пропущенный узел', () => { const k = mapOf(base()); k.steps[0]!.nodes = []; return compareProcess('p', base(), k, catalog); }],
    ['лишний узел', () => { const k = mapOf(base()); k.steps[0]!.nodes = ['N1', 'K7']; return compareProcess('p', base(), k, catalog); }],
    ['изменение статуса', () => { const k = mapOf(base()); k.steps[0]!.status = 'ordered'; return compareProcess('p', base(), k, catalog); }],
    ['изменение роли', () => { const m = base(); m.steps![0]!.nodes = ['K7']; return compareProcess('p', m, mapOf(base()), catalog); }],
    // Модель обязана иметь те же group/title, что и карта, иначе расхождение будет ложным.
    ['одиночный node', () => compareProcess('p', { id: 'p', group: 'g', title: 'T', steps: [{ node: 'N1', status: 'new' }] }, mapOf(base()), catalog)],
    ['параллельные nodes сохранены', () => { const m: RawScenario = { id: 'p', group: 'g', title: 'T', steps: [{ nodes: ['N1', 'K7'], status: 'new' }] }; return compareProcess('p', m, mapOf(m), catalog); }],
    ['параллельная группа разделена', () => { const m: RawScenario = { id: 'p', group: 'g', title: 'T', steps: [{ nodes: ['N1', 'K7'], status: 'new' }] }; const k = mapOf(m); k.steps[0]!.nodes = ['N1']; return compareProcess('p', m, k, catalog); }],
    ['потеря note', () => { const m: RawScenario = { id: 'p', group: 'g', title: 'T', steps: [{ nodes: ['N1'], status: 'new', note: 'важно' }] }; return compareProcess('p', m, mapOf({ ...m, steps: [{ nodes: ['N1'], status: 'new' }] }), catalog) ; }],
  ];
  const failed: string[] = [];
  for (const [name, run] of cases) {
    const d = run();
    const expectClean = name === 'идентичные процессы' || name === 'одиночный node' || name === 'параллельные nodes сохранены';
    const ok = expectClean ? d.length === 0 : d.length > 0;
    if (!ok) failed.push(`${name}: расхождений ${d.length} (${d.map((x) => x.kind).join(',')})`);
  }
  return { passed: cases.length - failed.length, failed };
}

// ── Реальная сверка ────────────────────────────────────────────────────────────────
const model = JSON.parse(readFileSync('../docs/migration/ddd/domain-model.json', 'utf8')) as RawModel;
const rawMap = JSON.parse(readFileSync('db/process-map.json', 'utf8')) as { scenarios?: MapScenario[] } | MapScenario[];
const mapped: MapScenario[] = Array.isArray(rawMap) ? rawMap : (rawMap.scenarios ?? []);
const modelScenarios = model.scenarios ?? [];
const catalog = new Map<string, RawNode>(
  (Array.isArray(model.nodes) ? model.nodes : Object.values(model.nodes ?? {})).map((n) => [String(n.id), n]),
);

const ft = fixture();
console.log(`САМОТЕСТЫ компаратора: ${ft.passed} из ${ft.passed + ft.failed.length}`);
for (const f of ft.failed) console.log(`  FAIL: ${f}`);

console.log(`\nпроцессов: модель ${modelScenarios.length}, карта ${mapped.length}; каталог узлов модели ${catalog.size}`);
const ids = [...new Set([...modelScenarios.map((s) => s.id), ...mapped.map((s) => s.id)])].sort();
let fails = 0;
console.log('\n| Процесс | Шагов модель | Шагов карта | Расхождений | Типы | Статус |');
console.log('|---|---:|---:|---:|---|---|');
for (const id of ids) {
  const d = compareProcess(id, modelScenarios.find((s) => s.id === id), mapped.find((s) => s.id === id), catalog);
  if (d.length) fails++;
  const m = modelScenarios.find((s) => s.id === id);
  const k = mapped.find((s) => s.id === id);
  console.log(`| ${id} | ${m?.steps?.length ?? '—'} | ${k?.steps?.length ?? '—'} | ${d.length} | ${[...new Set(d.map((x) => x.kind))].join(', ') || '—'} | ${d.length ? 'FAIL' : 'PASS'} |`);
}
const all = ids.flatMap((id) => compareProcess(id, modelScenarios.find((s) => s.id === id), mapped.find((s) => s.id === id), catalog));
if (all.length) {
  console.log('\n| Процесс | Шаг | Поле | DDD-модель | Карта | Тип |');
  console.log('|---|---:|---|---|---|---|');
  for (const x of all.slice(0, 40)) console.log(`| ${x.process} | ${x.step ?? '—'} | ${x.field} | ${x.model} | ${x.map} | ${x.kind} |`);
  if (all.length > 40) console.log(`… всего расхождений ${all.length}`);
}
const parallel = mapped.flatMap((s) => s.steps.filter((st) => st.nodes.length > 1).map((st) => `${s.id}#${st.n}:${st.nodes.join('+')}`));
console.log(`\nпараллельных шагов в карте: ${parallel.length} → ${parallel.join(', ') || '—'}`);
console.log(`\nИТОГ A2–A3: ${fails === 0 && ft.failed.length === 0 ? 'PASS' : 'FAIL'} (расхождений по процессам: ${all.length})`);
