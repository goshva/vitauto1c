import { beforeEach, describe, expect, test } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { request } from '../helpers/request.ts';
import { clearJournal } from '../helpers/journal.ts';
import { seedExtra, seedProcess, seedRefs } from '../../db/seed.ts';
import { pool } from '../../src/db.ts';

// ЦЕЛОСТНОСТЬ ЖУРНАЛА: он только дополняется, и массовые правки в нём видны.
//
// Находка B9: триггеров на `audit_log` не было, журнал можно было переписать SQL-ом —
// как свидетельство он не годился. Находка B3: массовая правка меняла десятки строк,
// не оставляя в журнале ни записи, ни старых значений.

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

/** Ошибка от триггера неизменяемости. */
const raises = async (sql: string): Promise<string> => {
  try {
    await pool.query(sql);
    return '';
  } catch (e) {
    return (e as Error).message;
  }
};

beforeEach(async () => {
  await seedRefs();
  await seedExtra.clear();
  await seedProcess('happy');
});

describe('журнал только дополняется', () => {
  test('ИЗМЕНИТЬ запись журнала нельзя', async () => {
    // Идентификатор запоминаем: искать свою запись по «action+field» нельзя — такие же
    // строки оставляют другие проверки, и в полном прогоне проверка читала бы чужую.
    const inserted = await pool.query<{ id: string }>(
      `insert into audit_log (entity, entity_id, action, field, old_value, new_value)
       values ('line', gen_random_uuid(), 'update', 'comment', 'было', 'стало')
       returning id`,
    );
    const id = inserted.rows[0]!.id;

    const error = await raises(
      `update audit_log set new_value = 'подделка' where id = '${id}'`,
    );
    expect(error, 'журнал удалось переписать').toContain('только дополняется');

    // И запись осталась прежней — не изменилась «наполовину».
    const r = await pool.query<{ new_value: string }>(
      `select new_value from audit_log where id = $1`, [id],
    );
    expect(r.rows[0]!.new_value).toBe('стало');
  });

  test('УДАЛИТЬ запись журнала нельзя', async () => {
    const error = await raises(`delete from audit_log where action = 'update'`);
    expect(error, 'журнал удалось почистить').toContain('только дополняется');
  });

  test('дописывать можно — журнал пополняется', async () => {
    const before = Number((await pool.query<{ n: string }>(
      `select count(*)::text n from audit_log`)).rows[0]!.n);
    await pool.query(
      `insert into audit_log (entity, entity_id, action, field, old_value, new_value)
       values ('line', gen_random_uuid(), 'update', 'comment', null, 'дописано')`,
    );
    const after = Number((await pool.query<{ n: string }>(
      `select count(*)::text n from audit_log`)).rows[0]!.n);
    expect(after, 'дописать не удалось').toBe(before + 1);
  });

  test('ОЧИСТИТЬ журнал командой TRUNCATE нельзя', async () => {
    // Построчные триггеры TRUNCATE не ловят: это операция над таблицей. Пока отдельного
    // триггера не было, неизменяемость обходилась одной командой — журнал стирался целиком.
    const error = await raises(`truncate audit_log`);
    expect(error, 'журнал удалось стереть целиком').toContain('только дополняется');
  });

  test('очистка возможна только в режиме обслуживания и флаг не протекает', async () => {
    // Проверки пользуются явным режимом `app.audit_maintenance=on` внутри транзакции —
    // см. `tests/helpers/journal.ts`.
    await clearJournal(pool);
    const n = Number((await pool.query<{ n: string }>(
      `select count(*)::text n from audit_log`)).rows[0]!.n);
    expect(n, 'очистка в режиме обслуживания не сработала').toBe(0);

    // И следующая очистка снова требует режима: флаг был локальным для транзакции и
    // не остался на соединении в пуле.
    const again = await raises(`truncate audit_log`);
    expect(again, 'режим обслуживания протёк на соединение').toContain('только дополняется');
  });

  test('ПРИЛОЖЕНИЕ НЕ ВКЛЮЧАЕТ РЕЖИМ ОБСЛУЖИВАНИЯ — стереть журнал из кода нечем', async () => {
    // Главная гарантия: разрешение на очистку есть, но рабочему коду оно недоступно.
    // Проверяются ИСХОДНИКИ, а не поведение: важно, что в `src/` нет ни одной строки,
    // включающей режим, — иначе любой экран или задание могли бы стереть журнал.
    const dir = join(import.meta.dir, '..', '..', 'src');
    const files: string[] = [];
    const walk = (d: string): void => {
      for (const entry of readdirSync(d, { withFileTypes: true })) {
        const full = join(d, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.ts')) files.push(full);
      }
    };
    walk(dir);
    expect(files.length, 'исходники не найдены').toBeGreaterThan(100);

    const offenders = files.filter((f) => readFileSync(f, 'utf8').includes('audit_maintenance'));
    expect(offenders.map((f) => f.slice(dir.length + 1)), 'рабочий код умеет стирать журнал')
      .toEqual([]);
  });

  test('триггеры на месте — проверка схемы, а не только поведения', async () => {
    // Два триггера, и это не избыточность: построчный ловит UPDATE и DELETE, а
    // TRUNCATE — операция над таблицей, и построчный его не видит.
    const r = await pool.query<{ tgname: string }>(
      `select tgname from pg_trigger
        where tgrelid = 'audit_log'::regclass and not tgisinternal
        order by tgname`,
    );
    expect(r.rows.map((x) => x.tgname), 'триггеров неизменяемости не два')
      .toEqual(['audit_log_no_change', 'audit_log_no_truncate']);
  });
});

describe('массовая правка оставляет след', () => {
  test('каждая строка попадает в журнал СО СТАРЫМ значением', async () => {
    // Две строки — по одной на заявку.
    const ids: string[] = [];
    for (const marker of ['МАСС-1', 'МАСС-2']) {
      const r = await post('/imports', {
        customerId: '66666666-6666-6666-6666-666666666601',
        rows: [{ name: 'Масло моторное 5W-30', article: 'MOT5W30-5L', qty: '1', clientNumber: marker }],
      });
      expect(r.status).toBe(201);
      ids.push(String((r.body.lineIds as string[])[0]));
    }

    // Старое значение: проставляем комментарий поштучно, чтобы было что менять.
    for (const id of ids) {
      await json(`/lines/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ field: 'comment', value: 'до правки' }),
      });
      await post(`/lines/${id}/mark`, { marked: true });
    }

    await clearJournal(pool);

    const bulk = await post('/lines/bulk-field', { field: 'comment', value: 'после правки' });
    expect(bulk.status, JSON.stringify(bulk.body)).toBe(200);
    expect(bulk.body.updated).toBe(2);

    const rows = await pool.query<{ old_value: string; new_value: string; comment: string }>(
      `select old_value, new_value, comment from audit_log
        where action = 'update' and field = 'comment' order by entity_id`,
    );
    expect(rows.rowCount, 'массовая правка не оставила следа').toBe(2);
    for (const row of rows.rows) {
      expect(row.old_value, 'в журнале нет старого значения').toBe('до правки');
      expect(row.new_value).toBe('после правки');
      expect(row.comment).toBe('массовая правка');
    }
  });
});