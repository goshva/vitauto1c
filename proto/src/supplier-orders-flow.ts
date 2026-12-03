import { createRoute, z } from '@hono/zod-openapi';
import { pool } from './db.ts';
import { Problem, problemResponse } from './problem.ts';
import { createApi } from './api.ts';
import { uuid } from './domain/uuid.ts';
import {
  SUPPLIER_ORDER_STATES,
  checkSupplierOrderTransition,
  type SupplierOrderStatus,
} from './domain/supplier-order-state.ts';
import { loadSupplierOrder, type OrderHead } from './supplier-orders-read.ts';
import { deleteSupplierOrder } from './supplier-orders-delete.ts';

// Движение заказа поставщику: подтвердить (P1), отменить, получить.
// Вынесено из `supplier-orders.ts` — на группу из 5–7 операций один файл не влезает
// (пятая группа подряд с той же закономерностью).
//
// Логическое удаление заказа живёт отдельно (`supplier-orders-delete.ts`): там своя
// транзакция, освобождение резерва и строгая запись журнала.

export const supplierOrdersFlow = createApi();

/** Переход состояния: общий обработчик для трёх операций. */
function addTransition(
  path: string,
  to: SupplierOrderStatus,
  title: string,
  allowedFrom: SupplierOrderStatus[],
): void {
  supplierOrdersFlow.openapi(createRoute({
    method: 'post',
    path,
    tags: ['purchase'],
    summary: title,
    request: { params: z.object({ id: uuid }) },
    responses: {
      200: { description: 'Состояние изменено', content: { 'application/json': { schema: z.object({
        id: uuid, status: z.string(), lines: z.number().int(),
      }) } } },
      404: { description: 'Заказ не найден' },
      409: { description: 'Недопустимый переход' },
    },
  }), async (c) => {
    const { id } = c.req.valid('param');

    let head: OrderHead;
    try {
      head = await loadSupplierOrder(id);
    } catch (e) {
      if (e instanceof Problem) return problemResponse(c, e);
      throw e;
    }

    if (!allowedFrom.includes(head.status as SupplierOrderStatus)) {
      const denial = checkSupplierOrderTransition(head.status, to);
      return problemResponse(c, new Problem(409, 'bad_transition', denial!));
    }

    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query(
        `update supplier_order set status = $2, version = version + 1, updated_at = now() where id = $1`,
        [id, to],
      );

      const lineStatus = SUPPLIER_ORDER_STATES[to].lineStatus;
      const lines = lineStatus
        ? await client.query(
            `update line set status = $2, version = version + 1, updated_at = now()
              where supplier_order_id = $1 and not deleted`,
            [id, lineStatus],
          )
        : { rowCount: 0 };

      await client.query('commit');
      return c.json({ id, status: to, lines: lines.rowCount ?? 0 }, 200);
    } catch (e) {
      await client.query('rollback');
      throw e;
    } finally {
      client.release();
    }
  });
}

// Подтверждение (P1): поставщик принял заказ в работу.
addTransition('/supplier-orders/{id}/confirm', 'confirmed',
  'Подтвердить заказ поставщику (P1)', ['new']);

// Получение: товар приехал. Строки идут на склад — размещение отдельным шагом (K2).
addTransition('/supplier-orders/{id}/receive', 'received',
  'Отметить получение товара', ['confirmed']);

// Отмена: строки возвращаются в «Новый», закупку можно начать заново.
addTransition('/supplier-orders/{id}/cancel', 'cancelled',
  'Отменить заказ у поставщика', ['new', 'confirmed']);

// --- DELETE /supplier-orders/{id} — логическое удаление заказа -------------------------
//
// Сам алгоритм — в `supplier-orders-delete.ts` (транзакция, `release` резерва, строгий
// журнал). Здесь только контракт маршрута, чтобы файл оставался в пределах лимита.

supplierOrdersFlow.openapi(createRoute({
  method: 'delete',
  path: '/supplier-orders/{id}',
  tags: ['purchase'],
  summary: 'Логически удалить заказ поставщику (черновик — как раньше; закрытый — только администратор)',
  request: { params: z.object({ id: uuid }) },
  responses: {
    200: { description: 'Заказ удалён', content: { 'application/json': { schema: z.object({
      id: uuid, released: z.number().int(), reservedReleased: z.number().int(),
    }) } } },
    403: { description: 'Нет права: чужой документ или закрытый заказ не у администратора' },
    404: { description: 'Заказ не найден' },
    409: { description: 'Статус не допускает удаления или есть поступления/отгрузки' },
  },
}), async (c) => deleteSupplierOrder(c, c.req.valid('param').id));
