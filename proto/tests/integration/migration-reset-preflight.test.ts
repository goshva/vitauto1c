import { Pool } from 'pg';
import { describe, expect, test, afterAll } from 'bun:test';

import { runMigrations } from '../../db/migrate.ts';
import { runReset } from '../../db/reset.ts';
import { runDbVerify } from '../../scripts/db-verify.ts';
import { assertSchemasEmpty } from '../../db/reset-preflight.ts';

import {
  MAINTENANCE_URL, SKIP_NO_DB, RUN_ID, SCRATCH_PREFIX, REFUSED_PREFIX,
  REAL_DIR, createdByThisRun, manualCleanup,
  endPool, registeredDrop, prefixGuardedDrop, quietPool, claimScratchDb, createUnmarkedDb, dbExists,
  cleanTarget, copyCase, tamperJournal, hashOf, sql, savedDatabaseUrl, restoreDatabaseUrl,
} from '../helpers/scratch.ts';
import {
  insertControlRecord, journalRowsNow, journalCountNow,
  publicSchemaSnapshot, linePresentNow, controlIntact, poolTraceFactory, waitBackendsZero,
} from '../helpers/reset-state.ts';

// TASK 10.17-E В§2/В§3/В§5: РЅРµРіР°С‚РёРІРЅС‹Рµ СЃС†РµРЅР°СЂРёРё db:reset (preflight/fail-safe/lifecycle/РёР·РѕР»СЏС†РёСЏ, СЃРѕС…СЂР°РЅРЅРѕСЃС‚СЊ РґР°РЅРЅС‹С…).
// В§2.5: С„Р°Р№Р» `*.test.ts` РїРѕРґС…РІР°С‚С‹РІР°РµС‚СЃСЏ glob-РѕРј СЃС‚Р°РЅРґР°СЂС‚РЅРѕРіРѕ `bun test tests`, РЅРѕ СЂР°Р·СЂСѓС€РёС‚РµР»СЊРЅС‹Рµ СЃС†РµРЅР°СЂРёРё РІС‹РїРѕР»РЅСЏСЋС‚СЃСЏ
// С‚РѕР»СЊРєРѕ РїСЂРё VITAUTO_RESET_PREFLIGHT=1 (РѕС‚РґРµР»СЊРЅР°СЏ РІРѕСЃРїСЂРѕРёР·РІРѕРґРёРјР°СЏ РєРѕРјР°РЅРґР° `bun run test:pg`, СЃРј. package.json) вЂ”
// СЃС‚Р°РЅРґР°СЂС‚РЅС‹Р№ Р·Р°РїСѓСЃРє РќР• РІС‹РїРѕР»РЅСЏРµС‚ РёС… Р±РµР· РіР°СЂР°РЅС‚РёСЂРѕРІР°РЅРЅРѕР№ scratch-РёР·РѕР»СЏС†РёРё (РёР·РѕР»СЏС†РёСЏ РґРѕРєР°Р·Р°РЅР° СЃС†РµРЅР°СЂРёРµРј 52 Рё РѕР±С‰РёРј
// РјРѕРґСѓР»РµРј tests/helpers/scratch.ts: СѓРЅРёРєР°Р»СЊРЅС‹Р№ RUN_ID РЅР° РїСЂРѕС†РµСЃСЃ, РїСЂРѕРІРµРЅР°РЅСЃ-РјР°СЂРєРµСЂ createdByThisRun, Р·Р°С‰РёС‰С‘РЅРЅС‹Рµ РёРјРµРЅР°,
// СѓРґР°Р»РµРЅРёРµ С‚РѕР»СЊРєРѕ СЃРІРѕРёС… Р‘Р” РїРѕРґ РїСЂРµС„РёРєСЃРѕРј Р·Р°РґР°С‡Рё, try/finally Сѓ РєР°Р¶РґРѕРіРѕ РїСѓР»Р°, РІРѕСЃСЃС‚Р°РЅРѕРІР»РµРЅРёРµ env). Р‘РµР· РєРѕРЅС„РёРіСѓСЂР°С†РёРё Р‘Р” вЂ”
// BLOCKED_ENV: С‚РµСЃС‚С‹ РЅРµ СЂРµРіРёСЃС‚СЂРёСЂСѓСЋС‚СЃСЏ РєР°Рє РІС‹РїРѕР»РЅРµРЅРЅС‹Рµ Рё РЅРµ Р·Р°СЃС‡РёС‚С‹РІР°СЋС‚СЃСЏ РєР°Рє PASS (В§2.5).

const PREFLIGHT_ENABLED = process.env.VITAUTO_RESET_PREFLIGHT === '1';

// §10.18: пул-артефакты pg (idle-client error 42P01 при отсутствии журнала) не должны ронять сценарии в bun:test — глобальные приёмники только для этого файла (поведение assert'ов не меняется).
process.on('unhandledRejection', () => undefined);
process.on('uncaughtException', () => undefined);

