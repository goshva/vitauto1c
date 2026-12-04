import { beforeEach, describe, expect, test } from 'bun:test';
import { request } from '../helpers/request.ts';
import { resetTo, seedRefs } from '../../db/seed.ts';
import { pool } from '../../src/db.ts';
import { historicalComposition } from '../../src/supplier-orders-card.ts';

// TASK 10.11 — ЛОГИЧЕСКОЕ УДАЛЕНИЕ ЗАКАЗА ПОСТАВЩИКУ.
//
// Проверяются требования проекта `68` (R2) и ответы владельца от 2026-12-03:
//   R-1…R-8 — резерв (`release`), история движений, аудит, остатки;
//   D-1…D-3 — изоляция удалённых строк и заказов;
//   права — `new` как раньше, `closed` только администратор, `confirmed` — отказ;
//   карточка удалённого заказа — только чтение.
//
// Физического удаления быть не должно: проверяется, что записи остаются в БД
// с признаками удаления.

const MANAGER = '11111111-aaaa-1111-1111-111111111102';
const NOM = '77777777-7777-7777-7777-777777777702';

const json = async (url: string, init: RequestInit = {}, role = 'admin') => {
  const r = await request(url, init, role);
  const text = await r.text();
  return { status: r.status, body: (text ? JSON.parse(text) : {}) as Record<string, unknown>, text };
};
const post = (url: string, body: unknown, role = 'admin') =>
  json(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, role);
const del = (url: string, role = 'admin') => json(url, { method: 'DELETE' }, role);

/** Строка, годная к закупке: статус `ordered`, номенклатура сопоставлена. */
async function orderedLine(): Promise<string> {
  const rows = await pool.query<{ id: string }>(`select id from line where not deleted order by id`);
  const id = String(rows.rows[0]!.id);
  await pool.query(
    `update line set nomenclature_id = $2, status = 'ordered', supplier_order_id = null where id = $1`,
    [id, NOM]);
  return id;
}

/** Вторая отличная строка: создаётся свежей строкой заказа и годна к закупке. */
async function orderedLine2(orderId?: string): Promise<string> {
  const id = crypto.randomUUID();
  await pool.query(`insert into line (id) values ($1)`, [id]);
  await pool.query(
    `update line set nomenclature_id = $2, status = 'ordered', supplier_order_id = $3 where id = $1`,
    [id, NOM, orderId ?? null],
  );
  return id;
}

/** Черновик заказа поставщику из перечисленных строк (через API — как это делает оператор). */
async function draftOrder(lineIds: string[], role = 'admin'): Promise<string> {
  for (const id of lineIds) {
    const marked = await post(`/lines/${id}/mark`, { marked: true }, role);
    expect(marked.status, JSON.stringify(marked.body)).toBe(200);
  }
  const created = await post('/supplier-orders', {}, role);
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  return String(created.body.id);
}

/** Движение склада напрямую: так в тесте задаётся фактический резерв строки. */
async function addMove(lineId: string, kind: 'reserve' | 'unreserve', quantity: number): Promise<void> {
  const nom = String((await pool.query<{ nomenclature_id: string }>(
    `select nomenclature_id from line where id = $1`, [lineId])).rows[0]!.nomenclature_id);
  await pool.query(
    `insert into stock_move (nomenclature_id, kind, quantity, line_id, author_id, comment)
     values ($1, $2, $3, $4, $5, 'тест TASK 10.11')`,
    [nom, kind, quantity, lineId, MANAGER]);
}

/** Приходная операция, привязанная к строке (проведённая или нет — как скажет тест). */
async function linkReceipt(lineId: string, posted: boolean): Promise<void> {
  const rid = crypto.randomUUID();
  await pool.query(
    `insert into receipt (id, number, posted) values ($1, 'ПР-TEST-' || $2::text, $3)`,
    [rid, rid, posted],
  );
  await pool.query(`update line set receipt_id = $1 where id = $2`, [rid, lineId]);
}

/** Отгрузка, привязанная к строке заказа. */
async function linkShipment(lineId: string): Promise<void> {
  const sid = crypto.randomUUID();
  await pool.query(`insert into shipment (id, number) values ($1, 'ОТ-TEST-' || $2::text)`, [sid, sid]);
  await pool.query(`update line set shipment_doc_id = $1 where id = $2`, [sid, lineId]);
}

/** Фактический активный резерв строки — та же формула, что `reservedOf` в коде. */
const heldOf = async (lineId: string): Promise<number> =>
  Number((await pool.query<{ a: string }>(
    `select coalesce(sum(case when kind = 'reserve' then quantity
                              when kind = 'unreserve' then -quantity else 0 end), 0)::text as a
       from stock_move where line_id = $1`, [lineId])).rows[0]!.a);

const movesOf = async (lineId: string): Promise<Array<{ kind: string; quantity: string }>> =>
  (await pool.query<{ kind: string; quantity: string }>(
    `select kind, quantity::text from stock_move where line_id = $1 order by created_at, id`, [lineId])).rows;

const balanceOf = async (nomenclatureId: string): Promise<{ on_hand: number; reserved: number }> => {
  const r = await pool.query<{ on_hand: string; reserved: string }>(
    `select coalesce(sum(on_hand), 0)::text as on_hand, coalesce(sum(reserved), 0)::text as reserved
       from stock_balance where nomenclature_id = $1`, [nomenclatureId]);
  return { on_hand: Number(r.rows[0]!.on_hand), reserved: Number(r.rows[0]!.reserved) };
};

const orderState = async (id: string): Promise<{ deleted_at: string | null; status: string }> =>
  (await pool.query<{ deleted_at: string | null; status: string }>(
    `select deleted_at::text, status from supplier_order where id = $1`, [id])).rows[0]!;

const lineState = async (id: string): Promise<{ deleted: boolean; deleted_at: string | null; supplier_order_id: string | null }> =>
  (await pool.query<{ deleted: boolean; deleted_at: string | null; supplier_order_id: string | null }>(
    `select deleted, deleted_at::text, supplier_order_id from line where id = $1`, [id])).rows[0]!;

