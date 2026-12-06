import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

import { assertSchemasEmpty, classifyJournalError } from './reset-preflight.ts';
import { readInventory } from './migrate-lib.ts';
import { queryJournal, verifyJournalAgainstFiles } from './migrate-journal.ts';
import { verifySchema } from './verify-schema.ts';

// Сброс базы прототипа: снести схему → накатить миграции → справочники. Fail-fast, ничего
// разрушительного до конца проверок:
// 0) DATABASE_URL; 1) ТОЧНАЯ идентичность цели — current_database() в allowlist (vitauto_proto |
//    scratch-префиксы задачи; НЕ подстрока URL; near-miss/vitauto_app → exit 1 ДО DROP) +
//    current_user == пользователь URL; 2) инвентарь файлов↔журнал (расхождение → exit 1 БЕЗ сноса);
// 3) журнал БД ДО сноса: ТОЛЬКО точный SQLSTATE 42P01 = журнал отсутствует; но «нет журнала» НЕ
//    доказательство чистой БД (§2.1): assertSchemasEmpty — объекты в public/drizzle найдены → exit 1
//    ДО DROP (данные сохранены); существующий журнал → ПОЛНАЯ СВЕРКА С ФАЙЛАМИ ДО DROP
//    (verifyJournalAgainstFiles: количество/хэши/порядок/дубли/лишние + инвентарь idx/when/уникальность/
//    tag↔файл/idx↔префикс/порядок без сортировки журнала) → любое расхождение exit 1 ДО сноса/схемы/
//    накатки/сида (fail-closed); недоступная (3D000/ECONNREFUSED/таймаут/права) или неизвестная ошибка
//    → exit 1 ДО сноса (fail-closed, текст «does not exist» НЕ классифицирует fresh); 4) снос схем
//    (отдельный пул, наконец); 5) накатка штатным Drizzle migrate (единственный SQL) — ошибка exit 1
//    БЕЗ сида; 6) ПОЛНАЯ пост-сверка журнала ДО сида (инвентарь+журнал+хэши/порядок/дубли/лишние+схема)
//    → exit 1 БЕЗ сида; 7) справочники только после полностью успешной проверки; 8) каждый созданный
//    пул (probe/main/dropper) закрывается ровно один раз (makePool из тестов считает create/end),
//    в finally, без process.exit в раннере (только CLI-обёртка после pool.end).

const ALLOWED_SCRATCH_PREFIXES = ['vitauto_proto_round', 'vitauto_mig25c_', 'vitauto_proto_round25c_mig_'];

export interface ResetOpts {
  dbUrl: string;
  migrationsDir: string;
  /** Каталог, из которого читается журнал для пред- и пост-сверки (по умолчанию == migrationsDir). */
  journalVerifyDir?: string;
  /** SQL сида (для тестов ошибки сида; по умолчанию db/seed/templates/refs.sql). */
  seedSql?: string;
  /** Внутренний хук тестов: фабрика пулов (label: probe|main|dropper). CLI не использует — контракт неизменён. */
  makePool?: (url: string, label: string) => Pool;
}

function parseUrlUser(dbUrl: string): string {
  try { return new URL(dbUrl).username; } catch { return ''; }
}

function isNameAllowed(name: string): boolean {
  if (name === 'vitauto_proto') return true;
  return ALLOWED_SCRATCH_PREFIXES.some((p) => name.startsWith(p));
}

function rejectUnknownDb(name: string, user: string, expectedUser: string, detail: string): string {
  const why = `db:reset: отказ — целевая БД «${name}» (current_user=${user}, url-user=${expectedUser}) не входит в точный allowlist (vitauto_proto + scratch-префиксы задачи); ${detail}`;
  return why;
}

/** Пул по умолчанию; тестовая фабрика (makePool) считает каждое создание/закрытие для §2.3. */
function newPool(opts: ResetOpts, url: string, label: string, max: number): Pool {
  return opts.makePool ? opts.makePool(url, label) : new Pool({ connectionString: url, max, connectionTimeoutMillis: 5_000 });
}

