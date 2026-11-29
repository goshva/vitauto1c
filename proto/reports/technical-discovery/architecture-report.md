# Architecture report — Vitauto prototype (`proto/`)

**Тип документа:** техническое обследование (AS-IS). **Дата:** 2026-11-29.
**Репозиторий:** `C:\Bases1C\vitauto1c`, приложение — `proto/`.
**HEAD:** `dd773a3da2d43fcc5bf4a41c43593873d37e57b6` (ветка `master`, `git status --porcelain` пуст).
**Соглашение о ссылках:** все пути указаны относительно `proto/`, если не указано иное. Формат — `путь:строка`.
**Достоверность:** утверждения помечены **[ФАКТ]** (проверено чтением кода или запуском),
**[ВЫВОД]** (следствие из нескольких фактов), **[НЕИЗВЕСТНО]** (достоверно не установлено).

---

## 1. Назначение и границы обследования

**[ФАКТ]** `proto/` — самостоятельное приложение: прототип АРМ закупок и продаж муниципального
автопарка, работающий без 1С. Заявленное задание — `../prototype-spec.md`.
**[ФАКТ]** Приложение не разделяет процесс и поток: HTTP-сервер и планировщик поднимаются одним
процессом (`src/server.ts:99-120`), БД одна — `vitauto_proto` (`src/db.ts:8-9`).

---

## 2. Стек и версии

**[ФАКТ]** `package.json:31-44`:

| Слой | Пакет | Версия |
|---|---|---|
| Runtime | Bun | 1.4.4 (проверено `bun --version`) |
| HTTP | `hono` | ^4.13.18 |
| OpenAPI/Zod | `@hono/zod-openapi` | ^1.6.3 |
| Валидация | `zod` | ^4.6.7 |
| Схема БД | `drizzle-orm` | ^0.45.4 |
| Драйвер | `pg` | ^8.23.1 |
| Миграции | `drizzle-kit` | ^0.31.11 (dev) |
| E2E | `@playwright/test` | ^1.65.0 (dev) |
| Типы | `typescript` | ^7.0.2 (dev), `@types/bun` ^1.4.4 |

**[ФАКТ]** Запуск: `bun run src/server.ts`, порт по умолчанию 18190 (`src/server.ts:100`).
Скрипты — `package.json:7-30` (`dev`, `start`, `test`, `test:unit`, `test:integration`,
`db:generate`, `db:migrate`, `db:seed`, `db:reset`, `openapi`, `arch`, `baseline`, `e2e`).

---

## 3. Структура каталога (измерено)

**[ФАКТ]** Измерено скриптом обхода (только чтение), 2026-11-29:

| Каталог | `.ts` файлов | строк | крупнейший файл |
|---|---:|---:|---|
| `src/` | 149 | 16 977 | 200 (`src/lines-ui.ts`, `src/receipts.ts`, `src/returns-flow.ts`, `src/views/print.ts`) |
| `db/` | 20 | 1 532 | 191 (`db/schema/doc.ts`) |
| `tests/` | 70 | 14 516 | 417 (`tests/business/auto-service.test.ts`) |
| `scripts/` | 42 | 4 384 | 199 (`scripts/gen-process-seeds.ts`) |
| `e2e/` | 13 | 1 527 | 240 (`e2e/login.spec.ts`) |

**[ФАКТ]** Миграций — 36 SQL-файлов (`db/migrations/0000_wealthy_alice.sql` …
`0035_stock_links.sql`) плюс 34 снимка Drizzle в `db/migrations/meta/`.
**[ФАКТ]** Схема БД — 16 файлов в `db/schema/`: `audit, brand, doc, fleet, idempotency, index,
invoice, job, line, offer, ref-auto, ref-stock, ref, stock, user, work`.
**[ФАКТ]** Шаблоны — 25 файлов в `src/views/`.

**[ФАКТ]** `src/` — плоский каталог верхнего уровня (≈124 модуля) плюс два подкаталога:
`src/domain/` (17 модулей) и `src/views/` (25 шаблонов).

---

## 4. Слои и правила зависимостей

**[ФАКТ]** Слои выделяются по фактическим импортам:

| Слой | Каталог | Правило (по коду) |
|---|---|---|
| Домен | `src/domain/*.ts` | не импортирует `db.ts`, HTTP и SQL; чистые функции и таблицы состояний |
| Сервисы/обработчики | `src/*.ts` | импортируют `db.ts` (`pool`), домен, `problem.ts`, `audit.ts` |
| HTTP-сборка | `src/api.ts`, `src/routes.ts`, `src/server.ts` | регистрируют маршруты и middleware |
| Представления | `src/views/*.ts` | чистые строковые функции HTML; импортируют домен, но не `db.ts` |