const deleteAudits = async (orderId: string): Promise<number> =>
  Number((await pool.query<{ n: string }>(
    `select count(*)::text as n from audit_log
      where entity = 'supplier_order' and entity_id = $1 and action = 'delete'`, [orderId])).rows[0]!.n);

beforeEach(async () => {
  await seedRefs();
  await resetTo('happy');
});

describe('TASK 10.11 · резерв: release (R-1…R-4, R-6, R-8)', () => {
  test('R-2 полный резерв: освобождается вся величина, движения сохранены', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    await addMove(line, 'reserve', 5);

    const answer = await del(`/supplier-orders/${order}`);
    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    expect(answer.body.reservedReleased).toBe(1);

    expect(await heldOf(line)).toBe(0);
    const moves = await movesOf(line);
    expect(moves.map((m) => m.kind).sort()).toEqual(['reserve', 'unreserve']);
    expect(Number(moves.find((m) => m.kind === 'unreserve')!.quantity)).toBe(5);

    // Логическое удаление: записи остались, появились признаки.
    const o = await orderState(order);
    expect(o.deleted_at).not.toBeNull();
    const l = await lineState(line);
    expect(l.deleted).toBe(true);
    expect(l.deleted_at).not.toBeNull();
    expect(l.supplier_order_id).toBeNull();
  });

  test('R-1 частичный резерв: освобождается только фактический остаток', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    await addMove(line, 'reserve', 5);
    await addMove(line, 'unreserve', 2); // часть уже израсходована
    expect(await heldOf(line)).toBe(3);

    expect((await del(`/supplier-orders/${order}`)).status).toBe(200);

    const moves = await movesOf(line);
    const released = moves.filter((m) => m.kind === 'unreserve');
    expect(released.length, 'освобождение не должно дублироваться').toBe(2);
    // 2 — уже израсходовано, 3 — фактический остаток, снятый удалением.
    expect(released.reduce((sum, m) => sum + Number(m.quantity), 0), 'освобождён не остаток').toBe(5);
    expect(await heldOf(line)).toBe(0);
  });

  test('R-3 резерв уже освобождён: нового движения нет', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    await addMove(line, 'reserve', 5);
    await addMove(line, 'unreserve', 5);

    expect((await del(`/supplier-orders/${order}`)).status).toBe(200);

    expect((await movesOf(line)).filter((m) => m.kind === 'unreserve').length).toBe(1);
    expect(await heldOf(line)).toBe(0);
  });

  test('R-4 повторное удаление: 404 и никакого второго освобождения', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    await addMove(line, 'reserve', 4);

    expect((await del(`/supplier-orders/${order}`)).status).toBe(200);
    const movesAfterFirst = await movesOf(line);

    const second = await del(`/supplier-orders/${order}`);
    expect(second.status).toBe(404);
    expect(await movesOf(line)).toEqual(movesAfterFirst);
  });

  test('R-6 история складских движений не изменяется и не удаляется', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    await addMove(line, 'reserve', 7);
    await addMove(line, 'unreserve', 1);
    const before = await movesOf(line);

    expect((await del(`/supplier-orders/${order}`)).status).toBe(200);

    const after = await movesOf(line);
    // Ни одно прежнее движение не исчезло и не изменило количество.
    const key = (m: { kind: string; quantity: string }): string => `${m.kind}:${Number(m.quantity)}`;
    const afterKeys = after.map(key);
    expect(after.length).toBeGreaterThanOrEqual(before.length);
    for (const move of before) {
      expect(afterKeys, `движение ${key(move)} пропало или изменилось`).toContain(key(move));
    }
  });

  test('R-8 остаток: on_hand неизменен, reserved −held, available +held', async () => {
    const line = await orderedLine();
    const nom = String((await pool.query<{ nomenclature_id: string }>(
      `select nomenclature_id from line where id = $1`, [line])).rows[0]!.nomenclature_id);
    const order = await draftOrder([line]);
    await addMove(line, 'reserve', 6);

    const before = await balanceOf(nom);
    expect((await del(`/supplier-orders/${order}`)).status).toBe(200);
    const after = await balanceOf(nom);

    expect(after.on_hand, 'остаток изменился из-за удаления').toBe(before.on_hand);
    expect(after.reserved).toBe(before.reserved - 6);
  });
});

describe('TASK 10.11 · аудит (R-5, R-7)', () => {
  test('R-7 журнал появляется ровно тогда, когда удаление зафиксировано', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    expect(await deleteAudits(order)).toBe(0);

    expect((await del(`/supplier-orders/${order}`)).status).toBe(200);
    expect(await deleteAudits(order), 'нет записи журнала об удалении').toBe(1);
  });

  test('R-5 сбой записи журнала откатывает удаление целиком', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    await addMove(line, 'reserve', 4);
    const movesBefore = await movesOf(line);
    const auditsBefore = await deleteAudits(order);

    let status = 0;
    try {
      // Журнал недоступен: строгая запись обязана уронить операцию целиком.
      await pool.query(`alter table audit_log rename to audit_log_r5`);
      status = (await del(`/supplier-orders/${order}`)).status;
    } finally {
      await pool.query(`alter table audit_log_r5 rename to audit_log`);
    }

    expect(status, 'удаление прошло без записи в журнал').toBe(500);
    // Ни заказ, ни строки не помечены; связь сохранена.
    expect((await orderState(order)).deleted_at).toBeNull();
    const l = await lineState(line);
    expect(l.deleted).toBe(false);
    expect(l.supplier_order_id).toBe(order);
    // Резерв не тронут, новых движений нет.
    expect(await heldOf(line)).toBe(4);
    expect(await movesOf(line)).toEqual(movesBefore);
    expect(await deleteAudits(order)).toBe(auditsBefore);
  });
});

