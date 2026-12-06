import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Pool } from 'pg';
import { describe, expect, test, afterAll } from 'bun:test';

import { runMigrations } from '../../db/migrate.ts';
import { runReset } from '../../db/reset.ts';
import { runDbVerify } from '../../scripts/db-verify.ts';
import { sha256Migration } from '../../db/migrate-lib.ts';

// TASK 10.17-E §2/§7: preflight существующего журнала БД ДО DROP (P0) + fail-safe reset.
// Самодостаточный модуль: scratch-изоляция по маркеру запуска (полная копия правил из migration-integrity:
// UNIQUE имя на запуск из MAINTENANCE_DATABASE_URL/DATABASE_URL без литералов; только созданные текущим
// запуском + префикс задачи удаляются; защищённые имена запрещены). Каждый сценарий = exit code +
// фактическое состояние БД (public.line, число строк журнала, nomenclature), пулы закрыты; доказательство
// «destructive query не выполнялся» — состояние, не текст.

const MAINTENANCE_URL = process.env.MAINTENANCE_DATABASE_URL ?? process.env.DATABASE_URL ?? '';
const SKIP_NO_DB = !MAINTENANCE_URL;
const RUN_ID = `${process.pid.toString(36)}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
const SCRATCH_PREFIX = 'vitauto_proto_round25c_mig_neg_';
const REFUSED_PREFIX = 'vitauto_m25c_refused_'; // вне db:reset allowlist — «неизвестная БД» (21)
const REAL_DIR = join(import.meta.dir, '..', '..', 'db', 'migrations');
const NEG_DIR = join(import.meta.dir, '..', '..', '.tmp', 'neg-reset');

let scratchSeq = 0;
const createdByThisRun: string[] = [];
const manualCleanup: string[] = [];

async function endPool(pool: Pool): Promise<void> {
  try { await pool.end(); } catch { /* teardown не роняет прогон */ }
}

async function registeredDrop(name: string): Promise<void> {
  if (!createdByThisRun.includes(name)) return;
  if (!name.startsWith(SCRATCH_PREFIX) && !name.startsWith(REFUSED_PREFIX)) return;
  const mp = new Pool({ connectionString: MAINTENANCE_URL, max: 1, connectionTimeoutMillis: 5_000 });
  try { await mp.query(`drop database if exists ${name}`); } catch { /* артефакт §3.7 */ }
  finally { try { await mp.end(); } catch { /* best-effort */ } }
}

function scratchName(): string { scratchSeq++; return `${SCRATCH_PREFIX}${RUN_ID}_${scratchSeq}`; }

function isProtectedDb(name: string): boolean {
  const lower = name.toLowerCase();
  return lower === 'vitauto_proto' || lower === 'vitauto_app' || lower === 'postgres' || lower.startsWith('vitauto_app_') || lower.startsWith('template');
}

async function claimScratchDb(desired?: string): Promise<string> {
  if (SKIP_NO_DB) throw new Error('SKIP: нет конфигурации (MAINTENANCE_DATABASE_URL/DATABASE_URL)');
  if (desired && isProtectedDb(desired)) throw new Error(`refuse: protected DB ${desired}`);
  if (desired && !desired.startsWith(SCRATCH_PREFIX) && !desired.startsWith(REFUSED_PREFIX)) throw new Error(`refuse: scratch name outside task prefixes: ${desired}`);
  const mp = new Pool({ connectionString: MAINTENANCE_URL, max: 1, connectionTimeoutMillis: 5_000 });
  try {
    if (desired) {
      const ex = await mp.query<{ d: string }>('select datname as d from pg_database where datname = $1', [desired]);
      if (ex.rows.length > 0 && !createdByThisRun.includes(desired)) throw new Error(`refuse: DB ${desired} exists without this run marker`);
      if (ex.rows.length === 0) { await mp.query(`create database ${desired}`); createdByThisRun.push(desired); }
      return desired;
    }
    let attempts = 0;
    let name = scratchName();
    while (attempts < 8) {
      const ex = await mp.query<{ d: string }>('select datname as d from pg_database where datname = $1', [name]);
      if (ex.rows.length === 0) {
        try { await mp.query(`create database ${name}`); createdByThisRun.push(name); return name; }
        catch (e) {
          const msg = (e as Error).message ?? '';
          if (msg.includes('already exists')) { name = scratchName(); attempts++; continue; }
          attempts++;
          if (attempts >= 8) throw e;
        }
      } else { name = scratchName(); attempts++; }
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error('claimScratchDb: no free scratch DB in 8 attempts');
  } finally { try { await mp.end(); } catch { /* best-effort */ } }
}

async function dbExists(name: string): Promise<boolean> {
  const mp = new Pool({ connectionString: MAINTENANCE_URL, max: 1, connectionTimeoutMillis: 5_000 });
  try {
    const ex = await mp.query<{ d: string }>('select datname as d from pg_database where datname = $1', [name]);
    return ex.rows.length > 0;
  } finally { try { await mp.end(); } catch { /* best-effort */ } }
}

async function cleanTarget(pool: Pool): Promise<void> {
  await pool.query('drop schema if exists public cascade');
  await pool.query('create schema public');
  await pool.query('drop schema if exists drizzle cascade');
}

function copyCase(n: number): string {
  const dir = join(NEG_DIR, String(n));
  mkdirSync(dir, { recursive: true });
  cpSync(REAL_DIR, dir, { recursive: true });
  return dir;
}

function tamperJournalDir(dir: string, fn: (entries: unknown[]) => unknown[]): void {
  const p = join(dir, 'meta', '_journal.json');
  const j = JSON.parse(readFileSync(p, 'utf8')) as { entries: unknown[] };
  j.entries = fn(j.entries);
  writeFileSync(p, JSON.stringify(j, null, 2) + '\n');
}

function hashOfReal(file: string): string {
  return sha256Migration(readFileSync(join(REAL_DIR, file), 'utf8'));
}

async function setupCase(n: number, desiredDb?: string): Promise<{ dir: string; pool: Pool; dbName: string }> {
  if (SKIP_NO_DB) throw new Error('SKIP: нет конфигурации');
  const dir = copyCase(n);
  const dbName = desiredDb ?? await claimScratchDb();
  const url = `${MAINTENANCE_URL.replace(/\/[^/]*$/, '')}/${dbName}`;
  const pool = new Pool({ connectionString: url, max: 2, connectionTimeoutMillis: 5_000 });
  await cleanTarget(pool);
  process.env.DATABASE_URL = url;
  return { dir, pool, dbName };
}

async function migratedPool(n: number, desired?: string): Promise<{ dir: string; pool: Pool; dbName: string }> {
  const c = await setupCase(n, desired);
  const ok = await runMigrations(c.pool, REAL_DIR);
  expect(ok.exitCode).toBe(0);
  return c;
}

async function lineStillPresent(pool: Pool): Promise<boolean> {
  const r = await pool.query<{ r: string }>("select to_regclass('public.line') as r").catch(() => ({ rows: [{ r: null }] }));
  return String(r.rows[0]?.r ?? '') === 'line';
}

async function journalRowCountNow(pool: Pool): Promise<number> {
  const c = await pool.query<{ c: string }>('select count(*)::text as c from drizzle.__drizzle_migrations').catch(() => ({ rows: [{ c: '0' }] }));
  return Number(c.rows[0]?.c ?? 0);
}

async function journalAbsentPre(pool: Pool): Promise<boolean> {
  const r = await pool.query<{ r: string | null }>("select to_regclass('drizzle.__drizzle_migrations') as r").catch(() => ({ rows: [{ r: null }] }));
  return String(r.rows[0]?.r ?? '') === '';
}

async function tamperJournalHash(pool: Pool, id: number, fakeHash: string): Promise<void> {
  await pool.query('update drizzle.__drizzle_migrations set hash = $1 where id = $2', [fakeHash, id]);
}
async function insertJournalRow(pool: Pool, hash: string): Promise<void> {
  await pool.query('insert into drizzle.__drizzle_migrations (hash, created_at) values ($1, 9999999999999)', [hash]);
}
async function deleteJournalRowByHash(pool: Pool, hash: string): Promise<void> {
  await pool.query('delete from drizzle.__drizzle_migrations where hash = $1', [hash]);
}
async function swapJournalOrder(pool: Pool, idA: number, idB: number): Promise<void> {
  const rows = await pool.query<{ id: number; t: string }>('select id, created_at as t from drizzle.__drizzle_migrations where id in ($1,$2) order by id', [idA, idB]);
  const a = rows.rows.find((r) => r.id === idA)!;
  const b = rows.rows.find((r) => r.id === idB)!;
  await pool.query('update drizzle.__drizzle_migrations set created_at = $1 where id = $2', [b.t, idA]);
  await pool.query('update drizzle.__drizzle_migrations set created_at = $1 where id = $2', [a.t, idB]);
}

describe('migration reset preflight (TASK 10.17-E): существующий журнал сверяется ДО DROP', () => {
  afterAll(async () => {
    for (const name of [...createdByThisRun]) await registeredDrop(name);
    for (const name of [...manualCleanup]) { if (name.startsWith(SCRATCH_PREFIX) || name.startsWith(REFUSED_PREFIX)) await registeredDrop(name); }
    const leftovers: string[] = [];
    for (const n of [...createdByThisRun, ...manualCleanup]) { if (await dbExists(n)) leftovers.push(n); }
    if (leftovers.length) console.warn(`scratch artefacts not dropped by the environment: ${leftovers.join(', ')} (§3.7 — explicit message)`);
    else console.log('scratch: all created DBs dropped');
  });

  test('32. tampered hash row in existing DB journal → refusal BEFORE DROP (P0 §1) [exit 1, line kept, journal 37, seed 0]', async () => {
    const { dir, pool } = await migratedPool(32, await claimScratchDb());
    expect(await journalRowCountNow(pool)).toBe(37);
    await tamperJournalHash(pool, 37, '1'.repeat(64)); // строка 0036 в журнале БД подменена; файлы не тронуты
    const code = await runReset({ dbUrl: process.env.DATABASE_URL!, migrationsDir: dir, journalVerifyDir: dir });
    expect(code).toBe(1); // gate verifyJournalAgainstFiles ДО drop (P0)
    expect(await lineStillPresent(pool)).toBe(true); // public.line не снесён
    expect(await journalRowCountNow(pool)).toBe(37); // журнал БД не тронут: ни сноса, ни накатки, ни сида
    const n = await pool.query<{ c: string }>('select count(*)::text as c from nomenclature').catch(() => ({ rows: [{ c: '0' }] }));
    expect(Number(n.rows[0]!.c)).toBe(0); // сид не выполнялся
    await endPool(pool);
  });

  test('33. extra row in existing DB journal → refusal BEFORE DROP [exit 1, journal rows 38 untouched]', async () => {
    const { pool } = await migratedPool(33, await claimScratchDb());
    await insertJournalRow(pool, 'f'.repeat(64));
    const code = await runReset({ dbUrl: process.env.DATABASE_URL!, migrationsDir: REAL_DIR, journalVerifyDir: REAL_DIR });
    expect(code).toBe(1);
    expect(await lineStillPresent(pool)).toBe(true);
    expect(await journalRowCountNow(pool)).toBe(38); // лишняя строка осталась — БД не тронута
    await endPool(pool);
  });

  test('34. missing row in existing DB journal → refusal BEFORE DROP [exit 1, journal 36 remains]', async () => {
    const { pool } = await migratedPool(34, await claimScratchDb());
    await deleteJournalRowByHash(pool, hashOfReal('0036_line_author_id.sql'));
    const code = await runReset({ dbUrl: process.env.DATABASE_URL!, migrationsDir: REAL_DIR, journalVerifyDir: REAL_DIR });
    expect(code).toBe(1);
    expect(await lineStillPresent(pool)).toBe(true);
    const c = await pool.query<{ c: string }>('select count(*)::text as c from drizzle.__drizzle_migrations').catch(() => ({ rows: [{ c: '0' }] }));
    expect(Number(c.rows[0]!.c)).toBe(36); // БД не тронута
    await endPool(pool);
  });

  test('35. swapped created_at order in existing DB journal → refusal BEFORE DROP [exit 1, line kept]', async () => {
    const { pool } = await migratedPool(35, await claimScratchDb());
    await swapJournalOrder(pool, 36, 37); // порядок строк журнала ≠ файлов (verifyJournalAgainstFiles: порядок created_at)
    const code = await runReset({ dbUrl: process.env.DATABASE_URL!, migrationsDir: REAL_DIR, journalVerifyDir: REAL_DIR });
    expect(code).toBe(1);
    expect(await lineStillPresent(pool)).toBe(true);
    await endPool(pool);
  });

  test('36. dir-journal duplicate idx (inventory problem) → refusal BEFORE DROP [exit 1, line kept, journal 37]', async () => {
    const { dir, pool } = await migratedPool(36, await claimScratchDb());
    tamperJournalDir(dir, (es) => {
      const hit = es.find((e: any) => e.tag === '0036_line_author_id') as any;
      if (!hit) return es;
      const dup = { ...hit };
      dup.idx = 35; // дубль idx 35 в каталоге журнала → journalInv.problems до DROP
      return [...es, dup];
    });
    const code = await runReset({ dbUrl: process.env.DATABASE_URL!, migrationsDir: dir, journalVerifyDir: dir });
    expect(code).toBe(1); // шлюз journalInv.problems (порядок/уникальность) срабатывает ДО DROP
    expect(await lineStillPresent(pool)).toBe(true);
    expect(await journalRowCountNow(pool)).toBe(37);
    await endPool(pool);
  });

  test('37. count matches (37/37) but dir-journal content wrong (tag tampered) → refusal BEFORE DROP', async () => {
    const { dir, pool } = await migratedPool(37, await claimScratchDb());
    tamperJournalDir(dir, (es) => {
      const hit = es.find((e: any) => e.tag === '0036_line_author_id') as any;
      if (hit) hit.tag = '0036_line_author_id_b';
      return es;
    });
    const code = await runReset({ dbUrl: process.env.DATABASE_URL!, migrationsDir: dir, journalVerifyDir: dir });
    expect(code).toBe(1); // количество совпало, содержимое/хэш — нет → ДО DROP
    expect(await lineStillPresent(pool)).toBe(true);
    await endPool(pool);
  });

  test('38. fresh database without journal table → lawful reset allowed (exit 0, seed poured, journal absent pre)', async () => {
    const { pool } = await setupCase(38, await claimScratchDb()); // cleanTarget: public/drizzle снесены → журнала нет
    expect(await journalAbsentPre(pool)).toBe(true); // precondition: fresh, не «недоступная»
    const code = await runReset({ dbUrl: process.env.DATABASE_URL!, migrationsDir: REAL_DIR, journalVerifyDir: REAL_DIR });
    expect(code).toBe(0); // §1.5: отсутствие таблицы журнала не блокирует законный reset свежей БД
    const n = await pool.query<{ c: string }>('select count(*)::text as c from nomenclature').catch(() => ({ rows: [{ c: '0' }] }));
    expect(Number(n.rows[0]!.c)).toBeGreaterThan(0);
    await endPool(pool);
  });

  test('39. preflight: target DB unreachable → exit 1, seed NOT poured, DB untouched (line + journal 37), pool closed once', async () => {
    const { pool, dbName } = await migratedPool(39, await claimScratchDb());
    const preJournal = await journalRowCountNow(pool);
    expect(preJournal).toBe(37);
    const badUrl = `postgres://postgres:postgres@127.0.0.1:5435/${dbName}`; // probe connect падает ДО DROP
    const code = await runReset({ dbUrl: badUrl, migrationsDir: REAL_DIR, journalVerifyDir: REAL_DIR });
    expect(code).toBe(1);
    expect(await lineStillPresent(pool)).toBe(true); // destructive query не выполнялся — состояние БД
    expect(await journalRowCountNow(pool)).toBe(37); // журнал не изменён
    const n = await pool.query<{ c: string }>('select count(*)::text as c from nomenclature').catch(() => ({ rows: [{ c: '0' }] }));
    expect(Number(n.rows[0]!.c)).toBe(0); // сид не выполнялся
    const okEnd = await pool.end().then(() => true).catch(() => false);
    expect(okEnd).toBe(true); // пул закрыт единоразово — без «end on pool more than once»
    await endPool(pool);
  });

  test('40. runtime FK tuple: both local + referenced columns + rule of the specific constraint (verify exit 1)', async () => {
    const { pool } = await migratedPool(40, await claimScratchDb());
    await pool.query(`alter table line drop constraint if exists line_author_id_fkey`);
    await pool.query(`alter table line drop constraint if exists line_author_fk`);
    await pool.query(`alter table line add constraint line_author_fk foreign key (author_id) references nomenclature(id)`);
    const v = await runDbVerify(pool, REAL_DIR);
    expect(v.exitCode).toBe(1); // локальный конец author_id совпадёт, но ref_table = nomenclature ≠ app_user → кортеж «не туда» (§5)
    await endPool(pool);
  });
});
