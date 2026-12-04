import type { Context } from 'hono';
import { pool } from './db.ts';
import { guard, roleOf, userIdOf } from './auth.ts';
import { Problem, problemResponse } from './problem.ts';
import { record } from './audit.ts';
import { deliveryBlockersOf, compositionSnapshotOf } from './supplier-orders-rules.ts';
import { addMove, reservedOf } from './stock-moves.ts';
import { checkDocAuthor } from './doc-author.ts';
import { SUPPLIER_ORDER_STATES, type SupplierOrderStatus } from './domain/supplier-order-state.ts';
import { loadSupplierOrder, type OrderHead } from './supplier-orders-read.ts';

// ЛОГИЧЕСКОЕ УДАЛЕНИЕ ЗАКАЗА ПОСТАВЩИКУ (TASK 10.11).
//
// РЕШЕНИЯ ВЛАДЕЛЬЦА (реестр `29` §4; проект `68` R2):
//   DEC-OWNER-13 — логическое удаление заказа, его строк и связанных событий; история сохраняется;
//   DEC-OWNER-14 (`release`) — активный резерв строк освобождается штатным `unreserve`;
//   DEC-OWNER-15 (`admin_only`) — закрытый заказ удаляет только администратор.
//
// ЧТО РАЗРЕШЕНО УДАЛЯТЬ (ответы владельца 2026-12-03):
//   `new` — как раньше (право `data.delete` + автор документа);
//   `closed` — только `admin`;
//   `confirmed` и прочие незакрытые — отказ: расширение требует отдельного решения владельца;
//   заказ с поступлениями или отгрузками — отказ 409: обязательство не должно исчезать
//   при сохранённом приходе или расходе.
//
// ФИЗИЧЕСКОГО УДАЛЕНИЯ НЕТ: строки и заказ только помечаются (`deleted`/`deleted_at`),
// складские движения не удаляются и не сторнируются.
//
// ВСЁ В ОДНОЙ ТРАНЗАКЦИИ: исторический снимок состава, освобождение резерва,
// пометка строк, пометка заказа и запись журнала. Журнал пишется СТРОГО
// (`strict`): нет следа — нет удаления (проверка R-7 проекта `68`).
//
// DEC-OWNER-18 / O-1 (PRESERVE): СНЕЧАЛА снимок исходного состава (§5.2 проекта `68`),
// ПОТОМ освобождение резерва и отсоединение строк. Снимок живёт в `details.lines`
// записи аудита удаления — `audit_log` append-only и защищён триггерами неизменяемости,
// поэтому история не зависит ни от активных строк, ни от текущего справочника номенклатуры.
// Сбой сохранения снимка (строгая запись) откатывает ВСЁ.
export async function deleteSupplierOrder(c: Context, id: string): Promise<Response> {
  const noRight = guard(c, 'data.delete');
  if (noRight) return problemResponse(c, noRight);

  // Право ПО АВТОРУ (БТ п. 20): администратор проверку проходит всегда
  // (`domain/document-rights.ts:25`), поэтому «админ обязан быть автором» не предполагается.
  // После стражи права на действие: «нельзя удалять вообще» и «нельзя удалять чужое» —
  // разные отказы, и первый обязан срабатывать первым.
  const authorDenial = await checkDocAuthor(c, 'supplier_order', id);
  if (authorDenial) return problemResponse(c, authorDenial);

  let head: OrderHead;
  try {
    head = await loadSupplierOrder(id);
  } catch (e) {
    if (e instanceof Problem) return problemResponse(c, e);
    throw e;
  }

  // DEC-OWNER-15: закрытый заказ удаляет только администратор.
  if (head.status === 'closed' && roleOf(c) !== 'admin') {
    return problemResponse(c, new Problem(403, 'forbidden',
      `Закрытый заказ ${head.number ?? id} может удалить только администратор.`));
  }

  // Черновик — как раньше; закрытый — по DEC-OWNER-15; остальные статусы не расширяем.
  if (head.status !== 'new' && head.status !== 'closed') {
    return problemResponse(c, new Problem(409, 'bad_transition',
      `Удалить можно черновик, а закрытый — только администратору. Заказ ${head.number} в состоянии ` +
      `«${SUPPLIER_ORDER_STATES[head.status as SupplierOrderStatus]?.title ?? head.status}». `
      + 'Удаление в других состояниях требует отдельного решения владельца.'));
  }

  const client = await pool.connect();
  try {
    await client.query('begin');

    // C-3.1 повторное чтение заказа ПОД блокировкой строки (решение по актуальному состоянию):
    // второй конкурентный DELETE уже удалил заказ → rowCount 0 → 404 без повторного
    // освобождения резерва; параллельный переход статуса виден при повторном чтении.
    const locked = await client.query<{ status: string; author_id: string | null; deleted_at: string | null }>(
      `select status, author_id, deleted_at::text from supplier_order where id = $1 for update`,
      [id],
    );
    if (locked.rowCount === 0) {
      await client.query('rollback');
      return problemResponse(c, new Problem(404, 'not_found', `Заказ поставщику ${id} не найден`));
    }
    // Конкурентное удаление уже зафиксировало заказ между быстрым чтением и
    // блокировкой: повторное удаление НЕ выполняется, резерва и снимка не трогаем.
    if (locked.rows[0]!.deleted_at !== null) {
      await client.query('rollback');
      return problemResponse(c, new Problem(404, 'not_found', `Заказ поставщику ${id} не найден`));
    }
    const statusNow = locked.rows[0]!.status;
    // DEC-OWNER-15 (под блокировкой): закрытый — только администратор.
    if (statusNow === 'closed' && roleOf(c) !== 'admin') {
      await client.query('rollback');
      return problemResponse(c, new Problem(403, 'forbidden',
        `Закрытый заказ ${head.number ?? id} может удалить только администратор.`));
    }
    // Черновик — как раньше; закрытый — по DEC-OWNER-15; остальные статусы не расширяем.
    if (statusNow !== 'new' && statusNow !== 'closed') {
      await client.query('rollback');
      return problemResponse(c, new Problem(409, 'bad_transition',
        `Удалить можно черновик, а закрытый — только администратору. Заказ ${head.number ?? id} в состоянии ` +
        `«${SUPPLIER_ORDER_STATES[statusNow as SupplierOrderStatus]?.title ?? statusNow}». `
        + 'Удаление в других состояниях требует отдельного решения владельца.'));
    }
    // Авторство под той же блокировкой (результат `checkDocAuthor` на отдельном соединении
    // согласован с этим состоянием: для `admin` — всегда, иначе `author_id = $actor`).
    if (roleOf(c) !== 'admin' && String(locked.rows[0]!.author_id ?? '') !== String(userIdOf(c) ?? '')) {
      await client.query('rollback');
      return problemResponse(c, new Problem(403, 'not_author', 'Изменить документ может только его автор. Посмотреть — можно, изменить — нет.'));
    }

    // Строки заказа — под блокировкой: список не должен измениться между проверкой и пометкой.
    // Та же блокировка удерживает строки, пока идёт проверка приходного контура (O-5):
    // создание прихода, которое проставляет `line.receipt_id`, ждёт нашего commit,
    // поэтому приход, не видимый на момент проверки, не может появиться «внутри» решения.
    const lines = await client.query<{ id: string; nomenclature_id: string | null }>(
      `select id, nomenclature_id from line
        where supplier_order_id = $1 and not deleted order by id for update`,
      [id],
    );

    // Складской контур: поступления и отгрузки по строкам заказа (O-5/DEC-OWNER-17 —
    // сам факт связи, а не `posted`; внутри транзакции и под блокировкой строк).
    const blockers = await deliveryBlockersOf(client, id);
    const receipts = blockers.receipts;
    const shipments = blockers.shipments;
    if (receipts > 0 || shipments > 0) {
      await client.query('rollback');
      return problemResponse(c, new Problem(409, 'order_has_deliveries',
        `Заказ ${head.number ?? id} удалить нельзя: по его строкам есть поступления (${receipts}) `
        + `или отгрузки (${shipments}). Сначала разберитесь со складскими документами.`));
    }

    // DEC-OWNER-18 / O-1 — снимок исходного состава ДО освобождения резерва и
    // отсоединения строк (все значимые поля фактической схемы; значения справочника
    // на момент удаления). Неизменяемое хранилище — `audit_log.details.lines`
    // (append-only, триггерная защита); запись строгая, сбой снимка откатывает ВСЁ.
    const snapshot = await compositionSnapshotOf(client, id);

    // DEC-OWNER-14 (`release`): освобождается ТОЛЬКО фактический остаток резерва,
    // и только если он есть (`held > 0`) — повторного `unreserve` не будет.
    let reservedReleased = 0;
    for (const line of lines.rows) {
      if (!line.nomenclature_id) continue;
      const held = await reservedOf(client, line.id);
      if (held > 0) {
        await addMove(client, {
          nomenclatureId: line.nomenclature_id, kind: 'unreserve', quantity: held,
          lineId: line.id, comment: 'Резерв снят удалением заказа', authorId: userIdOf(c),
        });
        reservedReleased++;
      }
    }

    // DEC-OWNER-13: строки помечаются удалёнными и отвязываются от заказа.
    const detached = await client.query(
      `update line set deleted = true, deleted_at = now(), supplier_order_id = null,
                        version = version + 1, updated_at = now()
        where supplier_order_id = $1 and not deleted`,
      [id],
    );
    // ... и сам заказ — только признак удаления, запись остаётся в базе.
    await client.query(
      `update supplier_order set deleted_at = now(), version = version + 1 where id = $1`,
      [id],
    );

    // Журнал — в этой же транзакции и строго: сбой записи (включая сохранение снимка)
    // отменяет удаление целиком (R-7). Снимок состава — в `details.lines`.
    await record(c, {
      entity: 'supplier_order', entityId: id, action: 'delete',
      comment: 'документ удалён (логически)',
      details: {
        releasedLines: detached.rowCount ?? 0,
        reservedReleased,
        lines: snapshot ?? [],
      },
    }, client, { strict: true });

    await client.query('commit');
    return c.json({ id, released: detached.rowCount ?? 0, reservedReleased }, 200);
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
}