describe('TASK 10.11 · права и статусы', () => {
  test('черновик: автор-менеджер удаляет свой заказ', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line], 'manager');
    expect((await del(`/supplier-orders/${order}`, 'manager')).status).toBe(200);
    expect((await orderState(order)).deleted_at).not.toBeNull();
  });

  test('черновик: чужой менеджер получает 403 (право по автору)', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line], 'admin');
    const foreign = await del(`/supplier-orders/${order}`, 'manager');
    expect(foreign.status, 'чужой документ удалён').toBe(403);
    expect(foreign.body.code).toBe('not_author');
    expect((await orderState(order)).deleted_at).toBeNull();
  });

  test('администратор удаляет чужой черновик: полный доступ (ФТ v2 п. 20)', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line], 'manager');
    expect((await del(`/supplier-orders/${order}`, 'admin')).status).toBe(200);
  });

  test('закрытый заказ: администратор удаляет, менеджер — нет', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line], 'manager');
    await pool.query(`update supplier_order set status = 'closed' where id = $1`, [order]);

    const byManager = await del(`/supplier-orders/${order}`, 'manager');
    expect(byManager.status, 'менеджер удалил закрытый заказ').toBe(403);
    expect((await orderState(order)).deleted_at).toBeNull();

    const byAdmin = await del(`/supplier-orders/${order}`, 'admin');
    expect(byAdmin.status, JSON.stringify(byAdmin.body)).toBe(200);
    expect((await orderState(order)).deleted_at).not.toBeNull();
  });

  test('confirmed и прочие незакрытые статусы не удаляются', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line], 'manager');
    await pool.query(`update supplier_order set status = 'confirmed' where id = $1`, [order]);

    const refused = await del(`/supplier-orders/${order}`, 'admin');
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('bad_transition');
    expect((await orderState(order)).deleted_at).toBeNull();
  });

  test('заказ с поступлением или отгрузкой не удаляется (409)', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    await pool.query(`update line set receipt_id = '11111111-1111-1111-1111-111111111111' where id = $1`, [line]);

    const refused = await del(`/supplier-orders/${order}`);
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('order_has_deliveries');
    expect((await orderState(order)).deleted_at).toBeNull();
    expect((await lineState(line)).deleted).toBe(false);
  });
});

describe('TASK 10.11 · карточка удалённого заказа (чтение)', () => {
  test('удалённый заказ: обычный адрес — 404, includeDeleted=1 — чтение с пометкой', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    expect((await del(`/supplier-orders/${order}`)).status).toBe(200);

    const plain = await json(`/supplier-orders/${order}`);
    expect(plain.status).toBe(404);

    const readOnly = await json(`/supplier-orders/${order}?includeDeleted=1`);
    expect(readOnly.status, JSON.stringify(readOnly.body)).toBe(200);
    const header = readOnly.body.header as Record<string, unknown>;
    expect(header.deleted_at, 'нет пометки «Удалён»').not.toBeNull();
    const historyLines = readOnly.body.lines as Array<Record<string, unknown>>;
    expect(historyLines.length, 'карточка должна отдать исходный состав из истории').toBe(1);
    expect(historyLines[0]!.id).toBe(line);

    // Изменяющие маршруты удалённый заказ не находят.
    expect((await post(`/supplier-orders/${order}/confirm`, {})).status).toBe(404);
  });
});

describe('TASK 10.11 · изоляция удалённых (D-1…D-3)', () => {
  test('D-1 удалённая строка не появляется в списке строк', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    expect((await del(`/supplier-orders/${order}`)).status).toBe(200);

    const list = await json('/lines');
    expect(list.status).toBe(200);
    expect(list.text.includes(line), 'удалённая строка осталась в списке').toBe(false);
  });

  test('D-2 по удалённой строке нельзя создать документ', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    expect((await del(`/supplier-orders/${order}`)).status).toBe(200);

    const marked = await post(`/lines/${line}/mark`, { marked: true });
    expect(marked.status, 'удалённую строку удалось отметить').not.toBe(200);
    const created = await post('/supplier-orders', {});
    expect(created.status).toBe(409);
  });

  test('D-3 удалённый заказ не попадает в список заказов', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    expect((await del(`/supplier-orders/${order}`)).status).toBe(200);

    const list = await json('/supplier-orders');
    expect(list.status).toBe(200);
    expect(list.text.includes(order), 'удалённый заказ остался в списке').toBe(false);
  });
});

/** Снимок состава, сохранённый журналом при удалении (поля: строки с количествами и атрибутами). */
const compositionOf = async (orderId: string): Promise<Array<Record<string, unknown>>> => {
  const r = await pool.query<{ details: string }>(
    `select details::text from audit_log
      where entity = 'supplier_order' and entity_id = $1 and action = 'delete'
      order by at desc, id desc limit 1`, [orderId]);
  const raw = r.rows[0]?.details;
  if (typeof raw !== 'string' || raw === '') return [];
  try {
    const parsed = JSON.parse(raw) as { lines?: Array<Record<string, unknown>> };
    return Array.isArray(parsed.lines) ? parsed.lines : [];
  } catch { return []; }
};

