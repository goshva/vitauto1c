import type { PoolClient } from 'pg';
import { Problem } from './problem.ts';

// ПРОВЕРКИ СОЗДАНИЯ ВОЗВРАТА (задачи 1 и 5 спринта 1D), вынесены из обработчика,
// чтобы `returns.ts` укладывался в архитектурный лимит 200 строк.
//
// Дефект, который здесь закрывается: прежняя проверка смотрела на МАССИВ непустых
// `shipment_doc_id` и считала число отгрузок. Смешанный набор (строка с отгрузкой и
// строка без неё) проходил её: одна отгрузка «видна», возврат создаётся, и в документ
// попадает неотгруженная строка.
//
// Теперь проверяется КАЖДАЯ строка, и набор либо проходит целиком, либо отклоняется
// целиком — частичного возврата из смешанного набора не бывает.

export interface ReturnCandidate {
  id: string;
  shipment_doc_id: string | null;
}

/** Причина отказа или `null`, если набор строк пригоден для возврата. */
export async function validateReturnLines(
  client: PoolClient, lines: ReturnCandidate[],
): Promise<Problem | null> {
  if (lines.length === 0) {
    return new Problem(409, 'nothing_marked',
      'Нет отмеченных строк для возврата. Отметьте строки в списке и повторите.');
  }

  // 1. Каждая строка должна быть отгружена.
  const unshipped = lines.filter((l) => !l.shipment_doc_id);
  if (unshipped.length > 0) {
    return new Problem(409, 'not_shipped',
      `Нельзя оформить возврат по неотгруженным строкам (${unshipped.length} шт): сначала отгрузите заказ.`);
  }

  // 1а. Нельзя вернуть БОЛЬШЕ, чем фактически отгружено (инвариант 13 ФТ v18):
  // суммарное количество отмеченных строк не превышает расходные движения по ним.
  const moved = await client.query<{ s: string }>(
    `select coalesce(sum(m.quantity), 0)::text s from stock_move m
      where m.kind = 'expense' and m.line_id = any($1::uuid[])`,
    [lines.map((l) => l.id)],
  );
  const wanted = await client.query<{ s: string }>(
    `select coalesce(sum(l.quantity), 0)::text s from line l
      where l.id = any($1::uuid[]) and not l.deleted`,
    [lines.map((l) => l.id)],
  );
  if (Number(wanted.rows[0]!.s) > Number(moved.rows[0]!.s)) {
    return new Problem(409, 'return_over_shipped',
      `Возврат больше отгруженного: отмеченных ${wanted.rows[0]!.s} шт, фактически отгружено ${moved.rows[0]!.s} шт.`);
  }

  // 2. Все строки — из ОДНОЙ отгрузки. Связь «возврат — несколько отгрузок» моделью
  //    не поддержана (`return_order.shipment_id` один).
  const shipments = [...new Set(lines.map((l) => String(l.shipment_doc_id)))];
  if (shipments.length > 1) {
    return new Problem(409, 'multiple_shipments',
      `Строки относятся к ${shipments.length} отгрузкам: один возврат оформляется по одной.`);
  }
  const shipmentId = shipments[0]!;

  // 3. Отгрузка существует и не удалена.
  const alive = await client.query(
    `select 1 from shipment where id = $1 and deleted_at is null`, [shipmentId]);
  if (alive.rowCount === 0) {
    return new Problem(409, 'shipment_gone', 'Исходная отгрузка удалена: возврат по ней оформить нельзя.');
  }

  // 4. Фактическая отгрузка: по каждой строке должен быть расход `expense`. Состояние
  //    документа берётся с фактического движения, а не с признака в строке.
  const noExpense = await client.query<{ id: string }>(
    `select l.id from line l
      where l.id = any($1::uuid[])
        and not l.deleted
        and not exists (select 1 from stock_move m
                         where m.line_id = l.id and m.kind = 'expense')`,
    [lines.map((l) => l.id)],
  );
  if (noExpense.rowCount! > 0) {
    return new Problem(409, 'not_shipped',
      `По ${noExpense.rowCount} строкам нет фактической отгрузки: принимать нечего.`);
  }

  // 5. Строка не должна быть включена в другой возврат. Выборка идёт под `for update`,
  //    поэтому проверка и присвоение `return_id` неразрывны.
  const busy = await client.query<{ id: string }>(
    `select id from line where id = any($1::uuid[]) and not deleted and return_id is not null`,
    [lines.map((l) => l.id)],
  );
  if (busy.rowCount! > 0) {
    return new Problem(409, 'already_in_return',
      `${busy.rowCount} строк уже включены в возврат: обновите список и повторите.`);
  }

  return null;
}
