import type { PoolClient } from 'pg';

// ЕДИНАЯ ТОЧКА СКЛАДСКИХ ДВИЖЕНИЙ.
//
// Все изменения остатка идут через `stock_move`, а остаток считается представлением
// `stock_balance`:
//   on_hand  = receipt + return − expense − write_off
//   reserved = reserve − unreserve
//   available = on_hand − reserved
//
// ВИДЫ ДВИЖЕНИЙ И ИХ СМЫСЛ:
//   receipt   приход по приёмке (K1)
//   return    приход по возврату от клиента (K6)
//   expense   расход при отгрузке (K5)
//   write_off списание по заказ-наряду (G9) и при выдаче
//   reserve   резерв под заказ (M3)
//   unreserve снятие резерва (отмена, закрытие)
//   transfer  перемещение: количество не меняется, меняется место (M16/K2)
//
// Модуль существует, чтобы движение нельзя было создать «по-своему» в обработчике:
// до него вставки были в трёх файлах, и два контура (отгрузка и возврат) движений
// не создавали вовсе (находки D6 и D1 аудита).

type MoveKind = 'receipt' | 'return' | 'expense' | 'write_off' | 'reserve' | 'unreserve' | 'transfer';

interface MoveInput {
  nomenclatureId: string;
  kind: MoveKind;
  quantity: number | string;
  warehouseId?: string | null;
  cellId?: string | null;
  batchId?: string | null;
  lineId?: string | null;
  workOrderId?: string | null;
  comment?: string | null;
  authorId?: string | null;
}

/** Записать движение. Вызывается ВНУТРИ транзакции вызывающего. */
export async function addMove(client: PoolClient, m: MoveInput): Promise<void> {
  await client.query(
    `insert into stock_move (nomenclature_id, warehouse_id, cell_id, batch_id, line_id,
                             work_order_id, kind, quantity, comment, author_id)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [m.nomenclatureId, m.warehouseId ?? null, m.cellId ?? null, m.batchId ?? null,
      m.lineId ?? null, m.workOrderId ?? null, m.kind, m.quantity,
      m.comment ?? null, m.authorId ?? null],
  );
}

/** Свободный остаток номенклатуры: поступило минус зарезервировано. */
export async function availableFor(client: PoolClient, nomenclatureId: string): Promise<number> {
  const r = await client.query<{ a: string }>(
    `select coalesce(sum(on_hand - reserved), 0)::text as a
       from stock_balance where nomenclature_id = $1`,
    [nomenclatureId],
  );
  return Number(r.rows[0]!.a);
}

/** Место для списания: там, где свободного остатка больше (по партиям и ячейкам). */
export async function placeFor(
  client: PoolClient, nomenclatureId: string,
): Promise<{ warehouse_id: string | null; cell_id: string | null; batch_id: string | null } | null> {
  const r = await client.query<{ warehouse_id: string | null; cell_id: string | null; batch_id: string | null }>(
    `select warehouse_id, cell_id, batch_id from stock_balance
      where nomenclature_id = $1 and (on_hand - reserved) > 0
      order by (on_hand - reserved) desc limit 1`,
    [nomenclatureId],
  );
  return r.rows[0] ?? null;
}

/** Сколько уже зарезервировано по строке (для снятия резерва). */
/**
 * БЛОКИРОВКИ ПО НОМЕНКЛАТУРАМ В ЕДИНОМ ПОРЯДКЕ (задача 4).
 *
 * Разные транзакции, блокирующие несколько номенклатур, могут взять их в разном
 * порядке — это взаимная блокировка PostgreSQL (deadlock). Порядок приводится к
 * сортированному: одинаковый набор даёт одинаковую последовательность, и deadlock
 * становится невозможен по построению.
 *
 * Блокировки транзакционные: снимаются коммитом или откатом.
 */
export async function lockNomenclatures(client: PoolClient, ids: string[]): Promise<void> {
  const unique = [...new Set(ids.filter(Boolean))].sort();
  for (const id of unique) {
    await client.query(`select pg_advisory_xact_lock(hashtextextended($1, 0))`, [id]);
  }
}

export async function reservedOf(client: PoolClient, lineId: string): Promise<number> {
  const r = await client.query<{ a: string }>(
    `select coalesce(sum(case when kind = 'reserve' then quantity
                              when kind = 'unreserve' then -quantity else 0 end), 0)::text as a
       from stock_move where line_id = $1`,
    [lineId],
  );
  return Number(r.rows[0]!.a);
}