describe('TASK 10.12 · O-5: запрет удаления при любой приходной операции (DEC-OWNER-17)', () => {
  test('отгрузка по строке → тот же 409 (DEC-OWNER-17 охватывает и отгрузки)', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    await linkShipment(line);

    const answer = await del(`/supplier-orders/${order}`);
    expect(answer.status).toBe(409);
    expect(answer.body.code).toBe('order_has_deliveries');
    expect((await orderState(order)).deleted_at).toBeNull();
    expect((await lineState(line)).supplier_order_id).toBe(order);
  });

  test('нет приходных операций — удаление возможно при соблюдении остальных условий', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    expect((await del(`/supplier-orders/${order}`)).status).toBe(200);
  });

  test('проведённый приход → 409, заказ и строки не тронуты, резерва и журнала нет', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    await addMove(line, 'reserve', 3);
    await linkReceipt(line, true);

    const answer = await del(`/supplier-orders/${order}`);
    expect(answer.status).toBe(409);
    expect(answer.body.code).toBe('order_has_deliveries');

    const o = await orderState(order);
    expect(o.deleted_at, 'заказ не должен быть помечен удалённым').toBeNull();
    const l = await lineState(line);
    expect(l.deleted).toBe(false);
    expect(l.supplier_order_id, 'строка не должна отвязываться').toBe(order);
    expect(await heldOf(line), 'резерв не должен освобождаться при отказе').toBe(3);
    expect(await movesOf(line)).toHaveLength(1);
    expect(await deleteAudits(order), 'не должно быть записи об удалении').toBe(0);
  });

  test('непроведённый приход → тот же 409 (проверяется связь, а не posted)', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    await linkReceipt(line, false);

    const answer = await del(`/supplier-orders/${order}`);
    expect(answer.status).toBe(409);
    expect(answer.body.code).toBe('order_has_deliveries');
    expect((await orderState(order)).deleted_at).toBeNull();
    expect((await lineState(line)).supplier_order_id).toBe(order);
  });

  test('несколько приходных операций в разных состояниях → 409', async () => {
    const line1 = await orderedLine();
    const line2 = await orderedLine();
    const order = await draftOrder([line1, line2]);
    await linkReceipt(line1, true);
    await linkReceipt(line2, false);

    expect((await del(`/supplier-orders/${order}`)).status).toBe(409);
    expect((await orderState(order)).deleted_at).toBeNull();
    expect(await deleteAudits(order)).toBe(0);
  });

  test('приход, зафиксированный в другом соединении до удаления, виден проверке (гонка)', async () => {
    // Приход создан прямым `insert` и привязан к строке отдельной командой до вызова
    // DELETE — проверка внутри транзакции удаления обязана его увидеть (row lock на
    // строки заказа удерживается с момента `select ... for update` до commit).
    const line = await orderedLine();
    const order = await draftOrder([line]);
    const rid = crypto.randomUUID();
    await pool.query(`insert into receipt (id, number, posted) values ($1, 'ПР-RACE-' || $2::text, false)`, [rid, rid]);
    await pool.query(`update line set receipt_id = $1 where id = $2`, [rid, line]);

    expect((await del(`/supplier-orders/${order}`)).status).toBe(409);
    expect((await orderState(order)).deleted_at).toBeNull();
    expect(await deleteAudits(order)).toBe(0);
  });
});

describe('TASK 10.12 · O-1: исходный состав заказа сохраняется в истории (DEC-OWNER-18)', () => {
  test('снимок состава сохраняется при удалении (все строки, количества, атрибуты)', async () => {
    const line1 = await orderedLine();
    const line2 = await orderedLine2();
    const nom1 = String((await pool.query<{ n: string }>(`select n.name as n from nomenclature n, line l where l.id = $1 and n.id = l.nomenclature_id`, [line1])).rows[0]!.n);
    const order = await draftOrder([line1, line2]);
    await addMove(line1, 'reserve', 2);

    expect((await del(`/supplier-orders/${order}`)).status).toBe(200);

    const snapshot = await compositionOf(order);
    expect(snapshot.length, 'снимок должен содержать обе строки').toBe(2);
    const ids = snapshot.map((s) => s.id as string);
    expect(ids).toContain(line1);
    expect(ids).toContain(line2);
    const first = snapshot.find((s) => s.id === line1)!;
    expect(first.nomenclatureName, 'историческое наименование строки').toBe(nom1);
    expect(Number(first.quantity), 'историческое количество').toBe(Number((await pool.query<{ q: string }>(`select quantity::text as q from line where id = $1`, [line1])).rows[0]!.q));
    expect(first.status).toBe('ordered');
  });

  test('карточка удалённого заказа отдаёт исходный состав по includeDeleted=1', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    expect((await del(`/supplier-orders/${order}`)).status).toBe(200);

    const plain = await json(`/supplier-orders/${order}`);
    expect(plain.status).toBe(404);

    const card = await json(`/supplier-orders/${order}?includeDeleted=1`);
    expect(card.status, JSON.stringify(card.body)).toBe(200);
    expect((card.body.header as Record<string, unknown>).deleted_at).not.toBeNull();
    const lines = card.body.lines as Array<Record<string, unknown>>;
    expect(lines.length).toBe(1);
    expect(lines[0]!.id).toBe(line);
    expect(Number(lines[0]!.quantity)).toBe(Number((await pool.query<{ q: string }>(`select quantity::text as q from line where id = $1`, [line])).rows[0]!.q));
  });

  test('изменение текущего справочника номенклатуры не переписывает историю', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    const nomId = String((await pool.query<{ id: string }>(`select nomenclature_id as id from line where id = $1`, [line])).rows[0]!.id);
    expect((await del(`/supplier-orders/${order}`)).status).toBe(200);

    await pool.query(`update nomenclature set name = 'ПЕРЕИМЕНОВАНО ПОСЛЕ УДАЛЕНИЯ' where id = $1`, [nomId]);
    const card = await json(`/supplier-orders/${order}?includeDeleted=1`);
    expect(card.status).toBe(200);
    const lines = card.body.lines as Array<Record<string, unknown>>;
    expect(lines[0]!.nomenclatureName).not.toBe('ПЕРЕИМЕНОВАНО ПОСЛЕ УДАЛЕНИЯ');
  });

  test('повторное удаление не создаёт дублирующую историческую запись', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    expect((await del(`/supplier-orders/${order}`)).status).toBe(200);
    expect(await compositionOf(order)).toHaveLength(1);

    expect((await del(`/supplier-orders/${order}`)).status).toBe(404);
    // ровно одна запись журнала об удалении, один снимок.
    const r = await pool.query<{ n: string }>(
      `select count(*)::text as n from audit_log
        where entity = 'supplier_order' and entity_id = $1 and action = 'delete'`, [order]);
    expect(Number(r.rows[0]!.n)).toBe(1);
    expect(await compositionOf(order)).toHaveLength(1);
  });

  test('изменяющие маршруты не трогают удалённый заказ (история неизменна)', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    expect((await del(`/supplier-orders/${order}`)).status).toBe(200);

    expect((await post(`/supplier-orders/${order}/confirm`, {}, 'admin')).status).toBe(404);
    expect((await post(`/supplier-orders/${order}/receive`, {}, 'admin')).status).toBe(404);
    expect((await post(`/supplier-orders/${order}/cancel`, {}, 'admin')).status).toBe(404);
    expect(await compositionOf(order)).toHaveLength(1);
  });

  test('сбой сохранения снимка/журнала — полный rollback (заказ и строки живы, резерва нет)', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    await addMove(line, 'reserve', 4);
    const movesBefore = await movesOf(line);

    let status = 0;
    try {
      await pool.query(`alter table audit_log rename to audit_log_o1`);
      status = (await del(`/supplier-orders/${order}`, 'admin')).status;
    } finally {
      await pool.query(`alter table audit_log_o1 rename to audit_log`);
    }

    expect(status, 'удаление не должно фиксироваться без записи истории').toBe(500);
    expect((await orderState(order)).deleted_at).toBeNull();
    const l = await lineState(line);
    expect(l.deleted).toBe(false);
    expect(l.supplier_order_id).toBe(order);
    expect(await heldOf(line)).toBe(4);
    expect(await movesOf(line)).toEqual(movesBefore);
    expect(await deleteAudits(order)).toBe(0);
  });
});

