import { createHash } from 'node:crypto';
import type { MiddlewareHandler } from 'hono';
import { pool } from './db.ts';
import { Problem, problemResponse } from './problem.ts';

// Идемпотентность мутирующих запросов (prototype-spec.md §7).
//
// Клиент передаёт `Idempotency-Key`. Первый запрос выполняется и его ответ
// сохраняется; повтор с тем же ключом получает ТОТ ЖЕ ответ и не выполняет
// операцию второй раз.
//
// Зачем это нужно агенту: он ретраит запросы, не дождавшись ответа (таймаут сети,
// перезапуск процесса). Без ключа повтор POST создал бы второй заказ, и разбор
// занял бы больше времени, чем вся операция.
//
// ЧТО ИСПРАВЛЕНО 20.11.2026 (находка B5 аудита). Раньше порядок был «проверить →
// выполнить → записать», а индекс не был уникальным: два ОДНОВРЕМЕННЫХ запроса с одним
// ключом оба не находили строку и оба выполнялись. Теперь:
//
//   1. ключ ЗАХВАТЫВАЕТСЯ вставкой-резервом (`on conflict do nothing` + уникальный
//      индекс): вставить одну и ту же строку дважды не даст база, а не порядок кода;
//   2. второй запрос видит резерв и получает 409 «уже выполняется» — вместо второго
//      выполнения;
//   3. падение процесса между выполнением и записью ответа больше не теряет ключ
//      молча: строка-резерв остаётся, и по ней видно, что запрос был;
//   4. ключ, переиспользованный с ДРУГИМ телом, отвергается (409): иначе клиент получил
//      бы ответ чужой операции и решил, что его запрос выполнен.
//
// Ключ уникален в пределах (метод, путь): одинаковый ключ для разных операций —
// это разные операции.

const MUTATING = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

/** Сколько живёт незавершённый резерв: дольше — считаем, что процесс умер. */
const RESERVATION_TTL = "5 minutes";
/** Сколько хранится ответ. Дольше — ключ переиспользуют для новой операции. */
const ANSWER_TTL = "7 days";

const hashOf = (text: string): string =>
  createHash('sha256').update(text).digest('hex').slice(0, 32);

export const idempotency: MiddlewareHandler = async (c, next) => {
  const key = c.req.header('idempotency-key')?.trim();
  if (!key || !MUTATING.has(c.req.method)) {
    await next();
    return;
  }

  const method = c.req.method;
  const path = c.req.path;

  // Тело читаем ДО обработчика и в копии: иначе оно было бы уже прочитано.
  const rawBody = await c.req.raw.clone().text();
  const bodyHash = hashOf(rawBody);

  // Уборка: залипшие резервы (процесс умер) и старые ответы.
  await pool.query(
    `delete from idempotency_key
      where (body is null and created_at < now() - $1::interval)
         or created_at < now() - $2::interval`,
    [RESERVATION_TTL, ANSWER_TTL],
  );

  const claim = await pool.query<{ id: string }>(
    `insert into idempotency_key (key, method, path, body_hash)
     values ($1, $2, $3, $4)
     on conflict (key, method, path) do nothing
     returning id`,
    [key, method, path, bodyHash],
  );

  if (claim.rowCount === 0) {
    const found = await pool.query<{ status: number | null; body: unknown; body_hash: string | null }>(
      `select status, body, body_hash from idempotency_key
        where key = $1 and method = $2 and path = $3`,
      [key, method, path],
    );
    const row = found.rows[0];

    // Ключ для ДРУГОЙ операции: тела не совпали. Молча отдать чужой ответ нельзя.
    if (row && row.body_hash !== null && row.body_hash !== bodyHash) {
      return problemResponse(c, new Problem(409, 'idempotency_key_reused',
        'Этот ключ уже использован для запроса с другим телом. Возьмите новый ключ.'));
    }

    if (row && row.body !== null) {
      c.header('Idempotent-Replay', 'true');
      return c.json(row.body as never, row.status as 200);
    }

    // Резерв есть, ответа нет: запрос выполняется прямо сейчас.
    return problemResponse(c, new Problem(409, 'idempotency_in_progress',
      'Запрос с этим ключом уже выполняется. Дождитесь ответа и повторите.'));
  }

  await next();

  // Сохраняем только успешные ответы: 4xx/5xx повторять бессмысленно — клиент должен
  // исправить запрос, а не получить ту же ошибку из кэша. Резерв при этом СНИМАЕТСЯ,
  // иначе повтор с тем же ключом получил бы «уже выполняется» навсегда.
  const res = c.res;
  const ok = res.status >= 200 && res.status < 300;
  const runId = claim.rows[0]!.id;

  if (!ok) {
    await pool.query(`delete from idempotency_key where id = $1`, [runId]);
    return;
  }

  try {
    const body = await res.clone().json();
    await pool.query(
      `update idempotency_key set status = $2, body = $3 where id = $1`,
      [runId, res.status, JSON.stringify(body)],
    );
  } catch {
    // Тело не JSON (печатная форма): воспроизводить нечего — снимаем резерв, чтобы
    // повтор мог выполнить операцию заново. Это осознанно, а не «молчаливое глотание».
    await pool.query(`delete from idempotency_key where id = $1`, [runId]);
  }
};
