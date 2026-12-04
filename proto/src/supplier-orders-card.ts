import { createRoute, z } from '@hono/zod-openapi';
import { pool } from './db.ts';
import { Problem, problemResponse } from './problem.ts';
import { createApi } from './api.ts';
import { hideColumns } from './domain/columns.ts';
import { roleOf } from './auth.ts';
import { uuid } from './domain/uuid.ts';

// КАРТОЧКА ЗАКАЗА ПОСТАВЩИКУ — отдельным модулем (файл `supplier-orders.ts` вышел
// за лимит 200 строк). Здесь только чтение: список и создание — в `supplier-orders.ts`,
// переходы — в `supplier-orders-flow.ts`, удаление — в `supplier-orders-delete.ts`.

export const supplierOrdersCard = createApi();

// DEC-OWNER-18 / O-1 (PRESERVE). Три состояния истории состава удалённого заказа:
//   `preserved`  — снимок в `audit_log` есть и содержит строки (исходный состав доступен);
//   `empty`      — снимок есть и исходный заказ ДЕЙСТВИТЕЛЬНО не содержал строк
//                  (в `details.lines` пустой массив, но запись удаления существует);
//   `missing`    — записи удаления нет, либо `details` не размечен/не разобрался
//                  (сбой целостности: это не «пустой заказ»). API отвечает 200 с
//                  пометкой `historyIntegrity` + диагностикой в логе — карточка
//                  открывается «только чтение», но отсутствие истории видно явно.
export type HistoryIntegrity = 'preserved' | 'empty' | 'missing';

export interface HistoricalComposition { integrity: HistoryIntegrity; lines: Array<Record<string, unknown>> }

export async function historicalComposition(orderId: string): Promise<HistoricalComposition> {
  const r = await pool.query<{ details: unknown; at: Date }>(
    `select details, at::text from audit_log
      where entity = 'supplier_order' and entity_id = $1 and action = 'delete'
      order by at desc, id desc
      limit 1`,
    [orderId],
  );
  const row = r.rows[0];
  if (!row) return { integrity: 'missing', lines: [] };
  const raw = row.details;
  let parsed: unknown = null;
  if (typeof raw === 'string' && raw !== '') { try { parsed = JSON.parse(raw); } catch { parsed = null; } }
  else if (raw !== null && raw !== undefined) parsed = raw;
  if (parsed === null || typeof parsed !== 'object') {
    console.error(`[history] заказ ${orderId}: details не разбирается — целостность O-1 нарушена (запись от ${row.at})`);
    return { integrity: 'missing', lines: [] };
  }
  const maybe = parsed as { lines?: unknown };
  if (!Array.isArray(maybe.lines)) {
    console.error(`[history] заказ ${orderId}: details.lines отсутствует — целостность O-1 нарушена`);
    return { integrity: 'missing', lines: [] };
  }
  return { integrity: maybe.lines.length > 0 ? 'preserved' : 'empty', lines: maybe.lines as Array<Record<string, unknown>> };
}

// `includeDeleted=1` — ЧТЕНИЕ ЛОГИЧЕСКИ УДАЛЁННОГО ЗАКАЗА (DEC-OWNER-12, `68` §7.3).
// Удалённый заказ сохраняет прямой адрес и открывается ТОЛЬКО на чтение: изменяющие
// маршруты по-прежнему не находят его (`loadSupplierOrder` фильтрует `deleted_at is null`),
// а признак `deleted_at` + `historyIntegrity` в ответе дают интерфейсу пометку «Удалён»
// и состояние истории O-1. Без флага поведение прежнее — 404.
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
      historyIntegrity: z.enum(['preserved', 'empty', 'missing']).optional(),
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

  // DEC-OWNER-18 / O-1: у удалённого заказа активные строки отвязаны, поэтому
  // состав читается из исторического снимка `audit_log` (три состояния выше).
  const history = includeDeleted && deletedAt !== null ? await historicalComposition(id) : null;
  const linesRows = history ? history.lines : (await pool.query(
    `select l.id, l.status, l.quantity, l.nomenclature_id, l.supplier_id,
            n.name as nomenclature, n.article, f.fact_name
       from line l
       left join nomenclature n on n.id = l.nomenclature_id
       left join line_fact f on f.id = l.id
      where l.supplier_order_id = $1 and not l.deleted
      order by l.id`,
    [id],
  )).rows;

  const response: Record<string, unknown> = {
    header: hideColumns(roleOf(c), [head.rows[0] as Record<string, unknown>])[0] as never,
    lines: hideColumns(roleOf(c), linesRows) as never[],
  };
  if (history) response.historyIntegrity = history.integrity;
  return c.json(response, 200);
});
