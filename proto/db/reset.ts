import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

import { readInventory } from './migrate-lib.ts';
import { queryJournal, verifyJournalAgainstFiles, journalSnapshot } from './migrate-journal.ts';
import { verifySchema } from './verify-schema.ts';

// Полный сброс базы прототипа: снести схему → накатить миграции заново → залить справочники.
// Жёсткая версия (TASK 10.17-C §2.4 + TASK 10.17-D §1-§2).
//
// Порядок fail-fast (ничего разрушительного до конца проверок):
//  0. наличие DATABASE_URL;
//  1. ТОЧНАЯ проверка целевой БД: подключиться и сверить current_database() с allowlist
//     (точное имя «vitauto_proto» ИЛИ scratch-префиксы задачи) + current_user == пользователь
//     URL (не подстрока URL и не «похожее имя, содержащее vitauto_proto»!);
//     vitauto_app / производственные / неизвестные / near-miss имена — отказ ДО DROP;
//  2. инвентарь файлов↔журнал↔порядок (расхождение → exit 1 БЕЗ сноса);
//  3. чтение журнала БД ДО сноса и классификация: чистая БД без журнала (42P01) — разрешено
//     (законный reset новой БД не блокируется отсутствием таблицы журнала!);
//     существующая БД с журналом — продолжаем; недоступная БД (3D000/ECONNREFUSED/таймаут/права)
//     или неизвестная ошибка чтения — отказ ДО сноса (fail-closed);
//  4. снос схем (отдельный пул, finally);
//  5. накатка штатным Drizzle migrate (единственный механизм SQL);
//  6. ПОЛНАЯ пост-сверка ДО сида: инвентарь + журнал БД + verifyJournalAgainstFiles
//     (количество/хэши/порядок/дубли/лишние + sha256-паритет с файлами) + verifySchema —
//     любое расхождение → exit 1 БЕЗ сида;
//  7. справочники (свой пул/тот же пул, ошибка → exit 1, пул в finally);
//  8. все пулы закрываются finally в каждой ветке (пред-проверка/снос/накатка/пост-сверка/сид).
//
// runReset экспортируется (тесты §3: недоступная/неизвестная/повреждённый журнал/чистая без журнала/
// расхождение после миграции → сид не льётся/ошибка сида → пулы закрыты). process.exit — только
// в CLI-обёртке; сам раннер возвращает код и не скрывает ошибки.

const ALLOWED_SCRATCH_PREFIXES = ['vitauto_proto_round', 'vitauto_mig25c_', 'vitauto_proto_round25c_mig_'];

export interface ResetOpts {
  dbUrl: string;
  migrationsDir: string;
  /** Каталог, из которого читается журнал для пост-сверки (по умолчанию == migrationsDir). */
  journalVerifyDir?: string;
  /** SQL сида (для тестов ошибки сида; по умолчанию db/seed/templates/refs.sql). */
  seedSql?: string;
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

/** Сброс с полным preflight + пост-сверкой журнала до сида. Возвращает код; пулы закрыты во всех путях. */
export async function runReset(opts: ResetOpts): Promise<number> {
  const { dbUrl, migrationsDir, journalVerifyDir = migrationsDir, seedSql } = opts;
  if (!dbUrl) {
    console.error('db:reset: DATABASE_URL не задан');
    return 1;
  }
  const expectedUser = parseUrlUser(dbUrl);
  const dir = migrationsDir;

  // 0-1. ТОЧНАЯ идентичность целевой БД: подключиться, спросить current_database()/current_user.
  const probe = new Pool({ connectionString: dbUrl, max: 1, connectionTimeoutMillis: 5_000 });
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
    try { await probe.end(); } catch { /* best-effort */ }
  }

  // 2. Инвентарь ДО сноса (расхождение → exit 1, dropper не вызывается).
  const inv = readInventory(dir);
  for (const p of inv.problems) console.error(`миграционный инвентарь: ${p}`);
  if (inv.problems.length > 0) return 1;