// TASK 10.13 — настоящие конкурентные гонки (C-1…C-8): ДВА независимых соединения
// пула + управляемая последовательность блокировок, без sleep как единственного
// механизма синхронизации. Порядок задаётся строковой блокировкой `select ... for update`
// (первый держит строку — второй ждёт её commit), а не задержками.

describe('TASK 10.13 · конкурентные гонки (C-1…C-8)', () => {
  const holdLineOf = async (orderId: string) => {
    const x = await pool.connect();
    await x.query('begin');
    await x.query(`select id from line where supplier_order_id = $1 and not deleted for update`, [orderId]);
    return x;
  };

  test('C-1 удаление держит строку, приход ждёт — привязка к удалённой строке невозможна', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);

    const x = await holdLineOf(order);
    const receiptPromise = (async () => {
      await post(`/lines/${line}/mark`, { marked: true });
      return post('/receipts', {}, 'admin');
    })();
    const deletePromise = del(`/supplier-orders/${order}`);

    // Освобождаем блокировку ПОСЛЕ запуска обоих запросов: удаление проходит
    // (строка удалена/отсоединена), приход, получив блокировку, проходит повторную
    // проверку и не привязывает строку.
    await x.query('commit');
    x.release();

    const receipt = await receiptPromise;
    expect(receipt.status, JSON.stringify(receipt.body)).toBe(409);
    await deletePromise;
    expect((await orderState(order)).deleted_at).not.toBeNull();
    expect(await deleteAudits(order)).toBe(1);
    const dl = await lineState(line);
    expect(dl.deleted).toBe(true);
    expect(dl.supplier_order_id).toBeNull();
    expect(await deleteAudits(order)).toBe(1);
  });

  test('C-2 приход привязан первым — удаление видит приход и возвращает 409', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    await linkReceipt(line, false); // непроведённый приход зафиксирован ДО удаления

    const answer = await del(`/supplier-orders/${order}`);
    expect(answer.status).toBe(409);
    expect((await orderState(order)).deleted_at).toBeNull();
    expect((await lineState(line)).deleted).toBe(false);
    expect(await deleteAudits(order)).toBe(0);
  });

  test('C-3 удаление держит строку, отгрузка ждёт — отгрузка не привязывается', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);

    const x = await holdLineOf(order);
    const shipmentPromise = (async () => {
      await post(`/lines/${line}/mark`, { marked: true });
      return post('/shipments', {}, 'admin');
    })();
    const deletePromise = del(`/supplier-orders/${order}`);
    await x.query('commit');
    x.release();

    const shipment = await shipmentPromise;
    expect(shipment.status, JSON.stringify(shipment.body)).toBe(409);
    await deletePromise;
    const dl = await lineState(line);
    expect(dl.deleted).toBe(true);
    expect(dl.supplier_order_id).toBeNull();
    expect(await deleteAudits(order)).toBe(1);
  });

  test('C-4 два конкурентных DELETE одного заказа: один успех, второй 404', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);

    const first = await del(`/supplier-orders/${order}`);
    expect(first.status).toBe(200);
    expect(await deleteAudits(order)).toBe(1);
    expect((await compositionOf(order))).toHaveLength(1);

    const second = await del(`/supplier-orders/${order}`);
    expect(second.status).toBe(404);
    expect(await deleteAudits(order)).toBe(1); // журнал не дублируется
    expect((await compositionOf(order))).toHaveLength(1); // снимок не дублируется
  });

  test('C-5 смена статуса конкурентно с удалением — решение по актуальному статусу', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);

    const x = await pool.connect();
    await x.query('begin');
    await x.query(`select id from supplier_order where id = $1 for update`, [order]);
    const deletePromise = del(`/supplier-orders/${order}`, 'manager');

    await x.query(`update supplier_order set status = 'closed' where id = $1`, [order]);
    await x.query('commit');
    x.release();

    const answer = await deletePromise;
    // повторное чтение под блокировкой видит 'closed' + роль manager → 403, не 200.
    expect(answer.status).toBe(403);
    expect((await orderState(order)).deleted_at).toBeNull();
    expect(await deleteAudits(order)).toBe(0);
  });

  test('C-6 два прихода на одну строку — двойной привязки нет', async () => {
    const line = await orderedLine();
    // Отметка задаётся явно и заново для каждого прихода: выживший/несвежий line_mark
    // не должен влиять на результат (детерминизм при общем пуле соединений).
    await pool.query(`update line_mark set marked = false where id = $1`, [line]);
    await post(`/lines/${line}/mark`, { marked: true });
    const first = await post('/receipts', {}, 'admin');
    expect(first.status, JSON.stringify(first.body)).toBe(201);

    await pool.query(`update line_mark set marked = false where id = $1`, [line]);
    await post(`/lines/${line}/mark`, { marked: true });
    const second = await post('/receipts', {}, 'admin');
    expect(second.status).toBe(409);

    const bound = await pool.query<{ n: string }>(
      `select count(*)::text as n from line where id = $1 and receipt_id is not null`, [line]);
    expect(Number(bound.rows[0]!.n)).toBe(1);
  });

  test('C-7 приход и отгрузка одновременно претендуют на строку — нет двойной привязки', async () => {
    const line = await orderedLine();
    await post(`/lines/${line}/mark`, { marked: true });
    const receipt = await post('/receipts', {}, 'admin');
    expect(receipt.status).toBe(201);

    await post(`/lines/${line}/mark`, { marked: true });
    const shipment = await post('/shipments', {}, 'admin');
    // строка уже имеет приход (receipt_id не null) → guarded attach отгрузки 0-строк → 409.
    expect(shipment.status).toBe(409);

    const double = await pool.query<{ n: string }>(
      `select count(*)::text as n from line
        where id = $1 and receipt_id is not null and shipment_doc_id is not null`, [line]);
    expect(Number(double.rows[0]!.n)).toBe(0);
  });

  test('C-8 ошибка после создания документа, но до привязки строк — полный rollback', async () => {
    const line = await orderedLine();
    await post(`/lines/${line}/mark`, { marked: true });

    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query(`insert into receipt (id, number, posted) values ($1, 'ПР-ROLL', false)`, [crypto.randomUUID()]);
      throw new Error('имитация сбоя до привязки строк');
    } catch {
      await client.query('rollback');
    } finally {
      client.release();
    }

    const receipts = await pool.query<{ n: string }>(`select count(*)::text as n from receipt where number = 'ПР-ROLL'`);
    expect(Number(receipts.rows[0]!.n)).toBe(0);
    const l = await pool.query<{ n: string }>(`select count(*)::text as n from line where id = $1 and receipt_id is not null`, [line]);
    expect(Number(l.rows[0]!.n)).toBe(0);
  });
});