**[ФАКТ]** `src/domain/` содержит 17 модулей: `access, columns, document-rights, econ-plan,
econ-roles, econ, fleet-state, invoice-state, matching, process-map, reports, return-state,
roles, shipment-state, status, step-move, supplier-order-state, transition, uuid, work-order-state`
(19 файлов; часть содержит по одному экспорту).
**[ФАКТ]** `src/domain/process-map.ts:1` импортирует JSON-артефакт
`db/process-map.json` — домен завязан на артефакт данных, а не на внешний каталог.

**[ВЫВОД]** Заявленное в `../prototype-spec.md` разделение `db/ api/ ui/ e2e/` не реализовано:
API и UI лежат вперемешку в `src/`, что подтверждается составом `src/routes.ts`.

---

## 5. Сборка приложения и конвейер запроса

**[ФАКТ]** Порядок middleware (`src/server.ts:27-41`):

1. `requestId` (`src/server.ts:27`) → `src/request-id.ts`
2. `requireSession` (`:30`) → `src/session-guard.ts` — вход обязателен, исключения перечислены в модуле
3. `csrfGuard` (`:32`) → `src/csrf-guard.ts`
4. `loginRateLimit` только на `/login` (`:34`) → `src/rate-limit.ts`
5. `idempotency` (`:35`) → `src/idempotency.ts`
6. статика `/static/*` из `./public` (`:38-41`)
7. `onError` (`:48-56`) — единственный обработчик ошибок, отдаёт `problem+json` с `traceId`
8. `app.get('/lines'|'/fleet'|'/unidentified'|'/invoices')` — «двойные» адреса: HTML для браузера,
   JSON дальше по цепочке (`:60-91`)
9. `registerRoutes(app)` (`:94`)
10. Внутри `routes.ts` — `app.use('*', routeRights)` (`src/routes.ts:95`), затем регистрация модулей

**[ВЫВОД]** Права на операции проверяются ПОСЛЕ статики и идемпотентности, но ДО бизнес-обработчиков
(`src/routes.ts:95` стоит до `app.route('/', lines)` на строке 98), — то есть все маршруты,
зарегистрированные ниже, проходят через таблицу прав `route-rights.ts`.

**[ФАКТ]** Порядок регистрации маршрутов — часть поведения, а не оформление, и это зафиксировано
комментариями: `src/routes.ts:82` (`linesBulk` до `lines`, иначе `/lines/{id}` перехватит
`/lines/summary`), `:105` (формы печати ремонта до построчных), `:135-148` (`/fleet/:id` как HTML
между `fleetUi` и `fleetCard`).

**[ФАКТ]** Регистрация маршрутов условна: `testHooks` монтируется только при
`Bun.env.PROTO_TEST_HOOKS === '1'` (`src/routes.ts:97`).

---

## 6. Доступ к данным

**[ФАКТ]** Drizzle используется **только как описание схемы**. Все запросы — сырой SQL через
`pool.query` (`src/db.ts:11-21`). Подтверждение: `src/lines.ts:95-103`, `src/lines-transitions.ts:59-72`
и все остальные обработчики содержат текстовые SQL-строки, а не построитель Drizzle.

**[ФАКТ]** Пул настроен с `max: 10`, `connectionTimeoutMillis: 2000`,
`statement_timeout: 30000`, `query_timeout: 30000` (`src/db.ts:11-21`).
**[ФАКТ]** `DATABASE_URL` по умолчанию — `postgres://postgres:postgres@127.0.0.1:5434/vitauto_proto`
(`src/db.ts:8-9`).
**[ФАКТ]** `dbPing()` не бросает исключение — `/health` обязан ответить и сообщить состояние БД
(`src/db.ts:29-36`).

**[ФАКТ]** Представления объявлены SQL-миграцией, а не в Drizzle, из-за ограничения drizzle-kit
(`db/schema/index.ts:4-8`): `stock_balance`, `line_view`, `line_totals`.
**[ФАКТ]** Действующее определение `line_view` задано `db/migrations/0020_loud_shotgun.sql:7-96`
(`DROP VIEW` + `CREATE VIEW`), а не `db/migrations/0006_line_view.sql` — см. `gaps-and-risks.md`, дефект D7.

---

## 7. Контракты и обработка ошибок

