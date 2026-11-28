import type { PoolClient } from 'pg';
import { addMove, availableFor } from './stock-moves.ts';

// РЕЗЕРВ ФАКТИЧЕСКИ ДОСТУПНОГО КОЛИЧЕСТВА (ФТ v11, находки D1 и D2).
//
// Было: переход в «Резерв» менял только состояние строки. Резерв не сверялся с остатком
// (можно было «зарезервировать» 99 шт при нулевом остатке), доступное количество не
// уменьшалось, а недостающее количество нигде не выделялось, и кнопки
// «Резервировать доступное» не существовало вовсе.
//
// Стало: одна функция на оба входа (`POST /lines/transition {to:reserve}` и
// `POST /supply/available`). Она
//   1. считает свободный остаток номенклатуры (`available = on_hand − reserved`);
//   2. резервирует доступную часть движением `reserve` — остаток становится меньше;
//   3. недостающее выделяет ОТДЕЛЬНОЙ строкой дозаказа со ссылкой на исходную;
//   4. возвращает счётчики, чтобы вызывающий показал результат оператору.
//
// ПОВТОРНЫЙ РЕЗЕРВ НЕВОЗМОЖЕН ПО ПОСТРОЕНИЮ: резервируется только свободный остаток,
// а он уже уменьшен предыдущим движением `reserve`; строка дозаказа имеет состояние
// `new`, то есть «ещё не зарезервирована», и повторный вызов зарезервирует уже ЕЁ
// доступную часть — это и есть повторная обработка, а не дубль.

export interface ReserveRow {
  id: string;
  nomenclature_id: string | null;
  quantity: string | null;
  status: string;
}

export interface ReserveResult {
  /** Строк, у которых что-то ушло в резерв. */
  reserved: number;
  /** Сколько всего зарезервировано. */
  reservedQty: number;
  /** Созданных строк дозаказа. */
  backordered: number;
  /** Идентификаторы строк дозаказа. */
  backorderIds: string[];
  /** Строки, которые не удалось обработать, с причиной. */
  skipped: string[];
}

/** Зарезервировать доступное по строкам. Вызывается ВНУТРИ транзакции вызывающего. */
export async function reserveAvailable(
  client: PoolClient,
  rows: ReserveRow[],
  authorId: string | null,
): Promise<ReserveResult> {
  const out: ReserveResult = { reserved: 0, reservedQty: 0, backordered: 0, backorderIds: [], skipped: [] };

  for (const line of rows) {
    if (!line.nomenclature_id) {
      out.skipped.push(`${line.id}: нет номенклатуры — резервировать нечего`);
      continue;
    }
    const want = Number(line.quantity ?? 0);
    if (!(want > 0)) {
      out.skipped.push(`${line.id}: количество ${line.quantity ?? 0}`);
      continue;
    }

    // Блокировка по номенклатуре охватывает ЧТЕНИЕ остатка и ЗАПИСЬ резерва:
    // два параллельных запроса не могут зарезервировать одно и то же количество.
    await client.query(`select pg_advisory_xact_lock(hashtextextended($1, 0))`, [line.nomenclature_id]);
    const free = await availableFor(client, line.nomenclature_id);
    const take = Math.max(0, Math.min(want, free));

    if (take > 0) {
      await addMove(client, {
        nomenclatureId: line.nomenclature_id, kind: 'reserve', quantity: take,
        lineId: line.id, comment: 'Резерв под заказ (M3)', authorId,
      });
      out.reserved += 1;
      out.reservedQty += take;
      // Состояние «Резерв» ставится строке: зарезервированная часть идёт по процессу
      // дальше (комплектация → отгрузка). Частичность видна по строке дозаказа и в
      // комментарии — отдельного состояния «частично зарезервировано» в модели нет,
      // и вводить его значило бы менять карту процессов.
      await client.query(
        `update line set status = 'reserve', version = version + 1, updated_at = now() where id = $1`,
        [line.id],
      );
    }

    if (take < want) {
      const rest = want - take;
      const created = await client.query<{ id: string }>(
        `insert into line (customer_order_id, operation, status, quantity, order_date,
                           nomenclature_id, customer_id, contract_id, supplier_id,
                           comment, parent_line_id, urgency, territory, author_id)
         select customer_order_id, operation, 'new', $2, current_date,
                nomenclature_id, customer_id, contract_id, supplier_id,
                $3, id, urgency, territory, $4
           from line where id = $1
          returning id`,
        [line.id, rest,
          take > 0 ? `К дозаказу: не хватило ${rest} из ${want} (частичный резерв)`
            : `К дозаказу: на складе нет (нужно ${want})`,
          authorId],
      );
      const backorderId = created.rows[0]!.id;

      // Заявка клиента переносится в строку дозаказа: иначе дефицит потерял бы
      // «как написал клиент» и на рабочем месте сопоставления его было бы не узнать.
      await client.query(
        `insert into line_fact (id, client_order_number, fact_name, fact_qty, fact_article, fact_unit, vehicle_plate)
         select $1, client_order_number, fact_name, $2, fact_article, fact_unit, vehicle_plate
           from line_fact where id = $3`,
        [backorderId, String(rest), line.id],
      );
      await client.query(`insert into line_mark (id, marked) values ($1, false)`, [backorderId]);

      if (take > 0) {
        await client.query(
          `update line set quantity = $2, comment = coalesce(comment, '') || ' · частичный резерв',
                  version = version + 1, updated_at = now()
            where id = $1`,
          [line.id, take],
        );
      }
      out.backordered += 1;
      out.backorderIds.push(backorderId);
    }
  }

  return out;
}

