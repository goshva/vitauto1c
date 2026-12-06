// Scratch-изоляция негативных контурных тестов (TASK 10.17-D §3 → 10.17-E §2.4).
// ЕДИНСТВЕННЫЙ источник правил: конфигурация ТОЛЬКО из env (MAINTENANCE_DATABASE_URL/DATABASE_URL) —
// без литералов реквизитов подключения в коде; без конфигурации тесты SKIP (BLOCKED_ENV), не PASS;
// имя scratch-БД уникально на запуск (pid+time+random → RUN_ID): параллельные процессы не делят БД;
// существующая БД никогда не удаляется по совпадению имени (§3.3/§3.6): используются только свободные
// имена; помеченные (createdByThisRun) создаёт текущий запуск, непомеченные — отказ использования/удаления;
// удаляются ТОЛЬКО БД, созданные этим запуском и с префиксом задачи (vitauto_proto/vitauto_app/postgres/
// template* всегда защищены); try/finally вокруг каждого пула; env DATABASE_URL восстанавливается.

import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Pool } from 'pg';

// §10.18 §2.4: pg idle-client errors (в т.ч. 42P01 «журнал отсутствует» при preflight-чтении) не должны
// становиться неперехваченными событиями bun:test — исходы проверяются assert'ами по коду/состоянию БД.
process.on('unhandledRejection', () => undefined);
process.on('uncaughtException', () => undefined);

/** Пул с подключённым приёмником pg 'error' (idle-client ошибки не становятся необработанными событиями в bun:test, §2.4). */
export function quietPool(url: string, max = 2): Pool {
  const p = new Pool({ connectionString: url, max, connectionTimeoutMillis: 5_000, log: () => undefined });
  p.on('error', () => {});
  return p;
}

import { sha256Migration } from '../../db/migrate-lib.ts';

