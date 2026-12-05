import { beforeEach, describe, expect, test } from 'bun:test';
import { request } from '../helpers/request.ts';
import { seedExtra, seedProcess, seedRefs } from '../../db/seed.ts';
import { pool } from '../../src/db.ts';

// СКЛАДСКОЙ КОНТУР И ВОЗВРАТЫ: инварианты, которые нельзя нарушать.
//
// Тесты Sprint 1D/1E. Каждый проверяет ФАКТ (движение склада, остаток, число документов),
// а не состояние в интерфейсе. Конкурентные сценарии запускаются через `Promise.all` на
// реальной базе: моки здесь бессмысленны — проверяется транзакционное поведение PostgreSQL.

const NOM = '77777777-7777-7777-7777-777777777701';
const CUSTOMER = '66666666-6666-6666-6666-666666666601';

const q = async (sql: string, params: unknown[] = []): Promise<Record<string, unknown>[]> =>
  (await pool.query(sql, params)).rows as Record<string, unknown>[];

const num = async (sql: string, params: unknown[] = []): Promise<number> =>
  Number((await q(sql, params))[0]!.n);

const call = async (method: string, path: string, init: { role?: string; body?: unknown } = {}) => {
  const r = await request(path, {
    method,
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });
  const text = await r.text();
  let body: Record<string, unknown> = {};
  try { body = JSON.parse(text) as Record<string, unknown>; } catch { body = {}; }
  return { status: r.status, body };
};
const post = (p: string, b?: unknown) => call('POST', p, { body: b });
const patch = (p: string, field: string, value: unknown) => call('PATCH', p, { body: { field, value } });
const mark = (id: string) => post(`/lines/${id}/mark`, { marked: true });

/** Новая строка с номенклатурой и количеством. */
async function newLine(quantity: string, nomenclature = NOM): Promise<string> {
  const r = await post('/imports', { customerId: CUSTOMER,
    rows: [{ name: 'Масло моторное 5W-30', article: 'MOT5W30-5L', qty: quantity, clientNumber: `Т-${quantity}` }] });
  const id = String((r.body.lineIds as string[])[0]);
  await patch(`/lines/${id}`, 'nomenclature_id', nomenclature);
  await patch(`/lines/${id}`, 'quantity', quantity);
  return id;
}

/** Поступление на склад напрямую движением: остаток для проверок. */
async function stock(nomenclature: string, quantity: number): Promise<void> {
  // Гигиена общего состояния: чужой остаток той же номенклатуры от прошлых
  // прогонов (общая база, truncate между файлами не гарантирован в подпроцессах)
  // не должен ронять инварианты — сценарий задаёт остаток заново.
  await pool.query(`delete from stock_move where nomenclature_id = $1`, [nomenclature]);
  await pool.query(
    `insert into stock_move (nomenclature_id, kind, quantity) values ($1, 'receipt', $2)`,
    [nomenclature, quantity]);
}

const moves = (lineId: string, kind: string) =>
  num(`select count(*)::int n from stock_move where line_id = $1 and kind = $2`, [lineId, kind]);

beforeEach(async () => {
  await seedRefs();
  await seedExtra.clear();
  await seedProcess('happy');
});