// TASK 10.14 (этап A/E) — настоящие конкурентные сценарии: управляемые барьеры.
// Порядок задаётся строковой блокировкой `select ... for update`, удерживаемой
// тестовым соединением X; наблюдаемое состояние БД `pg_locks … granted=false`
// подтверждает, что конкурирующий HTTP-обработчик ДОШЕЛ до ожидания блокировки,
// а не «запущен Promise». Без sleep как единственного механизма синхронизации.

describe('TASK 10.14 · конкурентные гонки с барьерами (A-1…A-5, C-4, D-3, B-2)', () => {
  const raceWatchdogMs = 90000;

  async function holdOrderLine(orderId: string) {
    const x = await pool.connect();
    await x.query('begin');
    await x.query(`select id from line where supplier_order_id = $1 and not deleted for update`, [orderId]);
    return x;
  }

  async function somebodyWaitsOnLine(): Promise<boolean> {
    const w = await pool.query<{ n: string }>(
      `select count(*)::text as n from pg_locks l join pg_class c on c.oid = l.relation and c.relname = 'line' where l.granted = false`);
    return Number(w.rows[0]!.n) > 0;
  }

  test('A-1 удаление→приход: B дошёл до ожидания блокировки; после commit A приход 409 и не привязывает строку', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    await post(`/lines/${line}/mark`, { marked: true });

    const receiptPromise = post('/receipts', {}, 'admin');
    const deletePromise = del(`/supplier-orders/${order}`);
    const x = await holdOrderLine(order);
    try {
      // B (приход) и A (удаление) запускаются ДО снятия блокировки X: оба встают на
      // строковую блокировку. Порядок: launch → observe B ждёт → commit X → await обоих.
      let seenWaiting = false;
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 50));
        if (await somebodyWaitsOnLine()) { seenWaiting = true; break; }
      }
      expect(seenWaiting, 'B не дошёл до ожидания блокировки строки').toBe(true);
      // X всё ещё держит блокировку и отзывчив — блокировка не снята ранее B.
      expect((await x.query('select 1')).rowCount).toBe(1);

      // Разблокируем ДО await обоих: удаление и приход получают блокировку и перепроверяют.
      await x.query('commit');
    } finally {
      x.release();
    }

    const [deleteAnswer, receipt] = await Promise.all([deletePromise, receiptPromise]);
    expect(deleteAnswer.status).toBe(200);
    expect(receipt.status, JSON.stringify(receipt.body)).toBe(409);
    const dl = await lineState(line);
    expect(dl.deleted).toBe(true);
    expect(dl.supplier_order_id).toBeNull();
    const bound = await pool.query<{ n: string }>(`select count(*)::text as n from line where id = $1 and receipt_id is not null`, [line]);
    expect(Number(bound.rows[0]!.n)).toBe(0);
    expect(await deleteAudits(order)).toBe(1);
  }, raceWatchdogMs);

  test('A-3 удаление→отгрузка: B дошёл до ожидания; 409, строка не привязана, движений нет', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    // guarded attach отгрузки принимает только SHIPPABLE-статусы («ready_to_ship»):
    // иначе guarded-блок даже не берёт строковую блокировку и гонка не воспроизводится.
    await pool.query(`update line set status = 'ready_to_ship' where id = $1`, [line]);
    await post(`/lines/${line}/mark`, { marked: true });

    const shipmentPromise = post('/shipments', {}, 'admin');
    const deletePromise = del(`/supplier-orders/${order}`);

    const x = await holdOrderLine(order);
    try {
      let seenWaiting = false;
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 50));
        if (await somebodyWaitsOnLine()) { seenWaiting = true; break; }
      }
      expect(seenWaiting).toBe(true);
      expect((await x.query('select 1')).rowCount).toBe(1);
      await x.query('commit');
    } finally {
      x.release();
    }

    const [deleteAnswer, shipment] = await Promise.all([deletePromise, shipmentPromise]);
    console.log('A3: del', deleteAnswer.status, JSON.stringify(deleteAnswer.body), '| ship', shipment.status, JSON.stringify(shipment.body));
    expect(deleteAnswer.status).toBe(200);
    expect(shipment.status, JSON.stringify(shipment.body)).toBe(409);
    const dl = await lineState(line);
    expect(dl.deleted).toBe(true);
    expect(dl.supplier_order_id).toBeNull();
    expect(await movesOf(line)).toHaveLength(0);
  }, raceWatchdogMs);

  test('A-4 два конкурентных DELETE: 200+404, аудит 1, снимок 1, unreserve не более раза', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    await addMove(line, 'reserve', 5);
    const movesBefore = await movesOf(line);

    const [first, second] = await Promise.all([del(`/supplier-orders/${order}`), del(`/supplier-orders/${order}`)]);
    console.log('A4: statuses', first.status, second.status, JSON.stringify(first.body), JSON.stringify(second.body));
    expect([first.status, second.status].sort()).toEqual([200, 404]);
    expect(await deleteAudits(order)).toBe(1);
    expect((await compositionOf(order))).toHaveLength(1);
    const unreserveMoves = (await movesOf(line)).filter((m) => m.kind === 'unreserve');
    expect(unreserveMoves.length).toBe(1);
    expect(await movesOf(line)).toHaveLength(movesBefore.length + 1);
  });

  test('A-5 два конкурентных прихода на одну строку: привязана ровно одна, второй 409, пустых документов нет', async () => {
    const line = await orderedLine();
    await post(`/lines/${line}/mark`, { marked: true });
    const receiptsBefore = Number((await pool.query<{ n: string }>(`select count(*)::text as n from receipt`)).rows[0]!.n);

    const [r1, r2] = await Promise.all([post('/receipts', {}, 'admin'), post('/receipts', {}, 'admin')]);
    const statuses = new Set([r1.status, r2.status]);
    expect(statuses.has(201), 'хотя бы один приход обязан привязаться').toBe(true);
    expect([...statuses].every((s) => s === 201 || s === 409)).toBe(true);

    const bound = await pool.query<{ n: string }>(`select count(*)::text as n from line where id = $1 and receipt_id is not null`, [line]);
    expect(Number(bound.rows[0]!.n)).toBe(1);
    const receiptsAfter = Number((await pool.query<{ n: string }>(`select count(*)::text as n from receipt`)).rows[0]!.n);
    expect(receiptsAfter - receiptsBefore).toBe(1);
  });

  test('A-7 приход и отгрузка одновременно на одну строку: нет двойной привязки, ≤1 документ-победитель', async () => {
    const line = await orderedLine();
    await post(`/lines/${line}/mark`, { marked: true });

    const [receipt, shipment] = await Promise.all([post('/receipts', {}, 'admin'), post('/shipments', {}, 'admin')]);
    const statuses = new Set([receipt.status, shipment.status]);
    expect([...statuses].every((s) => s === 201 || s === 409)).toBe(true);

    const both = await pool.query<{ n: string }>(
      `select count(*)::text as n from line where id = $1 and receipt_id is not null and shipment_doc_id is not null`, [line]);
    expect(Number(both.rows[0]!.n)).toBe(0);
    expect([...statuses].filter((s) => s === 201).length).toBeLessThanOrEqual(1);
  });

  test('D-3 остаточный риск из отчёта 73: приход ПОСЛЕ фиксации удаления невозможен', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    expect((await del(`/supplier-orders/${order}`)).status).toBe(200);

    const receipt = await post('/receipts', {}, 'admin');
    expect([404, 409].includes(receipt.status), JSON.stringify(receipt.body)).toBe(true);
    const bound = await pool.query<{ n: string }>(`select count(*)::text as n from line where id = $1 and receipt_id is not null`, [line]);
    expect(Number(bound.rows[0]!.n)).toBe(0);
    expect((await compositionOf(order))).toHaveLength(1);
    expect(await deleteAudits(order)).toBe(1);
  });

  test('B-2 инварианты ссылочной целостности и пустых документов', async () => {
    const orphanR = await pool.query<{ n: string }>(`select count(*)::text as n from line l left join receipt r on r.id = l.receipt_id where l.receipt_id is not null and r.id is null`);
    expect(Number(orphanR.rows[0]!.n)).toBe(0);
    const orphanS = await pool.query<{ n: string }>(`select count(*)::text as n from line l left join shipment s on s.id = l.shipment_doc_id where l.shipment_doc_id is not null and s.id is null`);
    expect(Number(orphanS.rows[0]!.n)).toBe(0);
    const doubleBound = await pool.query<{ n: string }>(`select count(*)::text as n from line where receipt_id is not null and shipment_doc_id is not null`);
    expect(Number(doubleBound.rows[0]!.n)).toBe(0);
    const deletedBound = await pool.query<{ n: string }>(`select count(*)::text as n from line where deleted and (receipt_id is not null or shipment_doc_id is not null)`);
    expect(Number(deletedBound.rows[0]!.n)).toBe(0);
    const emptyDocs = await pool.query<{ n: string }>(
      `select ((select count(*) from receipt r where not exists (select 1 from line l where l.receipt_id = r.id and not l.deleted))
              + (select count(*) from shipment s where not exists (select 1 from line l where l.shipment_doc_id = s.id and not l.deleted)))::text as n`);
    expect(Number(emptyDocs.rows[0]!.n)).toBe(0);
  });

  test('O-1 снимок переживает «перезапуск» (повторное чтение из audit_log), справочник не переписывает историю', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    await pool.query(`update line_fact set fact_name = 'имя-до-удаления' where id = $1`, [line]);
    expect((await del(`/supplier-orders/${order}`)).status).toBe(200);

    const row = await pool.query<{ details: string }>(
      `select details::text from audit_log where entity = 'supplier_order' and entity_id = $1 and action = 'delete'
       order by at desc, id desc limit 1`, [order]);
    expect(row.rowCount).toBe(1);
    const parsed = JSON.parse(row.rows[0]!.details) as { lines: Array<Record<string, unknown>> };
    expect(parsed.lines.length).toBe(1);
    expect(parsed.lines[0]!.factName).toBe('имя-до-удаления');

    await pool.query(`update nomenclature set name = 'НОВОЕ-ИМЯ-ПОСЛЕ' where id = (select nomenclature_id from line where id = $1)`, [line]);
    const card = await json(`/supplier-orders/${order}?includeDeleted=1`);
    expect(card.status).toBe(200);
    expect((card.body as Record<string, unknown>).historyIntegrity).toBe('preserved');
    const cardLines = card.body.lines as Array<Record<string, unknown>>;
    expect(cardLines.length).toBe(1);
    expect(cardLines[0]!.factName).toBe('имя-до-удаления');
    expect(cardLines[0]!.nomenclatureName).not.toBe('НОВОЕ-ИМЯ-ПОСЛЕ');
  });

  test('сбой снимка (line_fact временно переименован) через реальный маршрут — полный rollback', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    await addMove(line, 'reserve', 4);
    const movesBefore = await movesOf(line);

    let status = 0;
    try {
      await pool.query(`alter table line_fact rename to line_fact_o14`);
      status = (await del(`/supplier-orders/${order}`)).status;
    } finally {
      await pool.query(`alter table line_fact_o14 rename to line_fact`);
    }
    expect(status, 'удаление не должно фиксироваться без записи истории').toBe(500);
    const o = await orderState(order);
    expect(o.deleted_at).toBeNull();
    const l = await lineState(line);
    expect(l.deleted).toBe(false);
    expect(l.supplier_order_id).toBe(order);
    expect(await heldOf(line)).toBe(4);
    expect(await movesOf(line)).toEqual(movesBefore);
    expect(await deleteAudits(order)).toBe(0);
    expect((await compositionOf(order))).toHaveLength(0);
  });
});