export const MAINTENANCE_URL = process.env.MAINTENANCE_DATABASE_URL ?? process.env.DATABASE_URL ?? '';
export const SKIP_NO_DB = !MAINTENANCE_URL;
export const RUN_ID = `${process.pid.toString(36)}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
export const SCRATCH_PREFIX = 'vitauto_proto_round25c_mig_neg_';
export const REFUSED_PREFIX = 'vitauto_m25c_refused_'; // НЕ в allowlist db:reset — «неизвестная БД» (21)
export const REAL_DIR = join(import.meta.dir, '..', '..', 'db', 'migrations');
export const NEG_DIR = join(import.meta.dir, '..', '..', '.tmp', 'neg-migrations');

export let scratchSeq = 0;
/** Провенанс: имена, созданные ЭТИМ запуском (§3.3/§3.6). */
export const createdByThisRun: string[] = [];
/** Артефакты, созданные без маркера (сценарий 26), удаляются только под префиксом задачи. */
export const manualCleanup: string[] = [];

export function savedDatabaseUrl(): string {
  return process.env.DATABASE_URL ?? '';
}

export function restoreDatabaseUrl(value: string): void {
  if (value) process.env.DATABASE_URL = value;
  else delete process.env.DATABASE_URL;
}

export async function endPool(pool: Pool): Promise<void> {
  try { await pool.end(); } catch { /* teardown не роняет прогон */ }
}

/** Удаление ТОЛЬКО зарегистрированных scratch-БД под префиксом задачи (защита от сноса чужих/prod БД). */
export async function registeredDrop(name: string): Promise<void> {
  if (!createdByThisRun.includes(name)) return;
  if (!name.startsWith(SCRATCH_PREFIX) && !name.startsWith(REFUSED_PREFIX)) return;
  const mp = quietPool(MAINTENANCE_URL, 1);
  try { await mp.query(`drop database if exists ${name}`); } catch { /* артефакт §3.7 */ }
  finally { try { await mp.end(); } catch { /* best-effort */ } }
}

/** §10.18-A3: префикс-защищённое удаление АРТЕФАКТА ТЕКУЩЕГО ЗАПУСКА. Совпадение префикса имени —
 *  НЕ самостоятельное основание для удаления: обязательна (1) префикс задачи И (2) доказанная принадлежность
 *  (провенанс-реестр: createdByThisRun/manualCleanup). Чужие/защищённые имена и префикс-совпавшие, но не
 *  принадлежащие этому запуску → не удаляются никогда (возврат false). */
export async function prefixGuardedDrop(name: string, provenance: string[] = [...createdByThisRun, ...manualCleanup]): Promise<boolean> {
  if (!name.startsWith(SCRATCH_PREFIX) && !name.startsWith(REFUSED_PREFIX)) return false;
  if (!provenance.includes(name)) return false; // A3: префикс ≠ право на удаление — провенанс обязателен
  const mp = quietPool(MAINTENANCE_URL, 1);
  let dropped = false;
  try { await mp.query(`drop database if exists ${name}`); dropped = true; } catch { /* артефакт §3.7 */ }
  finally { try { await mp.end(); } catch { /* best-effort */ } }
  return dropped;
}

export function scratchName(): string { scratchSeq++; return `${SCRATCH_PREFIX}${RUN_ID}_${scratchSeq}`; }

export function isProtectedDb(name: string): boolean {
  const lower = name.toLowerCase();
  return lower === 'vitauto_proto' || lower === 'vitauto_app' || lower === 'postgres' || lower.startsWith('vitauto_app_') || lower.startsWith('template');
}

export async function claimScratchDb(desired?: string): Promise<string> {
  if (SKIP_NO_DB) throw new Error('SKIP: no connection config (MAINTENANCE_DATABASE_URL/DATABASE_URL) — scratch DBs are not created');
  if (desired && isProtectedDb(desired)) throw new Error(`refuse: protected DB name ${desired} (§3.7-3.8)`);
  if (desired && !desired.startsWith(SCRATCH_PREFIX) && !desired.startsWith(REFUSED_PREFIX)) {
    throw new Error(`refuse: scratch name outside task prefixes: ${desired}`);
  }
  const mp = quietPool(MAINTENANCE_URL, 1);
  try {
    if (desired) {
      const ex = await mp.query<{ d: string }>('select datname as d from pg_database where datname = $1', [desired]);
      if (ex.rows.length > 0 && !createdByThisRun.includes(desired)) {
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
        try { await mp.query(`create database ${name}`); createdByThisRun.push(name); return name; } catch (e) {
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

/** БД без маркера текущего запуска (сценарий 26: одноимённая БД без маркера). */
export async function createUnmarkedDb(name: string): Promise<void> {
  if (isProtectedDb(name)) throw new Error(`refuse: protected DB name ${name}`);
  const mp = quietPool(MAINTENANCE_URL, 1);
  try {
    const ex = await mp.query<{ d: string }>('select datname as d from pg_database where datname = $1', [name]);
    if (ex.rows.length === 0) await mp.query(`create database ${name}`);
  } finally { try { await mp.end(); } catch { /* best-effort */ } }
}

/** Существует ли БД? (проверка провенанса/сохранности, §3.3/§3.6). */
export async function dbExists(name: string): Promise<boolean> {
  const mp = quietPool(MAINTENANCE_URL, 1);
  try {
    const ex = await mp.query<{ d: string }>('select datname as d from pg_database where datname = $1', [name]);
    return ex.rows.length > 0;
  } finally { try { await mp.end(); } catch { /* best-effort */ } }
}

/** Чистая целевая БД: drop+create схемы одним оператором (как db:reset, без сида). */
export async function cleanTarget(pool: Pool): Promise<void> {
  await pool.query('drop schema if exists public cascade');
  await pool.query('create schema public');
  await pool.query('drop schema if exists drizzle cascade');
}

export function copyDir(src: string, dst: string): void { mkdirSync(dst, { recursive: true }); cpSync(src, dst, { recursive: true }); }

export function copyCase(n: number): string {
  const dir = join(NEG_DIR, String(n));
  copyDir(REAL_DIR, dir);
  return dir;
}

export function tamperJournal(dir: string, fn: (entries: unknown[]) => unknown[]): void {
  const p = join(dir, 'meta', '_journal.json');
  const j = JSON.parse(readFileSync(p, 'utf8')) as { entries: unknown[] };
  j.entries = fn(j.entries);
  writeFileSync(p, JSON.stringify(j, null, 2) + '\n');
}

export function tamperFile(dir: string, file: string, extraSql: string): void {
  writeFileSync(join(dir, file), readFileSync(join(dir, file), 'utf8') + extraSql);
}

export function hashOf(dir: string, file: string): string { return sha256Migration(readFileSync(join(dir, file), 'utf8')); }

export async function sql(pool: Pool, text: string, params: unknown[] = []): Promise<void> { await pool.query(text, params); }

export async function lineStillPresent(pool: Pool): Promise<boolean> {
  const r = await pool.query<{ r: string }>("select to_regclass('public.line') as r").catch(() => ({ rows: [{ r: null }] }));
  return String(r.rows[0]?.r ?? '') === 'line';
}

export async function journalRowCountNow(pool: Pool): Promise<number> {
  const c = await pool.query<{ c: string }>('select count(*)::text as c from drizzle.__drizzle_migrations').catch(() => ({ rows: [{ c: '0' }] }));
  return Number(c.rows[0]?.c ?? 0);
}

export interface NegCase { dir: string; pool: Pool; dbName: string }

export async function setupCase(n: number, desiredDb?: string): Promise<NegCase> {
  if (SKIP_NO_DB) throw new Error('SKIP: no connection config');
  const dir = copyCase(n);
  const dbName = desiredDb ?? await claimScratchDb();
  const url = `${MAINTENANCE_URL.replace(/\/[^/]*$/, '')}/${dbName}`;
  const pool = quietPool(url, 2);
  await cleanTarget(pool);
  process.env.DATABASE_URL = url;
  return { dir, pool, dbName };
}

export async function migratedPool(n: number, desired?: string): Promise<NegCase> {
  const c = await setupCase(n, desired);
  const { runMigrations } = await import('../../db/migrate.ts');
  const ok = await runMigrations(c.pool, REAL_DIR);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if ((ok as any).exitCode !== 0) throw new Error(`setupCase(${n}): миграции не накатились (exit ${(ok as any).exitCode})`);
  return c;
}

/** Снимок строк журнала БД: исходный порядок, без сортировки (§2.3; для «до/после» в 42-52). */
export async function journalSnapshot(pool: Pool): Promise<string> {
  const r = await pool.query<{ id: number; hash: string; created_at: string }>(
    'select id, hash, created_at from drizzle.__drizzle_migrations order by created_at, id'
  );
  return JSON.stringify(r.rows);
}
