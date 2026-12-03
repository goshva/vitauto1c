import { createRoute, z } from '@hono/zod-openapi';
import { pool } from './db.ts';
import { Problem, problemResponse } from './problem.ts';
import { createApi } from './api.ts';
import { uuid } from './domain/uuid.ts';
import { hideColumns } from './domain/columns.ts';
import { roleOf } from './auth.ts';

// КАРТОЧКА ЗАКАЗА ПОСТАВЩИКУ — отдельным модулем (файл `supplier-orders.ts` вышел
// за лимит 200 строк). Здесь только чтение: список и создание — в `supplier-orders.ts`,
// переходы — в `supplier-orders-flow.ts`, удаление — в `supplier-orders-delete.ts`.

export const supplierOrdersCard = createApi();

// `includeDeleted=1` — ЧТЕНИЕ ЛОГИЧЕСКИ УДАЛЁННОГО ЗАКАЗА (DEC-OWNER-12, `68` §7.3).
// Удалённый заказ сохраняет прямой адрес и открывается ТОЛЬКО на чтение: изменяющие
// маршруты по-прежнему не находят его (`loadSupplierOrder` фильтрует `deleted_at is null`),
// а признак `deleted_at` в ответе даёт интерфейсу пометку «Удалён». Без флага поведение
// прежнее — 404, чтобы удалённый заказ не появлялся в обычных выборках.
supplierOrdersCard.openapi(createRoute({
  method: 'get',
  path: '/supplier-orders/{id}',
  tags: ['purchase'],
  summary: 'Заказ поставщику со строками (удалённый — по includeDeleted=1, только чтение)',
  request: {
    params: z.object({ id: uuid }),
    query: z.object({ includeDeleted: z.string().optional() }),
  },
  responses: {
    200: { description: 'Заказ и его строки', content: { 'application/json': { schema: z.object({
      header: z.record(z.string(), z.unknown()),
      lines: z.array(z.record(z.string(), z.unknown())),
    }) } } },
    404: { description: 'Заказ не найден' },
  },
}), async (c) => {
  const { id } = c.req.valid('param');
  const includeDeleted = c.req.valid('query').includeDeleted === '1';

  const head = await pool.query(
    `select s.id, s.number, s.date, s.status, s.counterparty_id, s.customer_order_id,
            s.receipt_date, s.total, s.version, s.deleted_at, cp.name as supplier
       from supplier_order s left join counterparty cp on cp.id = s.counterparty_id
      where s.id = $1 and ($2 or s.deleted_at is null)`,
    [id, includeDeleted],
  );
  if (head.rowCount === 0) {
    return problemResponse(c, new Problem(404, 'not_found', `Заказ поставщику ${id} не найден`));
  }
  const deletedAt = head.rows[0]!.deleted_at as string | null;

  // DEC-OWNER-18 / O-1 (PRESERVE): у удалённого заказа активные строки отвязаны
  // (`supplier_order_id = null`), поэтому «заказ ↔ строки» после удаления не
  // восстанавливается из `line`. Исходный состав читается из исторического снимка
  // `audit_log` (append-only, триггерная защита неизменяемости), куда снимок пишется
  // в той же транзакции удаления. История не зависит ни от активных строк, ни от
  // текущего справочника номенклатуры и доступна после перезапуска приложения.
  const historyRows = includeDeleted && deletedAt !== null ? await historicalComposition(id) : null;
  const activeRows = historyRows === null
    ? (await pool.query(
      `select l.id, l.status, l.quantity, l.nomenclature_id, l.supplier_id,
              n.name as nomenclature, n.article, f.fact_name
         from line l
         left join nomenclature n on n.id = l.nomenclature_id
         left join line_fact f on f.id = l.id
        where l.supplier_order_id = $1 and not l.deleted
        order by l.id`,
      [id],
    )).rows
    : [];
  const linesRows = historyRows ?? activeRows;
  return c.json({
    header: hideColumns(roleOf(c), [head.rows[0] as Record<string, unknown>])[0] as never,
    lines: hideColumns(roleOf(c), linesRows) as never[],
  }, 200);
});

/** Исходный состав удалённого заказа на момент удаления (снимок хранится в журнале). */
export async function historicalComposition(orderId: string): Promise<Array<Record<string, unknown>>> {
  const r = await pool.query<{ details: unknown }>(
    `select details from audit_log
      where entity = 'supplier_order' and entity_id = $1 and action = 'delete'
      order by at desc, id desc
      limit 1`,
    [orderId],
  );
  const raw = r.rows[0]?.details;
  if (raw === null || raw === undefined) return [];
  const parsed: unknown =
    typeof raw === 'string' ? (raw === '' ? null : JSON.parse(raw)) : raw;
  if (parsed === null || typeof parsed !== 'object') return [];
  const maybe = parsed as { lines?: Array<Record<string, unknown>> };
  return Array.isArray(maybe.lines) ? maybe.lines : [];
}
