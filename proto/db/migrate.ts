import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { drizzle } from 'drizzle-orm/node-postgres';
import { resolve } from 'node:path';
import { Pool } from 'pg';

import { pool } from '../src/db.ts';
import { readInventory } from './migrate-lib.ts';
import { queryJournal, verifyJournalAgainstFiles, journalSnapshot } from './migrate-journal.ts';
import { verifySchema } from './verify-schema.ts';

// Применение миграций. Идемпотентно: журнал применённых миграций ведёт сам Drizzle
// (drizzle.__drizzle_migrations), поэтому повторный запуск ничего не применяет заново.
//
// Жёсткая версия (TASK 10.17-C §2.1):
//  • инвентарь файлов↔журнал↔порядок проверяется ДО накатки (расхождение → exit 1,
//    migrate() не вызывается — продолжать при неизвестной ошибке предварительной проверки нельзя);
//  • чтение журнала ДО накатки классифицирует: «таблицы нет — чистая БД» (накатывать можно,
//    таблицу создаст Drizzle) vs «недоступно/права/повреждение/неизвестная ошибка» (стоп, exit 1);
//  • после накатки: сверка журнала БД с файлами (количество/хэши/порядок/дубли/лишние),
//    фактическая схема, статус по каждому файлу (APPLIED-NEW / ALREADY-APPLIED / NOT-APPLIED),
//    счёт «применено N из M» по строкам журнала БД, exit 1 при любом расхождении;
//  • результат возвращается объектом — тесты проверяют код и состояние БД без process.exit;
//  • CLI-обёртка печатает и завершает процесс ПОСЛЕ закрытия пула (finally) — ошибки не
//    скрываются process.exit, соединения не текут;
//  • единственный механизм применения SQL — штатный Drizzle migrate().

export const MIGRATIONS_DIR = process.env.MIGRATIONS_DIR ?? resolve(import.meta.dir, 'migrations');

export interface MigrationRunResult {
  exitCode: number;
  appliedNew: string[]; // применены впервые в этом запуске (строки журнала появились при накатке)
  alreadyApplied: string[]; // уже были в журнале до запуска
  notApplied: string[];
  journalRows: number;
  journalRead: 'ok' | 'fresh-db' | 'unavailable';
  journalSnapshot: string; // исходный порядок записей (не сортирован — аудит порядка, §2.3)
  lineColumns: number;
  problems: string[];
}

/** Классификация ошибки чтения журнала (§2.1): чистая БД (таблицы нет — Drizzle создаст накаткой)
 *  vs авария (подключение/права/повреждение/неизвестная) — дальше не идти. Fail closed: неизвестное = unavailable. */
function classifyJournalError(code?: string, message?: string): 'fresh-db' | 'unavailable' {
  const msg = message ?? '';
  if (code === '42P01' || msg.includes('__drizzle_migrations') && msg.includes('does not exist')) return 'fresh-db';
  if (code === '3D000' || msg.includes('does not exist') && !msg.includes('__drizzle_migrations')) return 'unavailable';
  if (msg.includes('ECONNREFUSED') || msg.includes('ETIMEDOUT') || msg.includes('authentication failed') || msg.includes('no pg_hba.conf') || msg.includes('permission denied') || msg.includes('password authentication')) return 'unavailable';
  return 'unavailable';
}

