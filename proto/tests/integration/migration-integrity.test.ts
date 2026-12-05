import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Pool } from 'pg';
import { describe, expect, test, beforeAll, afterAll } from 'bun:test';

import { runMigrations, type MigrationRunResult } from '../../db/migrate.ts';
import { runDbVerify, type DbVerifyResult } from '../../scripts/db-verify.ts';
import { runReset } from '../../db/reset.ts';
import { sha256Migration } from '../../db/migrate-lib.ts';

// Негативные тесты целостности миграционного контура (TASK 10.17-C §3), 19 сценариев (18 обязательных + reset §2.4).
// Каждый: отдельная копия db/migrations в .tmp/neg-migrations/<n> (реальный каталог не трогается),
// своя чистая БД `vitauto_proto_round25c_mig_neg` (префикс vitauto_proto_round25c_* — только scratch-имя задачи;
// пользовательские БД не используются и не меняются), явные exit code через runMigrations/runDbVerify/runReset
// (результат объектом — без process.exit) + проверка СОСТОЯНИЯ БД, не только текста сообщений.

const MAINTENANCE_URL = 'postgres://postgres:postgres@127.0.0.1:5434/vitauto_proto';
const TEST_DB = 'vitauto_proto_round25c_mig_neg';
const TEST_URL = `postgres://postgres:postgres@127.0.0.1:5434/${TEST_DB}`;
const REAL_DIR = join(import.meta.dir, '..', '..', 'db', 'migrations');
const NEG_DIR = join(import.meta.dir, '..', '..', '.tmp', 'neg-migrations');

let testDbReady = false;

async function endPool(pool: Pool): Promise<void> {
  try { await pool.end(); } catch { /* teardown пула с недоступной БД не роняет прогон */ }
}

async function ensureTestDb(): Promise<void> {
  if (testDbReady) return;
  if (!TEST_DB.startsWith('vitauto_proto_round25c_')) throw new Error(`refuse: non-task DB name ${TEST_DB}`);
  // Per-test cleanTarget сбрасывает схемы в пустой «чистый лист»; от БД требуется только существование.
  // Создание делаем БЕСШОВНО: лучший drop (не обязателен — занятую scratch-БД снести нельзя) + create IF NOT EXISTS
  // с повтором (гон между нашими же пулами не должен ронять прогон; 55006/«already exists» — не сбой).
  const mp = new Pool({ connectionString: MAINTENANCE_URL, max: 1, connectionTimeoutMillis: 15_000 });
  try {
    await mp.query(`drop database if exists ${TEST_DB}`).catch(() => {});
    let attempts = 0;
    while (attempts < 3) {
      const ex = await mp.query<{ d: string }>('select datname as d from pg_database where datname = $1', [TEST_DB]);
      if (ex.rows.length > 0) break;
      try { await mp.query(`create database ${TEST_DB}`); break; } catch (e) {
        const msg = (e as Error).message ?? '';
        if (msg.includes('already exists')) break;
        attempts++;
        if (attempts >= 3) throw e;
        await new Promise((r) => setTimeout(r, 300));
      }
    }
    testDbReady = true;
    console.log(`negative tests: scratch DB ${TEST_DB} ready`);
  } finally {
    await mp.end();
  }
}

/** Чистая целевая БД: снос схем + пересоздание одиночными операторами (как db:reset, без сида). */
async function cleanTarget(pool: Pool): Promise<void> {
  await pool.query('drop schema if exists public cascade');
  await pool.query('create schema public');
  await pool.query('drop schema if exists drizzle cascade');
}

function copyDir(src: string, dst: string): void {
  mkdirSync(dst, { recursive: true });
  cpSync(src, dst, { recursive: true });
}

function copyCase(n: number): string {
  const dir = join(NEG_DIR, String(n));
  copyDir(REAL_DIR, dir);
  return dir;
}

function tamperJournal(dir: string, fn: (entries: unknown[]) => unknown[]): void {
  const p = join(dir, 'meta', '_journal.json');
  const j = JSON.parse(readFileSync(p, 'utf8')) as { entries: unknown[] };
  j.entries = fn(j.entries);
  writeFileSync(p, JSON.stringify(j, null, 2) + '\n');
}

function tamperFile(dir: string, file: string, extraSql: string): void {
  const p = join(dir, file);
  writeFileSync(p, readFileSync(p, 'utf8') + extraSql);
}

function hashOf(dir: string, file: string): string {
  return sha256Migration(readFileSync(join(dir, file), 'utf8'));
}

async function sql(pool: Pool, text: string, params: unknown[] = []): Promise<void> {
  await pool.query(text, params);
}

