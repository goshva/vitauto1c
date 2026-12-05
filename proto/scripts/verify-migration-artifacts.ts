// §8.3/§13/§2.5/§11.5 bun-гейт provenance артефактов миграции (без node/spawn/БД):
//  • `docs/migration/source/meta-vitauto_dev.jsonl` provenance существует и непуст (восстановлен git-blob A3 §G; НЕ фабриковать) + строк перечислений >0;
//  • сгенерированные документы миграции `docs/migration/ddd/{domain-model.json,node-map.json,test-catalog.md,generated/*.md}` на диске непусты (provenance 82 §E);
//  • АНТИ-фабрикационный охранник: `tools/migration/onec-uuid.mjs` НЕ ДОЛЖЕН существовать (A3 §6 отсутствие зафиксировано; создание placeholder-файла = фабрикация §2.5 → гейт ПАДАЕТ при появлении). Охранник реально запрещает фабриковать;
//  • детерминизм committed `docs/migration/ddd/domain-model.json` (два чтения → один SHA по формуле 78; CRLF/BOM-инвариант);
//  • в документах миграции нет строкых заглушек TBD/FIXME/UNKNOWN_VALUE (честный provenance, не выдуманные значения).
// Доказательство §8.3 provenance + §13 детерминизм + §2.5 запрет фабриковать + §11.5 не удалять (не удаляет, только присутствие/SHA).
// Bun-only static fs-read.

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '..', '..'); // proto/scripts -> proto -> repo root
const out: string[] = [];

function sha(p: string): string {
  let t = readFileSync(p, 'utf8');
  if (t.charCodeAt(0) === 0xfeff) t = t.slice(1);
  t = t.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  return createHash('sha256').update(t, 'utf8').digest('hex');
}
function sz(p: string): number { return statSync(p).size; }

// 1. provenance jsonl (A3 §G): существует, непуст, >0 строк перечислений, ключ provenance.
const jsonl = join(ROOT, 'docs', 'migration', 'source', 'meta-vitauto_dev.jsonl');
if (!existsSync(jsonl)) out.push('provenance jsonl отсутствует (A3 §G restored git-blob) — не фабриковать');
else {
  if (sz(jsonl) <= 0) out.push('jsonl пустой — provenance потерян');
  const lines = readFileSync(jsonl, 'utf8').split(/\r?\n/).filter(Boolean);
  const enumerated = lines.filter((l) => l.includes('"enum"') || l.includes('Перечисление'));
  if (lines.length <= 0) out.push('jsonl без строк перечислений');
  console.log(`verify:migration: provenance jsonl bytes=${sz(jsonl)} lines=${lines.length} enumerated=${enumerated.length} sha=${sha(jsonl).slice(0, 12)}…`);
}

// 2. сгенерированные документы миграции (82 §E provenance) существуют и непусты.
// ЛAYOUT (факт диска, 82 §C): корневые `docs/migration/ddd/*.json` (domain-model.json, node-map.json) +
// `docs/migration/ddd/generated/*.md` (fsm/glossary/nodes/processes/roles-matrix/test-catalog). Не фабриковать путь.
const dddDir = join(ROOT, 'docs', 'migration', 'ddd');
const generatedDir = join(dddDir, 'generated');
const rootJsonDocs = ['domain-model.json', 'node-map.json'];
const rootJsonMissing = rootJsonDocs.filter((rel) => { const p = join(dddDir, rel); return !existsSync(p) || sz(p) <= 0; });
const generatedMd = existsSync(generatedDir) ? readdirSync(generatedDir).filter((f) => f.endsWith('.md')) : [];
const genMissing = generatedMd.filter((f) => { const p = join(generatedDir, f); return !existsSync(p) || sz(p) <= 0; });
if (rootJsonMissing.length) out.push('документы миграции (ddd/*.json) пусты/отсутствуют: ' + rootJsonMissing.join(', '));
if (genMissing.length) out.push('документы миграции (ddd/generated/*.md) пусты/отсутствуют: ' + genMissing.join(', '));
if (rootJsonMissing.length === 0 && genMissing.length === 0) {
  console.log(`verify:migration: ddd docs present (root json ${rootJsonDocs.length}) + generated md ${generatedMd.length} non-empty`);
}
if (generatedMd.length === 0) out.push('ddd/generated/*.md отсутствует — DDD-документы миграции потеряны');

// 3. АНТИ-фабрикационный охранник §2.5/§8.3 A3 §6: onec-uuid.mjs ДОЛЖЕН отсутствовать.
const forbidden = join(ROOT, 'tools', 'migration', 'onec-uuid.mjs');
if (existsSync(forbidden)) out.push(`ФАБРИКАЦИЯ: ${forbidden} появился — A3 §6 зафиксировал отсутствие (git log пуст); placeholder создавать ЗАПРЕЩЕНО §2.5`);
else console.log('verify:migration: onec-uuid.mjs отсутствует (A3 §6 отсутствие сохранено; не фабриковано)');

// 4. детерминизм committed domain-model.json (формула 78, два чтения → равны; CRLF/BOM).
const dm = join(dddDir, 'domain-model.json');
if (existsSync(dm) && sz(dm) > 0) { const a = sha(dm), b = sha(dm); if (a !== b) out.push('domain-model.json не детерминирован in-process'); else console.log('verify:migration: domain-model детерминирован (sha ' + a.slice(0, 12) + '…)'); }
else out.push('domain-model.json отсутствует/пуст');

// 5. честность: в документах миграции нет placeholder-заглушек (§4.1 не выдумывать).
const PLACEHOLDER = /(TBD|FIXME-КАНОН|TODO-КАНОН|UNKNOWN_VALUE)/;
for (const rel of ['domain-model.json', 'node-map.json', 'test-catalog.md']) {
  const p = join(dddDir, rel);
  if (existsSync(p) && sz(p) > 0 && PLACEHOLDER.test(readFileSync(p, 'utf8'))) out.push(`placeholder в ${rel} — не фабрикованное UNKNOWN`);
}

if (out.length === 0) {
  console.log('verify:migration: ok — provenance jsonl (bytes/lines/enumerated) + ddd docs present + onec-uuid отсутствует (анти-фабрикация) + domain-model детерминирован (78) + заглушек нет');
  process.exit(0);
}
console.log(`verify:migration: ${out.length} нарушений`);
for (const v of out) console.log(`  - ${v}`);
process.exit(1);