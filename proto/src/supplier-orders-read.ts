import { pool } from './db.ts';
import { Problem } from './problem.ts';

// ЧТЕНИЕ ЗАГОЛОВКА ЗАКАЗА ПОСТАВЩИКУ — общее для переходов и удаления.
//
// Вынесено отдельным модулем по размеру (`supplier-orders-flow.ts` вышел за лимит
// 200 строк), но разделение вышло и по смыслу: здесь только «найти активный заказ»,
// а правила переходов и удаления живут в своих файлах.
//
// ВАЖНО: `deleted_at is null` — логически удалённый заказ этим загрузчиком НЕ находится.
// Поэтому изменяющие маршруты (переходы, удаление) на удалённом заказе отвечают 404,
// а чтение удалённого заказа возможно только явным путём (`includeDeleted=1`,
// `src/supplier-orders.ts`) — так требует `DEC-OWNER-12` и `68` §7.3.

export interface OrderHead {
  id: string;
  number: string | null;
  status: string;
}

export async function loadSupplierOrder(id: string): Promise<OrderHead> {
  const r = await pool.query<OrderHead>(
    `select id, number, status from supplier_order where id = $1 and deleted_at is null`,
    [id],
  );
  if (r.rowCount === 0) throw new Problem(404, 'not_found', `Заказ поставщику ${id} не найден`);
  return r.rows[0]!;
}
