import { createRoute, z } from '@hono/zod-openapi';
import { createApi } from './api.ts';
import { pool } from './db.ts';
import { Problem, problemResponse } from './problem.ts';
import { STATUSES, statusTitle } from './domain/status.ts';
import { notifyStatus } from './notices.ts';
import { checkTransition, requiresSignedOriginal } from './domain/transition.ts';
import { uuid } from './domain/uuid.ts';
import { loadLine } from './lines-fields.ts';
import { record } from './audit.ts';
import { userIdOf } from './auth.ts';
import { addMove, availableFor, reservedOf } from './stock-moves.ts';

// Переход процесса и отметка строки. Вынесено из `lines-mutations.ts` (было 211 строк).
//
// Переход применяется к ОТМЕЧЕННЫМ строкам и по каждой пропущенной сообщает причину.
// В legacy строка попадала в `skipped` без причины, и оператор видел
// «Обработано 0 из 1», не понимая, что делать (C21).

export const transitions = createApi();

const TransitionBody = z.object({
  to: z.string().min(1),
});

const transitionRoute = createRoute({
  method: 'post',
  path: '/lines/transition',
  tags: ['lines'],
  summary: 'Переход процесса по отмеченным строкам',
  request: { body: { content: { 'application/json': { schema: TransitionBody } } } },
  responses: {
    200: { description: 'Итог обработки', content: { 'application/json': { schema: z.object({
      processed: z.number(), total: z.number(), skipped: z.array(z.string()),
    }) } } },
    400: { description: 'Неизвестный переход' },
    409: { description: 'Нет отмеченных строк' },
  },
});