/** Сброс с полным preflight (включая сверку существующего журнала БД с файлами ДО DROP) + пост-сверкой до сида. */
export async function runReset(opts: ResetOpts): Promise<number> {
  const { dbUrl, migrationsDir, journalVerifyDir = migrationsDir, seedSql } = opts;
  if (!dbUrl) {
    console.error('db:reset: DATABASE_URL не задан');
    return 1;
  }
  const expectedUser = parseUrlUser(dbUrl);

  // 0-1. ТОЧНАЯ идентичность целевой БД (probe-пул закрыт в finally).
  const probe = newPool(opts, dbUrl, 'probe', 1);
  let targetName = '';
  let targetUser = '';
  try {
    const identity = await probe.query<{ db: string; u: string }>('select current_database() as db, current_user as u');
    targetName = identity.rows[0]?.db ?? '';
    targetUser = identity.rows[0]?.u ?? '';
  } catch (e) {
    console.error(`db:reset: отказ до сноса — целевая БД недоступна (precheck): ${(e as Error).message}`);
    try { await probe.end(); } catch { /* best-effort */ }
    return 1; // недоступная → никаких DROP (§1.6-1.7)
  }
  try {
    if (!isNameAllowed(targetName)) {
      console.error(rejectUnknownDb(targetName, targetUser, expectedUser, 'похожее имя/производственная БД не сбрасываются'));
      return 1;
    }
    if (expectedUser && targetUser !== expectedUser) {
      console.error(rejectUnknownDb(targetName, targetUser, expectedUser, 'current_user не совпадает с пользователем URL'));
      return 1;
    }
    console.log(`db:reset: цель подтверждена — current_database=${targetName} current_user=${targetUser}`);
  } finally {
    try { await probe.end(); } catch { /* best-effort: ровно один end */ }
  }

  // 2. Инвентарь ДО сноса (расхождение → exit 1, dropper не создаётся).
  const inv = readInventory(migrationsDir);
  for (const p of inv.problems) console.error(`миграционный инвентарь: ${p}`);
  if (inv.problems.length > 0) return 1;

  // 3. Журнал БД ДО сноса (основной пул; закрытие в finally в конце).
  const pool = newPool(opts, dbUrl, 'main', 4);
  try {
    const before = await queryJournal(pool);
    if (before.error) {
      const state = classifyJournalError(before.code, before.error);
      if (state === 'fresh-db') {
        // §2.1: отсутствие журнала — НЕ доказательство чистой БД. Схемы сноса обязаны быть пустыми.
        const emptiness = await assertSchemasEmpty(pool);
        if (!emptiness.empty) {
          console.error(`db:reset: отказ до сноса — ${emptiness.detail}`);
          return 1; // БД с объектами без журнала: данные сохраняются, DROP не выполняется
        }
        console.log(`db:reset: чистая БД без журнала (${targetName}; схем public/drizzle пусто) — reset разрешён, таблицу журнала создаст накатка`);
      } else {
        console.error(`db:reset: отказ до сноса — журнал БД нечитаем/ошибка неизвестного класса (fail-closed): ${before.error}${before.code ? ` [${before.code}]` : ''}`);
        return 1; // недоступная/неизвестная — stop до разрушительных операций
      }
    } else {
      console.log(`db:reset: журнал БД до сноса: ${before.rows.length} строк`);
      // 3б. P0 TASK 10.17-E §1: существующий журнал БД сверяется с файловым инвентарём ДО DROP.
      const journalInv = readInventory(journalVerifyDir);
      for (const p of journalInv.problems) console.error(`db:reset: журнал-файлы до сноса (инвентарь каталога): ${p}`);
      if (journalInv.problems.length > 0) return 1; // инвентарь расходит → до DROP (P0)
      const { applied: _appliedPre, problems: preDropProblems } = verifyJournalAgainstFiles(journalInv, before.rows);
      for (const p of preDropProblems) console.error(`db:reset: журнал БД до сноса: ${p}`);
      const preDropCount = journalInv.journalEntries.length;
      if (preDropProblems.length > 0) {
        console.error(`db:reset: отказ до сноса — журнал БД расходится с файлами (${preDropProblems.length} проблем; записей в каталоге: ${preDropCount})`);
        return 1; // NO DROP, no schema, no migrate, no seed (§1.E; пул закрывает finally)
      }
      console.log(`db:reset: журнал БД до сноса совпадает с файлами: ${before.rows.length} строк, хэши/порядок/дубли/лишние — ok (${preDropCount} записей в каталоге)`);
    }

    // 4. Снос: отдельный пул (закрыт в своём finally), создаётся ТОЛЬКО после полного preflight.
    const dropper = newPool(opts, dbUrl, 'dropper', 1);
    try {
      await dropper.query('drop schema if exists public cascade');
      await dropper.query('create schema public');
      await dropper.query('drop schema if exists drizzle cascade');
      console.log('db:reset: схемы public и drizzle пересозданы');
    } finally {
      try { await dropper.end(); } catch { /* best-effort: ровно один end */ }
    }

    // 5. Накатка — единственный механизм SQL (штатный Drizzle). Ошибка → exit 1 БЕЗ сида.
    const db = drizzle(pool);
    try {
      await migrate(db, { migrationsFolder: migrationsDir });
    } catch (e) {
      console.error(`db:reset: миграция не применена: ${(e as Error).message}`);
      return 1; // сид не льётся (§2 «не запускать seed при ошибке миграций»)
    }

    // 6. ПОЛНАЯ пост-сверка журнала ДО сида (§2 TASK 10.17-D): инвентарь + журнал + хэши/порядок/дубли/лишние + схема.
    const journalInv = readInventory(journalVerifyDir);
    for (const p of journalInv.problems) console.error(`db:reset: пост-сверка инвентаря (каталог журнала): ${p}`);
    if (journalInv.problems.length > 0) return 1; // расхождение каталога журнала после миграции → сид не льётся (§2)
    const after = await queryJournal(pool);
    if (after.error) {
      console.error(`db:reset: журнал после накатки недоступен — сид не льётся: ${after.error}`);
      return 1;
    }
    const { applied: _applied2, problems } = verifyJournalAgainstFiles(journalInv, after.rows);
    for (const p of problems) console.error(`журнал БД: ${p}`);
    console.log(`db:reset: пост-сверка журнала: ${after.rows.length} строк, хэши/порядок/дубли/лишние — ${problems.length === 0 ? 'ok' : 'РАСХОЖДЕНИЕ'}`);
    if (problems.length > 0) return 1; // расхождение после миграции → сид не льётся (§2)
    const schemaProblems: string[] = [];
    const { lineColumns } = await verifySchema(pool, schemaProblems, journalVerifyDir);
    for (const p of schemaProblems) console.error(`схема: ${p}`);
    console.log(`db:reset: line: ${lineColumns.length} столбцов, author_id=${lineColumns.includes('author_id')}`);
    if (schemaProblems.length > 0) return 1; // схема не сошлась → сид не льётся (§2)

    // 7. Справочники — только после полностью успешной проверки (§2).
    const seed = seedSql ?? readFileSync(resolve(import.meta.dir, 'seed', 'templates', 'refs.sql'), 'utf8');
    await pool.query(seed);
    console.log('db:reset: справочники залиты');
    return 0;
  } catch (e) {
    console.error(`db:reset: сбой до завершения проверок — сид не выполнялся: ${(e as Error).message}`);
    return 1;
  } finally {
    try { await pool.end(); } catch { /* best-effort: пул main закрыт во ВСЕХ сценариях, ровно один раз (§2.3) */ }
  }
}

if (import.meta.main) {
  (async () => {
    // CLI-владелец входа: runReset сам закрывает все пулы во всех путях (finally); здесь только выход.
    const code = await runReset({
      dbUrl: Bun.env.DATABASE_URL ?? '',
      migrationsDir: process.env.MIGRATIONS_DIR ?? resolve(import.meta.dir, 'migrations'),
    });
    process.exit(code);
  })().catch(async (e) => { console.error('FATAL', e); process.exit(1); });
}