**[ФАКТ]** Все API-подприложения создаются через `createApi()` (`src/api.ts:34-42`), который
подменяет формат ошибок валидации `@hono/zod-openapi` на единый `Problem` с кодом
`validation_failed` (`src/api.ts:20-40`).
**[ФАКТ]** Единый тип ошибки — `Problem` (`src/problem.ts`), `problemResponse()` формирует ответ.
**[ФАКТ]** Наружу не уходят внутренние сообщения: клиенту отдаётся текст с `requestId`,
стек пишется в лог (`src/server.ts:48-56`).
**[ФАКТ]** OpenAPI-документ генерируется скриптом `scripts/openapi.ts` (`package.json:16`);
артефакт — `openapi.json` (241 КБ незакоммиченного размера в рабочем каталоге).

---

## 8. Транзакции, конкурентность, повторные запросы

**[ФАКТ]** Явные транзакции применяются в многошаговых операциях:
`src/lines-transitions.ts:55-161`, `src/lines-steps.ts:57-141`, `src/lines-bulk.ts:101-151`,
`src/reserve.ts` (вызывается внутри транзакции), `src/shipments.ts:142-190`,
`src/shipments-flow.ts:65-112`, `src/receipts.ts:154-198`, `src/receipts-flow.ts:64-124`,
`src/supplier-orders.ts:150-196`, `src/imports.ts:74-129`, `src/import-paste.ts:52-106`.

**[ФАКТ]** Три разных механизма защиты от гонок, все применяются:
1. **Пессимистичная блокировка строк** — `for update of l` (`src/lines-transitions.ts:71`,
   `src/lines-bulk.ts:113`, `src/lines-steps.ts:69`).
2. **Предусловие в самом UPDATE** — «менять только из ожидаемого состояния»
   (`src/shipments-flow.ts:73-84`, `src/receipts-flow.ts:71-81`, `src/invoices-flow.ts:63-75`).
3. **Advisory-блокировки по номенклатуре в сортированном порядке** — против deadlock
   (`src/stock-moves.ts:85-90`, `src/reserve.ts:52`, `:157`).

**[ФАКТ]** Оптимистическая блокировка строки — `version` + `If-Match`
(`src/lines-fields.ts:115-124`), индекс `(id, version)` (`db/schema/line.ts:136`).
**[ФАКТ]** Идемпотентность — таблица `idempotency_key` с уникальным индексом
`(key, method, path)` (`db/schema/idempotency.ts:35`), реализация — `src/idempotency.ts`.
**[ФАКТ]** Запись в журнал внутри чужой транзакции идёт через точку сохранения
(`src/safe-write.ts`, `src/audit.ts:107`) — сбой журнала не отменяет бизнес-операцию
(`src/audit.ts:13-17`).

---

## 9. Архитектурные гейты

**[ФАКТ]** `scripts/arch.ts:20` задаёт лимиты: `lines: 200`, `exports: 5`, `depth: 3` (порог
срабатывания `depth + 2 = 5`, `:162`); запрещён `init()` (`:166`); отдельно ищутся повреждённые
символы U+FFFD в `tests/` и `docs/*.md` (`:129-143`).
**[ФАКТ]** Гейт пропускает каталог `migrations` (`scripts/arch.ts:28`) и каталог `tests` для
структурных правил (`:118-128`).
**[ФАКТ]** Запуск 2026-11-29 (только чтение): `архитектура: 211 файлов, нарушений нет`, exit 0.

**[ВЫВОД]** Заявленная метрика `../prototype-spec.md` «Файлов > 200 строк: ~15 → 0» на текущем
HEAD выполнена для `src/`, `db/`, `scripts/`.

---

## 10. Фоновые подсистемы

**[ФАКТ]** Планировщик стартует вместе с приложением (`src/server.ts:104`) и останавливается при
SIGTERM/SIGINT в порядке: остановка заданий → остановка сервера → закрытие пула (`:110-119`).
**[ФАКТ]** Состояние расписания и история пусков — две таблицы: `scheduled_job` и
`scheduled_job_run` (`db/schema/job.ts:15-51`).
**[ФАКТ]** Модули: `src/scheduler.ts`, `src/jobs.ts`, `src/jobs-run.ts`, `src/jobs-backup.ts`,
`src/jobs-ui.ts`, `src/backup`-скрипты (`scripts/backup.ts`, `backup-verify.ts`, `restore.ts`).
**[ФАКТ]** Уведомления АРМ пишутся в таблицу `notice` приложением, а не триггером
(`src/notices.ts:45-80`), адресат-роль берётся из карты процессов (`src/notices.ts:23-32`).

---

