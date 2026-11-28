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

  // Сначала проверяем ВСЕ строки: так недостаток виден до первой записи, и откат
  // транзакции не нужен — операция остаётся атомарной.
  for (const line of rows.rows) {
    if (!line.nomenclature_id) continue;
    const qty = Number(line.quantity ?? 0);
    const free = await availableFor(client, line.nomenclature_id);
    if (qty > free) {
      return { moved: 0, denial: `Нельзя отгрузить ${qty}: свободного остатка ${free}. `
        + 'Проверьте приёмку и резерв по этой номенклатуре.' };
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
    await addMove(client, { nomenclatureId: line.nomenclature_id, kind: 'return',
      quantity: line.quantity ?? 0, warehouseId: line.warehouse_id, cellId: line.cell_id,
      lineId: line.id, comment: `Возврат ${number} принят на склад (K6)` });
    moved++;
  }
  return moved;
}
