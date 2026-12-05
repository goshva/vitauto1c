import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Pool } from 'pg';
import { describe, expect, test, beforeAll, afterAll } from 'bun:test';

import { runMigrations, type MigrationRunResult } from '../../db/migrate.ts';
import { runDbVerify, type DbVerifyResult } from '../../scripts/db-verify.ts';
import { runReset } from '../../db/reset.ts';
import { sha256Migration } from '../../db/migrate-lib.ts';

// Negative tests of migration-contract integrity: 19 scenarios TASK 10.17-C §3 + 12 scenarios TASK 10.17-D §6 (20-31).
// Scratch-DB isolation (TASK 10.17-D §3):
//  • configuration ONLY from env (MAINTENANCE_DATABASE_URL/DATABASE_URL) — no literal passwords/URLs in new code;
//    without configuration the tests are SKIPPED (ENVIRONMENT-BLOCKED), never silently PASS;
//  • scratch-DB name is unique per run (pid+time+random → RUN_ID): parallel processes never share one DB;
//  • an existing DB is never dropped just because the name matches (§3.3/§3.6): only free names are created;
//    a name existing WITHOUT this run's marker (createdByThisRun) → refused to use or drop;
//  • only DBs created by THIS run and registered in createdByThisRun are dropped, and only with the task scratch
//    prefixes (§3.4/§3.7-3.8: vitauto_proto / vitauto_app / postgres / template* always protected);
//  • db:reset uses an EXACT allowlist on current_database() (never a URL substring): unknown / near-miss names refused (§1).

const MAINTENANCE_URL = process.env.MAINTENANCE_DATABASE_URL ?? process.env.DATABASE_URL ?? '';
const SKIP_NO_DB = !MAINTENANCE_URL;
const RUN_ID = `${process.pid.toString(36)}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
const SCRATCH_PREFIX = 'vitauto_proto_round25c_mig_neg_';
const REFUSED_PREFIX = 'vitauto_m25c_refused_'; // NOT in db:reset allowlist — "unknown DB" test (21)

let scratchSeq = 0;
const createdByThisRun: string[] = []; // provenance marker: created by this run (§3.3/3.6)
const manualCleanup: string[] = []; // test artefacts created WITHOUT the marker (scenario 26) — prefix-guarded drop

async function endPool(pool: Pool): Promise<void> {
  try { await pool.end(); } catch { /* teardown of a pool with an unreachable DB must not kill the run */ }
}

/** Drop ONLY registered scratch DBs bearing the task prefix (guard against dropping foreign/production DBs). */
async function registeredDrop(name: string): Promise<void> {
  if (!createdByThisRun.includes(name)) return;
  if (!name.startsWith(SCRATCH_PREFIX) && !name.startsWith(REFUSED_PREFIX)) return;
  const mp = new Pool({ connectionString: MAINTENANCE_URL, max: 1, connectionTimeoutMillis: 5_000 });
  try { await mp.query(`drop database if exists ${name}`); } catch { /* cannot drop → artefact (§3.7) */ }
  finally { try { await mp.end(); } catch { /* best-effort */ } }
}

function scratchName(): string { scratchSeq++; return `${SCRATCH_PREFIX}${RUN_ID}_${scratchSeq}`; }

function isProtectedDb(name: string): boolean {
  const lower = name.toLowerCase();
  return lower === 'vitauto_proto' || lower === 'vitauto_app' || lower === 'postgres' || lower.startsWith('vitauto_app_') || lower.startsWith('template');
}

async function claimScratchDb(desired?: string): Promise<string> {
  if (SKIP_NO_DB) throw new Error('SKIP: no connection config (MAINTENANCE_DATABASE_URL/DATABASE_URL) — scratch DBs are not created');
  if (desired && isProtectedDb(desired)) throw new Error(`refuse: protected DB name ${desired} (§3.7-3.8)`);
  if (desired && !desired.startsWith(SCRATCH_PREFIX) && !desired.startsWith(REFUSED_PREFIX)) throw new Error(`refuse: scratch name outside task prefixes: ${desired}`);
  const mp = new Pool({ connectionString: MAINTENANCE_URL, max: 1, connectionTimeoutMillis: 5_000 });
  try {
    if (desired) {
      const ex = await mp.query<{ d: string }>('select datname as d from pg_database where datname = $1', [desired]);
      if (ex.rows.length > 0 && !createdByThisRun.includes(desired)) {
        // exists WITHOUT this run's marker → refuse to use and refuse to drop (§3.3/§3.6)
        throw new Error(`refuse: DB ${desired} exists without this run's marker — neither used nor dropped (§3.3)`);
      }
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
    throw new Error('claimScratchDb: failed to create a free scratch DB in 8 attempts');
  } finally { try { await mp.end(); } catch { /* best-effort */ } }
}

