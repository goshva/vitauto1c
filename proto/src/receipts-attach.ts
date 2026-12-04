import type { PoolClient } from 'pg';

// Привязка строк к приходному документу — анти-гонка (TASK 10.13-A).
// Отбор ПОД блокировкой строк и повторная проверка ВСЕХ условий (не удалена,
// не привязана к приходу, допустимый статус, не связана с удалённым заказом).
// К документу попадают только строки, прошедшие повторную проверку.

export interface ReceiptAttach { attachedIds: string[]; attachedStatuses: string[] }

/** Повторный отбор отмеченных строк под блокировкой и отсечение по `not deleted`,
 * `receipt_id is null`, допустимым статусам и отсутствию связи с удалённым заказом.
 * Привязка пишет ИМЕННО `receiptId` создаваемого документа (id известен до привязки). */
export async function guardedReceiptCandidates(
  client: PoolClient,
  statuses: readonly string[],
  receiptId: string,
): Promise<ReceiptAttach> {
  const g = await client.query<{ id: string; status: string }>(
    `with candidates as (
       select l.id
         from line l join line_mark m on m.id = l.id and m.marked
        where not l.deleted and l.receipt_id is null
          and l.shipment_doc_id is null
          and l.status = any($1::text[])
          and (l.supplier_order_id is null
               or not exists (select 1 from supplier_order so where so.id = l.supplier_order_id and so.deleted_at is not null))
        order by l.order_date, l.id
          for update
     )
     update line l set receipt_id = $2, version = version + 1, updated_at = now()
       from candidates c where l.id = c.id
     returning l.id, l.status`,
    [statuses, receiptId],
  );
  return { attachedIds: g.rows.map((r) => r.id), attachedStatuses: g.rows.map((r) => r.status) };
}

/** То же анти-гонкой для отгрузок: `shipment_doc_id is null`, допустимый статус,
 * не удалена, не связана с удалённым заказом поставщику. */
export interface ShipmentAttach { attachedIds: string[] }

export async function guardedShipmentCandidates(
  client: PoolClient,
  statuses: readonly string[],
  shipmentId: string,
): Promise<ShipmentAttach> {
  const g = await client.query<{ id: string }>(
    `with candidates as (
       select l.id
         from line l join line_mark m on m.id = l.id and m.marked
        where not l.deleted and l.shipment_doc_id is null
          and l.receipt_id is null
          and l.status = any($1::text[])
          and (l.supplier_order_id is null
               or not exists (select 1 from supplier_order so where so.id = l.supplier_order_id and so.deleted_at is not null))
        order by l.order_date, l.id
          for update
     )
     update line l set shipment_doc_id = $2, version = version + 1, updated_at = now()
       from candidates c where l.id = c.id
     returning l.id`,
    [statuses, shipmentId],
  );
  return { attachedIds: g.rows.map((r) => r.id) };
}