interface NegCase { dir: string; pool: Pool }
async function setupCase(n: number): Promise<NegCase> {
  await ensureTestDb();
  const dir = copyCase(n);
  const pool = new Pool({ connectionString: TEST_URL, max: 2, connectionTimeoutMillis: 2_000 });
  await cleanTarget(pool);
  process.env.DATABASE_URL = TEST_URL;
  return { dir, pool };
}

describe('миграционная целостность: негативные сценарии TASK 10.17-C §3', () => {
  beforeAll(ensureTestDb);
  afterAll(async () => { testDbReady = false; /* БД остаётся артефактом-доказательством до фиксации результатов (§4) */ });

  test('1. SQL-файл есть, записи журнала нет → exit 1, журнал БД не пишется (не продолжили при плохой пред-проверке)', async () => {
    const { dir, pool } = await setupCase(1);
    tamperJournal(dir, (es) => es.filter((e: any) => e.tag !== '0036_line_author_id'));
    const r: MigrationRunResult = await runMigrations(pool, dir);
    const after = await pool.query<{ c: string }>('select count(*)::text as c from drizzle.__drizzle_migrations').catch(() => ({ rows: [{ c: '0' }] }));
    expect(r.exitCode).toBe(1);
    expect(Number(after.rows[0]!.c)).toBe(0);
    await endPool(pool);
  });

  test('2. запись журнала есть, SQL-файла нет → exit 1', async () => {
    const { dir, pool } = await setupCase(2);
    tamperJournal(dir, (es) => [...es, { idx: 37, version: '7', when: 1795900000001, tag: '0037_missing_file', breakpoints: true }]);
    const r = await runMigrations(pool, dir);
    expect(r.exitCode).toBe(1);
    expect(r.problems.some((p) => p.includes('запись журнала есть, файла нет'))).toBe(true);
    await endPool(pool);
  });

  test('3. дублирован idx → exit 1', async () => {
    const { dir, pool } = await setupCase(3);
    tamperJournal(dir, (es) => {
      const last = { ...(es[es.length - 1] as any) };
      last.tag = '0035_dup_x'; last.idx = 35; // дубль idx 35 + запись без файла
      return [...es, last];
    });
    const r = await runMigrations(pool, dir);
    expect(r.exitCode).toBe(1);
    expect(r.problems.some((p) => p.includes('дублирован idx'))).toBe(true);
    await endPool(pool);
  });

  test('4. дублирован tag → exit 1', async () => {
    const { dir, pool } = await setupCase(4);
    tamperJournal(dir, (es) => {
      const dup = { ...(es.find((e: any) => e.tag === '0035_stock_links') as any) };
      dup.idx = 36; // тот же tag, idx 36
      return [...es, dup];
    });
    const r = await runMigrations(pool, dir);
    expect(r.exitCode).toBe(1);
    expect(r.problems.some((p) => p.includes('дублирован tag'))).toBe(true);
    await endPool(pool);
  });

  test('5. неправильный порядок idx (ловится позиционной последовательностью, без сортировки) → exit 1', async () => {
    const { dir, pool } = await setupCase(5);
    tamperJournal(dir, (es) => {
      const copy = [...es] as any[];
      const a = copy[35]!; const b = copy[36]!;
      copy[35] = b; copy[36] = a; // swap позиций: idx 36 на позиции 35 → idx===pos ломается
      return copy;
    });
    const r = await runMigrations(pool, dir);
    expect(r.exitCode).toBe(1);
    expect(r.problems.some((p) => p.includes('последовательность idx журнала'))).toBe(true);
    await endPool(pool);
  });

  test('6. неправильный порядок when (строгое возрастание) → exit 1', async () => {
    const { dir, pool } = await setupCase(6);
    tamperJournal(dir, (es) => {
      const copy = [...es] as any[];
      copy[36]!.when = (copy[35]!.when as number) - 1;
      return copy;
    });
    const r = await runMigrations(pool, dir);
    expect(r.exitCode).toBe(1);
    expect(r.problems.some((p) => p.includes('when журнала не возрастает'))).toBe(true);
    await endPool(pool);
  });

  test('7. SQL-файл изменён после применения → verify exit 1 и повторный migrate не даёт ложного PASS (журнал 37, exit 1)', async () => {
    const { dir, pool } = await setupCase(7);
    const ok = await runMigrations(pool, REAL_DIR);
    expect(ok.exitCode).toBe(0);
    tamperFile(dir, '0036_line_author_id.sql', '\n-- tamper after apply\n');
    const v: DbVerifyResult = await runDbVerify(pool, dir);
    const rerun = await runMigrations(pool, dir);
    const rows = await pool.query<{ c: string }>('select count(*)::text as c from drizzle.__drizzle_migrations').catch(() => ({ rows: [{ c: '0' }] }));
    expect(v.exitCode).toBe(1);
    expect(rerun.exitCode).toBe(1); // хэш файла больше не совпадает с журналом: не PASS
    expect(Number(rows.rows[0]!.c)).toBe(37); // строки журнала не размножились
    await endPool(pool);
  });

  test('8. в БД отсутствует строка журнала (0036) → verify exit 1, notApplied содержит 0036_line_author_id', async () => {
    const { dir, pool } = await setupCase(8);
    const ok = await runMigrations(pool, REAL_DIR);
    expect(ok.exitCode).toBe(0);
    await sql(pool, `delete from drizzle.__drizzle_migrations where hash = $1`, [hashOf(REAL_DIR, '0036_line_author_id.sql')]);
    const v = await runDbVerify(pool, dir);
    expect(v.exitCode).toBe(1);
    expect(v.notApplied.some((t) => t === '0036_line_author_id')).toBe(true);
    await endPool(pool);
  });

  test('9. в БД лишняя строка журнала (ручная вставка) → verify exit 1', async () => {
    const { dir, pool } = await setupCase(9);
    const ok = await runMigrations(pool, REAL_DIR);
    expect(ok.exitCode).toBe(0);
    await sql(pool, `insert into drizzle.__drizzle_migrations (hash, created_at) values ($1, 9999999999999)`, ['0'.repeat(64)]);
    const v = await runDbVerify(pool, dir);
    expect(v.exitCode).toBe(1);
    expect(v.problems.some((p) => p.includes('лишняя строка журнала БД'))).toBe(true);
    await endPool(pool);
  });

  test('10. в БД дублирован хэш → verify exit 1', async () => {
    const { dir, pool } = await setupCase(10);
    const ok = await runMigrations(pool, REAL_DIR);
    expect(ok.exitCode).toBe(0);
    const h35 = hashOf(REAL_DIR, '0035_stock_links.sql');
    await sql(pool, `insert into drizzle.__drizzle_migrations (hash, created_at) values ($1, 9999999999998)`, [h35]);
    const v = await runDbVerify(pool, dir);
    expect(v.exitCode).toBe(1);
    expect(v.problems.some((p) => p.includes('дубликат хэша'))).toBe(true);
    await endPool(pool);
  });

  test('11. FK на author_id указывает на неверную таблицу → verify exit 1', async () => {
    const { dir, pool } = await setupCase(11);
    const ok = await runMigrations(pool, REAL_DIR);
    expect(ok.exitCode).toBe(0);
    await sql(pool, `alter table line drop constraint if exists line_author_fk`);
    await sql(pool, `alter table line add constraint line_author_fk foreign key (author_id) references nomenclature(id)`);
    const v = await runDbVerify(pool, dir);
    expect(v.exitCode).toBe(1);
    expect(v.problems.some((p) => p.includes('указывает не туда'))).toBe(true);
    await endPool(pool);
  });

  test('12. FK на author_id указывает на неверную колонку → verify exit 1', async () => {
    const { dir, pool } = await setupCase(12);
    const ok = await runMigrations(pool, REAL_DIR);
    expect(ok.exitCode).toBe(0);
    await sql(pool, `drop table if exists _neg_fk_target cascade`);
    await sql(pool, `create table _neg_fk_target (id uuid primary key, other uuid unique)`);
    await sql(pool, `alter table line drop constraint if exists line_author_fk`);
    await sql(pool, `alter table line add constraint line_author_fk foreign key (author_id) references _neg_fk_target(other)`);
    const v = await runDbVerify(pool, dir);
    expect(v.exitCode).toBe(1);
    await endPool(pool);
  });

  test('13. FK на author_id с неверным правилом удаления (CASCADE) → verify exit 1', async () => {
    const { dir, pool } = await setupCase(13);
    const ok = await runMigrations(pool, REAL_DIR);
    expect(ok.exitCode).toBe(0);
    await sql(pool, `alter table line drop constraint if exists line_author_fk`);
    await sql(pool, `alter table line add constraint line_author_fk foreign key (author_id) references app_user(id) on delete cascade`);
    const v = await runDbVerify(pool, dir);
    expect(v.exitCode).toBe(1);
    await endPool(pool);
  });

  test('14. отсутствует обязательный столбец line.author_id → verify exit 1 и повторный migrate не маскирует (exit 1)', async () => {
    const { dir, pool } = await setupCase(14);
    const ok = await runMigrations(pool, dir);
    expect(ok.exitCode).toBe(0);
    await sql(pool, `alter table line drop column author_id`);
    const v = await runDbVerify(pool, dir);
    const rerun = await runMigrations(pool, dir);
    expect(v.exitCode).toBe(1);
    expect(rerun.exitCode).toBe(1); // повторный запуск не маскирует отсутствующий объект (свойство 6)
    await endPool(pool);
  });

  test('15. отсутствует обязательная таблица shipment → verify exit 1', async () => {
    const { dir, pool } = await setupCase(15);
    const ok = await runMigrations(pool, REAL_DIR);
    expect(ok.exitCode).toBe(0);
    await sql(pool, `drop table if exists shipment cascade`);
    const v = await runDbVerify(pool, dir);
    expect(v.exitCode).toBe(1);
    await endPool(pool);
  });

  test('16. БД недоступна во время проверки → exit 1 (unavailable), без исключения, пул закрыт', async () => {
    const badPool = new Pool({ connectionString: 'postgres://postgres:postgres@127.0.0.1:5434/vitauto_nonexistent_404', max: 1, connectionTimeoutMillis: 1_000 });
    badPool.on('error', () => { /* события пула не должны ронять прогон */ });
    try {
      const r = await runMigrations(badPool, REAL_DIR);
      expect(r.exitCode).toBe(1);
      expect(r.journalRead).toBe('unavailable');
      const v = await runDbVerify(badPool, REAL_DIR);
      expect(v.exitCode).toBe(1);
    } finally {
      await endPool(badPool);
    }
  });

  test('17. ошибка миграции не создаёт ложной записи об успехе (свежая БД: 0 строк; применённая БД: 37, без 38-й)', async () => {
    const { dir, pool } = await setupCase(17);
    writeFileSync(join(dir, '0037_fail_test.sql'), '\nselect 1 / 0;');
    tamperJournal(dir, (es) => [...es, { idx: 37, version: '7', when: 1795900000001, tag: '0037_fail_test', breakpoints: true }]);
    const r = await runMigrations(pool, dir);
    const cFresh = await pool.query<{ c: string }>('select count(*)::text as c from drizzle.__drizzle_migrations').catch(() => ({ rows: [{ c: '0' }] }));
    expect(r.exitCode).toBe(1);
    expect(Number(cFresh.rows[0]!.c)).toBe(0); // транзакция откатилась: ни одной строки, тем более ложной

    // БД с уже применёнными 0000–0036: падение 0037 не добавляет 38-ю строку и не портит 37
    const c2 = await setupCase(17);
    const ok2 = await runMigrations(c2.pool, REAL_DIR);
    expect(ok2.exitCode).toBe(0);
    const rFail = await runMigrations(c2.pool, dir);
    const cAfter = await c2.pool.query<{ c: string }>('select count(*)::text as c from drizzle.__drizzle_migrations');
    expect(rFail.exitCode).toBe(1);
    expect(Number(cAfter.rows[0]!.c)).toBe(37); // ложной записи об успехе 0037 нет
    await endPool(pool);
    await endPool(c2.pool);
  });

  test('18. повторный запуск идемпотентен: exit 0, строки журнала и схема не меняются', async () => {
    const { dir, pool } = await setupCase(18);
    const first = await runMigrations(pool, dir);
    const rows1 = await pool.query<{ c: string }>('select count(*)::text as c from drizzle.__drizzle_migrations');
    const cols1 = first.lineColumns;
    const second = await runMigrations(pool, dir);
    const rows2 = await pool.query<{ c: string }>('select count(*)::text as c from drizzle.__drizzle_migrations');
    const cols2 = second.lineColumns;
    expect(first.exitCode).toBe(0);
    expect(second.exitCode).toBe(0);
    expect(Number(rows1.rows[0]!.c)).toBe(37);
    expect(Number(rows2.rows[0]!.c)).toBe(37);
    expect(cols1).toBe(46);
    expect(cols2).toBe(46);
    expect(second.appliedNew).toEqual([]);
    expect(second.alreadyApplied).toHaveLength(37);
    await endPool(pool);
  });

  test('19. db:reset: сломанный журнал → exit 1 ДО сноса/накатки и сид не льётся (§2.4)', async () => {
    // guard: имя содержит токен «vitauto_proto» (сброс посторонней БД запрещён); scratch-имя задачи по префиксу.
    const { dir, pool } = await setupCase(19);
    tamperJournal(dir, (es) => es.filter((e: any) => e.tag !== '0036_line_author_id')); // файл есть, записи нет — §3.1
    const code = await runReset(TEST_URL, dir);
    expect(code).toBe(1); // не продолжили при сломанном журнале: снос/накатка/сид не выполнялись
    const c = await pool.query<{ c: string }>('select count(*)::text as c from app_user').catch(() => ({ rows: [{ c: '0' }] }));
    expect(Number(c.rows[0]!.c)).toBe(0); // сид не дошёл (справочники не залиты)
    await endPool(pool);
  });
});