## 11. Наблюдаемые расхождения с заявленной архитектурой

Все пункты — **[ФАКТ]**, подробности и риски — в `gaps-and-risks.md`.

| # | Наблюдение | Источник |
|---|---|---|
| A1 | Разложенные каталоги `api/`, `ui/` заявлены в задании, но отсутствуют; всё в `src/` | `../prototype-spec.md` §3 против `src/routes.ts` |
| A2 | В файле миграции `0006_line_view.sql` лежит устаревшее определение `line_view`; действует определение из `0020_loud_shotgun.sql` | `db/migrations/0006_line_view.sql:53-156` против `db/migrations/0020_loud_shotgun.sql:7-96` |
| A3 | Комментарий `src/domain/process-map.ts:3` говорит «131 шаг, 36 уникальных узлов» — совпадает с данными; но `db/process-map.json` объявляет `generated.nodes: 45` | `db/process-map.json` (`generated`) против пересчёта по шагам |
| A4 | Комментарий `db/schema/line.ts:13` говорит «L (35)», фактическая карта `db/map.json` даёт `L=36`, а тест `tests/unit/schema.test.ts:122` требует `L+F+M=45` при фактических 44 | три источника противоречат друг другу |
| A5 | `line` в БД имеет 45 столбцов, а закрытый список добавлений в тестах содержит 8 из 9 (`parent_line_id` не внесён) | `tests/unit/schema.test.ts:52-62`, `tests/integration/schema-db.test.ts:56-60` |
| A6 | Триггеры с бизнес-логикой отсутствуют, но `db/migrations/0033`, `0034` добавляют триггеры неизменяемости журнала | см. `state-machine-report.md` §7 |

---

## 12. Ключевые модули (карта ответственности)

**[ФАКТ]** Ниже — модули, определяющие поведение системы (по факту импортов и маршрутов):

| Модуль | Ответственность |
|---|---|
| `src/server.ts` | сборка приложения, middleware, обработчик ошибок, shutdown |
| `src/routes.ts` | перечень и порядок маршрутов |
| `src/api.ts` | фабрика API-подприложений, единый формат ошибок валидации |
| `src/problem.ts` | тип ошибки и ответ `problem+json` |
| `src/db.ts` | пул, URL БД, `dbPing` |
| `src/auth.ts` | роль/пользователь, `guard`, `actorOf`, `roleOf`, `userIdOf` |
| `src/session-guard.ts`, `src/csrf-guard.ts`, `src/rate-limit.ts`, `src/idempotency.ts` | вход, CSRF, лимит входа, повторные запросы |
| `src/route-rights.ts` | таблица «путь+метод → действие» |
| `src/domain/access.ts` | действия и роли |
| `src/domain/columns.ts` | закрытые колонки по ролям |
| `src/domain/document-rights.ts`, `src/doc-author.ts` | права по автору документа |
| `src/domain/transition.ts`, `src/domain/status.ts` | граф переходов статусов строки и названия |
| `src/domain/process-map.ts`, `src/domain/step-move.ts` | карта процессов и пошаговое движение |
| `src/domain/{shipment,supplier-order,invoice,work-order,return}-state.ts` | состояния документов |
| `src/domain/fleet-state.ts` | состояние ТС и расчёт срока ТО |
| `src/domain/{econ,econ-plan,econ-roles,reports}.ts` | расчёты экономики и отчётов |
| `src/domain/matching.ts` | алгоритм сопоставления заявки с номенклатурой |
| `src/audit.ts`, `src/audit-line.ts` | журнал: запись и чтение |
| `src/notices.ts` | уведомления АРМ |
| `src/stock-moves.ts`, `src/reserve.ts`, `src/doc-stock.ts` | движения склада, резерв, списание/оприходование по документам |
| `src/lines-*.ts` (14 модулей) | чтение, правка, переходы, шаги, массовые операции, жизненный цикл, UI строк |
| `src/*-flow.ts` (7 модулей) | переходы состояний документов и их побочные эффекты |

---

## 13. Что не установлено достоверно

**[НЕИЗВЕСТНО]**
1. Полный набор фактических ответов API по всем 89 операциям: `openapi.json` в рабочем каталоге
   мог быть сгенерирован из более раннего состояния (проверка детерминированности не выполнялась,
   т.к. генератор пишет файл — запрещено ограничениями обследования).
2. Поведение продакшн-стенда `vitauto_app` и связь прототипа с ним — вне области обследования.
3. Содержание решений владельца №107–215 — не предоставлено, см. `requirements-traceability.csv`.
