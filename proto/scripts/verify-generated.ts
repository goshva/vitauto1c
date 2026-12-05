// verify:generated (TASK 10.17 §13) — воспроизводимость единственного Bun-генератора
// карты домена `scripts/lib-map.ts` (buildMap): двойной прогон даёт байтово-идентичный
// db/map.json (SHA по канонической формуле отчёта 78: sha256(utf8(stripBOM(CRLF→LF)))).
// Внутрипроцессный запуск (без uv_spawn — в sandbox дочерний процесс запрещён EPERM),
// поэтому «прогон генератора» = вызов buildMap() дважды, как делает CLI map.ts.
// Независимая реализация формулы (не копия внутренних хелперов канона).

import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildMap } from './lib-map.ts';

const ROOT = resolve(import.meta.dir, '..');
const mapFile = resolve(ROOT, 'db', 'map.json');

function canonSha(bytes: Buffer): string {
  let text = bytes.toString('utf8');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1); // strip BOM
  text = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n'); // CRLF→LF (детерминизм Windows)
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function shaOf(p: string): string {
  if (!statSync(p)) throw new Error(`нет файла: ${p}`);
  return canonSha(readFileSync(p));
}

const before = shaOf(mapFile);
// Прогон 1: генератор пишет db/map.json.
buildMap();
const after1 = shaOf(mapFile);
// Прогон 2: повторный запуск не меняет файл (идемпотентность).
buildMap();
const after2 = shaOf(mapFile);

const ok = before === after1 && after1 === after2;
if (ok) {
  console.log(`verify:generated: ok — db/map.json детерминирован (sha ${after1.slice(0, 12)}…, 2 прогона равны, CRLF/BOM-инвариантно)`);
  process.exit(0);
}
console.log(`verify:generated: НЕ детерминирован — before=${before.slice(0, 12)} after1=${after1.slice(0, 12)} after2=${after2.slice(0, 12)}`);
process.exit(1);