import type { Pool } from 'pg';

// ОЧИСТКА ЖУРНАЛА ДЛЯ ПРОВЕРОК.
//
// Журнал просто так не очистить: `UPDATE` и `DELETE` запрещены построчным триггером
// (`0033_audit_immutable.sql`), `TRUNCATE` — триггером на таблицу
// (`0034_audit_no_truncate.sql`). Единственный путь — явный режим обслуживания
// `app.audit_maintenance=on`, и действует он ТОЛЬКО внутри транзакции
// (`set_config(..., true)`): после коммита флаг исчезает, а соединение возвращается
// в пул чистым.
//
// Почему не «просто разрешить проверкам»: разрешение, действующее всегда, — это и есть
// отсутствие неизменяемости. Здесь оно видно в коде проверки, а не спрятано в схеме.
export async function clearJournal(db: Pool): Promise<void> {
  const client = await db.connect();
  try {
    await client.query('begin');
    await client.query(`select set_config('app.audit_maintenance', 'on', true)`);
    await client.query('truncate audit_log');
    await client.query('commit');
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
}