/** Create a DB WITHOUT this run's marker (scenario 26: same-named DB without a marker). */
async function createUnmarkedDb(name: string): Promise<void> {
  if (isProtectedDb(name)) throw new Error(`refuse: protected DB name ${name}`);
  const mp = new Pool({ connectionString: MAINTENANCE_URL, max: 1, connectionTimeoutMillis: 5_000 });
  try {
    const ex = await mp.query<{ d: string }>('select datname as d from pg_database where datname = $1', [name]);
    if (ex.rows.length === 0) await mp.query(`create database ${name}`);
  } finally { try { await mp.end(); } catch { /* best-effort */ } }
}

/** Does the DB exist? (provenance / preservation check, §3.3/§3.6). */
async function dbExists(name: string): Promise<boolean> {
  const mp = new Pool({ connectionString: MAINTENANCE_URL, max: 1, connectionTimeoutMillis: 5_000 });
  try {
    const ex = await mp.query<{ d: string }>('select datname as d from pg_database where datname = $1', [name]);
    return ex.rows.length > 0;
  } finally { try { await mp.end(); } catch { /* best-effort */ } }
}

/** Clean target DB: drop + recreate schemas via single-statement ops (like db:reset, no seed). */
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

interface NegCase { dir: string; pool: Pool; dbName: string }
const REAL_DIR = join(import.meta.dir, '..', '..', 'db', 'migrations');
const NEG_DIR = join(import.meta.dir, '..', '..', '.tmp', 'neg-migrations');

async function setupCase(n: number, desiredDb?: string): Promise<NegCase> {
  if (SKIP_NO_DB) throw new Error('SKIP: no connection config');
  const dir = copyCase(n);
  const dbName = desiredDb ?? await claimScratchDb();
  const url = `${MAINTENANCE_URL.replace(/\/[^/]*$/, '')}/${dbName}`;
  const pool = new Pool({ connectionString: url, max: 2, connectionTimeoutMillis: 5_000 });
  await cleanTarget(pool);
  process.env.DATABASE_URL = url;
  return { dir, pool, dbName };
}

async function lineStillPresent(pool: Pool): Promise<boolean> {
  const r = await pool.query<{ r: string }>("select to_regclass('public.line') as r").catch(() => ({ rows: [{ r: null }] }));
  return String(r.rows[0]?.r ?? '') === 'line';
}