  // 3. Журнал БД ДО сноса и классификация состояний (§1.5-1.7), тем же probe-подобным пулом не нужен:
  //    для чтения журнала используется основной пул (4), который в любом случае будет открыт ниже.
  //    Сначала открываем основной пул и читаем журнал ДО drop (недоступный/повреждённый → отказ без сноса).
  const pool = new Pool({ connectionString: dbUrl, max: 4, connectionTimeoutMillis: 5_000 });
  try {
    const before = await queryJournal(pool);
    if (before.error) {
      const message = before.error;
      const code = before.code ?? '';
      const freshDb = code === '42P01' || (message.includes('__drizzle_migrations') && message.includes('does not exist'));
      const isUnavailable =
        (code === '3D000' && !freshDb) || message.includes('ECONNREFUSED') || message.includes('ETIMEDOUT') ||
        message.includes('authentication failed') || message.includes('no pg_hba.conf') || message.includes('permission denied');
      if (!freshDb && isUnavailable) {
        console.error(`db:reset: отказ до сноса — журнал БД нечитаем (не «чистая БД»): ${message}${code ? ` [${code}]` : ''}`);
        return 1; // fail-closed: недоступная/неизвестная/повреждённая — stop до разрушительных операций
      }
      if (!freshDb) {
        console.error(`db:reset: отказ до сноса — неизвестная ошибка чтения журнала: ${message}${code ? ` [${code}]` : ''}`);
        return 1; // fail-closed: неизвестное — тоже отказ (§1.7)
      }
      console.log(`db:reset: чистая БД без журнала (${targetName}) — reset разрешён, таблицу журнала создаст накатка`);
    } else {
      console.log(`db:reset: журнал БД до сноса: ${before.rows.length} строк`);
    }

    // 4. Снос: отдельный пул, который сразу закрывается (OID-схема у общего пула устаревает).
    const dropper = new Pool({ connectionString: dbUrl, max: 1, connectionTimeoutMillis: 5_000 });
    try {
      await dropper.query('drop schema if exists public cascade');
      await dropper.query('create schema public');
      await dropper.query('drop schema if exists drizzle cascade');
      console.log('db:reset: схемы public и drizzle пересозданы');
    } finally {
      try { await dropper.end(); } catch { /* best-effort */ }
    }

    // 5. Накатка — единственный механизм SQL (штатный Drizzle). Ошибка → exit 1 БЕЗ сида.
    const db = drizzle(pool);
    try {
      await migrate(db, { migrationsFolder: dir });
    } catch (e) {
      console.error(`db:reset: миграция не применена: ${(e as Error).message}`);
      return 1; // сид не льётся (§2 «не запускать seed при ошибке миграций»)
    }

    // 6. ПОЛНАЯ пост-сверка журнала ДО сида (§2): инвентарь + журнал + хэши/порядок/дубли/лишние + схема.
    // Инвентарь журнала уже сам по себе — расхождение (пропуск/дубль/лишняя запись/порядок) => сид не льётся.
    const journalInv = readInventory(journalVerifyDir);
    for (const p of journalInv.problems) console.error(`пост-сверка инвентаря (каталог журнала): ${p}`);
    if (journalInv.problems.length > 0) return 1; // расхождение каталога журнала после миграции → сид не льётся (§2)
    const after = await queryJournal(pool);
    if (after.error) {
      console.error(`db:reset: журнал после накатки недоступен — сид не льётся: ${after.error}`);
      return 1;
    }
    const { applied: _applied2, problems } = verifyJournalAgainstFiles(journalInv, after.rows);
    for (const p of problems) console.error(`журнал БД: ${p}`);
    console.log(`db:reset: пост-сверка журнала: ${after.rows.length} строк, хэши/порядок/дубли/лишние — ${problems.length === 0 ? 'ok' : 'РАСХОЖДЕНИЕ'}`);
    console.log(`db:reset: снимок журнала (исходный порядок, без сортировки): ${journalSnapshot(journalInv).slice(0, 120)}…`);
    if (problems.length > 0) return 1; // расхождение после миграции → сид не выполняется (§2)
    const schemaProblems: string[] = [];
    const { lineColumns } = await verifySchema(pool, schemaProblems, dir);
    for (const p of schemaProblems) console.error(`схема: ${p}`);
    console.log(`db:reset: line: ${lineColumns.length} столбцов, author_id=${lineColumns.includes('author_id')}`);
    if (schemaProblems.length > 0) return 1; // схема не сошлась → сид не льётся (§2)

    // 7. Справочники — только после полностью успешной проверки (§2).
    const sql = seedSql ?? readFileSync(resolve(import.meta.dir, 'seed', 'templates', 'refs.sql'), 'utf8');
    await pool.query(sql);
    console.log('db:reset: справочники залиты');
    return 0;
  } catch (e) {
    console.error(`db:reset: сбой до завершения проверок — сид не выполнялся: ${(e as Error).message}`);
    return 1;
  } finally {
    try { await pool.end(); } catch { /* best-effort: пул закрыт во ВСЕХ сценариях (§1 жизненный цикл) */ }
  }
}

if (import.meta.main) {
  (async () => {
    const code = await runReset({
      dbUrl: Bun.env.DATABASE_URL ?? '',
      migrationsDir: process.env.MIGRATIONS_DIR ?? resolve(import.meta.dir, 'migrations'),
    });
    process.exit(code);
  })().catch(async (e) => { console.error('FATAL', e); process.exit(1); });
}
