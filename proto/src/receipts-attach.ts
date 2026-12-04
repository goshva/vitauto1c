import type { PoolClient } from 'pg';

// Анти-гонка создания складских документов (TASK 10.13/10.14-A/B).
//
// Порядок операций (B1): СНАЧАЛА блокировка строк + повторная проверка условий БЕЗ записи,
// затем вставка заголовка документа, затем — и только тогда — привязка `line.receipt_id`/
// `line.shipment_doc_id` к уже существующему заголовку. Пустой документ невозможен:
// 0 строк после повторной проверки → rollback до вставки заголовка.
//
// Повторная проверка (в транзакции, под `for update`): not deleted, doc_id is null,
// допустимый статус, отсутствие связи с удалённым заказом поставщику.

export interface DocCandidates { ids: string[]; statuses: string[] }

/** Заблокировать отмеченные строки и перепроверить условия для прихода. Без записи. */
export async function lockReceiptCandidateLines(
  client: PoolClient,
  statuses: readonly string[],
): Promise<DocCandidates> {
  const g = await client.query<{ id: string; status: string }>(
    `select l.id, l.status
       from line l join line_mark m on m.id = l.id and m.marked
      where not l.deleted and l.receipt_id is null and l.status = any($1::text[])
        and (l.supplier_order_id is null
             or not exists (select 1 from supplier_order so where so.id = l.supplier_order_id and so.deleted_at is not null))
      order by l.order_date, l.id
        for update`,
    [statuses],
  );
  return { ids: g.rows.map((r) => r.id), statuses: g.rows.map((r) => r.status) };
}

/** Привязать приход к уже существующему заголовку (ид известен), только к строкам-кандидатам. */
export async function attachReceiptId(client: PoolClient, ids: string[], receiptId: string): Promise<number> {
  const u = await client.query<{ id: string }>(
    `update line l set receipt_id = $2, version = version + 1, updated_at = now()
       from (select id from line_mark where id = any($1::uuid[]) and marked) m
      where l.id = m.id
        and not l.deleted and l.receipt_id is null
      returning l.id`,
    [ids, receiptId],
  );
  return u.rowCount ?? 0;
}

/** Заблокировать отмеченные строки для отгрузки и перепроверить условия. Без записи. */
export async function lockShipmentCandidateLines(
  client: PoolClient,
  statuses: readonly string[],
): Promise<DocCandidates> {
  const g = await client.query<{ id: string; status: string }>(
    `select l.id, l.status
       from line l join line_mark m on m.id = l.id and m.marked
      where not l.deleted and l.shipment_doc_id is null and l.status = any($1::text[])
        and (l.supplier_order_id is null
             or not exists (select 1 from supplier_order so where so.id = l.supplier_order_id and so.deleted_at is not null))
      order by l.order_date, l.id
        for update`,
    [statuses],
  );
  return { ids: g.rows.map((r) => r.id), statuses: g.rows.map((r) => r.status) };
}

/** Привязать отгрузку к существующему заголовку, только к кандидатам. */
export async function attachShipmentId(client: PoolClient, ids: string[], shipmentId: string): Promise<number> {
  const u = await client.query<{ id: string }>(
    `update line l set shipment_doc_id = $2, version = version + 1, updated_at = now()
       from (select id from line_mark where id = any($1::uuid[]) and marked) m
      where l.id = m.id
        and not l.deleted and l.shipment_doc_id is null
      returning l.id`,
    [ids, shipmentId],
  );
  return u.rowCount ?? 0;
}
