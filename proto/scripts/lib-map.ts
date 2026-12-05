// Карта 82 столбцов `arm.line` → назначение. Источник — §4.2 задания (`prototype-spec.md`).
// Выделено в библиотечную функцию (TASK 10.17 §13): генератор исполняется внутри
// Bun-процесса без порождения дочерних процессов (sandbox EPERM на uv_spawn), CLI
// (`scripts/map.ts`) и verify:generated (`scripts/verify-generated.ts`) вызывают одну
// чистую функцию — двойная генерация байтово-идентична (детерминизм — гейт этапа 1;
// формула SHA — отчёта 78). Публичная поверхность — одна функция (архитектурный гейт
// arch.ts: ≤5 экспортов).

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const SPEC = resolve(import.meta.dir, '..', '..', 'prototype-spec.md');
const OUT = resolve(import.meta.dir, '..', 'db', 'map.json');

const MARKERS = ['L', 'F', 'D', 'R', 'V', 'M', '✗'] as const;
type Marker = (typeof MARKERS)[number];

const EXPECTED_COUNTS = { L: 36, F: 6, D: 12, R: 7, V: 8, M: 2, '✗': 11 } as const;
const EXPECTED_TOTAL = 82;

/** Строит карту, пишет `db/map.json` (идемпотентно) и возвращает карту и разметку. */
export function buildMap(): { map: Record<string, Marker>; counts: Record<string, number> } {
  const spec = readFileSync(SPEC, 'utf8');

  const map: Record<string, Marker> = {};
  for (const m of spec.matchAll(/^\| (\d+) \| `([a-z0-9_]+)` \| (?:\*\*)?(L|F|D|R|V|M|✗)(?:\*\*)? \|/gm)) {
    const [, , name, mark] = m;
    const key = name!;
    if (map[key]) throw new Error(`столбец ${key} встречается дважды`);
    map[key] = mark as Marker;
  }

  const total = Object.keys(map).length;
  if (total !== EXPECTED_TOTAL) throw new Error(`в карте ${total} столбцов, ожидалось ${EXPECTED_TOTAL}`);

  const counts = Object.fromEntries(MARKERS.map((mk) => [mk, Object.values(map).filter((v) => v === mk).length] as [string, number]));
  for (const [mk, want] of Object.entries(EXPECTED_COUNTS)) {
    if (counts[mk] !== want) throw new Error(`метка ${mk}: ${counts[mk]}, ожидалось ${want}`);
  }

  const sorted = Object.fromEntries(Object.entries(map).sort(([a], [b]) => a.localeCompare(b)));
  const content = `${JSON.stringify(sorted, null, 2)}\n`;
  writeFileSync(OUT, content, 'utf8');
  return { map, counts };
}