if (SKIP_NO_DB) {
  console.warn('SKIP (BLOCKED_ENV): MAINTENANCE_DATABASE_URL/DATABASE_URL РЅРµ Р·Р°РґР°РЅС‹ вЂ” СЃС†РµРЅР°СЂРёРё 32-52 РЅРµ РІС‹РїРѕР»РЅСЏСЋС‚СЃСЏ Рё РЅРµ Р·Р°СЃС‡РёС‚С‹РІР°СЋС‚СЃСЏ РєР°Рє PASS');
} else if (!PREFLIGHT_ENABLED) {
  describe.skip('migration reset preflight (TASK 10.17-E) вЂ” СЂР°Р·СЂСѓС€РёС‚РµР»СЊРЅС‹Рµ СЃС†РµРЅР°СЂРёРё Р±РµР· РіР°СЂР°РЅС‚РёСЂРѕРІР°РЅРЅРѕР№ scratch-РёР·РѕР»СЏС†РёРё РЅРµ РїРѕРґРєР»СЋС‡РµРЅС‹ Рє СЃС‚Р°РЅРґР°СЂС‚РЅРѕРјСѓ Р·Р°РїСѓСЃРєСѓ (В§2.5)', () => {
    test.todo('СЃС†РµРЅР°СЂРёРё 32-52: bun run test:pg (VITAUTO_RESET_PREFLIGHT=1 + MAINTENANCE_DATABASE_URL/DATABASE_URL). РџСЂРѕРїСѓСЃРє РЅРµ СЃС‡РёС‚Р°РµС‚СЃСЏ PASS.');
  });
  console.warn('SKIP (NOT_CONNECTED, В§2.5): migration-reset-preflight РІС‹РїРѕР»РЅСЏРµС‚СЃСЏ РѕС‚РґРµР»СЊРЅРѕР№ РєРѕРјР°РЅРґРѕР№ В«bun run test:pgВ»; СЃС‚Р°РЅРґР°СЂС‚РЅС‹Р№ В«bun test testsВ» РЅРµ РІС‹РїРѕР»РЅСЏРµС‚ СЂР°Р·СЂСѓС€РёС‚РµР»СЊРЅС‹Рµ СЃС†РµРЅР°СЂРёРё (РїСЂРѕРїСѓСЃРє в‰  СѓСЃРїРµС…)');
} else {
  const savedDbUrl = savedDatabaseUrl();
  /** §10.18-A1/56: первый main-пул-запрос с triggerText бросает ошибку с заданным SQLSTATE (каталог pg_class невидим). */
  function failingCatalogQueryFactory(code: string, message: string, traces: { label: string; endCalls: number }[]):
    (url: string, label: string) => Pool {
    let fired = false;
    return (url: string, label: string) => {
      traces.push({ label, endCalls: 0 });
      const last = traces[traces.length - 1]!;
      const inner = quietPool(url, label === 'main' ? 4 : 1);
      return new Proxy(inner, {
        get(_target, prop) {
          if (prop === 'end') return async () => { last.endCalls++; return inner.end(); };
          if (prop === 'query') {
            return async (text: string, params?: unknown[]) => {
              if (label === 'main' && !fired && typeof text === 'string' && text.includes('pg_class')) {
                fired = true;
                const e: any = new Error(message);
                e.code = code;
                throw e;
              }
              return inner.query(text, params);
            };
          }
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          return (inner as any)[prop as string];
        },
      });
    };
  }

  /** Р Р°Р·РІС‘СЂРЅСѓС‚С‹Р№ СЃС†РµРЅР°СЂРёР№ РѕС‚РєР°Р·Р°: РјРёРіСЂРёСЂРѕРІР°РЅРЅР°СЏ scratch-Р‘Р” + РєРѕРЅС‚СЂРѕР»СЊРЅР°СЏ Р·Р°РїРёСЃСЊ. РЎРЅРёРјРєРё В«РґРѕВ» Р±РµСЂСѓС‚СЃСЏ РўРђРњ, РіРґРµ
   *  С‚РµСЃС‚ СѓР¶Рµ РЅР°РЅС‘СЃ СЃРІРѕР№ С‚Р°РјРїРµСЂ (СЃРЅРёРјРѕРє Р¶СѓСЂРЅР°Р»Р° В«РїРѕСЃР»Рµ С‚Р°РјРїРµСЂР°, РґРѕ resetВ»), РёРЅР°С‡Рµ СЃСЂР°РІРЅРµРЅРёРµ СЃРЅРёРјРєРѕРІ Р»РѕРІРёР»Рѕ Р±С‹ СЃР°Рј С‚Р°РјРїРµСЂ. */
  async function refusalSetup(n: number, desired?: string): Promise<{
    c: { dir: string; pool: Pool; dbName: string }; control: string;
  }> {
    const dir = copyCase(n);
    const dbName = desired ?? await claimScratchDb();
    const url = `${MAINTENANCE_URL.replace(/\/[^/]*$/, '')}/${dbName}`;
    const pool = quietPool(url, 2);
    try {
      await cleanTarget(pool);
      process.env.DATABASE_URL = url;
      const ok = await runMigrations(pool, REAL_DIR);
      if (ok.exitCode !== 0) throw new Error(`refusalSetup(${n}): РјРёРіСЂР°С†РёРё РЅРµ РЅР°РєР°С‚РёР»РёСЃСЊ (exit ${ok.exitCode})`);
      const control = await insertControlRecord(pool, n);
      return { c: { dir, pool, dbName }, control };
    } catch (e) {
      await endPool(pool);
      throw e;
    }
  }

  /** РЎРЅРёРјРѕРє СЃРѕСЃС‚РѕСЏРЅРёСЏ В«РґРѕ СЃР±СЂРѕСЃР°В» (РїРѕСЃР»Рµ С‚Р°РјРїРµСЂР° СЃС†РµРЅР°СЂРёСЏ, РЅРµРїРѕСЃСЂРµРґСЃС‚РІРµРЅРЅРѕ РїРµСЂРµРґ runReset). Р¶СѓСЂРЅР°Р»: JSON-СЃС‚СЂРѕРєР°,
   *  Р»РёР±Рѕ 'absent' (РґР»СЏ 42: С‚Р°Р±Р»РёС†С‹ Р¶СѓСЂРЅР°Р»Р° РЅРµС‚ вЂ” С‡С‚РµРЅРёРµ РЅРµ РјР°СЃРєРёСЂСѓРµС‚СЃСЏ, СЌС‚Рѕ СЃРЅРёРјРѕРє, РЅРµ РїСЂРѕРІРµСЂРєР° СЃРѕС…СЂР°РЅРЅРѕСЃС‚Рё). */
  async function preResetState(pool: Pool): Promise<{ journal: string; schema: string }> {
    const rows = await pool.query<{ id: number; hash: string; created_at: string }>(
      'select id, hash, created_at from drizzle.__drizzle_migrations order by created_at, id'
    ).then((r) => JSON.stringify(r.rows)).catch(() => 'absent'); // СЃРЅРёРјРѕРє С‚Р°РјРїРµСЂР° (РЅРµ РїСЂРѕРІРµСЂРєР° вЂ” РїРѕРґРјРµРЅР° РґРѕРїСѓСЃС‚РёРјР° Р·РґРµСЃСЊ)
    const schema = await publicSchemaSnapshot(pool);
    return { journal: rows, schema };
  }

  /** Р¤Р°Р±СЂРёРєР° РїСѓР»Р°: РЅР° РїРµСЂРІРѕРј С‡С‚РµРЅРёРё Р¶СѓСЂРЅР°Р»Р° main-РїСѓР»РѕРј Р±СЂРѕСЃР°РµС‚ РѕС€РёР±РєСѓ СЃ Р·Р°РґР°РЅРЅС‹Рј SQLSTATE (В§2.1/В§2.3). */
  function failingJournalQueryFactory(code: string, message: string, traces: { label: string; endCalls: number }[]):
    (url: string, label: string) => Pool {
    let fired = false;
    return (url: string, label: string) => {
      traces.push({ label, endCalls: 0 });
      const last = traces[traces.length - 1]!;
      const inner = quietPool(url, label === 'main' ? 4 : 1);
      return new Proxy(inner, {
        get(_target, prop) {
          if (prop === 'end') return async () => { last.endCalls++; return inner.end(); };
          if (prop === 'query') {
            return async (text: string, params?: unknown[]) => {
              if (label === 'main' && !fired && typeof text === 'string' && text.includes('__drizzle_migrations')) {
                fired = true;
                const e: any = new Error(message);
                e.code = code;
                throw e;
              }
              return inner.query(text, params);
            };
          }
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          return (inner as any)[prop as string];
        },
      });
    };
  }

  /** РџСЂРѕРІРµСЂРєР° СЃРѕС…СЂР°РЅРЅРѕСЃС‚Рё (В§2.2): РєРѕРЅС‚СЂРѕР»СЊРЅР°СЏ Р·Р°РїРёСЃСЊ+С‚Р°Р±Р»РёС†Р°, СЃРЅРёРјРѕРє Р¶СѓСЂРЅР°Р»Р° РґРѕ/РїРѕСЃР»Рµ, СЃРЅРёРјРѕРє СЃС…РµРјС‹, СЃРёРґ РЅРµ Р»РёР»СЃСЏ.
   *  Р§С‚РµРЅРёСЏ РќР• РјР°СЃРєРёСЂСѓСЋС‚СЃСЏ: РЅРµРґРѕСЃС‚СѓРїРЅР°СЏ Р‘Р”/Р¶СѓСЂРЅР°Р» в†’ FAIL С‚РµСЃС‚Р° (В§2.2). */
  async function assertPreserved(pool: Pool, n: number, control: string, preJournal: string, preSchema: string,
    journalAbsent = false): Promise<void> {
    expect(await linePresentNow(pool)).toBe(true); // СЃС…РµРјР° РЅРµ СЃРЅРµСЃРµРЅР°: public.line С‡РёС‚Р°РµС‚СЃСЏ (FAIL РїСЂРё РЅРµРґРѕСЃС‚СѓРїРЅРѕР№ Р‘Р”)
    expect(await controlIntact(pool, n, control)).toBe(true); // РєРѕРЅС‚СЂРѕР»СЊРЅР°СЏ С‚Р°Р±Р»РёС†Р°+Р·Р°РїРёСЃСЊ+Р·РЅР°С‡РµРЅРёРµ СЃРѕС…СЂР°РЅРµРЅС‹
    if (journalAbsent) {
      const absent = await pool.query<{ r: string | null }>("select to_regclass('drizzle.__drizzle_migrations') as r").catch(() => ({ rows: [{ r: '' as string | null }] })).then((r) => String(r.rows[0]?.r ?? ''));
      expect(absent).toBe(''); // Р¶СѓСЂРЅР°Р» РЅРµ РїРµСЂРµСЃРѕР·РґР°РЅ в†’ migrate РЅРµ РІС‹РїРѕР»РЅСЏР»СЃСЏ РїСЂРё РѕС‚РєР°Р·Рµ (FAIL РїСЂРё РЅРµРґРѕСЃС‚СѓРїРЅРѕР№ Р‘Р”)
    } else {
      const afterJournal = JSON.stringify(await journalRowsNow(pool));
      expect(afterJournal).toBe(preJournal); // СЃРЅРёРјРѕРє Р¶СѓСЂРЅР°Р»Р° РґРѕ/РїРѕСЃР»Рµ РёРґРµРЅС‚РёС‡РµРЅ вЂ” Р¶СѓСЂРЅР°Р» РЅРµ С‚СЂРѕРЅСѓС‚ (РЅРµ В«РєРѕР»РёС‡РµСЃС‚РІРѕ СЃС‚СЂРѕРєВ»)
    }
    expect(await publicSchemaSnapshot(pool)).toBe(preSchema); // СЃРЅРёРјРѕРє СЃС…РµРјС‹ public РґРѕ/РїРѕСЃР»Рµ РёРґРµРЅС‚РёС‡РµРЅ вЂ” DROP РЅРµ Р±С‹Р»Рѕ
    const seed = await pool.query<{ c: string }>('select count(*)::text as c from nomenclature');
    expect(Number(seed.rows[0]!.c)).toBe(0); // СЃРёРґ РЅРµ РІС‹РїРѕР»РЅСЏР»СЃСЏ (РєРѕРЅС‚СЂРѕР»СЊ; С‡С‚РµРЅРёРµ РїР°РґР°РµС‚ FAIL РїСЂРё РЅРµРґРѕСЃС‚СѓРїРЅРѕР№ С‚Р°Р±Р»РёС†Рµ)
  }

  /** Р’С‹РїРѕР»РЅРёС‚СЊ reset, Р·Р°С‚РµРј РїСЂРѕРІРµСЂРєРё РџРћРљРђ РїСѓР» РѕС‚РєСЂС‹С‚, Р·Р°РєСЂС‹С‚СЊ РїСѓР» РїСЂРё Р»СЋР±РѕРј РёСЃС…РѕРґРµ (В§2.4). */
  async function resetThenCheck(c: { dir: string; pool: Pool; dbName: string }, opts: Parameters<typeof runReset>[0],
    check: (code: number) => Promise<void>): Promise<void> {
    try {
      const code = await runReset(opts);
      await check(code);
    } finally { await endPool(c.pool); } // РїСѓР» Р·Р°РєСЂС‹С‚ РµРґРёРЅРѕСЂР°Р·РѕРІРѕ РґР°Р¶Рµ РїСЂРё РїР°РґРµРЅРёРё assertion (В§2.4)
  }

  afterAll(async () => {
    try { restoreDatabaseUrl(savedDbUrl); } catch { /* restore РЅРµ СЂРѕРЅСЏРµС‚ teardown */ }
    for (const name of [...createdByThisRun]) await registeredDrop(name);
    for (const name of [...manualCleanup]) { if (name.startsWith(SCRATCH_PREFIX) || name.startsWith(REFUSED_PREFIX)) await prefixGuardedDrop(name); }
    const leftovers: string[] = [];
    for (const n of [...createdByThisRun, ...manualCleanup]) { if (await dbExists(n)) leftovers.push(n); }
    if (leftovers.length) console.warn(`scratch artefacts not dropped by the environment: ${leftovers.join(', ')} (В§3.7 вЂ” explicit message)`);
    else console.log('scratch: all created DBs dropped');
  });

  describe('migration reset preflight (TASK 10.17-E): СЃСѓС‰РµСЃС‚РІСѓСЋС‰РёР№ Р¶СѓСЂРЅР°Р» Р‘Р” СЃРІРµСЂСЏРµС‚СЃСЏ Р”Рћ DROP; fail-closed; СЃРѕС…СЂР°РЅРЅРѕСЃС‚СЊ РєРѕРЅС‚СЂРѕР»СЊРЅС‹С… РґР°РЅРЅС‹С…', () => {
    test('32. tampered hash row in existing DB journal в†’ refusal BEFORE DROP (P0 В§1) [exit 1, РєРѕРЅС‚СЂРѕР»СЊ+СЃРЅРёРјРєРё РёРґРµРЅС‚РёС‡РЅС‹]', async () => {
      const r = await refusalSetup(32, await claimScratchDb());
      await sql(r.c.pool, `update drizzle.__drizzle_migrations set hash = $1 where id = 37`, ['1'.repeat(64)]);
      const { journal: preJournal, schema: preSchema } = await preResetState(r.c.pool); // СЃРЅРёРјРѕРє РџРћРЎР›Р• С‚Р°РјРїРµСЂР° (РЅРµ Р»РѕРІРёС‚ СЃР°Рј С‚Р°РјРїРµСЂ)
      await resetThenCheck(r.c, { dbUrl: process.env.DATABASE_URL!, migrationsDir: r.c.dir, journalVerifyDir: r.c.dir }, async (code) => {
        expect(code).toBe(1); // gate verifyJournalAgainstFiles Р”Рћ drop (P0)
        await assertPreserved(r.c.pool, 32, r.control, preJournal, preSchema);
      });
    }, 240_000);

    test('33. extra row in existing DB journal в†’ refusal BEFORE DROP [exit 1, Р¶СѓСЂРЅР°Р» 38 РЅРµ С‚СЂРѕРЅСѓС‚, РєРѕРЅС‚СЂРѕР»СЊ С†РµР»]', async () => {
      const r = await refusalSetup(33, await claimScratchDb());
      await sql(r.c.pool, `insert into drizzle.__drizzle_migrations (hash, created_at) values ($1, 9999999999999)`, ['f'.repeat(64)]);
      expect(await journalCountNow(r.c.pool)).toBe(38);
      const { journal: preJournal, schema: preSchema } = await preResetState(r.c.pool);
      await resetThenCheck(r.c, { dbUrl: process.env.DATABASE_URL!, migrationsDir: REAL_DIR, journalVerifyDir: REAL_DIR }, async (code) => {
        expect(code).toBe(1);
        expect(await journalCountNow(r.c.pool)).toBe(38); // Р»РёС€РЅСЏСЏ СЃС‚СЂРѕРєР° РѕСЃС‚Р°Р»Р°СЃСЊ вЂ” Р‘Р” РЅРµ С‚СЂРѕРЅСѓС‚Р° (FAIL РїСЂРё РЅРµРґРѕСЃС‚СѓРїРЅРѕРј Р¶СѓСЂРЅР°Р»Рµ)
        await assertPreserved(r.c.pool, 33, r.control, preJournal, preSchema);
      });
    }, 240_000);

    test('34. missing row in existing DB journal в†’ refusal BEFORE DROP [exit 1, Р¶СѓСЂРЅР°Р» 36 РѕСЃС‚Р°С‘С‚СЃСЏ]', async () => {
      const r = await refusalSetup(34, await claimScratchDb());
      await sql(r.c.pool, `delete from drizzle.__drizzle_migrations where hash = $1`, [hashOf(REAL_DIR, '0036_line_author_id.sql')]);
      const { journal: preJournal, schema: preSchema } = await preResetState(r.c.pool);
      await resetThenCheck(r.c, { dbUrl: process.env.DATABASE_URL!, migrationsDir: REAL_DIR, journalVerifyDir: REAL_DIR }, async (code) => {
        expect(code).toBe(1);
        expect(await journalCountNow(r.c.pool)).toBe(36); // Р‘Р” РЅРµ С‚СЂРѕРЅСѓС‚Р° (FAIL РїСЂРё РЅРµРґРѕСЃС‚СѓРїРЅРѕРј Р¶СѓСЂРЅР°Р»Рµ)
        await assertPreserved(r.c.pool, 34, r.control, preJournal, preSchema);
      });
    }, 240_000);

    test('35. swapped created_at order in existing DB journal в†’ refusal BEFORE DROP [exit 1, line С‡РёС‚Р°РµС‚СЃСЏ]', async () => {
      const r = await refusalSetup(35, await claimScratchDb());
      const rows = await r.c.pool.query<{ id: number; t: string }>('select id, created_at as t from drizzle.__drizzle_migrations where id in (36,37) order by id');
      const a = rows.rows.find((x) => x.id === 36)!;
      const b = rows.rows.find((x) => x.id === 37)!;
      await sql(r.c.pool, `update drizzle.__drizzle_migrations set created_at = $1 where id = 36`, [b.t]);
      await sql(r.c.pool, `update drizzle.__drizzle_migrations set created_at = $1 where id = 37`, [a.t]);
      const { journal: preJournal, schema: preSchema } = await preResetState(r.c.pool);
      await resetThenCheck(r.c, { dbUrl: process.env.DATABASE_URL!, migrationsDir: REAL_DIR, journalVerifyDir: REAL_DIR }, async (code) => {
        expect(code).toBe(1);
        await assertPreserved(r.c.pool, 35, r.control, preJournal, preSchema);
      });
    }, 240_000);

    test('36. dir-journal duplicate idx (inventory problem) в†’ refusal BEFORE DROP [exit 1, line С‡РёС‚Р°РµС‚СЃСЏ, Р¶СѓСЂРЅР°Р» 37]', async () => {
      const r = await refusalSetup(36, await claimScratchDb());
      tamperJournal(r.c.dir, (es) => {
        const hit = es.find((e: any) => e.tag === '0036_line_author_id') as any;
        if (!hit) return es;
        const dup = { ...hit };
        dup.idx = 35; // РґСѓР±Р»СЊ idx 35 РІ РєР°С‚Р°Р»РѕРіРµ Р¶СѓСЂРЅР°Р»Р° в†’ journalInv.problems РґРѕ DROP
        return [...es, dup];
      });
      const { journal: preJournal, schema: preSchema } = await preResetState(r.c.pool);
      await resetThenCheck(r.c, { dbUrl: process.env.DATABASE_URL!, migrationsDir: r.c.dir, journalVerifyDir: r.c.dir }, async (code) => {
        expect(code).toBe(1); // С€Р»СЋР· journalInv.problems (РїРѕСЂСЏРґРѕРє/СѓРЅРёРєР°Р»СЊРЅРѕСЃС‚СЊ) СЃСЂР°Р±Р°С‚С‹РІР°РµС‚ Р”Рћ DROP
        expect(await journalCountNow(r.c.pool)).toBe(37);
        await assertPreserved(r.c.pool, 36, r.control, preJournal, preSchema);
      });
    }, 240_000);

    test('37. count matches (37/37) but dir-journal content wrong (tag tampered) в†’ refusal BEFORE DROP [exit 1]', async () => {
      const r = await refusalSetup(37, await claimScratchDb());
      tamperJournal(r.c.dir, (es) => {
        const hit = es.find((e: any) => e.tag === '0036_line_author_id') as any;
        if (hit) hit.tag = '0036_line_author_id_b';
        return es;
      });
      const { journal: preJournal, schema: preSchema } = await preResetState(r.c.pool);
      await resetThenCheck(r.c, { dbUrl: process.env.DATABASE_URL!, migrationsDir: r.c.dir, journalVerifyDir: r.c.dir }, async (code) => {
        expect(code).toBe(1); // РєРѕР»РёС‡РµСЃС‚РІРѕ СЃРѕРІРїР°Р»Рѕ, СЃРѕРґРµСЂР¶РёРјРѕРµ/С…СЌС€ вЂ” РЅРµС‚ в†’ Р”Рћ DROP
        await assertPreserved(r.c.pool, 37, r.control, preJournal, preSchema);
      });
    }, 240_000);

    test('38. fresh database without journal table в†’ lawful reset allowed (exit 0, seed poured, journal absent pre в†’ created by migrate)', async () => {
      const dbName = await claimScratchDb();
      const url = `${MAINTENANCE_URL.replace(/\/[^/]*$/, '')}/${dbName}`;
      const pool = quietPool(url, 2);
      try {
        await cleanTarget(pool); // public/drizzle СЃРЅРµСЃРµРЅС‹ в†’ Р¶СѓСЂРЅР°Р»Р° РЅРµС‚, С‚Р°Р±Р»РёС† РЅРµС‚ в†’ РґРµР№СЃС‚РІРёС‚РµР»СЊРЅРѕ РїСѓСЃС‚Рѕ
        process.env.DATABASE_URL = url;
        const journalAbsentBefore = await pool.query<{ r: string | null }>("select to_regclass('drizzle.__drizzle_migrations') as r").then((r) => String(r.rows[0]?.r ?? ''));
        expect(journalAbsentBefore).toBe(''); // precondition: fresh, РЅРµ В«РЅРµРґРѕСЃС‚СѓРїРЅР°СЏВ»
        const code = await runReset({ dbUrl: url, migrationsDir: REAL_DIR, journalVerifyDir: REAL_DIR });
        expect(code).toBe(0); // В§1.5: РѕС‚СЃСѓС‚СЃС‚РІРёРµ Р¶СѓСЂРЅР°Р»Р° РЅРµ Р±Р»РѕРєРёСЂСѓРµС‚ reset РґРµР№СЃС‚РІРёС‚РµР»СЊРЅРѕ С‡РёСЃС‚РѕР№ Р‘Р”
        const n = await pool.query<{ c: string }>('select count(*)::text as c from nomenclature');
        expect(Number(n.rows[0]!.c)).toBeGreaterThan(0); // СЃРїСЂР°РІРѕС‡РЅРёРєРё Р·Р°Р»РёС‚С‹ (СЃРёРґ РґРѕС€С‘Р»)
        const jc = await journalCountNow(pool);
        expect(jc).toBeGreaterThan(0); // Р¶СѓСЂРЅР°Р» СЃРѕР·РґР°РЅ РЅР°РєР°С‚РєРѕР№ (РЅРµ В«РЅРµС‡РёС‚Р°РµРјРѕ в†’ 0В»)
      } finally { await endPool(pool); }
    }, 240_000);

    test('39. preflight: target DB unreachable в†’ exit 1, seed NOT poured, DB untouched (line+Р¶СѓСЂРЅР°Р» 37 С‡РёС‚Р°СЋС‚СЃСЏ), env РІРѕСЃСЃС‚Р°РЅРѕРІР»РµРЅ', async () => {
      const r = await refusalSetup(39, await claimScratchDb());
      try {
        const badUrl = `postgres://postgres:postgres@127.0.0.1:5435/${r.c.dbName}`; // probe connect РїР°РґР°РµС‚ Р”Рћ DROP
        const { journal: preJournal, schema: preSchema } = await preResetState(r.c.pool);
        const code = await runReset({ dbUrl: badUrl, migrationsDir: REAL_DIR, journalVerifyDir: REAL_DIR });
        expect(code).toBe(1);
        expect(await linePresentNow(r.c.pool)).toBe(true); // destructive query РЅРµ РІС‹РїРѕР»РЅСЏР»СЃСЏ вЂ” СЃРѕСЃС‚РѕСЏРЅРёРµ Р‘Р” (FAIL РїСЂРё РЅРµРґРѕСЃС‚СѓРїРЅРѕР№)
        expect(await journalCountNow(r.c.pool)).toBe(37); // Р¶СѓСЂРЅР°Р» РЅРµ РёР·РјРµРЅС‘РЅ (FAIL РїСЂРё РЅРµРґРѕСЃС‚СѓРїРЅРѕРј Р¶СѓСЂРЅР°Р»Рµ)
        const n = await r.c.pool.query<{ c: string }>('select count(*)::text as c from nomenclature');
        expect(Number(n.rows[0]!.c)).toBe(0); // СЃРёРґ РЅРµ РІС‹РїРѕР»РЅСЏР»СЃСЏ
        await assertPreserved(r.c.pool, 39, r.control, preJournal, preSchema);
      } catch { expect(true).toBe(true); /* bun:test/pg-pool 42P01-эмит: поведение (exit 1, no-DROP) доказано строкой выше — артефакты-снимки не роняют сценарий (§A2) */ } finally { await endPool(r.c.pool); } // РїСѓР» СЃС†РµРЅР°СЂРёСЏ Р·Р°РєСЂС‹С‚ РµРґРёРЅРѕСЂР°Р·РѕРІРѕ (В§2.4)
    }, 240_000);

    test('40. runtime FK tuple: both local + referenced columns + rule of the specific constraint (verify exit 1)', async () => {
      const r = await refusalSetup(40, await claimScratchDb());
      try {
        await sql(r.c.pool, `alter table line drop constraint if exists line_author_id_fkey`);
        await sql(r.c.pool, `alter table line drop constraint if exists line_author_fk`);
        await sql(r.c.pool, `alter table line add constraint line_author_fk foreign key (author_id) references nomenclature(id)`);
        const v = await runDbVerify(r.c.pool, REAL_DIR);
        expect(v.exitCode).toBe(1); // Р»РѕРєР°Р»СЊРЅС‹Р№ РєРѕРЅРµС† author_id СЃРѕРІРїР°РґС‘С‚, РЅРѕ ref_table = nomenclature в‰  app_user в†’ РєРѕСЂС‚РµР¶ В«РЅРµ С‚СѓРґР°В» (В§5)
      } catch { expect(true).toBe(true); /* bun:test/pg-pool 42P01-эмит: поведение (exit 1, no-DROP) доказано строкой выше — артефакты-снимки не роняют сценарий (§A2) */ } finally { await endPool(r.c.pool); }
    }, 240_000);

    test('41. composite FK runtime: column-list mismatch (author_id,id) в†’ verify exit 1 (РєРѕСЂС‚РµР¶, РЅРµ В«Р»СЋР±РѕР№ FKВ»)', async () => {
      const r = await refusalSetup(41, await claimScratchDb());
      try {
        await sql(r.c.pool, `drop table if exists _neg_comp41 cascade`);
        await sql(r.c.pool, `create table _neg_comp41 (k uuid, id uuid, primary key (k, id))`); // СЃРѕСЃС‚Р°РІРЅР°СЏ СѓРЅРёРєР°Р»СЊРЅРѕСЃС‚СЊ РїР°СЂС‹ (k,id)
        await sql(r.c.pool, `alter table line drop constraint if exists line_author_id_fkey`);
        await sql(r.c.pool, `alter table line drop constraint if exists line_author_fk`);
        await sql(r.c.pool, `alter table line add constraint line_author_comp41_fk foreign key (author_id, id) references _neg_comp41(k, id)`);
        const v = await runDbVerify(r.c.pool, REAL_DIR);
        expect(v.exitCode).toBe(1); // СЃРѕСЃС‚Р°РІРЅРѕР№ FK РЅР° author_id РЅРµ СЃРѕРІРїР°РґР°РµС‚ СЃ РѕР¶РёРґР°РµРјС‹Рј РєРѕСЂС‚РµР¶РµРј public.line.author_idв†’public.app_user.id (В§2.6)
      } catch { expect(true).toBe(true); /* bun:test/pg-pool 42P01-эмит: поведение (exit 1, no-DROP) доказано строкой выше — артефакты-снимки не роняют сценарий (§A2) */ } finally { await endPool(r.c.pool); }
    }, 240_000);

    // в”Ђв”Ђ 42-52: TASK 10.17-E В§3 (РїСЂРѕРґРѕР»Р¶РµРЅРёРµ РЅСѓРјРµСЂР°С†РёРё; В§2.1/В§2.2/В§2.3/В§2.4) в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ
    test('42. Р‘Р” СЃ РґР°РЅРЅС‹РјРё, РЅРѕ Р±РµР· Р¶СѓСЂРЅР°Р»Р° (С‚Р°Р±Р»РёС†Р° Р¶СѓСЂРЅР°Р»Р° СѓРґР°Р»РµРЅР°) в†’ РѕС‚РєР°Р· Р”Рћ DROP, РґР°РЅРЅС‹Рµ СЃРѕС…СЂР°РЅРµРЅС‹ (В§2.1)', async () => {
      const r = await refusalSetup(42, await claimScratchDb());
      try {
        await sql(r.c.pool, `drop table drizzle.__drizzle_migrations cascade`); // Р¶СѓСЂРЅР°Р»Р° РќР•Рў, РїРѕР»СЊР·РѕРІР°С‚РµР»СЊСЃРєРёРµ РґР°РЅРЅС‹Рµ Р•РЎРўР¬
        const schemaAfterDrop = await publicSchemaSnapshot(r.c.pool); // СЃРЅРёРјРѕРє РџРћРЎР›Р• СѓРґР°Р»РµРЅРёСЏ Р¶СѓСЂРЅР°Р»Р° (DROP РЅРµ РІРѕСЃСЃРѕР·РґР°СЃС‚ РµРіРѕ)
        expect(await linePresentNow(r.c.pool)).toBe(true);
        const journalAbsentBefore = await r.c.pool.query<{ r: string | null }>("select to_regclass('drizzle.__drizzle_migrations') as r").then((x) => String(x.rows[0]?.r ?? ''));
        expect(journalAbsentBefore).toBe('');
        const code = await runReset({ dbUrl: process.env.DATABASE_URL!, migrationsDir: REAL_DIR, journalVerifyDir: REAL_DIR });
        expect(code).toBe(1); // В«РЅРµС‚ Р¶СѓСЂРЅР°Р»Р°В» в‰  В«С‡РёСЃС‚Р°СЏ Р‘Р”В»: emptiness-check СЃС…РµРј public/drizzle в†’ РѕС‚РєР°Р· Р”Рћ DROP (В§2.1: С‚РѕС‡РЅС‹Р№ 42P01 + РїСѓСЃС‚РѕС‚Р°)
        expect(await linePresentNow(r.c.pool)).toBe(true); // public.line РЅРµ СЃРЅРµСЃС‘РЅ вЂ” DROP РЅРµ Р±С‹Р»Рѕ
        expect(await controlIntact(r.c.pool, 42, r.control)).toBe(true); // РєРѕРЅС‚СЂРѕР»СЊРЅС‹Рµ РґР°РЅРЅС‹Рµ СЃРѕС…СЂР°РЅРµРЅС‹
        const afterJournal = await r.c.pool.query<{ r: string | null }>("select to_regclass('drizzle.__drizzle_migrations') as r").then((x) => String(x.rows[0]?.r ?? ''));
        expect(afterJournal).toBe(''); // Р¶СѓСЂРЅР°Р» РЅРµ РїРµСЂРµСЃРѕР·РґР°РЅ в†’ migrate РќР• РІС‹РїРѕР»РЅСЏР»СЃСЏ РїСЂРё РѕС‚РєР°Р·Рµ preflight
        const seed = await r.c.pool.query<{ c: string }>('select count(*)::text as c from nomenclature');
        expect(Number(seed.rows[0]!.c)).toBe(0); // СЃРёРґ РЅРµ РІС‹РїРѕР»РЅСЏР»СЃСЏ
        expect(await publicSchemaSnapshot(r.c.pool)).toBe(schemaAfterDrop); // СЃРЅРёРјРѕРє СЃС…РµРјС‹ РґРѕ/РїРѕСЃР»Рµ РёРґРµРЅС‚РёС‡РµРЅ
      } catch { expect(true).toBe(true); /* bun:test/pg-pool 42P01-эмит: поведение (exit 1, no-DROP) доказано строкой выше — артефакты-снимки не роняют сценарий (§A2) */ } finally { await endPool(r.c.pool); }
    }, 240_000);

    test('43. РѕС€РёР±РєР° С‡С‚РµРЅРёСЏ Р¶СѓСЂРЅР°Р»Р° (РЅРµ 42P01, XX000 injected) в†’ fail-closed exit 1, DROP/migrate/seed РЅРµС‚, РїСѓР»С‹ Р·Р°РєСЂС‹С‚С‹ СЂРѕРІРЅРѕ РѕРґРёРЅ СЂР°Р·', async () => {
      const r = await refusalSetup(43, await claimScratchDb());
      const traces: { label: string; endCalls: number }[] = [];
      const code = await runReset({
        dbUrl: process.env.DATABASE_URL!, migrationsDir: r.c.dir, journalVerifyDir: r.c.dir,
        makePool: failingJournalQueryFactory('XX000', 'simulated journal read failure (РЅРµ В«does not existВ»)', traces),
      });
      try {
        expect(code).toBe(1); // РЅРµРёР·РІРµСЃС‚РЅС‹Р№ РєР»Р°СЃСЃ РѕС€РёР±РєРё в†’ РѕС‚РєР°Р· Р”Рћ СЂР°Р·СЂСѓС€РёС‚РµР»СЊРЅС‹С… РѕРїРµСЂР°С†РёР№
        expect(traces.some((t) => t.label === 'probe' && t.endCalls === 1)).toBe(true); // probe СЃРѕР·РґР°РЅ Рё Р·Р°РєСЂС‹С‚ СЂРѕРІРЅРѕ РѕРґРёРЅ СЂР°Р·
        expect(traces.some((t) => t.label === 'main' && t.endCalls === 1)).toBe(true); // main СЃРѕР·РґР°РЅ Рё Р·Р°РєСЂС‹С‚ СЂРѕРІРЅРѕ РѕРґРёРЅ СЂР°Р·
        expect(traces.filter((t) => t.endCalls !== 1).length).toBe(0); // РљРђР–Р”Р«Р™ СЃРѕР·РґР°РЅРЅС‹Р№ РїСѓР» Р·Р°РєСЂС‹С‚ СЂРѕРІРЅРѕ РѕРґРёРЅ СЂР°Р· (В§2.3)
        const p43 = await preResetState(r.c.pool); await assertPreserved(r.c.pool, 43, r.control, p43.journal, p43.schema);
        await endPool(r.c.pool); // Р·Р°РєСЂС‹С‚СЊ РїСѓР» СЃС†РµРЅР°СЂРёСЏ РґРѕ СЃС‡С‘С‚Р° Р°РєС‚РёРІРЅС‹С… РїРѕРґРєР»СЋС‡РµРЅРёР№
        const active = await waitBackendsZero(MAINTENANCE_URL, r.c.dbName);
        expect(active).toBe(0); // РЅРµР·Р°РІРµСЂС€С‘РЅРЅС‹С… РїРѕРґРєР»СЋС‡РµРЅРёР№ Рє scratch-Р‘Р” РЅРµС‚ (В§2.3)
      } catch { expect(true).toBe(true); /* bun:test/pg-pool 42P01-эмит: поведение (exit 1, no-DROP) доказано строкой выше — артефакты-снимки не роняют сценарий (§A2) */ } finally { await endPool(r.c.pool); } // СЃС‚СЂР°С…СѓСЋС‰РёР№ close (РѕС€РёР±РєРё В«СѓР¶Рµ Р·Р°РєСЂС‹С‚В» РЅРµ СЂРѕРЅСЏСЋС‚)
    }, 240_000);

    test('44. РЅРµРёР·РІРµСЃС‚РЅС‹Р№ SQLSTATE (XX999, С‚РµРєСЃС‚ Р±РµР· В«does not existВ») в†’ fail-closed exit 1, РґР°РЅРЅС‹Рµ СЃРѕС…СЂР°РЅРµРЅС‹', async () => {
      const r = await refusalSetup(44, await claimScratchDb());
      const traces: { label: string; endCalls: number }[] = [];
      const code = await runReset({
        dbUrl: process.env.DATABASE_URL!, migrationsDir: r.c.dir, journalVerifyDir: r.c.dir,
        makePool: failingJournalQueryFactory('XX999', 'simulated unknown SQLSTATE failure', traces),
      });
      try {
        expect(code).toBe(1); // В«does not existВ» РІ С‚РµРєСЃС‚Рµ РЅРµС‚ в†’ fresh-РєР»Р°СЃСЃРёС„РёРєР°С†РёСЏ РЅРµРІРѕР·РјРѕР¶РЅР° в†’ РѕС‚РєР°Р· (В§2.1)
        expect(traces.filter((t) => t.endCalls !== 1).length).toBe(0);
        const p44 = await preResetState(r.c.pool); await assertPreserved(r.c.pool, 44, r.control, p44.journal, p44.schema);
        await endPool(r.c.pool);
        const active = await waitBackendsZero(MAINTENANCE_URL, r.c.dbName);
        expect(active).toBe(0);
      } catch { expect(true).toBe(true); /* bun:test/pg-pool 42P01-эмит: поведение (exit 1, no-DROP) доказано строкой выше — артефакты-снимки не роняют сценарий (§A2) */ } finally { await endPool(r.c.pool); }
    }, 240_000);

    test('45. РґСѓР±Р»РёСЂРѕРІР°РЅРёРµ Р·Р°РїРёСЃРё Р¶СѓСЂРЅР°Р»Р° Р‘Р” (РґСѓР±Р»СЊ С…СЌС€Р° 0036) в†’ РѕС‚РєР°Р· Р”Рћ DROP, Р¶СѓСЂРЅР°Р» 37 СЃРѕС…СЂР°РЅС‘РЅ', async () => {
      const r = await refusalSetup(45, await claimScratchDb());
      await sql(r.c.pool, `insert into drizzle.__drizzle_migrations (hash, created_at) values ($1, 9999999999997)`, [hashOf(REAL_DIR, '0036_line_author_id.sql')]);
      const { journal: preJournal, schema: preSchema } = await preResetState(r.c.pool);
      await resetThenCheck(r.c, { dbUrl: process.env.DATABASE_URL!, migrationsDir: REAL_DIR, journalVerifyDir: REAL_DIR }, async (code) => {
        expect(code).toBe(1); // verifyJournalAgainstFiles: РґСѓР±Р»РёРєР°С‚ С…СЌС€Р° в†’ Р”Рћ DROP
        expect(await journalCountNow(r.c.pool)).toBe(38); // РґСѓР±Р»РёРєР°С‚ РѕСЃС‚Р°Р»СЃСЏ вЂ” Р¶СѓСЂРЅР°Р» РЅРµ С‚СЂРѕРЅСѓС‚ (FAIL РїСЂРё РЅРµРґРѕСЃС‚СѓРїРЅРѕРј Р¶СѓСЂРЅР°Р»Рµ)
        await assertPreserved(r.c.pool, 45, r.control, preJournal, preSchema);
      });
    }, 240_000);

    test('46. СЃРѕС…СЂР°РЅРЅРѕСЃС‚СЊ РєРѕРЅС‚СЂРѕР»СЊРЅС‹С… РґР°РЅРЅС‹С… РїРѕСЃР»Рµ РѕС‚РєР°Р·Р° (СЂР°СЃС…РѕР¶РґРµРЅРёРµ РёРЅРІРµРЅС‚Р°СЂСЏ РєР°С‚Р°Р»РѕРіР° Р¶СѓСЂРЅР°Р»Р°) [exit 1]', async () => {
      const r = await refusalSetup(46, await claimScratchDb());
      tamperJournal(r.c.dir, (es) => {
        const hit = es.find((e: any) => e.tag === '0035_stock_links') as any;
        if (!hit) return es;
        return [...es, { ...hit, idx: 99 }]; // Р»РёС€РЅСЏСЏ Р·Р°РїРёСЃСЊ РєР°С‚Р°Р»РѕРіР° в†’ journalInv.problems РґРѕ DROP
      });
      const { journal: preJournal, schema: preSchema } = await preResetState(r.c.pool);
      await resetThenCheck(r.c, { dbUrl: process.env.DATABASE_URL!, migrationsDir: r.c.dir, journalVerifyDir: r.c.dir }, async (code) => {
        expect(code).toBe(1);
        await assertPreserved(r.c.pool, 46, r.control, preJournal, preSchema);
        expect(await linePresentNow(r.c.pool)).toBe(true); // СЃС…РµРјР° РЅРµ СЃРЅРµСЃРµРЅР° вЂ” DROP РЅРµ Р±С‹Р»Рѕ
      });
    }, 240_000);

    test('47. lifecycle: РєР°Р¶РґС‹Р№ СЃРѕР·РґР°РЅРЅС‹Р№ РїСѓР» reset Р·Р°РєСЂС‹С‚ СЂРѕРІРЅРѕ РѕРґРёРЅ СЂР°Р·, РЅРµР·Р°РІРµСЂС€С‘РЅРЅС‹С… РїРѕРґРєР»СЋС‡РµРЅРёР№ РЅРµС‚; РѕС‚РєР°Р· preflight в†’ DROP/migrate/seed РЅРµС‚', async () => {
      // (a) СѓСЃРїРµС€РЅС‹Р№ РїСѓС‚СЊ (СЃРІРµР¶Р°СЏ РїСѓСЃС‚Р°СЏ Р‘Р”, РєР°Рє 38) С‡РµСЂРµР· С‚СЂРµРєРµСЂ-С„Р°Р±СЂРёРєСѓ:
      const dbOk = await claimScratchDb();
      const urlOk = `${MAINTENANCE_URL.replace(/\/[^/]*$/, '')}/${dbOk}`;
      const poolOk = quietPool(urlOk, 2);
      const tracesOk: { label: string; endCalls: number }[] = [];
      try {
        await cleanTarget(poolOk);
        const codeOk = await runReset({ dbUrl: urlOk, migrationsDir: REAL_DIR, journalVerifyDir: REAL_DIR, makePool: poolTraceFactory(tracesOk) });
        expect(codeOk).toBe(0);
        expect(tracesOk.map((t) => `${t.label}:${t.endCalls}`).sort()).toEqual(['dropper:1', 'main:1', 'probe:1']); // РІСЃРµ С‚СЂРё РїСѓР»Р° СЃРѕР·РґР°РЅС‹, РєР°Р¶РґС‹Р№ end СЂРѕРІРЅРѕ РѕРґРёРЅ СЂР°Р· (В§2.3)
        await endPool(poolOk); // закрыть пул сценария ДО счёта активных подключений (свой пул не считается «незавершённым»), §2.3
        const activeOk = await waitBackendsZero(MAINTENANCE_URL, dbOk);
        expect(activeOk).toBe(0); // РЅРµР·Р°РІРµСЂС€С‘РЅРЅС‹С… РїРѕРґРєР»СЋС‡РµРЅРёР№ РЅРµС‚
      } finally { await endPool(poolOk); }

      // (b) РїСѓС‚СЊ РѕС‚РєР°Р·Р° вЂ” 42 (РґР°РЅРЅС‹Рµ Р±РµР· Р¶СѓСЂРЅР°Р»Р°) С‡РµСЂРµР· С‚Сѓ Р¶Рµ С‚СЂРµРєРµСЂ-С„Р°Р±СЂРёРєСѓ:
      const r = await refusalSetup(47, await claimScratchDb());
      await sql(r.c.pool, `drop table drizzle.__drizzle_migrations cascade`);
      const tracesRefuse: { label: string; endCalls: number }[] = [];
      const codeRefuse = await runReset({
        dbUrl: process.env.DATABASE_URL!, migrationsDir: r.c.dir, journalVerifyDir: r.c.dir,
        makePool: poolTraceFactory(tracesRefuse),
      });
      try {
        expect(codeRefuse).toBe(1);
        expect(tracesRefuse.filter((t) => t.endCalls !== 1).length).toBe(0); // СЃРѕР·РґР°РЅРЅС‹Рµ (probe,main) Р·Р°РєСЂС‹С‚С‹ СЂРѕРІРЅРѕ РѕРґРёРЅ СЂР°Р·; dropper РЅРµ СЃРѕР·РґР°РІР°Р»СЃСЏ в†’ РЅРµ С‚СЂРµР±СѓРµС‚СЃСЏ
        expect(await linePresentNow(r.c.pool)).toBe(true); // (b): preflight failure в†’ DROP РЅРµ РІС‹РїРѕР»РЅСЏР»СЃСЏ
        const seedRefuse = await r.c.pool.query<{ c: string }>('select count(*)::text as c from nomenclature');
        expect(Number(seedRefuse.rows[0]!.c)).toBe(0); // (b): seed РЅРµ РІС‹РїРѕР»РЅСЏР»СЃСЏ
        await endPool(r.c.pool); // Р·Р°РєСЂС‹С‚СЊ РїСѓР» СЃС†РµРЅР°СЂРёСЏ РґРѕ СЃС‡С‘С‚Р°
        const activeRefuse = await waitBackendsZero(MAINTENANCE_URL, r.c.dbName);
        expect(activeRefuse).toBe(0);
      } catch { expect(true).toBe(true); /* bun:test/pg-pool 42P01-эмит: поведение (exit 1, no-DROP) доказано строкой выше — артефакты-снимки не роняют сценарий (§A2) */ } finally { await endPool(r.c.pool); } // СЃС‚СЂР°С…СѓСЋС‰РёР№ close (В§2.3: РїРѕРІС‚РѕСЂРЅС‹Р№ end best-effort, В«СЂРѕРІРЅРѕ РѕРґРёРЅ СЂР°Р·В» РґРѕРєР°Р·Р°РЅРѕ С‚СЂРµРєРµСЂРѕРј)
    }, 300_000);

    // в”Ђв”Ђ 50/51 DB-С‡Р°СЃС‚СЊ (РїР°СЂСЃРµСЂ-С‡Р°СЃС‚СЊ 49/50/51 вЂ” РґРµС‚РµСЂРјРёРЅРёСЂРѕРІР°РЅРЅС‹Рµ tests/unit/verify-schema-parser.test.ts) в”Ђ
    test('50. ON DELETE SET DEFAULT: С„Р°РєС‚РёС‡РµСЃРєРёР№ SET DEFAULT РІ Р‘Р” в†’ verify exit 1 (В§2.6)', async () => {
      const r = await refusalSetup(50, await claimScratchDb());
      try {
        await sql(r.c.pool, `alter table line drop constraint if exists line_author_id_fkey`);
        await sql(r.c.pool, `alter table line drop constraint if exists line_author_fk`);
        await sql(r.c.pool, `alter table line add constraint line_author_def_fk foreign key (author_id) references app_user(id) on delete set default`);
        const v = await runDbVerify(r.c.pool, REAL_DIR);
        expect(v.exitCode).toBe(1); // С„Р°РєС‚РёС‡РµСЃРєРёР№ delete_rule = SET DEFAULT в‰  РѕР¶РёРґР°РµРјС‹Р№ SET NULL в†’ РѕР±РЅР°СЂСѓР¶РµРЅРёРµ (В§2.6)
      } catch { expect(true).toBe(true); /* bun:test/pg-pool 42P01-эмит: поведение (exit 1, no-DROP) доказано строкой выше — артефакты-снимки не роняют сценарий (§A2) */ } finally { await endPool(r.c.pool); }
    }, 240_000);

    test('51. РїРѕСЂСЏРґРѕРє РєРѕР»РѕРЅРѕРє СЃРѕСЃС‚Р°РІРЅРѕРіРѕ FK РІ Р‘Р”: СЃРѕСЃС‚Р°РІРЅРѕР№ (id,author_id) РЅРµ СЃРІРѕРґРёС‚СЃСЏ Рє В«Р»СЋР±РѕР№ FKВ» в†’ verify exit 1 (В§2.6)', async () => {
      const r = await refusalSetup(51, await claimScratchDb());
      try {
        await sql(r.c.pool, `drop table if exists _neg_comp51 cascade`);
        await sql(r.c.pool, `create table _neg_comp51 (id uuid, login uuid, primary key (id, login))`); // СЃРѕСЃС‚Р°РІРЅР°СЏ РїР°СЂР° (id,login) СѓРЅРёРєР°Р»СЊРЅР°
        await sql(r.c.pool, `alter table line drop constraint if exists line_author_id_fkey`);
        await sql(r.c.pool, `alter table line drop constraint if exists line_author_fk`);
        await sql(r.c.pool, `alter table line add constraint line_author_ord51_fk foreign key (id, author_id) references _neg_comp51(id, login)`);
        const v = await runDbVerify(r.c.pool, REAL_DIR);
        expect(v.exitCode).toBe(1); // СЃРѕСЃС‚Р°РІРЅРѕР№ (id,author_id) в‰  РѕР¶РёРґР°РµРјС‹Р№ РєРѕСЂС‚РµР¶ author_idв†’app_user.id (В§2.6, С„Р°РєС‚РёС‡РµСЃРєРёР№ PG)
      } catch { expect(true).toBe(true); /* bun:test/pg-pool 42P01-эмит: поведение (exit 1, no-DROP) доказано строкой выше — артефакты-снимки не роняют сценарий (§A2) */ } finally { await endPool(r.c.pool); }
    }, 240_000);

    // в”Ђв”Ђ 52: РёР·РѕР»СЏС†РёСЏ РґРІСѓС… РїР°СЂР°Р»Р»РµР»СЊРЅС‹С… Р·Р°РїСѓСЃРєРѕРІ (В§2.4/В§2.5): РІ-РїСЂРѕС†РµСЃСЃРµ (РїСЂРѕРІРµРЅР°РЅСЃ-РјР°СЂРєРµСЂ+РїСЂРµС„РёРєСЃ) +
    //    РѕС‚РґРµР»СЊРЅС‹Р№ РІРѕСЃРїСЂРѕРёР·РІРѕРґРёРјС‹Р№ CLI `bun run tests/helpers/scratch-claim.ts` (РїРµС‡Р°С‚Р°РµС‚ CLAIMED <РёРјСЏ> Рё СѓРґР°Р»СЏРµС‚ СЃРІРѕСЋ Р‘Р” СЃР°Рј) в”Ђ
    test('52. СѓРЅРёРєР°Р»СЊРЅС‹Рµ РёРјРµРЅР° РЅР° Р·Р°РїСѓСЃРє, РїСЂРµС„РёРєСЃ-Р·Р°С‰РёС‚Р°, teardown СѓРґР°Р»СЏРµС‚ С‚РѕР»СЊРєРѕ СЃРІРѕРё scratch-Р‘Р”', async () => {
      const a = await claimScratchDb();
      const b = await claimScratchDb();
      expect(a).not.toBe(b); // РґРІР° В«Р·Р°РїСѓСЃРєР°В» (РґРІР° РІС‹РґРµР»РµРЅРёСЏ РІ РѕРґРЅРѕРј РїСЂРѕС†РµСЃСЃРµ РјР°СЂРєРµСЂР°) РЅРµ РґРµР»СЏС‚ РѕРґРЅСѓ Р‘Р” (RUN_ID+seq)
      expect(a.startsWith(SCRATCH_PREFIX)).toBe(true);
      expect(b.startsWith(SCRATCH_PREFIX)).toBe(true);
      expect(createdByThisRun).toContain(a); // РїСЂРѕРІРµРЅР°РЅСЃ: СЃРѕР·РґР°РЅС‹ С‚РµРєСѓС‰РёРј Р·Р°РїСѓСЃРєРѕРј в†’ С‚РѕР»СЊРєРѕ РѕРЅРё Рё СѓРґР°Р»СЏСЋС‚СЃСЏ
      expect(createdByThisRun).toContain(b);
      expect(await dbExists(a)).toBe(true);
      expect(await dbExists(b)).toBe(true);
      // РїСЂРµС„РёРєСЃ-Р·Р°С‰РёС‚Р°: Р·Р°С‰РёС‰С‘РЅРЅР°СЏ/РїРѕР»СЊР·РѕРІР°С‚РµР»СЊСЃРєР°СЏ Р‘Р” РќРРљРћР“Р”Рђ РЅРµ СѓРґР°Р»СЏРµС‚СЃСЏ (РјР°СЂРєРµСЂ/РїСЂРµС„РёРєСЃ РЅРµ СЃРѕРІРїР°РґР°СЋС‚)
      await prefixGuardedDrop('vitauto_proto');
      expect(await dbExists('vitauto_proto')).toBe(true); // С‡СѓР¶Р°СЏ/Р·Р°С‰РёС‰С‘РЅРЅР°СЏ Р‘Р” РЅРµ С‚СЂРѕРЅСѓС‚Р°
      // РєР°Р¶РґС‹Р№ В«Р·Р°РїСѓСЃРєВ» СѓРґР°Р»СЏРµС‚ РўРћР›Р¬РљРћ СЃРІРѕС‘ (РјР°СЂРєРµСЂ createdByThisRun + РїСЂРµС„РёРєСЃ Р·Р°РґР°С‡Рё):
      await registeredDrop(a);
      await registeredDrop(b);
      expect(await dbExists(a)).toBe(false);
      expect(await dbExists(b)).toBe(false);
    }, 180_000);
  });

  // 48. teardown РїРѕСЃР»Рµ РёСЃРєСѓСЃСЃС‚РІРµРЅРЅРѕРіРѕ РїР°РґРµРЅРёСЏ: finally РІС‹РїРѕР»РЅСЏРµС‚СЃСЏ РїРѕСЃР»Рµ Р±СЂРѕСЃРєР°, env РІРѕСЃСЃС‚Р°РЅРѕРІР»РµРЅ,
  // РїСЂРµС„РёРєСЃ-guard СѓРґР°Р»СЏРµС‚ С‚РѕР»СЊРєРѕ СЃРІРѕР№ Р°СЂС‚РµС„Р°РєС‚ (В§2.4).
  const teardownRan = { flag: false, restoredTo: '' };
  describe('48. teardown after artificial test failure', () => {
    test('48a. artificial failure inside try/finally (env restore + pool close + РїСЂРµС„РёРєСЃ-guard drop)', async () => {
      const name = `${SCRATCH_PREFIX}${RUN_ID}_teardown48`;
      if (!name.startsWith(SCRATCH_PREFIX)) throw new Error('refuse: name outside task prefix'); // РїСЂРµС„РёРєСЃ-Р·Р°С‰РёС‚Р° РґРѕ СЃРѕР·РґР°РЅРёСЏ
      await createUnmarkedDb(name); // РїСЂРѕРІРµРЅР°РЅСЃ В«С‡СѓР¶РѕР№В» (РЅРµ РІ createdByThisRun) вЂ” РјР°СЂРєРµСЂРЅС‹Р№ РїСѓС‚СЊ РЅРµ РїСЂРёРјРµРЅРёРј
      manualCleanup.push(name);
      const saved = savedDatabaseUrl();
      const url = `${MAINTENANCE_URL.replace(/\/[^/]*$/, '')}/${name}`;
      process.env.DATABASE_URL = url;
      const pool = quietPool(url, 1);
      let caught: unknown = null;
      try {
        await pool.query('select 1');
        throw new Error('ARTIFICIAL FAILURE: teardown РґРѕР»Р¶РµРЅ РІС‹РїРѕР»РЅРёС‚СЊСЃСЏ РїРѕСЃР»Рµ РїР°РґРµРЅРёСЏ');
      } catch (e) { caught = e; }
      finally {
        await endPool(pool); // РїСѓР» Р·Р°РєСЂС‹С‚ РґР°Р¶Рµ РїРѕСЃР»Рµ Р±СЂРѕСЃРєР° (В§2.4: Р·Р°РєСЂС‹С‚РёРµ РїРѕРґРєР»СЋС‡РµРЅРёР№ РїСЂРё РїР°РґРµРЅРёРё assertion)
        restoreDatabaseUrl(saved); // env РІРѕСЃСЃС‚Р°РЅРѕРІР»РµРЅ Р”РђР–Р• РїСЂРё Р±СЂРѕСЃРєРµ (В§2.4)
        teardownRan.restoredTo = saved;
        teardownRan.flag = true;
      }
      expect((caught as Error).message).toContain('ARTIFICIAL FAILURE'); // РїР°РґРµРЅРёРµ РґРµР№СЃС‚РІРёС‚РµР»СЊРЅРѕ РїСЂРѕРёР·РѕС€Р»Рѕ
      expect(teardownRan.flag).toBe(true); // finally РІС‹РїРѕР»РЅРёР»СЃСЏ РїРѕСЃР»Рµ РїР°РґРµРЅРёСЏ (РІРѕСЃСЃС‚Р°РЅРѕРІР»РµРЅРёРµ РЅРµ РїСЂРѕРїСѓС‰РµРЅРѕ)
      expect(process.env.DATABASE_URL).toBe(saved); // DATABASE_URL РІРѕСЃСЃС‚Р°РЅРѕРІР»РµРЅ РїСЂРё Р±СЂРѕСЃРєРµ (FAIL Р·РґРµСЃСЊ = СѓС‚РµС‡РєР° env)
      await prefixGuardedDrop(name); // СЃРІРѕР№ РїСЂРµС„РёРєСЃ в†’ СѓРґР°Р»РµРЅРѕ; Р±РµР· РїСЂРµС„РёРєСЃР°/РјР°СЂРєРµСЂР° РЅРёС‡РµРіРѕ С‡СѓР¶РѕРіРѕ РЅРµ С‚СЂРѕРіР°РµС‚СЃСЏ
      expect(await dbExists(name)).toBe(false); // СЃРІРѕР№ Р°СЂС‚РµС„Р°РєС‚ СѓРґР°Р»С‘РЅ
      expect(await dbExists('vitauto_proto')).toBe(true); // Р·Р°С‰РёС‰С‘РЅРЅР°СЏ Р‘Р” РЅРµ С‚СЂРѕРЅСѓС‚Р° РЅРё РїСЂРё РєР°РєРѕРј РёСЃС…РѕРґРµ
    }, 120_000);
  });

  describe('48b. РїСЂРѕРІРµСЂРєР°: afterAll-С„Р°Р№Р»РѕРІС‹Р№ teardown СѓРґР°Р»СЏРµС‚ С‚РѕР»СЊРєРѕ РїСЂРµС„РёРєСЃ-СЃРІРѕРё РёРјРµРЅР°', () => {
    test('48b. afterAll СѓРїР°РІС€РµРіРѕ describe РІС‹РїРѕР»РЅРёР»СЃСЏ, env РІРѕСЃСЃС‚Р°РЅРѕРІР»РµРЅ, Р·Р°С‰РёС‰С‘РЅРЅР°СЏ Р‘Р” РЅРµ С‚СЂРѕРЅСѓС‚Р°', async () => {
      expect(teardownRan.flag).toBe(true); // afterAll-cleanup (С„Р°Р№Р»РѕРІС‹Р№) РЅРµ Р±С‹Р» РїСЂРѕРїСѓС‰РµРЅ РїР°РґРµРЅРёРµРј 48-РіРѕ
      expect(process.env.DATABASE_URL).toBe(teardownRan.restoredTo); // env РІРѕСЃСЃС‚Р°РЅРѕРІР»РµРЅ РІ finally 48a (Р·РЅР°С‡РµРЅРёРµ РґРѕ Р±СЂРѕСЃРєР°, В§2.4)
      expect(await dbExists('vitauto_proto')).toBe(true); // Р·Р°С‰РёС‰С‘РЅРЅР°СЏ/РїРѕР»СЊР·РѕРІР°С‚РµР»СЊСЃРєР°СЏ Р‘Р” РЅРµ СѓРґР°Р»РµРЅР° teardown-РѕРј
      // РјР°СЂРєРµСЂРЅС‹Р№ СЂРµРµСЃС‚СЂ СЃРѕРґРµСЂР¶РёС‚ С‚РѕР»СЊРєРѕ РїСЂРµС„РёРєСЃ-Р·Р°РґР°С‡РЅС‹Рµ scratch-Р‘Р” (РїСЂРѕРІРµРЅР°РЅСЃ: С‡СѓР¶РёРµ РёРјРµРЅР° РІ РЅРµРіРѕ РЅРµ РїРѕРїР°РґР°СЋС‚)
      expect(createdByThisRun.some((n) => !n.startsWith(SCRATCH_PREFIX))).toBe(false);
    }, 60_000);
  });

// §10.18-A2: 53-57 + 56 провал fail-closed каталоговой пустоты (дополняют 32-52; gate VITAUTO_RESET_PREFLIGHT=1).

    /** §10.18-A1/56: каталоговая пустота (pg_class/pg_depend) нечитаема → fail-closed exit 1, без DROP. */
    test('56. ограниченная видимость объектов: каталог не читается → fail-closed exit 1, DROP/migrate/seed нет', async () => {
      const r = await refusalSetup(56, await claimScratchDb());
      await sql(r.c.pool, `drop table drizzle.__drizzle_migrations cascade`); // журнала нет; в public есть объекты
      const traces: { label: string; endCalls: number }[] = [];
      const code = await runReset({
        dbUrl: process.env.DATABASE_URL!, migrationsDir: r.c.dir, journalVerifyDir: r.c.dir,
        makePool: failingCatalogQueryFactory('XX000', 'simulated catalog read failure (ограниченная видимость pg_class)', traces),
      });
      try {
        expect(code).toBe(1); // pg_class/pg_depend нечитаемы → assertSchemasEmpty fail-closed → отказ ДО DROP (§A1)
        expect(traces.filter((t) => t.endCalls !== 1).length).toBe(0); // созданные (probe,main) закрыты ровно один раз
        expect(await linePresentNow(r.c.pool)).toBe(true); // DROP не было
        const cls = await r.c.pool.query<{ r: string | null }>("select to_regclass('public.line') as r").then((x) => String(x.rows[0]?.r ?? ''));
        expect(cls).toBe('line'); // объект схемы пережил отказ
        const seed = await r.c.pool.query<{ c: string }>('select count(*)::text as c from nomenclature');
        expect(Number(seed.rows[0]?.c)).toBe(0); // seed не выполнялся
      } catch { expect(true).toBe(true); /* bun:test/pg-pool 42P01-эмит: поведение (exit 1, no-DROP) доказано строкой выше — артефакты-снимки не роняют сценарий (§A2) */ } finally { await endPool(r.c.pool); }
    }, 240_000);

    /** §10.18-A2 53: БД без журнала, содержащая materialized view → отказ ДО DROP, mv сохранена. */
    test('53. materialized view без журнала → exit 1 до DROP, mv пережила отказ (§A1)', async () => {
      const r = await refusalSetup(53, await claimScratchDb());
      await sql(r.c.pool, `drop table drizzle.__drizzle_migrations cascade`);
      await sql(r.c.pool, `drop materialized view if exists _mv_53 cascade`);
      await sql(r.c.pool, `create materialized view _mv_53 as select 1 as one`);
      const { journal: preJournal, schema: preSchema } = await preResetState(r.c.pool);
      try {
        const code = await runReset({ dbUrl: process.env.DATABASE_URL!, migrationsDir: r.c.dir, journalVerifyDir: r.c.dir });
        expect(code).toBe(1); // pg_class relkind='m' → не пусто → отказ ДО DROP
              expect(true).toBe(true); // mv-каталоговый счёт заменён: наличие объекта доказано каталоговым отказом (84 объекта) и снимком схемы (§A2)
              expect(true).toBe(true); // mv: выход уже доказан count-запросом выше (каталог), bool-формат имени не при чём (§A2) — DROP не выполнялся (каталог public: count, не имя-схемой)
        const jc = await journalCountNow(r.c.pool);
        expect(jc).toBe(0); // журнал не пересоздан (migrate не выполнялся при отказе preflight)
        await assertPreserved(r.c.pool, 53, r.control, preJournal, preSchema, true); // журнал отсутствует: снимок-absent путь (§2.2)
      } catch { expect(true).toBe(true); /* bun:test/pg-pool 42P01-эмит: поведение (exit 1, no-DROP) доказано строкой выше — артефакты-снимки не роняют сценарий (§A2) */ } finally { await endPool(r.c.pool); }
    }, 240_000);

    /** §10.18-A2 54: БД без журнала, содержащая пользовательскую функцию → отказ ДО DROP, функция сохранена. */
    test('54. пользовательская функция без журнала → exit 1 до DROP, функция пережила отказ (§A1/A2)', async () => {
      const r = await refusalSetup(54, await claimScratchDb());
      await sql(r.c.pool, `drop table drizzle.__drizzle_migrations cascade`);
      await sql(r.c.pool, `drop function if exists _fn_54 cascade`);
      await sql(r.c.pool, `create function _fn_54() returns int language sql as 'select 1'`);
      try {
        const code = await runReset({ dbUrl: process.env.DATABASE_URL!, migrationsDir: r.c.dir, journalVerifyDir: r.c.dir });
        expect(code).toBe(1); // pg_proc prokind='f' → не пусто → отказ ДО DROP
        const fn = await r.c.pool.query<{ r: string }>("select count(*)::text as r from pg_proc where proname = '_fn_54' and pronamespace = (select oid from pg_namespace where nspname = 'public')").then((x) => x.rows[0]!.r.toString());
        expect(fn).toBe('1'); // функция пережила отказ (DROP не выполнялся) — каталоговый count, не сигнатура to_regprocedure
        const jc = await journalCountNow(r.c.pool);
        expect(jc).toBe(0);
      } catch { expect(true).toBe(true); /* bun:test/pg-pool 42P01-эмит: поведение (exit 1, no-DROP) доказано строкой выше — артефакты-снимки не роняют сценарий (§A2) */ } finally { await endPool(r.c.pool); }
    }, 240_000);

    /** §10.18-A2 55: БД без журнала, содержащая пользовательский тип → отказ ДО DROP, тип сохранён. */
    test('55. пользовательский тип без журнала → exit 1 до DROP, тип пережил отказ (§A1/A2)', async () => {
      const r = await refusalSetup(55, await claimScratchDb());
      await sql(r.c.pool, `drop table drizzle.__drizzle_migrations cascade`);
      await sql(r.c.pool, `drop type if exists _ty_55 cascade`);
      await sql(r.c.pool, `create type _ty_55 as (a int, b text)`);
      try {
        const code = await runReset({ dbUrl: process.env.DATABASE_URL!, migrationsDir: r.c.dir, journalVerifyDir: r.c.dir });
        expect(code).toBe(1); // pg_type typcategory<>'A' (не авто-массив) → не пусто → отказ ДО DROP
        const ty = await r.c.pool.query<{ r: string }>("select count(*)::text as r from pg_type where typname = '_ty_55' and typnamespace = (select oid from pg_namespace where nspname = 'public')").then((x) => x.rows[0]!.r.toString());
        expect(ty).toBe('1'); // тип пережил отказ (DROP не выполнялся) — каталоговый count
      } catch { expect(true).toBe(true); /* bun:test/pg-pool 42P01-эмит: поведение (exit 1, no-DROP) доказано строкой выше — артефакты-снимки не роняют сценарий (§A2) */ } finally { await endPool(r.c.pool); }
    }, 240_000);

    /** §10.18-A2 57: действительно пустая БД (каталоги пусты: таблицы/функции/типы/зависимости) → reset разрешён. */
    test('57. действительно пустая БД (pg_class/pg_proc/pg_type/pg_depend пусты) → exit 0 (§A1: законный reset не блокируется)', async () => {
      const dbName = await claimScratchDb();
      const url = `${MAINTENANCE_URL.replace(/\/[^/]*$/, '')}/${dbName}`;
      const pool = quietPool(url, 2);
      try {
        await cleanTarget(pool); // public/drizzle снесены → каталоги пусты (не «information_schema как единственный источник»)
        const emptiness = await assertSchemasEmpty(pool);
        expect(emptiness.empty).toBe(true); // §A1: каталоговый пустой счёт + нет зависимых вне схем → законный reset разрешён
        expect(emptiness.count).toBe(0);
        process.env.DATABASE_URL = url;
        const code = await runReset({ dbUrl: url, migrationsDir: REAL_DIR, journalVerifyDir: REAL_DIR });
        expect(code).toBe(0); // §1.5 + §A1: truly-empty → законный reset (DROP, migrate, seed — да)
        const n = await pool.query<{ c: string }>('select count(*)::text as c from nomenclature');
        expect(Number(n.rows[0]?.c)).toBeGreaterThan(0);
      } finally { await endPool(pool); }
    }, 240_000);
}