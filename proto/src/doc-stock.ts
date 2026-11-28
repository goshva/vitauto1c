import type { PoolClient } from 'pg';
import { addMove, availableFor, lockNomenclatures, placeFor, reservedOf } from './stock-moves.ts';

// СКЛАДСКИЕ ОПЕРАЦИИ ДОКУМЕНТОВ: отгрузка и возврат.
//
// Вынесены из обработчиков, чтобы у остатка была ОДНА логика на оба документа и чтобы
// обработчики оставались короткими (архитектурный гейт: файл ≤ 200 строк).
//
// ПОЧЕМУ ЭТО ВАЖНО. До этой правки движения создавались только приёмкой, списанием по
// наряду и ручным движением: отгрузка и возврат меняли состояния, но не остаток
// (находка D6 аудита). Из-за этого себестоимость продаж не списывалась, а в остатках
// появлялись отрицательные значения.

/** Списать товар по отгрузке. Возвращает число списанных строк или причину отказа. */
export async function shipStock(
  client: PoolClient, shipmentId: string, number: string,
): Promise<{ moved: number; denial: string | null }> {
  const rows = await client.query<{
    id: string; nomenclature_id: string | null; quantity: string | null;
    warehouse_id: string | null; cell_id: string | null; batch_id: string | null;
  }>(
    `select id, nomenclature_id, quantity, warehouse_id, cell_id, batch_id
       from line where shipment_doc_id = $1 and not deleted order by id`,
    [shipmentId],
  );

  // ПРОВЕРКА ИДЁТ ПО НОМЕНКЛАТУРЕ, А НЕ ПО СТРОКЕ.
  //
  // Дефект: строки проверялись независимо, каждая — против одного и того же свободного
  // остатка. Две строки по 6 при остатке 10 проходили обе, и суммарно списывалось 12.
  // Теперь потребность складывается по номенклатуре, и сравнивается СУММА.
  //
  // Доступное = свободный остаток + резервы ИМЕННО ЭТИХ строк (чужой резерв как
  // доступный не считается: он держит товар под другой заказ).
  const demand = new Map<string, number>();
  const credit = new Map<string, number>();

  // Блокировки в едином (сортированном) порядке — задача 4.
  await lockNomenclatures(client, rows.rows.map((l) => l.nomenclature_id).filter((x): x is string => Boolean(x)));

  for (const line of rows.rows) {
    if (!line.nomenclature_id) continue;
    demand.set(line.nomenclature_id, (demand.get(line.nomenclature_id) ?? 0) + Number(line.quantity ?? 0));
    credit.set(line.nomenclature_id,
      (credit.get(line.nomenclature_id) ?? 0) + (await reservedOf(client, line.id)));
  }

  for (const [nomenclatureId, need] of demand) {
    const free = await availableFor(client, nomenclatureId);
    const own = credit.get(nomenclatureId) ?? 0;
    if (need > free + own) {
      // Ни одного движения не создано: отказ до записи, транзакция откатывается целиком.
      return { moved: 0, denial: `Нельзя отгрузить ${need}: доступно ${free + own} `
        + `(свободно ${free}, резерв этих строк ${own}). Проверьте приёмку и резервы.` };
    }
  }
  for (const line of rows.rows) {
    if (!line.nomenclature_id) continue;
    await client.query(`select pg_advisory_xact_lock(hashtextextended($1, 0))`, [line.nomenclature_id]);
    const qty = Number(line.quantity ?? 0);
    const free = await availableFor(client, line.nomenclature_id);
    const own = await reservedOf(client, line.id);
    const usable = free + own;
    if (qty > usable) {
      return { moved: 0, denial: `Нельзя отгрузить ${qty}: доступно ${usable} `
        + `(свободно ${free}, резерв строки ${own}). Проверьте приёмку и резервы.` };
    }
  }

  for (const line of rows.rows) {
    if (!line.nomenclature_id) continue;
    const place = line.cell_id
      ? { warehouse_id: line.warehouse_id, cell_id: line.cell_id, batch_id: line.batch_id }
      : await placeFor(client, line.nomenclature_id);
    const held = await reservedOf(client, line.id);
    if (held > 0) {
      // Товар уехал — держать его зарезервированным больше нечего.
      await addMove(client, { nomenclatureId: line.nomenclature_id, kind: 'unreserve',
        quantity: held, warehouseId: place?.warehouse_id, cellId: place?.cell_id,
        batchId: place?.batch_id, lineId: line.id, comment: 'Резерв закрыт отгрузкой' });
    }
    await addMove(client, { nomenclatureId: line.nomenclature_id, kind: 'expense',
      quantity: line.quantity ?? 0, warehouseId: place?.warehouse_id, cellId: place?.cell_id,
      batchId: place?.batch_id, lineId: line.id, comment: `Отгрузка ${number}` });
  }

  return { moved: rows.rowCount ?? 0, denial: null };
}