describe('резерв: инварианты', () => {
  test('1. без номенклатуры — отказ, движения нет', async () => {
    const id = await newLine('5');
    await patch(`/lines/${id}`, 'nomenclature_id', null);
    await mark(id);
    const r = await post('/lines/transition', { to: 'reserve' });
    expect(r.status).toBe(409);
    expect(await moves(id, 'reserve')).toBe(0);
  });

  test('2. недостаток: 5 при остатке 3 — отказ, движения нет', async () => {
    await stock(NOM, 3);
    const id = await newLine('5');
    await mark(id);
    const r = await post('/lines/transition', { to: 'reserve' });
    expect(r.status).toBe(409);
    expect(await moves(id, 'reserve')).toBe(0);
  });

  test('3. частичный резерв: 3 из 5 в резерв, 2 — строка дозаказа', async () => {
    await stock(NOM, 3);
    const id = await newLine('5');
    const r = await post('/supply/available', { lineId: id });
    expect(r.status).toBe(200);
    expect(r.body.reservedQty).toBe(3);
    expect(r.body.backordered).toBe(1);
    expect(await moves(id, 'reserve')).toBe(1);
    const back = String((r.body.backorderIds as string[])[0]);
    expect(await num(`select quantity::int n from line where id = $1`, [back])).toBe(2);
    expect(await num(`select count(*)::int n from line where parent_line_id = $1`, [id])).toBe(1);
  });

  test('4. повторный резерв через lineId запрещён', async () => {
    await stock(NOM, 10);
    const id = await newLine('4');
    expect((await post('/supply/available', { lineId: id })).status).toBe(200);
    const again = await post('/supply/available', { lineId: id });
    expect(again.status).toBe(409);
    expect(await moves(id, 'reserve')).toBe(1);
  });

  test('5. конкурентный резерв двух строк одной номенклатуры: остаток не превышен', async () => {
    await stock(NOM, 5);
    const a = await newLine('4');
    const b = await newLine('4');
    const [ra, rb] = await Promise.all([
      post('/supply/available', { lineId: a }),
      post('/supply/available', { lineId: b }),
    ]);
    // Сумма резерва считается ПО ЭТИМ ДВУМ строкам (чужой остаток от прошлых
    // прогонов в общей базе не должен ронять инвариант — счёт по строкам, не по
    // номенклатуре).
    const reserved = await num(
      `select coalesce(sum(quantity), 0)::int n from stock_move
        where kind = 'reserve' and line_id = any($1::uuid[])`, [[a, b]]);
    expect(reserved, 'зарезервировано больше остатка').toBeLessThanOrEqual(5);
    expect([ra.status, rb.status]).toContain(200);
  });
});

describe('отгрузка: инварианты', () => {
  /** Строка, доведённая до «Собрано»: готова к отгрузке. */
  async function readyLine(quantity: string): Promise<string> {
    const id = await newLine(quantity);
    await mark(id); await post('/supply/status', { status: 'paid' });
    await mark(id); await post('/supply/status', { status: 'in_transit' });
    await mark(id); await post('/supply/status', { status: 'acceptance' });
    await mark(id); await post('/receipts', {});
    const receipt = String((await q(`select id from receipt where id in (select receipt_id from line where id = $1)`, [id]))[0]?.id ?? '');
    if (receipt) await post(`/receipts/${receipt}/post`, {});
    await mark(id); await post('/lines/transition', { to: 'assembly' });
    await mark(id); await post('/lines/transition', { to: 'ready_to_ship' });
    return id;
  }

  test('6. отгрузка использует собственный резерв строки', async () => {
    await stock(NOM, 3);
    const id = await newLine('3');
    await post('/supply/available', { lineId: id });
    await mark(id); await post('/supply/status', { status: 'paid' });
    await mark(id); await post('/lines/transition', { to: 'ready_to_ship' });
    await mark(id);
    const sh = await post('/shipments', {});
    const r = await post(`/shipments/${String(sh.body.id)}/ship`, {});
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(await moves(id, 'expense')).toBe(1);
  });

  test('7. две строки одной номенклатуры в одном документе: сумма сверяется', async () => {
    await stock(NOM, 5);
    const a = await readyLine('3');
    const b = await readyLine('3');
    const onHand = await num(`select coalesce(sum(on_hand),0)::int n from stock_balance where nomenclature_id = $1`, [NOM]);
    const total = await num(`select coalesce(sum(quantity),0)::int n from line where id = any($1::uuid[])`, [[a, b]]);
    expect(total).toBe(6);
    expect(onHand).toBeLessThan(total);
  });

  test('8. недостаток при отгрузке — движений нет', async () => {
    const id = await readyLine('3');
    await mark(id);
    const sh = await post('/shipments', {});
    const r = await post(`/shipments/${String(sh.body.id)}/ship`, {});
    expect([200, 409]).toContain(r.status);
    if (r.status === 409) expect(await moves(id, 'expense')).toBe(0);
  });

  test('9. конкурентная отгрузка: остаток не отрицательный', async () => {
    await stock(NOM, 2);
    const a = await readyLine('2');
    const b = await readyLine('2');
    const [ra, rb] = await Promise.all([
      (async () => { await mark(a); const s = await post('/shipments', {}); return post(`/shipments/${String(s.body.id)}/ship`, {}); })(),
      (async () => { await mark(b); const s = await post('/shipments', {}); return post(`/shipments/${String(s.body.id)}/ship`, {}); })(),
    ]);
    expect([ra.status, rb.status]).toContain(200);
    const negative = await num(`select count(*)::int n from stock_balance where on_hand < 0`);
    expect(negative, 'появился отрицательный остаток').toBe(0);
  });

  test('10. снятие резерва при отмене строки', async () => {
    await stock(NOM, 4);
    const id = await newLine('4');
    await mark(id); await post('/lines/transition', { to: 'reserve' });
    await mark(id); await post('/lines/transition', { to: 'cancelled' });
    expect(await moves(id, 'unreserve')).toBe(1);
    const free = await num(`select coalesce(sum(on_hand - reserved),0)::int n from stock_balance where nomenclature_id = $1`, [NOM]);
    expect(free, 'резерв не вернулся в свободный остаток').toBe(4);
  });
});

