import type { PoolClient } from 'pg';

// ПРАВИЛА ЛОГИЧЕСКОГО УДАЛЕНИЯ ЗАКАЗА ПОСТАВЩИКУ — вынесены из
// `supplier-orders-delete.ts` (лимит 200 строк). Бизнес-правила проекта `68` R2,
// решения владельца `DEC-OWNER-13/14/15/17/18`. Ничего не удаляют физически.

/** Подсчёт складских блокировщиков внутри транзакции удаления (DEC-OWNER-17, O-5):
 * проверяется САМ факт связи (`line.receipt_id`/`line.shipment_doc_id` не null),
 * а не `posted` — непроведённый приход запрещает так же, как проведённый. */
export async function deliveryBlockersOf(client: PoolClient, orderId: string): Promise<{ receipts: number; shipments: number }> {
  const r = await client.query<{ receipts: string; shipments: string }>(
    `select
       (select count(*) from line l
         where l.supplier_order_id = $1 and not l.deleted and l.receipt_id is not null)::text as receipts,
       (select count(*) from line l
         where l.supplier_order_id = $1 and not l.deleted and l.shipment_doc_id is not null)::text as shipments`,
    [orderId],
  );
  return { receipts: Number(r.rows[0]!.receipts ?? 0), shipments: Number(r.rows[0]!.shipments ?? 0) };
}

/** Исторический снимок исходного состава заказа (DEC-OWNER-18, O-1): все значимые
 * поля фактической схемы `line` + `line_fact` + наименование номенклатуры на момент
 * удаления. Вызывается ДО освобождения резерва и отсоединения строк; результат
 * уходит в строгую запись `audit_log.details.lines` той же транзакции. */
export async function compositionSnapshotOf(client: PoolClient, orderId: string): Promise<unknown> {
  const r = await client.query<{ json: unknown }>(
    `select json_agg(json_build_object(
             'id', l.id,
             'nomenclatureId', l.nomenclature_id,
             'nomenclatureName', n.name,
             'article', n.article,
             'factName', f.fact_name,
             'factArticle', f.fact_article,
             'factUnit', f.fact_unit,
             'factQty', f.fact_qty,
             'vehiclePlate', f.vehicle_plate,
             'clientOrderNumber', f.client_order_number,
             'quantity', l.quantity::text,
             'costPrice', l.cost_price::text,
             'salePrice', l.sale_price::text,
             'rrc', l.rrc::text,
             'status', l.status,
             'operation', l.operation,
             'orderDate', l.order_date::text,
             'internalOrderNumber', l.internal_order_number,
             'supplierId', l.supplier_id,
             'supplierOfferId', l.supplier_offer_id,
             'batchId', l.batch_id,
             'contractId', l.contract_id,
             'customerId', l.customer_id,
             'warehouseId', l.warehouse_id,
             'cellId', l.cell_id,
             'zoneId', l.zone_id,
             'selfPickup', l.self_pickup,
             'urgency', l.urgency,
             'territory', l.territory,
             'comment', l.comment,
             'serviceTypeId', l.service_type_id,
             'normHours', l.norm_hours::text,
             'executorId', l.executor_id,
             'issuedById', l.issued_by_id,
             'signedOriginal', l.signed_original,
             'processId', l.process_id,
             'processStep', l.process_step,
             'createdAt', l.created_at::text,
             'updatedAt', l.updated_at::text,
             'deleted', l.deleted,
             'deletedAt', l.deleted_at::text)
             order by l.id) as json
        from line l
        left join nomenclature n on n.id = l.nomenclature_id
        left join line_fact f on f.id = l.id
       where l.supplier_order_id = $1 and not l.deleted`,
    [orderId],
  );
  return r.rows[0]?.json;
}
