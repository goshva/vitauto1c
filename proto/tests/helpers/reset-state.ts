// Снимки фактического состояния БД для негативных сценариев reset-preflight (TASK 10.17-E §2.2/§3).
// ВАЖНО: чтение состояния НЕ маскирует ошибки (§2.2): при невозможности прочитать состояние
// helper БРОСАЕТ исключение → тест FAIL, а не «ожидаемое значение 0/null». Никаких
// `.catch(() => ({rows:[{c:'0'}]}))` в проверках сохранности. Контроль: контрольная таблица
// + контрольная запись + снимок журнала до + снимок журнала после + сохранность схемы (public.line).

import { Pool } from 'pg';

/** Контрольная таблица (своя для сценария, префикс задачи) + контрольная запись: сохранность данных. id — text (значение `ctrl-<n>`, не uuid: сценарий 42/43/44 проверяет сохранность ЗАПИСИ, а не формат ключа). */
export const CONTROL_TABLE_SQL = `create table if not exists _ctrl_reset (id text primary key, label text not null, touched_at timestamptz not null default now())`;

/** Значение контрольной записи — уникальное на сценарий (провенанс отказа: сид не выполнялся). */
export function controlValue(n: number): string { return `ctrl_${n}_${process.pid}_${Date.now().toString(36)}`; }

export async function insertControlRecord(pool: Pool, n: number): Promise<string> {
  const value = controlValue(n);
  await pool.query(CONTROL_TABLE_SQL);
  await pool.query('insert into _ctrl_reset (id, label) values ($1, $2) on conflict (id) do update set label = excluded.label', [`ctrl-${n}`, value]);
  return value;
}

/** Строки журнала БД в исходном порядке (бросает при недоступном журнале — §2.2). */
export async function journalRowsNow(pool: Pool): Promise<{ id: number; hash: string; created_at: string }[]> {
  const r = await pool.query<{ id: number; hash: string; created_at: string }>(
    'select id, hash, created_at from drizzle.__drizzle_migrations order by created_at, id'
  );
  return r.rows;
}

/** Снимок схемы public: таблицы (имя+тип), последовательности, представления — «до/после». */
export async function publicSchemaSnapshot(pool: Pool): Promise<string> {
  const tables = await pool.query<{ n: string; t: string }>(
    "select table_name as n, table_type as t from information_schema.tables where table_schema='public' order by table_name"
  );
  const seqs = await pool.query<{ n: string }>("select sequence_name as n from information_schema.sequences where sequence_schema='public' order by sequence_name");
  const views = await pool.query<{ n: string }>("select table_name as n from information_schema.views where table_schema='public' order by table_name");
  return JSON.stringify({ tables: tables.rows, seqs: seqs.rows.map((r) => r.n), views: views.rows.map((r) => r.n) });
}

/** Факт наличия public.line (бросает при недоступной БД — §2.2). */
export async function linePresentNow(pool: Pool): Promise<boolean> {
  const r = await pool.query<{ r: string | null }>("select to_regclass('public.line') as r");
  return String(r.rows[0]?.r ?? '') === 'line';
}

/** Количество строк журнала (бросает при недоступной БД — §2.2). */
export async function journalCountNow(pool: Pool): Promise<number> {
  const c = await pool.query<{ c: string }>('select count(*)::text as c from drizzle.__drizzle_migrations');
  return Number(c.rows[0]?.c ?? -1);
}

/** Контрольные данные на месте: таблица, запись, значение (бросает при невозможности прочитать — §2.2). */
export async function controlIntact(pool: Pool, n: number, expected: string): Promise<boolean> {
  const present = await pool.query<{ r: string | null }>("select to_regclass('_ctrl_reset') as r");
  if (String(present.rows[0]?.r ?? '') !== '_ctrl_reset') return false;
  const row = await pool.query<{ label: string }>('select label from _ctrl_reset where id = $1', [`ctrl-${n}`]);
  return row.rows.length === 1 && row.rows[0]?.label === expected;
}

/** Трекер вызовов end() по меткам пулов (§2.3). */
export type TraceLine = { label: string; endCalls: number };

/** Фабрика пулов-трекер: считает создание/закрытие каждого созданного пула по метке (§2.3). */
export function poolTraceFactory(traces: TraceLine[]): (url: string, label: string) => Pool {
  return (url: string, label: string) => {
    const t: TraceLine = { label, endCalls: 0 };
    traces.push(t);
    const inner = new Pool({ connectionString: url, max: label === 'main' ? 4 : 1, connectionTimeoutMillis: 5_000 });
    return new Proxy(inner, {
      get(_target, prop) {
        if (prop === 'end') {
          return async () => {
            t.endCalls++;
            return inner.end();
          };
        }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return (inner as any)[prop as string];
      },
    });
  };
}

/** Незавершённые подключения к scratch-БД после runReset: 0 незавершённых подключений (§2.3). */
export async function activeBackends(maintenanceUrl: string, dbName: string): Promise<number> {
  const mp = new Pool({ connectionString: maintenanceUrl, max: 1, connectionTimeoutMillis: 5_000 });
  try {
    const r = await mp.query<{ c: string }>(
      `select count(*)::text as c from pg_stat_activity where datname = $1 and pid <> pg_backend_pid() and backend_type = 'client backend'`,
      [dbName]
    );
    return Number(r.rows[0]?.c ?? -1);
  } finally { try { await mp.end(); } catch { /* best-effort */ } }
}

/** Ожидание обнуления подключений (backend на Windows PG закрывается асинхронно после pool.end() — ретраи, §2.3). */
export async function waitBackendsZero(maintenanceUrl: string, dbName: string, tries = 8, intervalMs = 500): Promise<number> {
  let count = await activeBackends(maintenanceUrl, dbName);
  for (let i = 0; i < tries && count > 0; i++) {
    await new Promise((r) => setTimeout(r, intervalMs));
    count = await activeBackends(maintenanceUrl, dbName);
  }
  return count;
}