/**
 * РУЧНОЙ РЕЗЕРВ по решению менеджера (ФТ v10).
 *
 * Отличие от `reserveAvailable`: здесь НЕТ раздвоения. Если доступного количества не
 * хватает — отказ; частичный резерв с дозаказом делает отдельное действие
 * `POST /supply/available`. Так две кнопки не подменяют друг друга.
 *
 * ПРАВИЛО ВЛАДЕЛЬЦА: строка БЕЗ номенклатуры зарезервирована быть не может — движения
 * не создаётся, состояние не меняется, причина называется словами, строка остаётся
 * доступной для сопоставления и после него резервируется как обычно.
 */
export async function reserveManual(
  client: PoolClient,
  line: { id: string; name: string; nomenclature_id: string | null; quantity: string | null },
  authorId: string | null,
): Promise<{ ok: boolean; reservedQty: number; reason: string | null }> {
  if (!line.nomenclature_id) {
    return { ok: false, reservedQty: 0,
      reason: `${line.name}: номенклатура не сопоставлена — резервировать нечего. `
        + 'Сопоставьте позицию и повторите.' };
  }
  const want = Number(line.quantity ?? 0);
  if (!(want > 0)) {
    return { ok: false, reservedQty: 0, reason: `${line.name}: количество ${line.quantity ?? 0}` };
  }

  // Та же блокировка, что и в частичном резерве: чтение остатка и запись движения
  // должны быть неразрывны, иначе два менеджера зарезервируют один товар.
  await client.query(`select pg_advisory_xact_lock(hashtextextended($1, 0))`, [line.nomenclature_id]);
  const free = await availableFor(client, line.nomenclature_id);
  if (want > free) {
    return { ok: false, reservedQty: 0,
      reason: `${line.name}: нужно ${want}, свободного остатка ${free} — `
        + 'используйте «Резервировать доступное»' };
  }

  await addMove(client, { nomenclatureId: line.nomenclature_id, kind: 'reserve',
    quantity: want, lineId: line.id, comment: 'Резерв под заказ (M3)', authorId });
  await client.query(
    `update line set status = 'reserve', version = version + 1, updated_at = now() where id = $1`,
    [line.id],
  );
  return { ok: true, reservedQty: want, reason: null };
}