export async function runMigrations(pool: Pool, dir: string): Promise<MigrationRunResult> {
  const result: MigrationRunResult = {
    exitCode: 0, appliedNew: [], alreadyApplied: [], notApplied: [], journalRows: 0,
    journalRead: 'ok', journalSnapshot: '[]', lineColumns: 0, problems: [],
  };

  // 1. Инвентарь ДО накатки: файл вне журнала штатный мигратор не применит — продолжать нельзя.
  const inv = readInventory(dir);
  result.journalSnapshot = journalSnapshot(inv);
  for (const p of inv.problems) {
    result.problems.push(`миграционный инвентарь: ${p}`);
    result.exitCode = 1;
  }
  if (result.exitCode !== 0) return result;

  // 2. Предварительное чтение журнала: чистая БД vs авария (не продолжать при неизвестной ошибке).
  const before = await queryJournal(pool);
  const beforeHashes = new Set(before.rows.map((r) => r.hash));
  if (before.error) {
    result.journalRead = classifyJournalError(before.code, before.error);
    const stop = result.journalRead === 'unavailable';
    if (stop) {
      result.problems.push(`журнал БД до накатки недоступен (подключение/права/схема повреждена): ${before.error}`);
      result.exitCode = 1;
      return result; // не продолжать при неизвестной ошибке предварительной проверки (§2.1)
    }
  } else {
    result.journalRead = 'ok';
  }

  // 3. Накатка — единственный механизм применения SQL (штатный Drizzle).
  const db = drizzle(pool);
  try {
    await migrate(db, { migrationsFolder: dir });
  } catch (e) {
    result.problems.push(`миграция не применена: ${(e as Error).message}`);
    result.exitCode = 1;
    return result;
  }

  // 4. Журнал ПОСЛЕ накатки.
  const after = await queryJournal(pool);
  if (after.error) {
    result.problems.push(`журнал БД после накатки недоступен: ${after.error}`);
    result.exitCode = 1;
    return result;
  }
  result.journalRows = after.rows.length;

  // 5. Сверка журнала БД с файлами + статус по каждому файлу.
  const { applied, alreadyApplied, problems } = verifyJournalAgainstFiles(inv, after.rows);
  result.appliedNew = applied.filter((t) => !beforeHashes.has(inv.fileHashes.get(t) ?? ''));
  result.alreadyApplied = alreadyApplied.filter((t) => beforeHashes.has(inv.fileHashes.get(t) ?? ''));
  result.notApplied = inv.fileTags.filter((t) => !applied.includes(t));
  for (const p of problems) result.problems.push(`журнал БД: ${p}`);

  // 6. Фактическая схема.
  const schemaProblems: string[] = [];
  const { lineColumns } = await verifySchema(pool, schemaProblems);
  result.lineColumns = lineColumns.length;
  for (const p of schemaProblems) result.problems.push(`схема: ${p}`);

  if (result.problems.length > 0) result.exitCode = 1;
  return result;
}

async function main(): Promise<number> {
  const info = await pool.query('select current_database() as db, current_user as u');
  console.log(`db:migrate · current_database=${info.rows[0]?.db ?? '?'} current_user=${info.rows[0]?.u ?? '?'} dir=${MIGRATIONS_DIR}`);
  const res = await runMigrations(pool, MIGRATIONS_DIR);
  for (const tag of [...res.appliedNew, ...res.alreadyApplied, ...res.notApplied]) {
    const where = res.appliedNew.includes(tag) ? 'APPLIED-NEW' : res.alreadyApplied.includes(tag) ? 'ALREADY-APPLIED' : 'NOT-APPLIED';
    console.log(`${tag}.sql: ${where}`);
  }
  console.log(`миграции применены: ${res.appliedNew.length + res.alreadyApplied.length} из ${res.appliedNew.length + res.alreadyApplied.length + res.notApplied.length} файлов (строк журнала: ${res.journalRows})`);
  console.log(`line: ${res.lineColumns} столбцов; author_id=${res.lineColumns >= 46}`);
  console.log(`журнал: drizzle.__drizzle_migrations строк=${res.journalRows}`);
  for (const p of res.problems) console.error(p);
  return res.exitCode;
}

if (import.meta.main) {
  (async () => {
    const code = await main(); // сама main() пул не закрывает — CLI-владелец делает это здесь, во всех сценариях
    try { await pool.end(); } catch { /* CLI завершается — потеря-пула не применима, закрытие best-effort */ }
    process.exit(code);
  })().catch(async (e) => { console.error('FATAL', e); try { await pool.end(); } catch {} process.exit(1); });
}
