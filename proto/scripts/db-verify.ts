// db:verify (TASK 10.17 §4 «Проверка migration journal», §8) — реальная сверка:
//  • инвентарь файлов миграций vs meta/_journal.json (файл без записи журнала
//    штатный мигратор никогда не применит — это и была первопричина частично
//    применённой схемы в раунде 25);
//  • журнал в БД (drizzle.__drizzle_migrations, штатный механизм учёта) vs файлы:
//    количество, хэши, порядок, пропуски, дубликаты, лишние (вручную вставленные) строки;
//  • фактическая схема: line.author_id, FK ON DELETE SET NULL, таблицы миграций.
// Только чтение, без изменения данных. Не заглушка. Exit 1 при нарушениях.

import { Pool } from 'pg';
import { resolve } from 'node:path';

import { readInventory, queryJournal, verifyJournalAgainstFiles } from '../db/migrate-lib.ts';
import { verifySchema } from '../db/verify-schema.ts';

const DIR = resolve(import.meta.dir, '..', 'db', 'migrations');

async function main() {
  const out: string[] = [];
  const inv = readInventory(DIR);
  for (const p of inv.problems) out.push(`инвентарь: ${p}`);

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    out.push('DATABASE_URL не задан — сверка журнала БД и фактической схемы невозможна (статика не доказывает применение)');
    if (out.length === 0) {
      console.log(`db:verify: ok (статика: ${inv.files.length} миграций в порядке), но БД-проверка пропущена — DATABASE_URL не задан`);
      process.exit(0);
    }
  } else {
    const pool = new Pool({ connectionString: dbUrl, max: 3, connectionTimeoutMillis: 2_000 });
    try {
      const { rows, error } = await queryJournal(pool);
      if (error) {
        out.push(`журнал БД недоступен: ${error}`);
      } else {
        const { applied, problems } = verifyJournalAgainstFiles(inv, rows);
        for (const t of inv.fileTags) {
          const status = applied.includes(t) ? 'APPLIED' : 'NOT APPLIED';
          console.log(`  ${t}.sql: ${status}`);
          if (status !== 'APPLIED') out.push(`не применена: ${t}.sql`);
        }
        for (const p of problems) out.push(`журнал БД: ${p}`);
        console.log(`  drizzle.__drizzle_migrations: строк=${rows.length}, файлов=${inv.files.length}`);
      }

      const schemaProblems: string[] = [];
      const { lineColumns } = await verifySchema(pool, schemaProblems);
      for (const p of schemaProblems) out.push(p);
      console.log(`  line: ${lineColumns.length} столбцов, author_id=${lineColumns.includes('author_id')}`);
    } finally {
      await pool.end();
    }
  }

  if (out.length === 0) {
    console.log(`db:verify: ok — ${inv.files.length} миграций, журнал БД совпадает с файлами (количество/хэши/порядок, без дублей и лишних строк), схема содержит объекты миграций`);
    process.exit(0);
  }
  console.log(`db:verify: ${out.length} нарушений`);
  for (const v of out) console.log(`  - ${v}`);
  process.exit(1);
}

main().catch((e) => { console.error('FATAL', e); process.exit(1); });
