import { Pool } from 'pg';

// Классификация состояния журнала БД для db:reset / db:migrate (TASK 10.17-E §2.1 → 10.18-A1).
//
// Жёсткое правило (fail-closed): «чистая БД» (таблицы журнала нет) признаётся ТОЛЬКО по
// точному SQLSTATE `42P01` (undefined_table). Текст ошибки «does not exist» НЕ является
// доказательством: неизвестный SQLSTATE, недоступная БД, права, таймаут — всё это
// «unavailable», разрушительные операции не выполняются. Отсутствие журнала у БД с
// объектами — НЕ чистая БД: перед разрешением сноса вызывающий обязан проверить
// пустоту схем public/drizzle (assertSchemasEmpty) — иначе отказ до DROP.
//
// §10.18-A1: пустота определяется СИСТЕМНЫМИ КАТАЛОГАМИ (не information_schema.tables
// как единственный источник): pg_class (таблицы r, секционированные p, внешние f, views v,
// материализованные m, последовательности S), pg_proc (функции f И процедуры p),
// pg_type (пользовательские типы, авто-массивы typcategory='A' исключены), плюс нормальные
// зависимости pg_depend ИЗ объектов вне схем сноса (то, что уничтожит DROP SCHEMA CASCADE).
// Любой сбой чтения каталога (недоступная БД, ограниченная видимость текущего пользователя,
// отказ прав) → fail-closed: НЕ пусто, reset запрещён до DROP. Законный reset действительно
// пустой scratch-БД (схемы public/drizzle существуют и не содержат объектов) не блокируется.
// Ограничение: «зависимости» покрывают зависимые pg_class-объекты вне схем (views/… вне public/drizzle,
// опирающиеся на объекты внутри); полный pg_proc-зависимый граф не перечисляется — поля
// pg_depend одной строки недостаточно без classid-рамеок; indeterminable = fail-closed (см. выше).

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

// Схемы, которые сносит db:reset (public + drizzle). Только чтение, отказ при невозможности прочитать.
export interface SchemasEmptiness { empty: boolean; count: number; detail: string }

/** §10.18-A1 «действительно пустая БД»: системные каталоги + перекрёстные зависимости, fail-closed. */
export async function assertSchemasEmpty(pool: Pool): Promise<SchemasEmptiness> {
  try {
    const r = await pool.query<{ c: string }>(
      `select count(*)::text as c from (
         select n.nspname as schema_name, c.relname as object_name, 'pg_class' as kind
         from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
         where n.nspname in ('public','drizzle') and c.relkind in ('r','p','f','v','m','S')
         union all
         select n.nspname, p.proname, 'pg_proc'
         from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
         where n.nspname in ('public','drizzle') and p.prokind in ('f','p')
         union all
         select n.nspname, t.typname, 'pg_type'
         from pg_type t
         join pg_namespace n on n.oid = t.typnamespace
         where n.nspname in ('public','drizzle') and t.typcategory <> 'A'
         union all
         select n.nspname, c.relname, 'dependent'
         from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
         where n.nspname not in ('public','drizzle')
           and exists (
             select 1 from pg_depend d
             where d.deptype = 'n' and d.objid = c.oid
               and d.refobjid in (
                 select x.oid from pg_class x join pg_namespace nx on nx.oid = x.relnamespace
                 where nx.nspname in ('public','drizzle') and x.relkind in ('r','p','f','v','m','S')
                 union all
                 select p2.oid from pg_proc p2 join pg_namespace n2 on n2.oid = p2.pronamespace
                 where n2.nspname in ('public','drizzle') and p2.prokind in ('f','p')
                 union all
                 select t2.oid from pg_type t2 join pg_namespace n3 on n3.oid = t2.typnamespace
                 where n3.nspname in ('public','drizzle') and t2.typcategory <> 'A'
               )
           )
       ) x`
    );
    const count = Number(r.rows[0]?.c ?? -1);
    if (Number.isNaN(count) || count < 0) {
      return { empty: false, count: -1, detail: 'не удалось разобрать счётчик объектов схем public/drizzle (не пусто по умолчанию, fail-closed)' };
    }
    return {
      empty: count === 0,
      count,
      detail:
        count === 0
          ? 'схемы public/drizzle пусты по системным каталогам (таблицы/секции/внешние/вью/мат.вью/последовательности/функции/процедуры/типы/перекрёстные зависимости отсутствуют) — БД действительно чистая'
          : `журнал отсутствует, но каталоги схем public/drizzle (и зависимые вне схем) содержат ${count} значимых объектов (включая зависимости, которые снёс бы DROP SCHEMA CASCADE) — reset запрещён до DROP`,
    };
  } catch (e) {
    // fail-closed: недоступный каталог, ограниченная видимость текущего пользователя, отказ прав —
    // состояние схемы достоверно не определяется → «не пусто», сброс запрещён до DROP
    return { empty: false, count: -1, detail: `состояние схем не определено (fail-closed, DROP запрещён): ${(e as Error).message}` };
  }
}

/** Чтение журнала БД БЕЗ маскировки ошибки: невозможность прочитать состояние — исключение (§2.2/§2.3). */
export async function queryJournalOrThrow(pool: Pool): Promise<{ id: number; hash: string; created_at: string }[]> {
  const r = await pool.query<{ id: number; hash: string; created_at: string }>(
    'select id, hash, created_at from drizzle.__drizzle_migrations order by created_at, id'
  );
  return r.rows;
}