/** Приход по возврату. Повторный приход невозможен: вызывается из перехода в `accepted`. */
export async function returnStock(
  client: PoolClient, returnId: string, number: string,
): Promise<number> {
  const rows = await client.query<{
    id: string; nomenclature_id: string | null; quantity: string | null;
    warehouse_id: string | null; cell_id: string | null;
  }>(
    `select id, nomenclature_id, quantity, warehouse_id, cell_id
       from line where return_id = $1 and not deleted order by id`,
    [returnId],
  );

  // БЛОКИРОВКИ В ЕДИНОМ ПОРЯДКЕ (задача 4): набор номенклатур сортируется,
  // поэтому взаимная блокировка с отгрузкой и резервом невозможна.
  await lockNomenclatures(client, rows.rows.map((l) => l.nomenclature_id).filter((x): x is string => Boolean(x)));

  let moved = 0;
  for (const line of rows.rows) {
    // НОМЕНКЛАТУРА ОБЯЗАТЕЛЬНА: без неё приход не к чему привязать, и документ
    // не должен переходить в «принят» (задача 3). Отказ до любых движений.
    if (!line.nomenclature_id) return -3;

    // ПРЕДЕЛ ВОЗВРАТА — ФАКТИЧЕСКИ ОТГРУЖЕННОЕ ЗА ВЫЧЕТОМ ПРЕДЫДУЩИХ ВОЗВРАТОВ.
    //
    // Проверяется по ДВИЖЕНИЯМ, а не по состоянию документа: расход `expense` — это
    // факт, что товар уехал, а состояние можно поставить и вручную. Нет расхода —
    // принимать нечего (задача 3 спринта).
    //
    // Блокировка по строке: две одновременные приёмки возвратов по одной исходной
    // строке выстраиваются в очередь и не могут создать два прихода.
    await client.query(`select pg_advisory_xact_lock(hashtextextended($1::text, 0))`, [line.id]);
    const shipped = await client.query<{ a: string }>(
      `select coalesce(sum(quantity), 0)::text as a from stock_move
        where line_id = $1 and kind = 'expense'`, [line.id]);
    const returned = await client.query<{ a: string }>(
      `select coalesce(sum(quantity), 0)::text as a from stock_move
        where line_id = $1 and kind = 'return'`, [line.id]);
    const shippedQty = Number(shipped.rows[0]!.a);
    const returnedQty = Number(returned.rows[0]!.a);
    if (shippedQty <= 0) {
      return -1; // по строке нет фактического расхода: товар не отгружали
    }
    if (returnedQty + Number(line.quantity ?? 0) > shippedQty) {
      return -2; // возврат сверх отгруженного (или повторный)
    }
  }
  for (const line of rows.rows) {
    if (!line.nomenclature_id) continue;
    await addMove(client, { nomenclatureId: line.nomenclature_id, kind: 'return',
      quantity: line.quantity ?? 0, warehouseId: line.warehouse_id, cellId: line.cell_id,
      lineId: line.id, comment: `Возврат ${number} принят на склад (K6)` });
    moved++;
  }
  return moved;
}
