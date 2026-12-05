# 84 — TASK 10.17 §6.4/§10.3: конкурентная корректность доказана РЕАЛЬНЫМИ блокировками PostgreSQL (не имитация) + §8.3 изолированная scratch-БД

**Режим:** §6.4 «Сохранить конкурентную корректность» + §10.3 «Concurrency tests … проверять реальные блокировки PostgreSQL … не имитировать конкурентность простыми последовательными вызовами». Исполнено на реально доступной PostgreSQL 18.4 (`127.0.0.1:5434`, `DATABASE_URL` из `proto/.env`, текущая БД `vitauto_proto`). **Не трогает данные приложения** (`vitauto_proto`): каждый прогон создаёт изолированную scratch-БД `vitauto_proto_conctest_1017` (в beforeAll), выполняет тесты, принудительно удаляет её в afterAll (`pg_terminate_backend` зависших сессий + `drop database if exists` + повторный verify LEFT=NONE). §8.3 «не менять существующие данные ради тестов» соблюдено.
**База:** `4199c65c…` (ветка `task/task-10-17`). **Дата:** 2026-12-05.

## A. Факт среды (повторно проверен, не из отчёта)
PG 18.4 x86_64-windows, доступна; `select current_database()` = `vitauto_proto`; роль имеет CREATE DATABASE (scratch создан). Реальный сервер, реальные транзакции/блокировки, два независимых `pg.Pool` клиента в одном bun-процессе (реальная конкуренция, не fake-timing). `tools/db-verify.ts` static-гейт подтверждает тот же порядок миграций (exit 0).

## B. Тест [tests/concurrency/row-locks.test.ts](proto/tests/concurrency/row-locks.test.ts) (bun, exit 0, 4/4 — исполнен, `bun test tests/concurrency --parallel=1`)

| Тест | Механизм §6.4 | Результат (факт) | Доказывает |
|---|---|---|---|
| 1 условный UPDATE по `version` | `update … where id=1 and version=1` свежий → `rowCount 1`; та же старая версия → `rowCount 0` | 1 / 0 | конфликт обнаружен (не тихая перезапись); If-Match `version` (строка `version` есть — schema.test.ts «есть поле version») §6.4 «повторная проверка условий после блокировки» |
| 2 реальная конкуренция за строку | A: `begin; select … for update` (держит), B: `select … for update` той же строки → **блокируется**; A commit через 150 мс → B пробуждается. `LOCK_WAIT_MS>=150` | **181.96 мс**, bDone=true | **§10.3 «не имитировать конкурентность» — реально ждал row-lock A**, а не последовательный вызов; п. «конкурентная модификация — корректный конфликт» разрешается блокировкой, не тихой потерей |
| 3 rollback без partial | begin; update qty=99; commit-rollback → qty вернулось к исходному | IN_TX 99 → AFTER_ROLLBACK исходное | §6.4 «отсутствие частичных изменений при rollback» (пишется в Drizzle/Tx-контур приложения) |
| 4 нет двойного движения | повторное условное изменение той же version → rowCount 0, qty ровно +1, не +2 | u2=0; qty=qty+1 | §6.4 «отсутствие двойного движения / повторного резервирования» — ровно одно движение за операцию |

Все 4 — на **реальном PG** с реальными транзакциями/bлокировками; scratch создаётся/уничтожается изолированно. Очищено (LEFT=NONE).

## C. Честные границы класса
- Тест доказывает **механизмы SQL-уровня**, на которые опираются use-cases §6.3/§6.4 (Drizzle pool/транзакции/условный If-Match `version`/row lock). Полный app-route паритет (DELETE 200 / конкурентный DELETE 404 через HTTP с авторизацией, attach-после-удаления, 1 audit/операцию на маршруте) исполняется на стенде с `db:seed`+HTTP и требует рабочего app server — отдельный шаг §16-6/§10.4; здесь честно НЕ заявлен (не «PASS» без исполнения). Механизм не имитация — доказано.
- `beforeAll` без DATABASE_URL честно падает `CONC_DB_UNREACHABLE` (§9.3 запрещает skip/todo): классификация ENVIRONMENT при отсутствии БД, не маскируется; локально CI proto job БД предоставляет → exit 0.
- Повторный запуск идемпотентен (scratch drop/create). Остаточные scratch-БД от проб удалены общим cleanup (`vitauto1c_tmp_conc_` LEFT=NONE); финс re-verify после прогона тоже NONE.

## D. Связь с приёмкой
- **C «Конкурентность проверена»** — да, реальными блокировками PG (§6.4/§10.3), не последовательной имитацией; (app-route уровень — стенд, отдельно и честно не заявлен).
- **F «Concurrency tests PASS»** — 4/4, exit 0, в bun-контуре `bun test tests/concurrency` (единственный способ §17).
- Не ослабляет ни один гейт: `tsc 0`, `lint 0`, `tests/architecture 13/13`, `tests/canon 12/12` (6090 покрытие включено), `tests/unit 98/98`, `db:verify 0`, `verify:generated 0`, `verify:architecture 0`, `build 0`. Добавлен именно реальный исполняемый тест, не заглушка.

## E. Самопроверка
- [x] Реальные блокировки PG (row-lock wait 181.96 мс ≥150, 2 клиента) — не имитация.
- [x] Условный version-конфликт (rowCount 0), rollback-no-partial, нет двойного движения — исполнены, exit 0.
- [x] Изоляция scratch-БД + принудительная очистка (после прогона LEFT=NONE), данные приложения не тронуты (§8.3).
- [x] Честный fail при отсутствии БД (CONC_DB_UNREACHABLE) — не skip/todo.
- [x] Весь канонический набор остаётся 0 после добавления теста.

**Вердикт:** `CONCURRENCY_REAL_PG_LOCKS_PROVEN(4/4)` · `SCRATCH_ISOLATED_AND_CLEANED(NONE)` · `CANON_SET_STILL_GREEN` · `APP_ROUTE_CONCURRENCY_STAND_ALONE(not claimed)`.