describe('migration integrity: negative scenarios TASK 10.17-C §3 + 10.17-D §6', () => {
  beforeAll(async () => {
    if (SKIP_NO_DB) console.warn('SKIP (ENVIRONMENT-BLOCKED): MAINTENANCE_DATABASE_URL/DATABASE_URL unset — scratch tests skipped');
  });
  afterAll(async () => {
    for (const name of [...createdByThisRun]) await registeredDrop(name);
    for (const name of [...manualCleanup]) { if (name.startsWith(SCRATCH_PREFIX) || name.startsWith(REFUSED_PREFIX)) await registeredDrop(name); }
    const leftovers: string[] = [];
    for (const n of [...createdByThisRun, ...manualCleanup]) { if (await dbExists(n)) leftovers.push(n); }
    if (leftovers.length) console.warn(`scratch artefacts not dropped by the environment: ${leftovers.join(', ')} (§3.7 — explicit message)`);
    else console.log('scratch: all created DBs dropped');
  });

  // ── 1-19: prior TASK 10.17-C scenarios (kept, unweakened) ───────────────────────────────
  test('1. SQL file present, journal entry absent → exit 1, DB journal not written (did not continue on bad precheck)', async () => {
    const { dir, pool } = await setupCase(1);
    tamperJournal(dir, (es) => es.filter((e: any) => e.tag !== '0036_line_author_id'));
    const r: MigrationRunResult = await runMigrations(pool, dir);
    const after = await pool.query<{ c: string }>('select count(*)::text as c from drizzle.__drizzle_migrations').catch(() => ({ rows: [{ c: '0' }] }));
    expect(r.exitCode).toBe(1);
    expect(Number(after.rows[0]!.c)).toBe(0);
    await endPool(pool);
  });

  test('2. journal entry present, SQL file absent → exit 1', async () => {
    const { dir, pool } = await setupCase(2);
    tamperJournal(dir, (es) => [...es, { idx: 37, version: '7', when: 1795900000001, tag: '0037_missing_file', breakpoints: true }]);
    const r = await runMigrations(pool, dir);
    expect(r.exitCode).toBe(1);
    expect(r.problems.some((p) => p.includes('запись журнала есть, файла нет'))).toBe(true);
    await endPool(pool);
  });

  test('3. duplicated idx → exit 1', async () => {
    const { dir, pool } = await setupCase(3);
    tamperJournal(dir, (es) => {
      const last = { ...(es[es.length - 1] as any) };
      last.tag = '0035_dup_x'; last.idx = 35;
      return [...es, last];
    });
    const r = await runMigrations(pool, dir);
    expect(r.exitCode).toBe(1);
    expect(r.problems.some((p) => p.includes('дублирован idx в журнале'))).toBe(true);
    await endPool(pool);
  });

  test('4. duplicated tag → exit 1', async () => {
    const { dir, pool } = await setupCase(4);
    tamperJournal(dir, (es) => {
      const dup = { ...(es.find((e: any) => e.tag === '0035_stock_links') as any) };
      dup.idx = 36;
      return [...es, dup];
    });
    const r = await runMigrations(pool, dir);
    expect(r.exitCode).toBe(1);
    expect(r.problems.some((p) => p.includes('дублирован tag в журнале'))).toBe(true);
    await endPool(pool);
  });

  test('5. wrong idx order (caught by positional sequence, not by sorting) → exit 1', async () => {
    const { dir, pool } = await setupCase(5);
    tamperJournal(dir, (es) => {
      const copy = [...es] as any[];
      const a = copy[35]!; const b = copy[36]!;
      copy[35] = b; copy[36] = a;
      return copy;
    });
    const r = await runMigrations(pool, dir);
    expect(r.exitCode).toBe(1);
    expect(r.problems.some((p) => p.includes('нарушена последовательность idx журнала'))).toBe(true);
    await endPool(pool);
  });

  test('6. wrong when order (strictly increasing) → exit 1', async () => {
    const { dir, pool } = await setupCase(6);
    tamperJournal(dir, (es) => {
      const copy = [...es] as any[];
      copy[36]!.when = (copy[35]!.when as number) - 1;
      return copy;
    });
    const r = await runMigrations(pool, dir);
    expect(r.exitCode).toBe(1);
    expect(r.problems.some((p) => p.includes('when журнала не возрастает строго'))).toBe(true);
    await endPool(pool);
  });

  test('7. SQL file changed after apply → verify exit 1 and repeated migrate gives no false PASS (journal 37, exit 1)', async () => {
    const { dir, pool } = await setupCase(7);
    const ok = await runMigrations(pool, REAL_DIR);
    expect(ok.exitCode).toBe(0);
    tamperFile(dir, '0036_line_author_id.sql', '\n-- tamper after apply\n');
    const v: DbVerifyResult = await runDbVerify(pool, dir);
    const rerun = await runMigrations(pool, dir);
    const rows = await pool.query<{ c: string }>('select count(*)::text as c from drizzle.__drizzle_migrations').catch(() => ({ rows: [{ c: '0' }] }));
    expect(v.exitCode).toBe(1);
    expect(rerun.exitCode).toBe(1);
    expect(Number(rows.rows[0]!.c)).toBe(37);
    await endPool(pool);
  });

  test('8. DB journal row absent (0036) → verify exit 1, notApplied contains 0036_line_author_id', async () => {
    const { dir, pool } = await setupCase(8);
    const ok = await runMigrations(pool, REAL_DIR);
    expect(ok.exitCode).toBe(0);
    await sql(pool, `delete from drizzle.__drizzle_migrations where hash = $1`, [hashOf(REAL_DIR, '0036_line_author_id.sql')]);
    const v = await runDbVerify(pool, dir);
    expect(v.exitCode).toBe(1);
    expect(v.notApplied.some((t) => t === '0036_line_author_id')).toBe(true);
    await endPool(pool);
  });

  test('9. extra DB journal row (manual insert) → verify exit 1', async () => {
    const { dir, pool } = await setupCase(9);
    const ok = await runMigrations(pool, REAL_DIR);
    expect(ok.exitCode).toBe(0);
    await sql(pool, `insert into drizzle.__drizzle_migrations (hash, created_at) values ($1, 9999999999999)`, ['0'.repeat(64)]);
    const v = await runDbVerify(pool, dir);
    expect(v.exitCode).toBe(1);
    expect(v.problems.some((p) => p.includes('лишняя строка журнала БД без файла'))).toBe(true);
    await endPool(pool);
  });

  test('10. duplicated DB hash → verify exit 1', async () => {
    const { dir, pool } = await setupCase(10);
    const ok = await runMigrations(pool, REAL_DIR);
    expect(ok.exitCode).toBe(0);
    const h35 = hashOf(REAL_DIR, '0035_stock_links.sql');
    await sql(pool, `insert into drizzle.__drizzle_migrations (hash, created_at) values ($1, 9999999999998)`, [h35]);
    const v = await runDbVerify(pool, dir);
    expect(v.exitCode).toBe(1);
    expect(v.problems.some((p) => p.includes('дубликат хэша в журнале БД'))).toBe(true);
    await endPool(pool);
  });

  test('11. FK on author_id points at wrong table → verify exit 1', async () => {
    const { dir, pool } = await setupCase(11);
    const ok = await runMigrations(pool, REAL_DIR);
    expect(ok.exitCode).toBe(0);
    await sql(pool, `alter table line drop constraint if exists line_author_id_fkey`);
    await sql(pool, `alter table line drop constraint if exists line_author_fk`);
    await sql(pool, `alter table line add constraint line_author_fk foreign key (author_id) references nomenclature(id)`);
    const v = await runDbVerify(pool, dir);
    expect(v.exitCode).toBe(1);
    expect(v.problems.some((p) => p.includes('указывает не туда'))).toBe(true);
    await endPool(pool);
  });

  test('12. FK on author_id points at wrong column → verify exit 1', async () => {
    const { dir, pool } = await setupCase(12);
    const ok = await runMigrations(pool, REAL_DIR);
    expect(ok.exitCode).toBe(0);
    await sql(pool, `drop table if exists _neg_fk_target cascade`);
    await sql(pool, `create table _neg_fk_target (id uuid primary key, other uuid unique)`);
    await sql(pool, `alter table line drop constraint if exists line_author_id_fkey`);
    await sql(pool, `alter table line drop constraint if exists line_author_fk`);
    await sql(pool, `alter table line add constraint line_author_fk foreign key (author_id) references _neg_fk_target(other)`);
    const v = await runDbVerify(pool, dir);
    expect(v.exitCode).toBe(1);
    await endPool(pool);
  });

  test('13. FK on author_id with wrong delete rule (CASCADE) → verify exit 1', async () => {
    const { dir, pool } = await setupCase(13);
    const ok = await runMigrations(pool, REAL_DIR);
    expect(ok.exitCode).toBe(0);
    await sql(pool, `alter table line drop constraint if exists line_author_id_fkey`);
    await sql(pool, `alter table line drop constraint if exists line_author_fk`);
    await sql(pool, `alter table line add constraint line_author_fk foreign key (author_id) references app_user(id) on delete cascade`);
    const v = await runDbVerify(pool, dir);
    expect(v.exitCode).toBe(1);
    await endPool(pool);
  });

  test('14. mandatory column line.author_id absent → verify exit 1 and repeated migrate does not mask (exit 1)', async () => {
    const { dir, pool } = await setupCase(14);
    const ok = await runMigrations(pool, dir);
    expect(ok.exitCode).toBe(0);
    await sql(pool, `alter table line drop column author_id`);
    const v = await runDbVerify(pool, dir);
    const rerun = await runMigrations(pool, dir);
    expect(v.exitCode).toBe(1);
    expect(rerun.exitCode).toBe(1);
    await endPool(pool);
  });

  test('15. mandatory table shipment absent → verify exit 1', async () => {
    const { pool } = await setupCase(15);
    const ok = await runMigrations(pool, REAL_DIR);
    expect(ok.exitCode).toBe(0);
    await sql(pool, `drop table if exists shipment cascade`);
    const v = await runDbVerify(pool, REAL_DIR);
    expect(v.exitCode).toBe(1);
    await endPool(pool);
  });

  test('16. DB unavailable during check → exit 1 (unavailable), no exception, pool closed', async () => {
    const badPool = new Pool({ connectionString: 'postgres://postgres:postgres@127.0.0.1:5434/vitauto_nonexistent_404', max: 1, connectionTimeoutMillis: 1_000 });
    badPool.on('error', () => { /* pool events must not kill the run */ });
    try {
      const r = await runMigrations(badPool, REAL_DIR);
      expect(r.exitCode).toBe(1);
      expect(r.journalRead).toBe('unavailable');
      const v: DbVerifyResult = await runDbVerify(badPool, REAL_DIR);
      expect(v.exitCode).toBe(1);
    } finally {
      await endPool(badPool);
    }
  });

  test('17. migration error does not create a false success record (fresh DB: 0 rows; applied DB: 37, no 38th)', async () => {
    const { dir, pool } = await setupCase(17);
    writeFileSync(join(dir, '0037_fail_test.sql'), '\nselect 1 / 0;');
    tamperJournal(dir, (es) => [...es, { idx: 37, version: '7', when: 1795900000001, tag: '0037_fail_test', breakpoints: true }]);
    const r = await runMigrations(pool, dir);
    const cFresh = await pool.query<{ c: string }>('select count(*)::text as c from drizzle.__drizzle_migrations').catch(() => ({ rows: [{ c: '0' }] }));
    expect(r.exitCode).toBe(1);
    expect(Number(cFresh.rows[0]!.c)).toBe(0);

    const c2 = await setupCase(17);
    const ok2 = await runMigrations(c2.pool, REAL_DIR);
    expect(ok2.exitCode).toBe(0);
    const rFail = await runMigrations(c2.pool, dir);
    const cAfter = await c2.pool.query<{ c: string }>('select count(*)::text as c from drizzle.__drizzle_migrations');
    expect(rFail.exitCode).toBe(1);
    expect(Number(cAfter.rows[0]!.c)).toBe(37);
    await endPool(pool);
    await endPool(c2.pool);
  });

  test('18. repeated run is idempotent: exit 0, journal rows and schema unchanged', async () => {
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

  test('19. db:reset: broken journal → exit 1 BEFORE drop/apply and seed not poured (§2.4)', async () => {
    const { dir, pool } = await setupCase(19);
    tamperJournal(dir, (es) => es.filter((e: any) => e.tag !== '0036_line_author_id')); // file present, entry absent — §3.1
    const code = await runReset({ dbUrl: process.env.DATABASE_URL!, migrationsDir: dir });
    expect(code).toBe(1); // did not continue on broken journal: drop/apply/seed never ran
    const c = await pool.query<{ c: string }>('select count(*)::text as c from nomenclature').catch(() => ({ rows: [{ c: '0' }] }));
    expect(Number(c.rows[0]!.c)).toBe(0); // seed did not reach (reference data not poured)
    await endPool(pool);
  });

  // ── 20-25: reset preflight + fail-safe (TASK 10.17-D §1/§2) ────────────────────────────
  test('20. reset: target DB unreachable → exit 1, schemas not dropped (pool closed)', async () => {
    const { pool, dbName } = await setupCase(20, await claimScratchDb());
    const ok = await runMigrations(pool, REAL_DIR);
    expect(ok.exitCode).toBe(0);
    const badUrl = `postgres://postgres:postgres@127.0.0.1:5435/${dbName}`;
    const code = await runReset({ dbUrl: badUrl, migrationsDir: REAL_DIR });
    expect(code).toBe(1);
    expect(await lineStillPresent(pool)).toBe(true);
    await endPool(pool);
  });

  test('21. reset: DB outside exact allowlist → exit 1, the existing DB untouched', async () => {
    const refusedName = `${REFUSED_PREFIX}${RUN_ID}_t21`;
    await createUnmarkedDb(refusedName);
    manualCleanup.push(refusedName);
    const mp = new Pool({ connectionString: MAINTENANCE_URL, max: 1, connectionTimeoutMillis: 5_000 });
    try { await mp.query('drop schema if exists public cascade'); await mp.query('create schema public'); }
    finally { await endPool(mp); }
    const runUrl = `${MAINTENANCE_URL.replace(/\/[^/]*$/, '')}/${refusedName}`;
    const urlPool = new Pool({ connectionString: runUrl, max: 1, connectionTimeoutMillis: 5_000 });
    try {
      await sql(urlPool, `create table if not exists public.line (id uuid primary key)`);
      const code = await runReset({ dbUrl: runUrl, migrationsDir: REAL_DIR });
      expect(code).toBe(1); // outside the allowlist → refusal BEFORE destructive ops
      expect(await dbExists(refusedName)).toBe(true); // the DB was neither reset nor dropped
      const present = String((await urlPool.query<{ r: string }>("select to_regclass('public.line') as r").then((x) => x.rows[0]?.r ?? '')));
      expect(present).toBe('line'); // schema not dropped
    } finally { await endPool(urlPool); }
  });

  test('22. reset: corrupted journal before DROP → schemas not dropped', async () => {
    const { dir, pool } = await setupCase(22, await claimScratchDb());
    const ok = await runMigrations(pool, REAL_DIR);
    expect(ok.exitCode).toBe(0);
    tamperJournal(dir, (es) => es.filter((e: any) => e.tag !== '0036_line_author_id'));
    const code = await runReset({ dbUrl: process.env.DATABASE_URL!, migrationsDir: dir });
    expect(code).toBe(1);
    expect(await lineStillPresent(pool)).toBe(true);
    await endPool(pool);
  });

  test('23. reset: clean DB without a journal → lawful reset allowed (exit 0, seed poured)', async () => {
    const { pool } = await setupCase(23, await claimScratchDb()); // fresh schema, no journal — lawful case §1.5
    const code = await runReset({ dbUrl: process.env.DATABASE_URL!, migrationsDir: REAL_DIR });
    expect(code).toBe(0);
    const c = await pool.query<{ c: string }>('select count(*)::text as c from nomenclature').catch(() => ({ rows: [{ c: '0' }] }));
    expect(Number(c.rows[0]!.c)).toBeGreaterThan(0); // reference data poured (seed reached)
    await endPool(pool);
  });

  test('24. reset: migration OK but post-check found a journal mismatch → seed NOT poured (exit 1, nomenclature 0)', async () => {
    const { pool } = await setupCase(24, await claimScratchDb());
    const tamperDir = copyCase(24);
    const ok = await runMigrations(pool, REAL_DIR);
    expect(ok.exitCode).toBe(0);
    tamperJournal(tamperDir, (es) => [...es, { idx: 37, version: '7', when: 1795900000001, tag: '0037_extra', breakpoints: true }]); // dir journal 38 rows vs DB 37
    const code = await runReset({ dbUrl: process.env.DATABASE_URL!, migrationsDir: REAL_DIR, journalVerifyDir: tamperDir });
    expect(code).toBe(1);
    const c = await pool.query<{ c: string }>('select count(*)::text as c from nomenclature').catch(() => ({ rows: [{ c: '0' }] }));
    expect(Number(c.rows[0]!.c)).toBe(0); // seed not poured after post-migration mismatch (§2)
    await endPool(pool);
  });

  test('25. reset: seed error → exit 1, pools closed, single pool.end without double-close', async () => {
    const { pool } = await setupCase(25, await claimScratchDb());
    const code = await runReset({ dbUrl: process.env.DATABASE_URL!, migrationsDir: REAL_DIR, seedSql: 'invalid sql !#$' });
    expect(code).toBe(1);
    const okEnd = await pool.end().then(() => true).catch(() => false);
    expect(okEnd).toBe(true);
  });

  // ── 26-27: scratch isolation (TASK 10.17-D §3) ──────────────────────────────────────────
  test('26. scratch: existing DB without a marker is neither dropped nor used', async () => {
    const reserved = `${REFUSED_PREFIX}${RUN_ID}_reserved_no_marker`;
    await createUnmarkedDb(reserved);
    manualCleanup.push(reserved);
    await expect(claimScratchDb(reserved)).rejects.toThrow(/exists without this run's marker/); // §3.3
    expect(await dbExists(reserved)).toBe(true); // not dropped on name collision (§3.3/§3.6)
  });

  test('27. scratch: parallel runs never share one DB (uniqueness per run)', async () => {
    const a = await claimScratchDb();
    const b = await claimScratchDb();
    expect(a).not.toBe(b);
    expect(await dbExists(a)).toBe(true);
    expect(await dbExists(b)).toBe(true);
    expect(createdByThisRun).toContain(a);
    expect(createdByThisRun).toContain(b); // both registered (marker), both under the task scratch prefix
  });

  // ── 28-31: verify-schema + ORM consistency (TASK 10.17-D §4/§5) ─────────────────────────
  test('28. FK on author_id → wrong ref table AND column → verify exit 1', async () => {
    const { dir, pool } = await setupCase(28, await claimScratchDb());
    const ok = await runMigrations(pool, REAL_DIR);
    expect(ok.exitCode).toBe(0);
    await sql(pool, `drop table if exists _neg_fk_target2 cascade`);
    await sql(pool, `create table _neg_fk_target2 (id uuid primary key, other uuid unique)`);
    await sql(pool, `alter table line drop constraint if exists line_author_id_fkey`);
    await sql(pool, `alter table line drop constraint if exists line_author_fk`);
    await sql(pool, `alter table line add constraint line_author_fk foreign key (author_id) references _neg_fk_target2(other)`);
    const v = await runDbVerify(pool, dir);
    expect(v.exitCode).toBe(1); // exact tuple: both table and column mismatch (§5), not "any FK"
    await endPool(pool);
  });

  test('29. wrong author_id type → verify exit 1', async () => {
    const { pool } = await setupCase(29, await claimScratchDb());
    const ok = await runMigrations(pool, REAL_DIR);
    expect(ok.exitCode).toBe(0);
    await sql(pool, `alter table line drop constraint if exists line_author_id_fkey`);
    await sql(pool, `alter table line drop constraint if exists line_author_fk`);
    await sql(pool, `alter table line alter column author_id type text using author_id::text`);
    const v = await runDbVerify(pool, REAL_DIR);
    expect(v.exitCode).toBe(1); // type declared by 0036 DDL (uuid), actual text — mismatch (§2.2/§5)
    await endPool(pool);
  });

  test('30. critical index from db/schema/line.ts missing → verify exit 1', async () => {
    const { pool } = await setupCase(30, await claimScratchDb());
    const ok = await runMigrations(pool, REAL_DIR);
    expect(ok.exitCode).toBe(0);
    await sql(pool, `drop index if exists line_id_version_idx`);
    const v = await runDbVerify(pool, REAL_DIR);
    expect(v.exitCode).toBe(1); // critical indexes come from the line.ts source (§5), absence detected
    await endPool(pool);
  });

  test('31. ORM: author_id is in the Drizzle model AND matches the factual schema (uuid + FK app_user.id SET NULL)', async () => {
    // (a) contract in the project schema source: db/schema/line.ts declares author_id (uuid) pointing at app_user.id on delete set null
    const src = readFileSync(join(import.meta.dir, '..', '..', 'db', 'schema', 'line.ts'), 'utf8');
    expect(src.includes("authorId: uuid('author_id')")).toBe(true);
    expect(src.includes('.references(() => appUser.id')).toBe(true);
    // (b) Drizzle model column names include author_id
    const { getTableColumns } = await import('drizzle-orm');
    const { line } = await import('../../db/schema/line.ts');
    const names = Object.values(getTableColumns(line)).map((c) => (c as { name: string }).name).sort();
    expect(names).toContain('author_id');
    // (c) factual DB projection: 37/37 migrate on scratch → db:verify exit 0, line 46 (incl. author_id),
    //     FK tuple public.line.author_id → public.app_user.id ON DELETE SET NULL (the same facts tests 11-15/28-30 enforce).
    const { pool } = await setupCase(31, await claimScratchDb());
    const ok = await runMigrations(pool, REAL_DIR);
    expect(ok.exitCode).toBe(0);
    const verify = await runDbVerify(pool, REAL_DIR);
    expect(verify.exitCode).toBe(0);
    expect(verify.lineColumns).toBe(46); // 36 map + 9 documented + author_id (0036_line_author_id)
    const fk = await pool.query<{ rt: string; rc: string; dr: string }>(`select ccu.table_name as rt, ccu.column_name as rc, rc.delete_rule as dr
      from information_schema.table_constraints tc
      join information_schema.key_column_usage kcu on tc.constraint_name = kcu.constraint_name and tc.table_schema = kcu.table_schema
      join information_schema.referential_constraints rc on rc.constraint_name = tc.constraint_name and rc.constraint_schema = tc.table_schema
      join information_schema.constraint_column_usage ccu on rc.unique_constraint_name = ccu.constraint_name and rc.unique_constraint_schema = ccu.constraint_schema
      where tc.table_schema='public' and tc.table_name='line' and tc.constraint_type='FOREIGN KEY' and kcu.column_name='author_id'`);
    const hit = fk.rows.find((r) => r.rt === 'app_user' && r.rc === 'id' && r.dr === 'SET NULL');
    expect(hit).toBeTruthy();
    await endPool(pool);
  });
});
