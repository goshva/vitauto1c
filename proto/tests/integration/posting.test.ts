import { beforeEach, describe, expect, test } from 'bun:test';
import { request } from '../helpers/request.ts';
import { resetTo, seedProcess, seedRefs } from '../../db/seed.ts';
import { pool } from '../../src/db.ts';

// ДВОЙНОЕ ПРОВЕДЕНИЕ: ДЕНЬГИ И СКЛАД.
//
// Находка B4 аудита: проверка «уже проведено» стояла ДО транзакции, а сам UPDATE шёл без
// предусловия. Два одновременных запроса оба проходили проверку — и остаток удваивался.
// Здесь проверяется результат: сколько движений склада создано и что ответил повтор.

const json = async (url: string, init?: RequestInit) => {
  const r = await request(url, init);
  return { status: r.status, body: (await r.json()) as Record<string, unknown> };
};
const post = (url: string, body?: unknown) =>
  json(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const mark = (id: string) => post(`/lines/${id}/mark`, { marked: true });
const patch = (id: string, field: string, value: unknown) =>
  json(`/lines/${id}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ field, value }),
  });

const movesOf = async (lineId: string, kind: string): Promise<number> =>
  Number((await pool.query<{ n: string }>(
    `select count(*)::text n from stock_move where line_id = $1 and kind = $2`, [lineId, kind],
  )).rows[0]!.n);

/** Строка С НОМЕНКЛАТУРОЙ в состоянии «В пути»: из него создаётся приёмка. */
async function lineInTransit(marker: string): Promise<string> {
  // Заявка через лист клиента: это шаг N1 — «как написал клиент». Номенклатуру и
  // количество оператор проставляет следом (M2): без них проведение приёмки не создаёт
  // движение, и проверка «остаток не удвоился» проверяла бы пустоту.
  const imported = await post('/imports', {
    customerId: '66666666-6666-6666-6666-666666666601',
    rows: [{ name: 'Масло моторное 5W-30', article: 'MOT5W30-5L', qty: '1', clientNumber: marker }],
  });
  expect(imported.status, JSON.stringify(imported.body)).toBe(201);
  const line = String((imported.body.lineIds as string[])[0]);

  expect((await patch(line, 'quantity', '1')).status, 'количество не проставилось').toBe(200);
  expect((await patch(line, 'nomenclature_id', '77777777-7777-7777-7777-777777777701')).status,
    'номенклатура не проставилась').toBe(200);

  await mark(line);
  await post('/sales/jobs', { allowSplit: false });
  await mark(line);
  await post('/supply/status', { status: 'paid' });
  await mark(line);
  await post('/supply/status', { status: 'in_transit' });
  return line;
}

beforeEach(async () => {
  await seedRefs();
  await resetTo('happy');
  await seedProcess('stock');
});

describe('приёмка: повтор и одновременность', () => {
  test('ПОВТОРНОЕ ПРОВЕДЕНИЕ ОТВЕРГАЕТСЯ и остаток не удваивается', async () => {
    const line = await lineInTransit('ПОСТ-1');
    await mark(line);
    const created = await post('/receipts', {});
    const receipt = String(created.body.id);

    const first = await post(`/receipts/${receipt}/post`, {});
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(await movesOf(line, 'receipt'), 'движений прихода не одно').toBe(1);

    const second = await post(`/receipts/${receipt}/post`, {});
    expect(second.status, 'повторное проведение прошло').toBe(409);
    expect(second.body.code).toBe('already_posted');
    expect(await movesOf(line, 'receipt'), 'ПОВТОР УДВОИЛ ОСТАТОК').toBe(1);
  });

  test('ОДНОВРЕМЕННОЕ ПРОВЕДЕНИЕ: движение ровно одно', async () => {
    const line = await lineInTransit('ПОСТ-1');
    await mark(line);
    const created = await post('/receipts', {});
    const receipt = String(created.body.id);

    const [a, b] = await Promise.all([
      post(`/receipts/${receipt}/post`, {}),
      post(`/receipts/${receipt}/post`, {}),
    ]);

    const statuses = [a.status, b.status].sort();
    expect(statuses[0], `неожиданные коды: ${statuses.join(', ')}`).toBe(200);
    expect(statuses[1], `неожиданные коды: ${statuses.join(', ')}`).toBe(409);
    expect(await movesOf(line, 'receipt'), 'ОДНОВРЕМЕННОЕ ПРОВЕДЕНИЕ УДВОИЛО ОСТАТОК').toBe(1);
  });
});

describe('заказ-наряд: закрытие дважды', () => {
  const CAR = 'cccccccc-cccc-cccc-cccc-cccccccccc01';
  const PART = '77777777-7777-7777-7777-777777777701';

  test('ПОВТОРНОЕ ЗАКРЫТИЕ НЕ СПИСЫВАЕТ ЗАПЧАСТЬ ВТОРОЙ РАЗ', async () => {
    const order = await post('/work-orders', { carId: CAR });
    const id = String(order.body.id);
    await post(`/work-orders/${id}/part`, { nomenclatureId: PART, quantity: '2' });

    const first = await post(`/work-orders/${id}/transition`, { to: 'closed' });
    expect(first.status, JSON.stringify(first.body)).toBe(200);

    const partLine = String((await pool.query<{ id: string }>(
      `select id from line where work_order_id = $1 limit 1`, [id])).rows[0]!.id);
    expect(await movesOf(partLine, 'write_off'), 'списаний не одно').toBe(1);

    const second = await post(`/work-orders/${id}/transition`, { to: 'closed' });
    expect(second.status, 'повторное закрытие прошло').toBe(409);
    expect(await movesOf(partLine, 'write_off'), 'ПОВТОРНОЕ ЗАКРЫТИЕ СПИСАЛО ДВАЖДЫ').toBe(1);
  });
});
