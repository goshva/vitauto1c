import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Pool } from 'pg';

// Проверка ФАКТИЧЕСКОЙ схемы. Только чтение.
//
// §2.2: FK проверяется ТОЧНО: constraint_schema='public', table_name='line',
// column_name='author_id', ref_table='app_user', ref_column='id', delete_rule='SET NULL'.
// «Любой FK на колонке author_id» недостаточен.
// §2.2: ожидаемые значения берутся ИЗ существующей схемы проекта (не «параллельная схема
// ожиданий»): тип author_id — из DDL миграции 0036_line_author_id.sql (источник, который
// реально применял ограничение), критические индексы — из db/schema/line.ts (исходник
// Drizzle-таблицы `line` — тот же файл, что генерирует схему), ожидаемые FK — из FK-строк
// самих миграций (тот же источник, что применял ограничения). Расхождение источника
// с фактическим состоянием = нарушение, а не «расхождение двух списков».
//
// §2.6 ОГРАНИЧЕНИЯ ПАРСЕРА (не универсальный SQL-парсер; только поддерживаемый формат миграций):
//  • поддерживается форма одного оператора «ADD CONSTRAINT "имя" FOREIGN KEY (колонки) REFERENCES "таблица"(колонки)»
//    (+ необязательное «ON DELETE <правило>» и «ON UPDATE …») в ПРЕДЕЛАХ ПЕРВОГО «;» после ADD CONSTRAINT —
//    правило удаления читается из СРЕЗА ОПЕРАТОРА своего ограничения, а не из окна ±N символов (не захватывает
//    ON DELETE соседнего ограничения — регрессия закрыта тестами 40/49-51);
//  • из среза оператора вычищаются комментарии «-- …» (до конца строки) и «/* … */» (в т.ч. внутри среза),
//    поэтому ложное «on delete …» внутри комментария не наследуется ограничению (сценарий 49);
//  • поддерживаются правила NO ACTION | SET NULL | CASCADE | RESTRICT | SET DEFAULT (§2.6, сценарий 50);
//    отсутствие ON DELETE → NO ACTION (не каскад/не значение соседа);
//  • составной FK — единый кортеж: порядок колонок локального и ссылочного конца сохранён как в DDL,
//    не разбивается на «независимые связи» и не сортируется (сценарий 51);
//  • переносы строк внутри оператора не ломают срез (тесто 41);
//  • НЕ поддерживается: произвольный SQL вне «ADD CONSTRAINT … ;», динамический DDL (EXECUTE/format()),
//    FK на выражениях/функциональных индексах, несколько правил внутри одного комментария, SQL-диалекты не из
//    миграций контура. Для чего-то вне этого формата — информация_schema (фактическая БД), а не парсер каталога.

export interface SchemaExpectation {
  authorIdType: string | null; // из DDL 0036 («author_id uuid») — источник: миграция проекта
  expectedFks: { constraint: string; columns: string[]; refTable: string; refColumns: string[]; onDelete: string }[];
  criticalIndexes: string[]; // из db/schema/line.ts (index('…').on(…)) — проект, не хардкод
  schemaDrift: string[]; // расхождения схемы проекта (TS) и миграций — только отчёт
}

function findSchemaLineSrc(migrationsDir: string): string {
  // Если dir — копия каталога миграций (негативные тесты), schema-файл ищем рядом с модулем.
  const candidates = [resolve(migrationsDir, '..', 'schema', 'line.ts'), resolve(import.meta.dir, 'schema', 'line.ts')];
  for (const c of candidates) {
    try { return readFileSync(c, 'utf8'); } catch { /* следующий кандидат */ }
  }
  throw new Error('db/schema/line.ts не найден — сверка с фактической схемой невозможна');
}

export function loadExpectedFromProject(migrationsDir: string): SchemaExpectation {
  // 1. FK-ожидания и тип author_id — из DDL самих миграций (источник, реально применявший ограничения).
  const files = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
  let authorIdType: string | null = null;
  const expectedFks: SchemaExpectation['expectedFks'] = [];
  for (const f of files) {
    const sql = readFileSync(resolve(migrationsDir, f), 'utf8');
    const addCol = /ADD COLUMN IF NOT EXISTS "author_id"\s+(\w+)/i.exec(sql);
    if (addCol) authorIdType = addCol[1]!.toLowerCase();
    const fkRe = /ADD CONSTRAINT\s+"(\w+)"\s+FOREIGN KEY\s*\(([^)]*)\)\s*REFERENCES\s+"(\w+)"\s*\(([^)]*)\)/gi;
    let fkMatch: RegExpExecArray | null;
    // eslint-disable-next-line no-cond-assign
    while ((fkMatch = fkRe.exec(sql)) !== null) {
      const cols = fkMatch[2]!.split(',').map((c) => c.trim().replaceAll('"', ''));
      const refCols = fkMatch[4]!.split(',').map((c) => c.trim().replaceAll('"', ''));
      // Правило удаления извлекается ИЗ СРЕЗА ОПЕРАТОРА этого ограничения (от позиции ADD CONSTRAINT
      // до ";"), а не из окна ±400 символов: при нескольких FK в одном файле окно захватывало ON DELETE
      // соседнего оператора (TASK 10.17-E §4/§5; регрессия закрыта тестом 40). Перед поиском правила
      // из среза вычищаются комментарии ("-- ..." до конца строки и "/* ... */"), иначе ложное
      // «on delete cascade» внутри комментария наследуется ограничению (§2.6, сценарий 49).
      const stmtEnd = sql.indexOf(';', fkMatch.index!);
      const stmt = sql.slice(fkMatch.index!, stmtEnd < 0 ? sql.length : stmtEnd).replace(/(--[^\n]*|(?:\s|^)\/\*[\s\S]*?\*\/)/g, ' ');
      const onDeleteRe = /ON DELETE\s+(SET NULL|CASCADE|RESTRICT|NO ACTION|SET DEFAULT)/i.exec(stmt);
      expectedFks.push({
        constraint: fkMatch[1]!, columns: cols, refTable: fkMatch[3]!, refColumns: refCols,
        onDelete: onDeleteRe?.[1]?.toUpperCase() ?? 'NO ACTION',
      });
    }
  }

  // 2. Критические индексы — из ИСХОДНИКА Drizzle-таблицы line (проект, не параллельный список).
  const schemaSrc = findSchemaLineSrc(migrationsDir);
  const indexNames: string[] = [];
  const idxRe = /index\('(\w+)'\)\.on\(/g;
  let idxMatch: RegExpExecArray | null;
  // eslint-disable-next-line no-cond-assign
  while ((idxMatch = idxRe.exec(schemaSrc)) !== null) indexNames.push(idxMatch[1]!);
  const drift: string[] = [];
  if (!/author_id/.test(schemaSrc)) drift.push('db/schema/line.ts не объявляет author_id (столбец есть в миграции 0036 и в БД — расхождение схемы проекта и журнала миграций)');

  return { authorIdType, expectedFks, criticalIndexes: indexNames, schemaDrift: drift };
}