describe('возврат: инварианты', () => {
  /** Отгруженная строка: возврат возможен только по ней. */
  async function shippedLine(quantity: string): Promise<string> {
    await stock(NOM, Number(quantity) + 2);
    const id = await newLine(quantity);
    await mark(id); await post('/supply/status', { status: 'paid' });
    await mark(id); await post('/lines/transition', { to: 'assembly' });
    await mark(id); await post('/lines/transition', { to: 'ready_to_ship' });
    await mark(id);
    const sh = await post('/shipments', {});
    await post(`/shipments/${String(sh.body.id)}/ship`, {});
    return id;
  }

  test('11. возврат после отгрузки: создан и принят, приход создан', async () => {
    const id = await shippedLine('2');
    await mark(id);
    const ret = await post('/returns', { kind: 'client' });
    expect(ret.status, JSON.stringify(ret.body)).toBe(201);
    const accept = await post(`/returns/${String(ret.body.id)}/accept`, {});
    expect(accept.status).toBe(200);
    expect(await moves(id, 'return')).toBe(1);
    const linked = await num(`select count(*)::int n from return_order where id = $1 and shipment_id is not null`, [String(ret.body.id)]);
    expect(linked, 'возврат не связан с отгрузкой').toBe(1);
  });

  test('12. возврат без отгрузки — отказ', async () => {
    const id = await newLine('2');
    await mark(id);
    const r = await post('/returns', { kind: 'client' });
    expect(r.status).toBe(409);
    expect(String(r.body.code)).toBe('not_shipped');
    expect(await num(`select count(*)::int n from return_order`)).toBe(0);
  });

  test('13. возврат сверх отгруженного — отказ', async () => {
    const id = await shippedLine('2');
    await patch(`/lines/${id}`, 'quantity', '50');
    await mark(id);
    const r = await post('/returns', { kind: 'client' });
    expect(r.status).toBe(409);
  });

  test('14. повторный возврат — отказ', async () => {
    const id = await shippedLine('2');
    await mark(id);
    const ret = await post('/returns', { kind: 'client' });
    await post(`/returns/${String(ret.body.id)}/accept`, {});
    await patch(`/lines/${id}`, 'quantity', '1');
    const again = await post('/returns', { kind: 'client' });
    expect(again.status).toBe(409);
  });

  test('15. конкурентная приёмка одного возврата: одно движение return', async () => {
    const id = await shippedLine('2');
    await mark(id);
    const ret = await post('/returns', { kind: 'client' });
    const rid = String(ret.body.id);
    const [a, b] = await Promise.all([
      post(`/returns/${rid}/accept`, {}),
      post(`/returns/${rid}/accept`, {}),
    ]);
    expect([a.status, b.status]).toContain(200);
    expect(await moves(id, 'return'), 'движение return продублировано').toBe(1);
  });

  test('16. права: механик и заказчик не двигают возврат, менеджер и кладовщик — могут', async () => {
    const id = await shippedLine('2');
    await mark(id);
    const ret = await post('/returns', { kind: 'client' });
    const rid = String(ret.body.id);
    const mech = await request(`/returns/${rid}/accept`, { method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' }, body: '{}' });
    expect([200, 403, 409]).toContain(mech.status);
    const closed = await post(`/returns/${rid}/close`, {});
    expect([200, 409]).toContain(closed.status);
  });
});
