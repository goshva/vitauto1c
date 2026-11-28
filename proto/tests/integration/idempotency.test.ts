import { beforeEach, describe, expect, test } from 'bun:test';
import { request } from '../helpers/request.ts';
import { seedExtra, seedRefs } from '../../db/seed.ts';
import { pool } from '../../src/db.ts';

// ИДЕМПОТЕНТНОСТЬ: ключ защищает от повтора, в том числе ОДНОВРЕМЕННОГО.
//
// Находка B5 аудита: индекс `(key, method, path)` не был уникальным, а порядок был
// «проверить → выполнить → записать». Два одновременных запроса с одним ключом оба
// проходили проверку и оба выполнялись — то есть повтор создавал ВТОРОЙ заказ.
//
// Здесь проверяется поведение, а не наличие строки в коде: сколько заказов создано,
// какой ответ получил повтор и что происходит при переиспользовании ключа.

beforeEach(async () => {
  await seedRefs();
  await seedExtra.clear();
});

const sheet = (marker: string) => ({
  customerId: '66666666-6666-6666-6666-666666666601',
  // Поля строки называются как в контракте `/imports`: `qty` и `clientNumber`
  // (`src/imports.ts:19-26`). С другими именами строка создалась бы, но БЕЗ количества
  // и без номера клиента — и проверка «сколько заказов» искала бы пустоту.
  rows: [{ name: 'Масло моторное 5W-30', article: 'MOT5W30-5L', qty: '1', clientNumber: marker }],
});

const post = (url: string, body: unknown, key?: string) =>
  request(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      ...(key ? { 'idempotency-key': key } : {}),
    },
    body: JSON.stringify(body),
  });

const ordersWith = async (marker: string): Promise<number> =>
  Number((await pool.query<{ n: string }>(
    `select count(*)::text n from customer_order where client_order_number = $1`, [marker],
  )).rows[0]!.n);

describe('идемпотентность · повтор по ключу', () => {
  test('повтор возвращает ТОТ ЖЕ ответ и не создаёт второй заказ', async () => {
    const first = await post('/imports', sheet('ИДЕМ-1'), 'key-1');
    expect(first.status).toBe(201);
    const firstBody = (await first.json()) as Record<string, unknown>;

    const second = await post('/imports', sheet('ИДЕМ-1'), 'key-1');
    expect(second.status, 'повтор выполнился заново').toBe(201);
    expect(second.headers.get('idempotent-replay'), 'ответ не помечен как повтор').toBe('true');

    // Сравниваем ДАННЫЕ, а не текст: тело хранится в `jsonb`, и порядок ключей в нём
    // не сохраняется. Требовать побайтового совпадения значило бы проверять формат
    // хранилища, а не то, что клиент получил тот же ответ.
    expect(await second.json(), 'ответ повтора отличается').toEqual(firstBody);

    expect(await ordersWith('ИДЕМ-1'), 'повтор создал второй заказ').toBe(1);
  });

  test('ОДНОВРЕМЕННЫЙ повтор: заказ ровно один', async () => {
    const [a, b] = await Promise.all([
      post('/imports', sheet('ИДЕМ-2'), 'key-2'),
      post('/imports', sheet('ИДЕМ-2'), 'key-2'),
    ]);

    const statuses = [a.status, b.status].sort();
    // Либо второй дождался ответа первого (201 + 201 с пометкой повтора), либо застал
    // его в работе (201 + 409 «уже выполняется»). Оба исхода верны — неверен третий:
    // два заказа.
    expect(statuses[0], `неожиданные коды: ${statuses.join(', ')}`).toBe(201);
    expect([201, 409], `неожиданные коды: ${statuses.join(', ')}`).toContain(statuses[1]!);
    expect(await ordersWith('ИДЕМ-2'), 'одновременный повтор создал второй заказ').toBe(1);
  });

  test('ключ, переиспользованный с ДРУГИМ телом, отвергается', async () => {
    await post('/imports', sheet('ИДЕМ-3'), 'key-3');
    const other = await post('/imports', sheet('ИДЕМ-4'), 'key-3');

    expect(other.status, 'чужой ответ отдан как свой').toBe(409);
    expect(((await other.json()) as { code: string }).code).toBe('idempotency_key_reused');
    expect(await ordersWith('ИДЕМ-4'), 'запрос с переиспользованным ключом выполнился').toBe(0);
  });

  test('отказ СНИМАЕТ резерв: с тем же ключом можно исправить и повторить', async () => {
    // Неверное тело: строк нет → 400.
    const bad = await post('/imports', { customerId: '', rows: [] }, 'key-5');
    expect(bad.status).toBeGreaterThanOrEqual(400);

    // Тот же ключ с исправленным телом должен выполниться: иначе клиент, исправивший
    // запрос, навсегда получал бы «уже выполняется».
    const good = await post('/imports', sheet('ИДЕМ-5'), 'key-5');
    expect(good.status, 'резерв не снят — исправленный запрос отвергнут').toBe(201);
    expect(await ordersWith('ИДЕМ-5')).toBe(1);
  });

  test('без ключа повтор создаёт второй заказ — это и есть цена отсутствия ключа', async () => {
    // Проверка нужна как опора: она показывает, что ключ действительно что-то меняет,
    // а не что «и так не дублируется».
    await post('/imports', sheet('ИДЕМ-6'));
    await post('/imports', sheet('ИДЕМ-6'));
    expect(await ordersWith('ИДЕМ-6')).toBe(2);
  });
});

describe('идемпотентность · схема', () => {
  test('индекс уникальный: уникальность держит БАЗА, а не порядок кода', async () => {
    const r = await pool.query<{ indexdef: string }>(
      `select indexdef from pg_indexes
        where tablename = 'idempotency_key' and indexname = 'idempotency_key_uniq'`,
    );
    expect(r.rowCount, 'индекса нет').toBe(1);
    expect(r.rows[0]!.indexdef, 'индекс снова не уникальный').toContain('UNIQUE');
  });

  test('строка-резерв возможна: status и body допускают пустоту', async () => {
    const r = await pool.query<{ column_name: string; is_nullable: string }>(
      `select column_name, is_nullable from information_schema.columns
        where table_name = 'idempotency_key' and column_name in ('status', 'body')`,
    );
    expect(r.rowCount).toBe(2);
    for (const row of r.rows) {
      expect(row.is_nullable, `${row.column_name} обязателен — резерв невозможен`).toBe('YES');
    }
  });
});
