import { createRoute, z } from '@hono/zod-openapi';
import { pool } from './db.ts';
import { Problem, problemResponse } from './problem.ts';
import { createApi } from './api.ts';
import { guard, userIdOf } from './auth.ts';
import { reserveAvailable } from './reserve.ts';

// «ЗАРЕЗЕРВИРОВАТЬ ДОСТУПНОЕ» (ФТ v11, находка D2).
//
// Такого адреса не было вовсе: кнопка отсутствовала, а аудит получал 404. Отличие от
// перехода в «Резерв» — в поведении при нехватке: обычный резерв отказывает, а это
// действие резервирует доступную часть и ВЫНОСИТ НЕДОСТАТОК ОТДЕЛЬНОЙ СТРОКОЙ
// дозаказа со ссылкой на исходную строку (`line.parent_line_id`).
//
// Автоматическую закупку действие НЕ создаёт: по ФТ v2 п. 3 автосоздание заказа
// поставщику отключено, закупка оформляется кнопкой на рабочем месте снабжения.

const api = createApi();

const body = z.object({
  /** Ограничить обработку одной строкой (кнопка в строке, а не в панели действий). */
  lineId: z.string().uuid().optional(),
});

const route = createRoute({
  method: 'post',
  path: '/supply/available',
  tags: ['supply'],
  summary: 'Зарезервировать доступное, недостаток вынести в дозаказ (ФТ v11)',
  request: { body: { content: { 'application/json': { schema: body } } } },
  responses: {
    200: { description: 'Итог частичного резерва', content: { 'application/json': { schema: z.object({
      reserved: z.number().int().describe('Строк, у которых что-то ушло в резерв'),
      reservedQty: z.number().describe('Сколько всего зарезервировано'),
      backordered: z.number().int().describe('Создано строк дозаказа'),
      backorderIds: z.array(z.string()).describe('Идентификаторы строк дозаказа'),
      skipped: z.array(z.string()).describe('Строки, которые не удалось обработать'),
      total: z.number().int().describe('Отмеченных строк всего'),
    }) } } },
    409: { description: 'Нет отмеченных строк', content: { 'application/json': { schema: z.any() } } },
  },
});

api.openapi(route, async (c) => {
  const denial = guard(c, 'line.transition');
  if (denial) return problemResponse(c, denial);

  const { lineId } = c.req.valid('json');

  const client = await pool.connect();
  try {
    await client.query('begin');

    const marked = await client.query<{
      id: string; nomenclature_id: string | null; quantity: string | null; status: string;
    }>(
      lineId
        ? `select l.id, l.nomenclature_id, l.quantity::text as quantity, l.status
             from line l
            where l.id = $1 and not l.deleted
              and l.status = 'new'
              and not exists (select 1 from stock_move m
                               where m.line_id = l.id and m.kind = 'reserve')
            for update of l`
        : `select l.id, l.nomenclature_id, l.quantity::text as quantity, l.status
             from line l join line_mark m on m.id = l.id and m.marked
            where not l.deleted and l.status = 'new'
            order by l.order_date, l.id for update of l`,
      lineId ? [lineId] : [],
    );

    if (marked.rowCount === 0) {
      await client.query('rollback');
      return problemResponse(c, new Problem(409, 'nothing_marked',
        lineId
          ? 'Строка не найдена, уже обработана или уже зарезервирована: повторный резерв запрещён.'
          : 'Нет отмеченных строк в состоянии «Новый». Отметьте строки и повторите.'));
    }

    const result = await reserveAvailable(client, marked.rows, userIdOf(c));

    if (result.reserved === 0 && result.backordered === 0) {
      await client.query('rollback');
      return problemResponse(c, new Problem(409, 'nothing_reserved',
        `Резервировать нечего: ${result.skipped.join('; ') || 'нет номенклатуры или количества'}`));
    }

    for (const row of marked.rows) {
      await client.query(`update line_mark set marked = false where id = $1`, [row.id]);
    }

    await client.query('commit');
    return c.json({ ...result, total: marked.rowCount! }, 200);
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
});

export { api as supplyAvailable };