export async function verifySchema(pool: Pool, out: string[], migrationsDir?: string): Promise<{ lineColumns: string[] }> {
  const dir = migrationsDir ?? resolve(import.meta.dir, 'migrations');
  const expected = loadExpectedFromProject(dir);
  for (const d of expected.schemaDrift) console.log(`схема-проекта: ${d}`);

  const lineCols = await pool.query("select column_name, data_type from information_schema.columns where table_schema='public' and table_name='line' order by ordinal_position");
  const lineColumnNames = lineCols.rows.map((r) => r.column_name as string);
  const authorIdRow = lineCols.rows.find((r) => r.column_name === 'author_id');
  if (!authorIdRow) out.push('фактическая схема: line.author_id отсутствует — миграция 0036_line_author_id не применена фактически');
  else {
    const actualType = (authorIdRow.data_type as string).toLowerCase();
    if (expected.authorIdType && actualType !== expected.authorIdType) {
      out.push(`фактическая схема: line.author_id имеет тип «${actualType}», ожидалось «${expected.authorIdType}» (по DDL 0036_line_author_id.sql)`);
    }
  }

  // ТОЧНАЯ проверка FK (§2.2): не «любой FK на колонке», а полный кортеж (схема/таблица/колонка/ссылка/правило).
  const fk = await pool.query(`select tc.constraint_schema, tc.constraint_name, kcu.column_name, ccu.table_name as ref_table, ccu.column_name as ref_column, rc.delete_rule
    from information_schema.table_constraints tc
    join information_schema.key_column_usage kcu on tc.constraint_name = kcu.constraint_name and tc.table_schema = kcu.table_schema
    join information_schema.referential_constraints rc on rc.constraint_name = tc.constraint_name and rc.constraint_schema = tc.table_schema
    join information_schema.constraint_column_usage ccu on rc.unique_constraint_name = ccu.constraint_name and rc.unique_constraint_schema = ccu.constraint_schema
    where tc.table_schema='public' and tc.table_name='line' and tc.constraint_type='FOREIGN KEY'`);
  const authorFks = fk.rows.filter((r) => r.column_name === 'author_id');
  const okFk = authorFks.find((r) =>
    r.constraint_schema === 'public' && r.ref_table === 'app_user' && r.ref_column === 'id' && r.delete_rule === 'SET NULL');
  if (authorFks.length === 0) out.push('фактическая схема: FK line.author_id -> app_user.id (ON DELETE SET NULL) отсутствует');
  else if (!okFk) {
    out.push(`фактическая схема: FK на line.author_id указывает не туда: ${authorFks.map((r) => `${r.constraint_name}: ${r.constraint_schema}.line.author_id -> ${r.ref_table}(${r.ref_column}) ${r.delete_rule}`).join('; ')} (ожидалось public.line.author_id -> public.app_user.id ON DELETE SET NULL)`);
  }
  // лишние FK на author_id, не совпадающие с ожидаемыми из миграций
  for (const r of authorFks) {
    const matchExpected = expected.expectedFks.some((e) => e.constraint === r.constraint_name && e.refTable === r.ref_table && e.onDelete === r.delete_rule);
    if (!matchExpected) out.push(`фактическая схема: неожиданный FK на author_id: ${r.constraint_name} -> ${r.ref_table}(${r.ref_column}) ${r.delete_rule}`);
  }

  const requiredTables = ['line_view', 'shipment', 'stock_move', 'audit_log', 'line', 'app_user', 'nomenclature'];
  const tables = await pool.query("select table_name from information_schema.tables where table_schema='public'");
  const tableSet = new Set(tables.rows.map((r) => r.table_name as string));
  for (const t of requiredTables) {
    if (!tableSet.has(t)) out.push(`фактическая схема: таблица ${t} отсутствует`);
  }

  const indexes = await pool.query("select indexname from pg_indexes where schemaname='public' and indexname not like 'pg_%' order by indexname");
  const indexSet = new Set(indexes.rows.map((r) => r.indexname as string));
  for (const name of expected.criticalIndexes) {
    if (!indexSet.has(name)) out.push(`фактическая схема: критический индекс ${name} (из db/schema/line.ts) отсутствует`);
  }
  console.log(`  индексы/ограничения public (${indexes.rows.length}): ${indexes.rows.map((r) => r.indexname).join(', ')}`);

  return { lineColumns: lineColumnNames };
}
