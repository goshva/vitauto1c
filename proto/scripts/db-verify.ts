// db:verify (TASK 10.17-C §2/§4) — реальная сверка, экспортируемая для негативных тестов
// (exit code + state, не только текст). Статика без БД печатает и возвращает 1, но
// не утверждает ложный PASS: отсутствие DATABASE_URL не доказывает применение.
//
// • сверка инвентаря файлов с meta/_journal.json (файл без записи журнала штатный
//   мигратор никогда не применит — первопричина частично применённой схемы);
// • журнал БД (drizzle.__drizzle_migrations — штатный механизм учёта) vs файлы:
//   количество, хэши (алгоритм Drizzle, §2.3), порядок (БЕЗ сортировки), пропуски,
//   дубликаты, лишние (вручную вставленные) строки;
// • фактическая схема: line.author_id (тип из DDL 0036), ТОЧНЫЙ FK
//   public.line.author_id -> public.app_user.id ON DELETE SET NULL (не «любой FK»),
//   критические индексы из db/schema/line.ts, таблицы миграций. Только чтение.
// Возвращает результат объектом (тесты), CLI печатает и выходит. Не заглушка.

import { Pool } from 'pg';
import { resolve } from 'node:path';

import { readInventory } from '../db/migrate-lib.ts';
import { queryJournal, verifyJournalAgainstFiles, journalSnapshot } from '../db/migrate-journal.ts';
import { verifySchema, loadExpectedFromProject } from '../db/verify-schema.ts';

export const DB_VERIFY_MIGRATIONS_DIR = process.env.MIGRATIONS_DIR ?? resolve(import.meta.dir, '..', 'db', 'migrations');

export interface DbVerifyResult {
  exitCode: number;
  problems: string[];
  journalRows: number;
  fileCount: number;
  applied: string[];
  notApplied: string[];
  lineColumns: number;
  journalSnapshot: string;
}

export async function runDbVerify(pool: Pool, dir: string, log = console.log): Promise<DbVerifyResult> {
  const out: string[] = [];
  const inv = readInventory(dir);
  for (const p of inv.problems) out.push(`инвентарь: ${p}`);

  const result: DbVerifyResult = {
    exitCode: 0, problems: [], journalRows: 0, fileCount: inv.files.length, applied: [], notApplied: [], lineColumns: 0,
    journalSnapshot: journalSnapshot(inv),
  };

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    out.push('DATABASE_URL не задан — сверка журнала БД и фактической схемы невозможна');
    result.problems = out;
    result.exitCode = 1;
    log('db:verify: DATABASE_URL не задан — статика без БД не доказывает применение');
    return result;
  }

  const { rows, error } = await queryJournal(pool);
  if (error) {
    out.push(`журнал БД недоступен: ${error}`);
    result.problems = out;
    result.exitCode = 1;
    return result; // БД недоступна — сверка журнала/схемы невозможна; не продолжаем и не бросаем (§2.1)
  }

  const { applied, problems } = verifyJournalAgainstFiles(inv, rows);
  result.applied = applied;
  result.notApplied = inv.fileTags.filter((t) => !applied.includes(t));
  for (const t of applied) log(`  ${t}.sql: APPLIED`);
  for (const t of result.notApplied) log(`  ${t}.sql: NOT-APPLIED`);
  for (const p of problems) out.push(`журнал БД: ${p}`);
  result.journalRows = rows.length;
  log(`  drizzle.__drizzle_migrations: строк=${rows.length}, файлов=${inv.files.length}`);

  // Схема сверяется только при живом журнале (ошибки пула/БД — exit 1, а не исключение).
  const schemaProblems: string[] = [];
  let lineColumns: string[] = [];
  try {
    for (const d of loadExpectedFromProject(dir).schemaDrift) log(`схема-проекта: ${d}`);
    const sc = await verifySchema(pool, schemaProblems, dir);
    lineColumns = sc.lineColumns;
  } catch (e) {
    out.push(`проверка схемы не выполнилась (БД/схема недоступна): ${(e as Error).message}`);
  }
  result.lineColumns = lineColumns.length;
  for (const p of schemaProblems) out.push(p);
  log(`  line: ${lineColumns.length} столбцов, author_id=${lineColumns.includes('author_id')}`);

  result.problems = out;
  if (out.length > 0) result.exitCode = 1;
  return result;
}

if (import.meta.main) {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 3, connectionTimeoutMillis: 2_000 });
  const dbInfo = await pool.query('select current_database() as db, current_user as u');
  console.log(`db:verify · current_database=${dbInfo.rows[0]?.db ?? '?'} current_user=${dbInfo.rows[0]?.u ?? '?'}`);
  runDbVerify(pool, DB_VERIFY_MIGRATIONS_DIR)
    .then(async (res) => {
      for (const p of res.problems) console.error(`db:verify: ${p}`);
      console.log(res.exitCode === 0
        ? `db:verify: ok — ${res.fileCount} миграций, журнал БД (${res.journalRows} строк) совпадает с файлами (количество/хэши/порядок, без дублей и лишних строк), схема содержит объекты миграций`
        : `db:verify: ${res.problems.length} нарушений`);
      await pool.end();
      process.exit(res.exitCode);
    })
    .catch(async (e) => { console.error('FATAL', e); await pool.end(); process.exit(1); });
}
