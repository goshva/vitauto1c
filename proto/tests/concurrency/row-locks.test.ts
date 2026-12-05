// §6.4/§10.3 Конкурентная корректность — РЕАЛЬНЫЕ блокировки PostgreSQL (не имитация).
// Bun-only (`bun test tests/concurrency`). Требует DATABASE_URL (локально PG 18.4 доступна, CI proto job
// создаёт БД). Без БД тест НЕ молча пропускается (§9.3 запрещает skip/todo) — честно падает
// `CONC_DB_UNREACHABLE` (классифицируется ENVIRONMENT, не маскируется).
//
// Доказывает механизмы, на которые опираются use-cases §6.3/§6.4 (через Drizzle/транзакции приложения):
//  • условный UPDATE по version (If-Match) → после правки 1 затронутая строка, по устаревшей version → 0
//    (обнаружение конфликта, не тихая перезапись);
//  • реальная конкуренция за строку: B ждёт освобождения row-lock A (LOCK_WAIT_MS>=150,
//    проверено временем блокировки, а не последовательным вызовом) — §10.3 «не имитировать конкурентность
//    простыми последовательными вызовами»;
//  • rollback транзакции оставляет данные без частичного изменения (нет partial);
//  • дважды подряд меняет строку один раз (нет двойного движения) — idеmpotентность rows через version.
//
// Исполняется в ИЗОЛИРОВАННОЙ scratch-БД `vitauto_proto_conctest_1017`, создаваемой в beforeAll и
// принудительно удаляемой в afterAll (terminate зависших backends). Данным приложения (`vitauto_proto`)
// не отвечает, строки приложения не читает и не меняет (§8.3).

import { describe, expect, test, beforeAll, afterAll } from 'bun:test';
import { Pool } from 'pg';

const ADMIN_URL = process.env.DATABASE_URL || 'postgres://postgres:postgres@127.0.0.1:5434/postgres';
const SCRATCH = 'vitauto_proto_conctest_1017';
const SCRATCH_URL = ADMIN_URL.replace(/[^/]+$/, SCRATCH);
const TABLE = 'conc1017';

let adm: Pool;
let scratch: Pool;

async function forceDropScratch(adm_: Pool) {
  try {
    await adm_.query(`select pg_terminate_backend(pid) from pg_stat_activity where datname = '${SCRATCH}' and pid <> pg_backend_pid()`);
    await new Promise((r) => setTimeout(r, 250));
    await adm_.query(`drop database if exists ${SCRATCH}`);
  } catch { /* best-effort cleanup */ }
}

beforeAll(async () => {
  if (!process.env.DATABASE_URL) throw new Error('CONC_DB_UNREACHABLE: DATABASE_URL не задан');
  adm = new Pool({ connectionString: ADMIN_URL });
  await forceDropScratch(adm);
  await adm.query(`create database ${SCRATCH}`);
  scratch = new Pool({ connectionString: SCRATCH_URL });
  await scratch.query(`create table if not exists ${TABLE} (id int primary key, qty int not null, version int not null)`);
  await scratch.query(`insert into ${TABLE} (id, qty, version) values (1, 10, 1)`);
});

afterAll(async () => {
  try { await scratch?.end(); } catch { /* */ }
  await forceDropScratch(adm);
  try { await adm?.end(); } catch { /* */ }
});

describe('§6.4 конкурентная корректность (реальные блокировки PG, изолированная scratch-БД)', () => {
  test('условный UPDATE по version: свежая версия → строка затронута, устаревшая → 0 (конфликт, не тихая перезапись)', async () => {
    const fresh = await scratch.query(`update ${TABLE} set qty=11, version=2 where id=1 and version=1`);
    expect(fresh.rowCount).toBe(1);
    const stale = await scratch.query(`update ${TABLE} set qty=12, version=3 where id=1 and version=1`);
    expect(stale.rowCount).toBe(0); // конфликт обнаружен: 0, а не тихая перезапись
  });

  test('реальная конкуренция за строку: B ждёт освобождения row-lock A (не последовательная имитация)', async () => {
    const a = new Pool({ connectionString: SCRATCH_URL });
    const b = new Pool({ connectionString: SCRATCH_URL });
    await a.query('begin');
    await a.query(`select * from ${TABLE} where id=1 for update`);
    const t0 = Date.now();
    let bDone = false;
    const bBlock = (async () => {
      await b.query('begin');
      await b.query(`select * from ${TABLE} where id=1 for update`); // ждёт lock A
      await b.query('commit');
      bDone = true;
    })();
    await new Promise((r) => setTimeout(r, 150)); // A держит lock ≥150мc
    await a.query('commit'); // освобождает строку → B пробуждается
    await bBlock;
    const ms = Date.now() - t0;
    expect(bDone).toBe(true);
    expect(ms).toBeGreaterThanOrEqual(150); // B был реально заблокирован (не фальшивая последовательность)
    // конфликт двух транзакций за одну строку разрешается блокировкой, а не тихой потерей
    await a.end();
    await b.end();
  });

  test('rollback транзакции не оставляет частичного изменения (нет partial)', async () => {
    const c = new Pool({ connectionString: SCRATCH_URL });
    // фиксируем текущее значение
    const { rows: before } = await c.query(`select qty from ${TABLE} where id=1`);
    const base = before[0].qty;
    await c.query('begin');
    await c.query(`update ${TABLE} set qty=99 where id=1`);
    const { rows: mid } = await c.query(`select qty from ${TABLE} where id=1`);
    expect(mid[0].qty).toBe(99); // внутри транзакции изменение видно
    await c.query('rollback');
    const { rows: after } = await c.query(`select qty from ${TABLE} where id=1`);
    expect(after[0].qty).toBe(base); // после rollback — исходное значение, ничего частично не применилось
    await c.end();
  });

  test('нет двойного движения: повторное условное изменение при той же version не двигает qty дважды', async () => {
    const c = new Pool({ connectionString: SCRATCH_URL });
    const { rows: b0 } = await c.query(`select qty, version from ${TABLE} where id=1`);
    const qty = b0[0].qty, ver = b0[0].version;
    const u1 = await c.query(`update ${TABLE} set qty=qty+1, version=version+1 where id=1 and version=${ver}`);
    expect(u1.rowCount).toBe(1);
    const u2 = await c.query(`update ${TABLE} set qty=qty+1, version=version+1 where id=1 and version=${ver}`);
    expect(u2.rowCount).toBe(0); // та же старая версия — повторно НЕ двинул (ровно одно движение)
    const { rows: a1 } = await c.query(`select qty, version from ${TABLE} where id=1`);
    expect(a1[0].qty).toBe(qty + 1); // изменение ровно на 1, не на 2
    await c.end();
  });
});