import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

// Ключи идемпотентности для мутирующих запросов (prototype-spec.md §7).
//
// Зачем: агент (и любой клиент с ретраями) может повторить POST, не получив ответ.
// Без ключа повтор создаст второй заказ; с ключом — вернётся тот же результат.
//
// Ключ уникален в пределах метода и пути: один и тот же ключ для разных операций —
// это разные операции, и смешивать их нельзя.
//
// ЧТО ИЗМЕНЕНО 20.11.2026 (находка B5 аудита):
//   • `status` и `body` стали НЕОБЯЗАТЕЛЬНЫМИ: строка-резерв создаётся ДО выполнения,
//     и «ответа ещё нет» — это состояние, а не пустое значение;
//   • индекс `(key, method, path)` стал УНИКАЛЬНЫМ: без этого два одновременных запроса
//     с одним ключом оба вставляли строку и оба выполнялись;
//   • добавлен `body_hash`: ключ, переиспользованный с ДРУГИМ телом, — это ошибка
//     клиента, и она должна быть видна, а не молча отдавать чужой ответ.
export const idempotencyKey = pgTable(
  'idempotency_key',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    key: text('key').notNull(),
    method: text('method').notNull(),
    path: text('path').notNull(),
    /** Хеш тела запроса: по нему ловится переиспользование ключа для другой операции. */
    bodyHash: text('body_hash'),
    /** Код ответа. Пусто — запрос ещё выполняется (строка-резерв). */
    status: integer('status'),
    /** Тело ответа. Пусто — запрос ещё выполняется. */
    body: jsonb('body'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Один ключ на (метод, путь): повтор возвращает сохранённый ответ.
    uniqueIndex('idempotency_key_uniq').on(t.key, t.method, t.path),
    index('idempotency_key_created_idx').on(t.createdAt),
  ],
);
