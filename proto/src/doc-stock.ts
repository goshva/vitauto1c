import type { PoolClient } from 'pg';
import { addMove, availableFor, placeFor, reservedOf } from './stock-moves.ts';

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

  // СНАЧАЛА ПРОВЕРЯЕМ ВСЕ СТРОКИ, ПОТОМ ПИШЕМ: недостаток виден до первой записи,
  // и транзакция остаётся атомарной.
  //
  // РАСЧЁТ ДОСТУПНОГО ДЛЯ СТРОКИ. Общий свободный остаток вычитать нельзя: в нём
  // учтён и резерв ЭТОЙ ЖЕ строки — товар, который как раз для неё и держат. Поэтому
  // доступное для строки = свободный остаток + её собственный резерв.
  //
  // БЛОКИРОВКА. Остаток читается под `pg_advisory_xact_lock` по номенклатуре: два
  // одновременных документа на одну номенклатуру выстраиваются в очередь и не могут
  // списать больше, чем есть. Блокировка снимается коммитом или откатом.
  //
  // НЕСКОЛЬКО СТРОК ОДНОЙ НОМЕНКЛАТУРЫ В ОДНОМ ДОКУМЕНТЕ учитываются по порядку:
  // движения предыдущих строк уже видны в этой же транзакции, поэтому вторая строка
  // видит уменьшенный остаток.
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

  let moved = 0;
  for (const line of rows.rows) {
    if (!line.nomenclature_id) continue;

    // ПРЕДЕЛ ВОЗВРАТА — ФАКТИЧЕСКИ ОТГРУЖЕННОЕ. Проверяем ВСЕ строки до первой записи:
    // возврат сверх отгруженного или повторный возврат не должны создать приход.
    await client.query(`select pg_advisory_xact_lock(hashtextextended($1, 0))`, [line.nomenclature_id]);
    const already = await client.query<{ a: string }>(
      `select coalesce(sum(quantity), 0)::text as a from stock_move
        where line_id = $1 and kind = 'return'`, [line.id]);
    const shipped = Number(line.quantity ?? 0);
    const returned = Number(already.rows[0]!.a);
    if (returned + shipped > shipped) {
      return -1; // уже принято столько же или больше — повторный приход запрещён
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
