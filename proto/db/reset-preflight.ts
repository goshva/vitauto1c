import { Pool } from 'pg';

// Классификация состояния журнала БД для db:reset / db:migrate (TASK 10.17-E §2.1).
//
// Жёсткое правило (fail-closed): «чистая БД» (таблицы журнала нет) признаётся ТОЛЬКО по
// точному SQLSTATE `42P01` (undefined_table). Текст ошибки «does not exist» НЕ является
// доказательством: неизвестный SQLSTATE, недоступная БД, права, таймаут — всё это
// «unavailable», разрушительные операции не выполняются. Отсутствие журнала у БД с
// объектами — НЕ чистая БД: перед разрешением сноса вызывающий обязан проверить
// пустоту схем public/drizzle (assertSchemasEmpty) — иначе отказ до DROP.
//
// Ограничения: классификация опирается на код ошибки pg (свойство `code` драйвера),
// не на текст сообщения; текстовые маркеры используются только для narrow-класса
// «недоступно» (причина отказа), никогда — для «fresh-db».

export type JournalState = 'fresh-db' | 'unavailable';

export function classifyJournalError(code?: string, message?: string): JournalState {
  const msg = message ?? '';
  if (code === '42P01') return 'fresh-db'; // точная таблица журнала отсутствует — единственный легальный маркер чистой БД
  if (
    code === '3D000' || msg.includes('ECONNREFUSED') || msg.includes('ETIMEDOUT') ||
    msg.includes('authentication failed') || msg.includes('password authentication') ||
    msg.includes('no pg_hba.conf') || msg.includes('permission denied') || msg.includes('does not exist')
  ) {
    return 'unavailable'; // недоступно/не существует/права — отказ до разрушительных операций (fail-closed)
  }
  return 'unavailable'; // неизвестное — тоже отказ (§1.7), никогда «fresh-db» по тексту
}

// Значимые объекты схем, которые сносит db:reset (public + drizzle): таблицы (внешние/материализованные
// представления покрываются information_schema.tables), представления, последовательности.
// Пусто = сброс разрешён; непусто = в БД есть данные/объекты без журнала.
export interface SchemasEmptiness { empty: boolean; count: number; detail: string }

/** Проверка «действительно пустая БД»: значимые объекты в схемах сноса. Только чтение. */
export async function assertSchemasEmpty(pool: Pool): Promise<SchemasEmptiness> {
  const r = await pool.query<{ c: string }>(
    `select count(*)::text as c from (
       select table_schema, table_name from information_schema.tables
         where table_schema in ('public','drizzle') and table_type in ('BASE TABLE','FOREIGN','VIEW','MATERIALIZED VIEW')
       union all
       select sequence_schema, sequence_name from information_schema.sequences where sequence_schema in ('public','drizzle')
     ) x`
  );
  const count = Number(r.rows[0]?.c ?? -1);
  if (Number.isNaN(count) || count < 0) {
    return { empty: false, count: -1, detail: 'не удалось прочитать список объектов схем public/drizzle (не пусто по умолчанию)' };
  }
  return {
    empty: count === 0,
    count,
    detail:
      count === 0
        ? 'схемы public/drizzle пусты — БД действительно чистая (журнал отсутствует, объектов нет)'
        : `журнал отсутствует, но в схемах public/drizzle найдено ${count} значимых объектов (таблиц/представлений/последовательностей) — reset запрещён до DROP`,
  };
}

/** Чтение журнала БД БЕЗ маскировки ошибки: невозможность прочитать состояние — исключение (§2.2). */
export async function queryJournalOrThrow(pool: Pool): Promise<{ id: number; hash: string; created_at: string }[]> {
  const r = await pool.query<{ id: number; hash: string; created_at: string }>(
    'select id, hash, created_at from drizzle.__drizzle_migrations order by created_at, id'
  );
  return r.rows;
}
