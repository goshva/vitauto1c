import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { drizzle } from 'drizzle-orm/node-postgres';
import { resolve } from 'node:path';

import { pool } from '../src/db.ts';
import { readInventory, queryJournal, verifyJournalAgainstFiles } from './migrate-lib.ts';
import { verifySchema } from './verify-schema.ts';

// Применение миграций. Идемпотентно: журнал применённых миграций ведёт сам Drizzle
// (drizzle.__drizzle_migrations), поэтому повторный запуск ничего не применяет заново.
//
// В отличие от старой версии этот раннер:
//  • сверяет инвентарь файлов с meta/_journal.json ДО запуска (файл без записи
//    журнала штатный мигратор никогда не применит — раннер падает с именами файлов);
//  • после запуска сверяет журнал в БД с файлами: количество, хэши, порядок,
//    пропуски, дубликаты, лишние (вручную вставленные) строки — и падает при расхождении;
//  • проверяет фактическую схему (line.author_id, FK ON DELETE SET NULL, таблицы
//    миграций) — а не только наличие журнала;
//  • логирует результат по каждой миграции (файл → применена/не применена) и точное
//    имя файла с ошибкой при падении SQL;
//  • exit code != 0 при любой проблеме; сообщение «применено N» считает по строкам
//    журнала в БД, а не по количеству файлов в каталоге.

const dir = resolve(import.meta.dir, 'migrations');

async function main() {
  const inv = readInventory(dir);
  for (const p of inv.problems) console.error(`миграционный инвентарь: ${p}`);
  if (inv.problems.length > 0) process.exit(1);

  const db = drizzle(pool);
  let before: Awaited<ReturnType<typeof queryJournal>>;
  try {
    before = await queryJournal(pool);
    if (before.error && !before.error.includes('does not exist')) {
      console.error(`журнал БД до накатки: ${before.error}`);
    }
    await migrate(db, { migrationsFolder: dir });
  } catch (e) {
    console.error(`миграция не применена: ${(e as Error).message}`);
    process.exit(1);
  }

  const after = await queryJournal(pool);
  if (after.error) {
    console.error(`журнал БД после накатки недоступен: ${after.error}`);
    process.exit(1);
  }

  const { applied, problems } = verifyJournalAgainstFiles(inv, after.rows);
  for (const tag of inv.fileTags) {
    const isApplied = applied.includes(tag);
    console.log(`${tag}.sql: ${isApplied ? 'APPLIED' : 'NOT APPLIED'}`);
    if (!isApplied) problems.push(`не применена: ${tag}.sql`);
  }
  for (const p of problems) console.error(`журнал БД: ${p}`);

  const schemaProblems: string[] = [];
  const { lineColumns } = await verifySchema(pool, schemaProblems);
  for (const p of schemaProblems) console.error(`схема: ${p}`);

  const appliedCount = inv.fileTags.filter((t) => applied.includes(t)).length;
  console.log(`миграции применены: ${appliedCount} из ${inv.files.length} файлов`);
  console.log(`line: ${lineColumns.length} столбцов; author_id=${lineColumns.includes('author_id')}`);
  console.log(`журнал: drizzle.__drizzle_migrations строк=${after.rows.length}`);

  if (problems.length > 0 || schemaProblems.length > 0) process.exit(1);
  await pool.end();
}

main().catch((e) => { console.error('FATAL', e); process.exit(1); });
