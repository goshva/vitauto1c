import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

import { readInventory } from './migrate-lib.ts';
import { queryJournal } from './migrate-journal.ts';
import { verifySchema } from './verify-schema.ts';

// Полный сброс базы прототипа: снести схему → накатить миграции заново → залить справочники.
//
// Почему отдельное соединение, а не общий пул:
// при `drop schema public cascade` меняется OID схемы, а пул держит закешированное
// состояние каталога — следующий запрос падает с «relation … does not exist».
// Проверено: с общим пулом сид не находил таблицу unit.
//
// Почему сносится ещё и `drizzle`: там журнал применённых миграций. Если его не снести,
// после удаления таблиц мигратор считает всё применённым и молча ничего не создаёт —
// база остаётся пустой. Проверено.
//
// БЕЗОПАСНОСТЬ: скрипт отказывается работать, если DATABASE_URL не содержит
// «vitauto_proto». Ручной стенд (vitauto_app) сносить нельзя — он источник истины
// до приёмки прототипа (решение заказчика Q6).
//
// Жёсткая версия (TASK 10.17-C §2.4):
//  • инвентарь (файлы↔журнал↔порядок, §2.3) проверяется ДО накатки — ошибка чтения
//    журнала или расхождение → exit 1, миграции не запускаются;
//  • ошибка накатки → exit 1 БЕЗ сида (ниже идти нельзя — частичная проверка не
//    продолжает операцию);
//  • журнал БД после накатки недоступен → exit 1 БЕЗ сида;
//  • проверка схемы не прошла → exit 1 БЕЗ сида;
//  • сброс посторонней БД по-прежнему запрещён (guard «vitauto_proto»);
//  • оба пула закрываются через finally во всех сценариях завершения (нет утечки).

/** Полный сброс (тело операции; экспортируется для §2.4/§3-теста «no seed on failure»).
 *  url обязана содержать «vitauto_proto» (guard), dir — каталог миграций (MIGRATIONS_DIR || db/migrations). */
export async function runReset(dbUrl: string, migrationsDir: string): Promise<number> {
  const url = dbUrl ?? '';
  if (!url.includes('vitauto_proto')) {
    console.error(
      `ОТКАЗ: сброс разрешён только для базы прототипа (vitauto_proto), а указана:\n  ${url || '(пусто)'}\n` +
      'Ручной стенд vitauto_app не трогаем — см. prototype-spec.md §13.1 (Q6).',
    );
    return 1;
  }

  const dir = migrationsDir ?? resolve(import.meta.dir, 'migrations');

  // 0. Инвентарь ДО сноса и накатки: не начинать операцию при сломанном журнале.
  const inv = readInventory(dir);
  for (const p of inv.problems) console.error(`миграционный инвентарь: ${p}`);
  if (inv.problems.length > 0) return 1; // не продолжать при сломанном журнале (§2.4)
  console.log(`миграционный инвентарь: ${inv.files.length} файлов, журнал ${inv.journalEntries.length} записей, порядок idx/when — строго`);

  // 1. Снос: своё соединение, которое сразу закрывается — чтобы не осталось
  // соединений со ссылками на старый OID схемы.
  const dropper = new Pool({ connectionString: url, max: 1 });
  try {
    await dropper.query('drop schema if exists public cascade');
    await dropper.query('create schema public');
    await dropper.query('drop schema if exists drizzle cascade');
    console.log('схемы public и drizzle пересозданы');
  } finally {
    await dropper.end();
  }

  // 2. Накат: свежий пул видит новую схему. Ошибка накатки → без сида.
  const pool = new Pool({ connectionString: url, max: 4 });
  try {
    const db = drizzle(pool);
    try {
      await migrate(db, { migrationsFolder: dir });
    } catch (e) {
      console.error(`миграция не применена: ${(e as Error).message}`);
      return 1; // сид не льём (§2.4: не продолжать операцию после неуспешной накатки)
    }

    // Честно по журналу БД, а не по количеству файлов в каталоге (ранний
    // вариант «применено: N файлов» маскировал частично применённую схему).
    const { rows, error } = await queryJournal(pool);
    if (error) {
      console.error(`журнал БД после накатки недоступен (не продолжать к сиду): ${error}`);
      return 1;
    }
    console.log(`миграции применены: ${rows.length} строк журнала drizzle.__drizzle_migrations`);
    const schemaProblems: string[] = [];
    const { lineColumns } = await verifySchema(pool, schemaProblems, dir);
    for (const p of schemaProblems) console.error(`схема: ${p}`);
    console.log(`line: ${lineColumns.length} столбцов, author_id=${lineColumns.includes('author_id')}`);
    if (schemaProblems.length > 0) return 1; // схема не сошлась → сид не запускается (§2.4)

    // 3. Справочники — своим пулом. До них дошли только при полностью успешной проверке.
    const refsSql = readFileSync(resolve(import.meta.dir, 'seed', 'templates', 'refs.sql'), 'utf8');
    await pool.query(refsSql);
    console.log('справочники залиты');
    return 0;
  } finally {
    await pool.end(); // гарантия закрытия отдельного пула во ВСЕХ сценариях (§2.4: finally)
  }
}

if (import.meta.main) {
  runReset(Bun.env.DATABASE_URL ?? '', process.env.MIGRATIONS_DIR ?? resolve(import.meta.dir, 'migrations'))
    .then((code) => process.exit(code))
    .catch(async (e) => { console.error('FATAL', e); process.exit(1); });
}
