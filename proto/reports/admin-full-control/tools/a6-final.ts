/**
 * A6 · Сверка каталогов узлов (process.html ↔ DDD-модель) с БЛОКИРУЮЩИМИ проверками.
 *
 * PASS выдаётся только если: NODES прочитан без ошибок, нет пустых ID, нет дублей,
 * количество элементов совпадает с числом уникальных ID, структура модели распознана явно.
 * Иначе — FAIL (ошибка/дубли) или NOT_VERIFIABLE (непонятная структура).
 *
 * Только чтение. Запуск из proto/: bun run reports/admin-full-control/tools/a6-final.ts
 */
import { readFileSync } from 'node:fs';
import { readLiteral } from './js-literal.ts';

interface Check {
  status: 'PASS' | 'FAIL' | 'NOT_VERIFIABLE';
  problems: string[];
  onlyHtml: string[];
  onlyModel: string[];
  intersection: string[];
  htmlCount: number;
  modelCount: number;
  modelShape: string;
}

const dupes = (arr: string[]): string[] => [...new Set(arr.filter((x, i) => arr.indexOf(x) !== i))];
const empties = (arr: string[]): number => arr.filter((x) => x === '').length;

/** Проверка пары каталогов. Никаких молчаливых fallback: проблемы перечисляются. */
function check(htmlIds: string[], modelIds: string[], readProblems: string[], shape: string): Check {
  const problems: string[] = [...readProblems];
  if (shape === 'unsupported') problems.push('структура узлов модели не распознана (не массив и не объект)');
  if (readProblems.length) problems.push('ошибки чтения NODES блокируют проверку');
  if (empties(htmlIds)) problems.push(`пустых ID в эталоне: ${empties(htmlIds)}`);
  if (empties(modelIds)) problems.push(`пустых ID в модели: ${empties(modelIds)}`);
  const dh = dupes(htmlIds);
  const dm = dupes(modelIds);
  if (dh.length) problems.push(`дубли ID в эталоне: ${dh.join(', ')}`);
  if (dm.length) problems.push(`дубли ID в модели: ${dm.join(', ')}`);
  const uh = [...new Set(htmlIds)];
  const um = [...new Set(modelIds)];
  if (uh.length !== htmlIds.length) problems.push(`объявлений эталона ${htmlIds.length} ≠ уникальных ${uh.length}`);
  if (um.length !== modelIds.length) problems.push(`объявлений модели ${modelIds.length} ≠ уникальных ${um.length}`);

  const a = new Set(uh);
  const b = new Set(um);
  const onlyHtml = [...a].filter((x) => !b.has(x));
  const onlyModel = [...b].filter((x) => !a.has(x));
  const blocked = problems.some((p) => !p.includes('не распознана')) || shape === 'unsupported';
  const status: Check['status'] = shape === 'unsupported' ? 'NOT_VERIFIABLE' : blocked ? 'FAIL' : 'PASS';
  return { status, problems, onlyHtml, onlyModel, intersection: [...a].filter((x) => b.has(x)),
    htmlCount: htmlIds.length, modelCount: modelIds.length, modelShape: shape };
}

function report(title: string, c: Check): void {
  console.log(`\n── ${title}`);
  console.log(`  эталон: ${c.htmlCount}, модель: ${c.modelCount} (${c.modelShape}), пересечение: ${c.intersection.length}`);
  console.log(`  только в эталоне: ${c.onlyHtml.join(', ') || '—'}`);
  console.log(`  только в модели: ${c.onlyModel.join(', ') || '—'}`);
  console.log(`  проблемы: ${c.problems.join(' | ') || 'нет'}`);
  console.log(`  СТАТУС: ${c.status}`);
}

// ── Самотесты инструмента на фикстурах (реальные каталоги не меняются) ──────────────
const fixtures: [string, string[], string[], string[], string, Check['status']][] = [
  // Расхождение состава само по себе НЕ блокирует: блокируют ошибки чтения, пустые ID, дубли,
  // непонятная структура. Расхождение фиксируется списком и разбирается в отчёте.
  ['расхождение одного узла', ['N1', 'M1'], ['N1'], [], 'array', 'PASS'],
  ['полное совпадение', ['N1', 'M1'], ['N1', 'M1'], [], 'object', 'PASS'],
  ['ошибка чтения NODES', ['N1'], ['N1'], ['незакрытая строка'], 'array', 'FAIL'],
  ['пустой ID', ['', 'N1'], ['N1'], [], 'array', 'FAIL'],
  ['дубли ID', ['N1', 'N1'], ['N1'], [], 'array', 'FAIL'],
  ['непонятная структура', ['N1'], [], [], 'unsupported', 'NOT_VERIFIABLE'],
];
let fixtureFail = 0;
for (const [name, h, m, p, shape, want] of fixtures) {
  const got = check(h, m, p, shape).status;
  if (got !== want) { fixtureFail++; console.log(`  FAIL самотест «${name}»: получено ${got}, ожидалось ${want}`); }
}
console.log(`САМОТЕСТЫ инструмента: ${fixtures.length - fixtureFail} из ${fixtures.length}`);

// ── Реальная сверка ────────────────────────────────────────────────────────────────
const html = readFileSync('../process.html', 'utf8');
const nodesRaw = readLiteral<Record<string, unknown>[]>(html, 'NODES');
const htmlIds = (nodesRaw.value ?? []).map((n) => String(n.id ?? ''));

const model = JSON.parse(readFileSync('../docs/migration/ddd/domain-model.json', 'utf8')) as {
  nodes?: Record<string, unknown>[] | Record<string, unknown>;
};
const shape = Array.isArray(model.nodes) ? 'array' : model.nodes && typeof model.nodes === 'object' ? 'object' : 'unsupported';
const modelIds = Array.isArray(model.nodes)
  ? model.nodes.map((n) => String((n as Record<string, unknown>).id ?? ''))
  : shape === 'object' ? Object.keys(model.nodes as Record<string, unknown>) : [];

const real = check(htmlIds, modelIds, nodesRaw.problems, shape);
report('РЕАЛЬНАЯ СВЕРКА process.html ↔ DDD-модель', real);
console.log(`  ожидалось 46 и 45 → фактически ${real.htmlCount} и ${real.modelCount}`
  + ` → ${real.htmlCount === 46 && real.modelCount === 45 ? 'совпало' : 'НЕ совпало'}`);
console.log(`\nA6: ${real.status}${real.status === 'PASS' && real.onlyHtml.length === 1 && real.onlyModel.length === 0
  ? ' — расхождение ровно одно: ' + real.onlyHtml[0] : ''}`);
console.log(`САМОТЕСТЫ: ${fixtureFail === 0 ? 'PASS' : 'FAIL'}`);