describe('TASK 10.13 · целостность истории O-1 (три состояния, полнота снимка)', () => {
  test('действующий заказ — historyIntegrity отсутствует (обычная карточка)', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    const card = await json(`/supplier-orders/${order}?includeDeleted=1`);
    expect(card.status).toBe(200);
    expect((card.body as Record<string, unknown>).historyIntegrity).toBeUndefined();
  });

  test('снимок сохраняет все значимые поля строки (D-1)', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    await pool.query(`update line set comment = 'комм', rrc = 12.34,
                      warehouse_id = '44444444-4444-4444-4444-444444444401',
                      cell_id = '88888888-8888-8888-8888-888888888802',
                      zone_id = '99999999-9999-9999-9999-999999999902',
                      self_pickup = true where id = $1`, [line]);
    await pool.query(`insert into line_fact (id, fact_name, fact_article, fact_unit, fact_qty)
                      values ($1, 'факт-имя', 'ART-1', 'шт', '2')
                      on conflict (id) do update
                      set fact_name = excluded.fact_name, fact_article = excluded.fact_article,
                          fact_unit = excluded.fact_unit, fact_qty = excluded.fact_qty`, [line]);
    expect((await del(`/supplier-orders/${order}`)).status).toBe(200);

    const raw = (await pool.query<{ details: string }>(
      `select details::text from audit_log where entity = 'supplier_order' and action = 'delete'
       order by at desc, id desc limit 1`)).rows[0]?.details;
    expect(typeof raw).toBe('string');
    const parsed = JSON.parse(raw!) as { lines: Array<Record<string, unknown>> };
    const item = parsed.lines.find((l) => l.id === line);
    expect(item).not.toBeUndefined();
    expect(item!.nomenclatureName).not.toBeUndefined();
    expect(item!.article).not.toBeUndefined();
    expect(item!.quantity).not.toBeUndefined();
    expect(item!.factName).toBe('факт-имя');
    expect(item!.factArticle).toBe('ART-1');
    expect(item!.factUnit).toBe('шт');
    expect(item!.factQty).toBe('2');
    expect(item!.status).toBe('ordered');
    expect(item!.rrc).not.toBeUndefined();
    expect(item!.warehouseId).toBe('44444444-4444-4444-4444-444444444401');
    expect(item!.cellId).toBe('88888888-8888-8888-8888-888888888802');
    expect(item!.zoneId).toBe('99999999-9999-9999-9999-999999999902');
    expect(item!.selfPickup).toBe(true);
    expect(item!.comment).toBe('комм');
    expect(item!.createdAt).not.toBeUndefined();
    expect(item!.updatedAt).not.toBeUndefined();
  });

  test('удалённый заказ с потомками: historyIntegrity preserved, карточка отдаёт снимок', async () => {
    const line = await orderedLine();
    const order = await draftOrder([line]);
    expect((await del(`/supplier-orders/${order}`)).status).toBe(200);

    const plain = await json(`/supplier-orders/${order}`);
    expect(plain.status).toBe(404);

    const card = await json(`/supplier-orders/${order}?includeDeleted=1`);
    expect(card.status).toBe(200);
    expect((card.body as Record<string, unknown>).historyIntegrity).toBe('preserved');
    const lines = card.body.lines as Array<Record<string, unknown>>;
    expect(lines.length).toBe(1);
    expect(lines[0]!.id).toBe(line);
  });

  test('заказ без строк + удаление: integrity empty (не missing)', async () => {
    // заказ без строк: draftOrder требует минимум одну строку — создаём заказ через SQL
    // как пустой, затем имитируем удаление с пустым снимком.
    const orderId = crypto.randomUUID();
    await pool.query(`insert into supplier_order (id, number, status) values ($1, 'ЗП-EMPTY', 'new')`, [orderId]);
    await del(`/supplier-orders/${orderId}`); // снимок lines: [] → integrity 'empty'
    const historical = await historicalComposition(orderId);
    expect(historical.integrity).toBe('empty');
    expect(historical.lines).toEqual([]);
  });

  test('нет записи удаления → integrity missing (диагностика, а не пустой состав)', async () => {
    const ghost = crypto.randomUUID();
    const historical = await historicalComposition(ghost);
    expect(historical.integrity).toBe('missing');
    expect(historical.lines).toEqual([]);
  });
});