transitions.openapi(transitionRoute, async (c) => {
  const { to } = c.req.valid('json');

  if (!STATUSES.includes(to as (typeof STATUSES)[number])) {
    return problemResponse(c, new Problem(400, 'bad_request',
      `Неизвестный статус «${to}». Допустимые: ${STATUSES.join(', ')}`, 'to'));
  }

  // ВСЁ В ОДНОЙ ТРАНЗАКЦИИ. Раньше блокировка `for update` стояла в одиночном запросе
  // (снималась сразу), а на каждую строку шли отдельные запросы из пула: падение посреди
  // цикла оставляло часть строк переведёнными, отметки — стоящими, и следа в журнале не
  // было (находка B3 аудита). Теперь строки блокируются до конца транзакции, а журнал и
  // уведомления пишутся в неё же.
  const client = await pool.connect();
  try {
    await client.query('begin');

    const marked = await client.query<{
      id: string; status: string; signed_original: boolean; name: string;
      customer_order_id: string | null; nomenclature_id: string | null; quantity: string | null;
    }>(
      `select l.id, l.status, coalesce(l.signed_original, false) as signed_original,
              coalesce(f.fact_name, l.id::text) as name, l.customer_order_id,
              l.nomenclature_id, l.quantity::text as quantity
         from line l
         join line_mark m on m.id = l.id and m.marked
         left join line_fact f on f.id = l.id
        where not l.deleted
        order by l.order_date, l.id
        for update of l`,
    );

    if (marked.rowCount === 0) {
      await client.query('rollback');
      return problemResponse(c, new Problem(409, 'nothing_marked',
        'Нет отмеченных строк. Отметьте строки в списке и повторите.'));
    }

    const skipped: string[] = [];
    let processed = 0;
    // Итог резерва — оператору (ФТ v11: показывать результат частичного резерва).
    let reservedQty = 0;
    let backordered = 0;

    for (const line of marked.rows) {
      const denial = checkTransition(to, line.status);
      if (denial) {
        // Конкретная причина вместо молчаливого пропуска (C21).
        skipped.push(`${line.name}: ${denial}`);
        continue;
      }
      if (requiresSignedOriginal(to, line.status) && !line.signed_original) {
        skipped.push(`${line.name}: не отмечено «Документ подписан оригинал»`);
        continue;
      }

      // РЕЗЕРВ СВЕРЯЕТСЯ С ОСТАТКОМ (ФТ v11, находка D1).
      //
      // Это РУЧНОЙ резерв: менеджер решил держать товар под заказ. Если доступного
      // количества не хватает, переход ОТКАЗЫВАЕТ — частичный резерв с дозаказом делает
      // отдельное действие `POST /supply/available` (кнопка «Резервировать доступное»).
      // Так два действия не подменяют друг друга: одно строгое, второе с раздвоением.
      if (to === 'reserve') {
        if (!line.nomenclature_id) {
          skipped.push(`${line.name}: нет номенклатуры — резервировать нечего`);
          continue;
        }
        const want = Number(line.quantity ?? 0);
        const free = await availableFor(client, line.nomenclature_id);
        if (want > free) {
          skipped.push(`${line.name}: нужно ${want}, доступно ${free} — `
            + 'используйте «Резервировать доступное»');
          continue;
        }
        await addMove(client, { nomenclatureId: line.nomenclature_id, kind: 'reserve',
          quantity: want, lineId: line.id, comment: 'Резерв под заказ (M3)', authorId: userIdOf(c) });
        reservedQty += want;
        await client.query(
          `update line set status = 'reserve', version = version + 1, updated_at = now() where id = $1`,
          [line.id],
        );
        await record(c, { entity: 'line', entityId: line.id, action: 'transition',
          field: 'status', oldValue: line.status, newValue: to }, client);
        await client.query(`update line_mark set marked = false where id = $1`, [line.id]);
        await notifyStatus(line.id, to, line.customer_order_id, client);
        processed++;
        continue;
      }

      // СНЯТИЕ РЕЗЕРВА (ФТ v10). Если строка уходит из «Резерва» не в комплектацию,
      // зарезервированное количество возвращается в свободный остаток движением
      // `unreserve` — иначе товар остался бы зарезервированным навсегда.
      if (line.status === 'reserve' && to !== 'assembly' && line.nomenclature_id) {
        const held = await reservedOf(client, line.id);
        if (held > 0) {
          await addMove(client, {
            nomenclatureId: line.nomenclature_id, kind: 'unreserve', quantity: held,
            lineId: line.id, comment: `Резерв снят переходом в «${to}»`, authorId: userIdOf(c),
          });
        }
      }

      await client.query(
        `update line set status = $2, version = version + 1, updated_at = now() where id = $1`,
        [line.id, to],
      );
      // Журнал: смена состояния — не правка поля, поэтому отдельный вид действия.
      // «Кто перевёл строку в „Заказан“» — второй вопрос после «кто изменил цену».
      await record(c, {
        entity: 'line', entityId: line.id, action: 'transition',
        field: 'status', oldValue: line.status, newValue: to,
      }, client);
      await client.query(`update line_mark set marked = false where id = $1`, [line.id]);
      // Уведомление АРМ (ФТ v2 п. 17): роль-адресат берётся из карты процессов.
      await notifyStatus(line.id, to, line.customer_order_id, client);
      processed++;
    }

    // Ничего не перешло — это ОШИБКА, а не успех.
    //
    // В legacy «Обработано 0 из 1» выглядело как успешный ответ: оператор нажимал
    // кнопку, получал 200 и не понимал, почему строка не двинулась (C21). Причины
    // уже собраны в `skipped` — отдаём их в отказе, и откатываем транзакцию: иначе
    // остались бы снятые отметки и уведомления о переходах, которых не было.
    if (processed === 0) {
      await client.query('rollback');
      return problemResponse(c, new Problem(409, 'nothing_transitioned',
        `Ни одна строка не перешла в «${statusTitle(to)}». ${skipped.join('; ')}`, 'to'));
    }

    await client.query('commit');
    return c.json({ processed, total: marked.rowCount!, skipped, reservedQty, backordered }, 200);
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
});

const markRoute = createRoute({
  method: 'post',
  path: '/lines/{id}/mark',
  tags: ['lines'],
  summary: 'Отметить или снять отметку',
  request: {
    params: z.object({ id: uuid }),
    body: { content: { 'application/json': { schema: z.object({ marked: z.boolean() }) } } },
  },  responses: {
    200: { description: 'Отметка применена', content: { 'application/json': { schema: z.object({
      marked: z.boolean(), markedCount: z.number(),
    }) } } },
    404: { description: 'Строка не найдена' },
  },
});

transitions.openapi(markRoute, async (c) => {
  const { id } = c.req.valid('param');
  const { marked } = c.req.valid('json');

  await loadLine(id); // 404, если строки нет

  await pool.query(
    `insert into line_mark (id, marked, marked_by_id) values ($1, $2, null)
     on conflict (id) do update set marked = excluded.marked`,
    [id, marked],
  );

  const n = await pool.query<{ n: string }>(`select count(*)::text as n from line_mark where marked`);
  return c.json({ marked, markedCount: Number(n.rows[0]!.n) }, 200);
});
