# 07 — Target API (Этап 7)

**Проект:** Vitauto · **Контур:** `proto/` · **Основание:** `88cdba3cf90fef90634d8268707b3724daa5cad7`.
**Тип документа:** проектная спецификация API TO-BE. **Реализация не выполнялась:** код не менялся,
маршруты не регистрировались, SQL не выполнялся, тесты не запускались.
**Согласовано с:** `01-target-domain-model.md`, `02-target-database.md`, `03-state-machines.md`,
`04-business-invariants.md`, `05-target-permissions.md`, `06-document-locking.md`; текущее
состояние — `technical-discovery/permissions-matrix.md`, `technical-discovery/business-processes.md`.

**Обозначения основания:** `[БТ §X]` бизнес-правило · `[АРХ]` существующая архитектура ·
`[ОГР]` техническое ограничение · `[ПРЕДЛ]` предложение, ожидающее утверждения (см. §10).

---

## 1. Общие правила

### 1.1. Формат, ошибки, идентификация

| Аспект | Решение | Основание |
|---|---|---|
| Формат и идентификация | JSON; HTML/HTMX-обёртки `/ui/*` делегируют в те же API-обработчики. `X-Request-ID`: middleware `requestId`, эхо в ответе, `Problem.traceId`, `audit_log.trace_id`, проброс во внутренние вызовы | `[АРХ]` `src/documents-ui.ts:134-146`, `src/request-id.ts:7-11`, `src/audit.ts:95`, `src/internal-call.ts:23-24` |
| Единый тип ошибки | `Problem`: `code`, `status`, `message`, `field?`, `traceId?` (RFC 9457-совместим); один обработчик `onError` | `[АРХ]` `src/problem.ts:11-33`, `src/server.ts:43-56` |
| Версионирование | префикс `/v1` **не вводится**: ломает существующих читателей, версия сущности выражается `version`/`If-Match` | `[ПРЕДЛ]` Q-53 |
| `GET`-эндпоинты | транзакционных границ нет; `Idempotency-Key` не требуется; `If-Match` не применяется | `[АРХ]`, `[ПРЕДЛ]` |

### 1.2. `Idempotency-Key`

| Аспект | Решение | Основание |
|---|---|---|
| Механизм | существующий; ключ уникален в пределах `(key, method, path)` | `[АРХ]` `src/idempotency.ts:42-121` |
| Повтор | тот же ответ + заголовок `Idempotent-Replay: true`; второго события/движения нет | `[АРХ]`, G-08 |
| Ключ с другим телом | 409 `idempotency_key_reused` | `[АРХ]` `src/idempotency.ts:82-84` |
| Запрос ещё выполняется | 409 `idempotency_in_progress` (резерв 5 мин, ответ хранится 7 дней) | `[АРХ]` `src/idempotency.ts:34-37`, `:92` |
| Обязательность | клиент **обязан** передавать ключ на всех мутирующих эндпоинтах контура; сервер без ключа работает как сейчас | `[ПРЕДЛ]` Q-54 |
| Не нужен | на `GET` и на операциях блокировки (идемпотентны по построению) | `[ПРЕДЛ]`, `06` §6 |
| Коды ошибок | перечень кодов и HTTP-статусов — `05` §7; дополняется кодами целевого контура из §3–§7 | `05` §7 |

### 1.3. `If-Match` и версия

Формат — целое число версии в заголовке `If-Match` (существующая реализация: `Number(ifMatch)`,
несовпадение → 409 `version_conflict`) `[АРХ]` `src/lines-fields.ts:115-124`, `src/orders-edit.ts:73-76`.

| Сущность | Поле версии | Где `If-Match` обязателен | Основание |
|---|---|---|---|
| `supplier_order` | `version` | `PATCH /supplier-orders/{id}`, `/send`, `/cancel` | `[ПРЕДЛ]` Q-54 |
| `supplier_order_line` | `version` (новое) | все шесть операций записи событий | `[АРХ]` образец, G-09 |
| `receipt` | `version` | `PATCH /receipts/{id}`, `/post`, `/approve`, `/reject` | `[ПРЕДЛ]` Q-56 |

`[ВЫВОД]` `If-Match` **не заменяет** захват предусловием в `UPDATE` и наоборот: версия ловит правку
«между чтением и записью», захват `WHERE posted = false` / `WHERE approval_status = 'pending'` —
повторную операцию `[АРХ]` `src/receipts-flow.ts:71-81`, `src/invoices-flow.ts:63-75`.

### 1.4. Авторизация: `routeRights` против `guard`

| Механизм | Что проверяет | Когда применяется в этом документе |
|---|---|---|
| `routeRights` (таблица «путь+метод → действие») | действие по паре путь+метод, до обработчика | когда действие выражается парой однозначно: `/send`, `/copy`, `/cancel`, события строки, `/approve`, `/reject`, `/lock`, список «На согласование» |
| `guard` в обработчике | точечное действие поверх таблицы | когда нужны данные: автор документа (`data.delete`), видимость отклонённых, `request.view` на чтении истории |

`[ПРЕДЛ]` Правило выбора: **если проверку можно выразить парой путь+метод — она идёт в
`routeRights`** (единая таблица, забыть строку видно целиком `[АРХ]` `src/route-rights.ts:6-21`);
`guard` остаётся только там, где нужны данные записи. Дубль не создаётся. `[ОГР]` Правила
`routeRights` монтируются в `src/routes.ts:95`, поэтому новые пути обязаны регистрироваться **ниже**
этой строки, иначе проверка не сработает (`permissions-matrix.md` §3).

---

## 2. Сводная таблица

| Эндпоинт | Действие (`05`) | Где проверяется | Создаваемые события | Транзакция |
|---|---|---|---|---|
| `POST /supplier-orders` | `purchase.create` | `routeRights` (есть) | `audit_log create` | BEGIN…COMMIT |
| `PATCH /supplier-orders/{id}` | `purchase.create` | `routeRights` (новое) | `audit_log update` | BEGIN…COMMIT |
| `POST /supplier-orders/{id}/send` | `purchase.create` | `routeRights` (новое) | `audit_log transition` | BEGIN…COMMIT |
| `GET /supplier-orders/{id}` | `request.view` | `guard` `[ПРЕДЛ]` | — | нет (чтение) |
| `POST /supplier-orders/{id}/copy` | `purchase.create` | `routeRights` (новое) | `audit_log create` | BEGIN…COMMIT |
| `POST /supplier-orders/{id}/cancel` | `purchase.create` | `routeRights` (есть) | `supplier_order_event cancel` (уровень заказа) + `audit_log transition` | BEGIN…COMMIT |
| `GET /supplier-order-lines/{id}/events` | `request.view` | `guard` `[ПРЕДЛ]` Q-43 | — | нет |
| `POST /supplier-order-lines/{id}/confirm` | `purchase.create` | `routeRights` (новое) | `event confirm`, `audit_log` | BEGIN…COMMIT |
| `POST /supplier-order-lines/{id}/refuse` | `purchase.create` | `routeRights` (новое) | `event refuse`, `audit_log` | BEGIN…COMMIT |
| `POST /supplier-order-lines/{id}/reconfirm` | `purchase.create` | `routeRights` (новое) | `event reconfirm`, `audit_log` | BEGIN…COMMIT |
| `POST /supplier-order-lines/{id}/short-delivery` | `purchase.create` | `routeRights` (новое) | `event short_delivery`, `audit_log` | BEGIN…COMMIT |
| `POST /supplier-order-lines/{id}/due-date` | `purchase.create` | `routeRights` (новое) | `event due_date_change`, `audit_log` | BEGIN…COMMIT |
| `POST /supplier-order-lines/{id}/corrections` | `purchase.create` | `routeRights` (новое) | `event correction`, `audit_log` | BEGIN…COMMIT |
| `POST /receipts` | `receipt.create` | `routeRights` (есть) | `audit_log create` | BEGIN…COMMIT |
| `PATCH /receipts/{id}` | `receipt.create` | `routeRights` (новое) | `audit_log update` | BEGIN…COMMIT |
| `POST /receipts/{id}/post` | `receipt.create` | `routeRights` (есть) | `event delivery` ×N, `due_date_change`?, `stock_move receipt` ×N | BEGIN…COMMIT |
| `DELETE /receipts/{id}` | `data.delete` + автор | `guard` + `checkDocAuthor` (есть) | `audit_log delete` | BEGIN…COMMIT |
| `GET /receipts/{id}` | `request.view` | `guard` `[ПРЕДЛ]` + фильтр A-18 | — | нет |
| `GET /receipts` | `request.view` | `guard` `[ПРЕДЛ]` + фильтр A-18 | — | нет |
| `GET /receipts/pending-approval` | `receipt.excess.approve` | `routeRights` (новое) + `guard` | — | нет |
| `POST /receipts/{id}/approve` | `receipt.excess.approve` | `routeRights` (новое) + `guard` | `stock_move receipt` ×N, `audit_log transition` | BEGIN…COMMIT |
| `POST /receipts/{id}/reject` | `receipt.excess.approve` | `routeRights` (новое) + `guard` | `audit_log transition` | BEGIN…COMMIT |
| `POST /receipts/{id}/lock` | `receipt.excess.approve` | `routeRights` (новое) + `guard` | **нет** (`[БТ §7.1.7]`) | BEGIN…COMMIT |
| `DELETE /receipts/{id}/lock` | `receipt.excess.approve` | `routeRights` (новое) + `guard` | **нет** | один `DELETE` |

Виды `supplier_order_event`: `confirm`, `refuse`, `reconfirm`, `delivery`, `short_delivery`, `due_date_change`, `correction`; `opening` создаётся **только миграцией** (`02` §3.2).

---

## 3. Заказы поставщику

### 3.1. `POST /supplier-orders` — создание черновика

| Параметр | Значение |
|---|---|
| Назначение | создать заказ в состоянии `new` по отмеченным строкам; на каждую строку — `supplier_order_line` со снимком `ordered_qty` `[БТ §1.1.2]` |
| Вход | `supplierId uuid` (обяз.), `customerOrderId uuid`, `organizationId uuid`, `contractId uuid`, `receiptDate date`, `lineIds uuid[]` (нет — берутся отмеченные `[АРХ]`) |
| Выход 201 | `id`, `number` (`ЗП-NNNN`), `state='new'`, `date`, `supplierId`, `version`, `lines[]` |
| Авторизация | `purchase.create`; `routeRights` `^/supplier-orders$` (есть) |
| Проверки | нет отмеченных строк → 409 `nothing_marked` (A-01); `line.quantity > 0` (CHECK `ordered_qty > 0`); INV-01 (зеркало) |
| Ошибки | 403 `forbidden`; 409 `nothing_marked`; 400 `bad_request`; 404 `not_found` |
| Транзакция | BEGIN: `insert supplier_order`; `insert supplier_order_line` ×N; `update line set supplier_order_id` (зеркало, INV-01) + снятие отметки; `audit_log`; COMMIT |
| Идемпотентность | `Idempotency-Key` обязателен `[ПРЕДЛ]`; `If-Match` не нужен |
| События | `supplier_order_event` — нет; `audit_log create`; `stock_move` — нет |

### 3.2. `PATCH /supplier-orders/{id}` — правка черновика

| Параметр | Значение |
|---|---|
| Назначение | правка состава и шапки, пока `sent_at IS NULL` (A-02, `[БТ §4.4]`) |
| Вход | `If-Match` (обяз.), `supplierId?`, `customerOrderId?`, `organizationId?`, `contractId?`, `receiptDate?`, `lines? [{lineId, orderedQty}]` — полная замена состава `[ПРЕДЛ]` |
| Выход 200 | `header` + `lines[]` + `version` |
| Авторизация | `purchase.create`; `routeRights` — **новое** правило `PATCH ^/supplier-orders/[^/]+$` `[ПРЕДЛ]` |
| Проверки | `sent_at IS NULL`, иначе 409 `order_already_sent`; удаление строки с событиями запрещено (FK `supplier_order_event` `ON DELETE RESTRICT`) → 409 `line_has_events` `[ПРЕДЛ]`; `orderedQty > 0`; INV-01 |
| Ошибки | 403; 404 `not_found`; 409 `order_already_sent`, `version_conflict`, `line_has_events`; 400 `bad_request` |
| Транзакция | BEGIN: `SELECT supplier_order FOR UPDATE`; проверка `sent_at`; правки; зеркало; `version+1`; `audit_log`; COMMIT |
| Идемпотентность | `Idempotency-Key` + `If-Match` обязательны `[ПРЕДЛ]` |
| События | нет `supplier_order_event`; `audit_log update`; `stock_move` — нет |

### 3.3. `POST /supplier-orders/{id}/send` — ОТПРАВКА (новое состояние `sent`)

| Параметр | Значение |
|---|---|
| Назначение | зафиксировать состав и перевести заказ в `sent` (O-01, `[БТ §4.4]`) |
| Вход | `If-Match` (обяз.), тело `{}` |
| Выход 200 | `{ id, state: 'sent', sentAt, version }` |
| Авторизация | `purchase.create`; `routeRights` — **новое** правило `^/supplier-orders/[^/]+/send$` `[ПРЕДЛ]` (заменяет legacy `confirm`, §8) |
| Проверки | есть ≥ 1 строка; у всех строк `ordered_qty > 0`; заказ в `new` (`sent_at IS NULL`); после отправки состав фиксируется (V-10 — предусловие для событий) |
| Ошибки | 403; 404; 409 `order_not_editable` (уже отправлен/отменён, A-03); 409 `nothing_marked`; 409 `version_conflict` |
| Транзакция | BEGIN: `SELECT supplier_order FOR UPDATE`; проверка строк; `UPDATE supplier_order SET sent_at = now(), status = 'sent'`; `audit_log`; COMMIT |
| Идемпотентность | `Idempotency-Key` + `If-Match`; повтор после успеха → 409 `order_not_editable` `[ПРЕДЛ]` |
| События | `supplier_order_event` — нет; `audit_log transition` (`new → sent`); `stock_move` — нет |

### 3.4. `GET /supplier-orders/{id}` — карточка со строками и обязательствами

| Параметр | Значение |
|---|---|
| Назначение | карточка заказа: шапка, вычисляемое состояние, строки с обязательством и просрочкой |
| Вход | path `{id}` |
| Выход 200 | `header`: `id, number, date, status, state` (из `supplier_order_view`), `sentAt, closedAt, supplierId, supplier, customerOrderId, organizationId, receiptDate, total, version`; `lines[]`: `id` (= `supplier_order_line.id`), `lineId, nomenclatureId, nomenclature, article, orderedQty, confirmedQty, refusedQty, deliveredQty, outstandingQty, dueDate, isOverdue, state, closedAt, version` |
| Авторизация | сессия + `request.view` `[ПРЕДЛ]`; `guard` в обработчике (A-10, Q-43); закрытые колонки (`costPrice`, `costSum`, `total`, `price`) удаляются `hideColumns` `[АРХ]` `src/domain/columns.ts:24-55` |
| Ошибки | 401 `unauthorized`; 404 `not_found`; 403 (при вводе `guard`) |
| События | не создаёт |

### 3.5. `POST /supplier-orders/{id}/copy` — копирование закрытого заказа

| Параметр | Значение |
|---|---|
| Назначение | копия закрытого заказа в новый черновик (O-10, `[БТ §4.3.2]`) |
| Вход | path `{id}` (исходный, `closed`), тело `{}`; номер присваивается автоматически `[АРХ]` |
| Выход 201 | `{ id, number, state: 'new', lines[] }` |
| Авторизация | `purchase.create`; `routeRights` — **новое** правило `^/supplier-orders/[^/]+/copy$` `[ПРЕДЛ]` |
| Проверки | исходный `closed`, иначе 409 `order_not_closed` (A-08); копируются номенклатура, количество, цены, склад `[БТ §4.3.3]`; **не** копируются подтверждения, отказы, сроки, поставки, номер, история `[БТ §4.3.8-9]`; новые строки: `confirmed = refused = delivered = 0`, `due = NULL` (`04` §4.5) |
| Ошибки | 403; 404; 409 `order_not_closed` |
| Транзакция | BEGIN: чтение источника; `insert supplier_order`; `insert supplier_order_line` ×N; `audit_log create`; COMMIT |
| Идемпотентность | `Idempotency-Key` обязателен (иначе повтор создаёт второй заказ) |
| События | `supplier_order_event` — нет; `audit_log create`; `stock_move` — нет |
| `[ОГР]` **Блокирующее противоречие** | `supplier_order_line.line_id` объявлен **UNIQUE** (`02` §2), а копия не может переиспользовать `line` закрытого заказа; клонирование `line` порождает фиктивные строки заказа покупателя. Контракт эндпоинта определён, способ хранения копии — **Q-57** |

### 3.6. `POST /supplier-orders/{id}/cancel` — отмена

| Параметр | Значение |
|---|---|
| Назначение | отмена заказа из `new`/`sent`/`partially_confirmed` (O-07, `[БТ №150]`, задание 1.2). Создаёт **бизнес-событие** `cancel` с обязательной причиной |
| Вход | `reason string` (**обяз.**, решение №150) |
| Вход | `If-Match` (обяз.), `reason?` (не требуется БТ `[ПРЕДЛ]`) |
| Выход 200 | `{ id, state: 'cancelled', version }` |
| Авторизация | `purchase.create`; `routeRights` `^/supplier-orders/[^/]+/(confirm\|cancel\|receive)$` (есть) |
| Проверки | у всех строк `delivered_qty = 0`, иначе 409 `order_has_deliveries` (**Q-40**); не `closed`, не `cancelled` (O-08 — переоткрытие запрещено); `reason` непустой, иначе 400 `reason_required` |
| Ошибки | 400 `reason_required`; 403; 404; 409 `order_has_deliveries`, `order_closed`, `already_cancelled`, `version_conflict` |
| Транзакция | BEGIN: `SELECT supplier_order FOR UPDATE`; проверка `delivered_qty = 0`; `INSERT supplier_order_event(kind='cancel', reason, author_id)`; `UPDATE status = 'cancelled'`; `audit_log transition`; COMMIT |
| Идемпотентность | `Idempotency-Key` + `If-Match`; повтор → 409 |
| События | `supplier_order_event kind='cancel'` (уровень заказа, `line_id IS NULL`, причина обяз.); `audit_log transition`; `stock_move` — нет. После отмены события строк запрещены — 409 `order_cancelled` (V-7) |

---

## 4. События строки заказа

**Общее для шести операций записи.** Один путь на вид события `[ПРЕДЛ]` Q-49 (альтернатива —
единый `POST /supplier-order-lines/{id}/events` с полем `kind`).

| Аспект | Значение |
|---|---|
| Вход | path `{id}` = `supplier_order_line.id`; `If-Match` = `supplier_order_line.version`; `Idempotency-Key` |
| Авторизация | `purchase.create`; `routeRights` — **одно новое правило** `^/supplier-order-lines/[^/]+/(confirm\|refuse\|reconfirm\|short-delivery\|due-date\|corrections)$`; авторство **не ограничивает** `[БТ §3.3.12]`, A-04…A-07 |
| Общие проверки | V-7 (строка не `closed` → 409 `line_closed`; заказ не `cancelled` → 409 `order_cancelled`); V-10 (`sent_at IS NULL` → 409 `order_not_sent`); `version_conflict` |
| Общие ошибки | 401; 403 `forbidden`; 404 `not_found`; 409 `version_conflict`, `line_closed`, `order_cancelled`, `order_not_sent`, `order_closed` |
| Общая транзакция | BEGIN: `SELECT supplier_order_line FOR UPDATE`; проверка заказа; `INSERT supplier_order_event`; пересчёт проекций; пересчёт `state` (`03` §1.2); условие закрытия строки → `closed_at`; автозакрытие заказа → `supplier_order.closed_at` (`[БТ §4.1.1]`); `audit_log`; COMMIT |
| Общие события | `supplier_order_event` (вид — по эндпоинту) + `audit_log`; `stock_move` **не создаётся** никогда |
| Идемпотентность | `Idempotency-Key` + `If-Match`; повтор с тем же ключом не создаёт второго события (G-08), повтор **без** ключа — новое событие, и это допустимо (G-07, `[БТ §1.2.5]`) |

### 4.1. `GET /supplier-order-lines/{id}/events` — чтение истории строки (лента)

| Параметр | Значение |
|---|---|
| Назначение | единая лента событий строки `[БТ §3.1]`, `[БТ §3.2.1]` |
| Вход | path `{id}`; параметров поиска и пагинации нет `[ПРЕДЛ]` |
| Выход 200 | `items[]`: `id, kind, kindTitle, qty, dueDateOld, dueDateNew, reason, correctsBucket, receiptLineId, authorId, author, at`; сортировка `at, id` (Q-26). Расчётные остатки и изменение обязательства **не отдаются** `[БТ §3.2.6]`; причины отказов вне ленты не показываются `[БТ §3.2.9]` |
| Авторизация | все роли с `request.view`; `guard` в обработчике `[ПРЕДЛ]` Q-43, A-10; `audit_log` остаётся только админу (`audit.read`) `[АРХ]` |
| Ошибки | 401; 404 `not_found` |
| События | не создаёт |

### 4.2. `POST /supplier-order-lines/{id}/confirm` — подтверждение

| Параметр | Значение |
|---|---|
| Вход | `qty numeric(10,2) > 0` (обяз.). Свободного комментария в модели события нет (`02` §3.1) — расхождение Q-UI-12 закрыто приведением API к модели |
| Выход 201 | `{ eventId, kind: 'confirm', qty, at, line: { confirmedQty, state, version } }` |
| Проверки | V-1 `qty > 0`; V-2 `confirmed + qty ≤ ordered`; V-10; V-7; T-01 |
| Ошибки | 400 `qty_must_be_positive`; 409 `confirmation_exceeds_ordered`; 409 `order_not_sent`; 409 `line_closed` |
| Проекция | `confirmed_qty += qty`; `state` — по функции `03` §1.2 |
| События | `event kind='confirm'`; `audit_log`; `stock_move` — нет |

### 4.3. `POST /supplier-order-lines/{id}/refuse` — частичный отказ

| Параметр | Значение |
|---|---|
| Вход | `qty > 0` (обяз.), `reason string` (**обяз.** `[БТ §1.2.4]`) |
| Выход 201 | `{ eventId, kind: 'refuse', qty, line: { confirmedQty, refusedQty, state, version } }` |
| Проверки | V-1; V-3 `qty ≤ confirmed − delivered` (нельзя отказаться от поставленного); V-7; T-03 |
| Ошибки | 400 `qty_must_be_positive`, `reason_required`; 409 `refusal_exceeds_obligation`; 409 `line_closed` |
| Проекция | `confirmed_qty −= qty`, `refused_qty += qty` |
| События | `event kind='refuse'` (с `reason`); `audit_log` |

### 4.4. `POST /supplier-order-lines/{id}/reconfirm` — повторное подтверждение

| Параметр | Значение |
|---|---|
| Вход | `qty > 0` (обяз.). Свободного комментария в модели события нет (`02` §3.1) — Q-UI-12 закрыт |
| Выход 201 | `{ eventId, kind: 'reconfirm', qty, line: { confirmedQty, state, version } }` |
| Проверки | V-1; V-2 на **чистое** обязательство (`04` §2.1); V-10; V-7; T-02 |
| Ошибки | 400 `qty_must_be_positive`; 409 `confirmation_exceeds_ordered` (пример `04` §4.2); 409 `order_not_sent`, `line_closed` |
| Проекция | `confirmed_qty += qty`; допустимо даже при частичном отказе (`[БТ §1.2.5]`) |
| События | `event kind='reconfirm'`; `audit_log` |

### 4.5. `POST /supplier-order-lines/{id}/short-delivery` — фиксация недопоставки

| Параметр | Значение |
|---|---|
| Вход | `qty > 0` (недопоставленное, обяз.), `reason` (**обяз.**, CHECK `02` §3.1) |
| Выход 201 | `{ eventId, kind: 'short_delivery', qty, line: { outstandingQty, state, version } }` |
| Проверки | V-1; `reason` непустой; V-7; T-05 — **обязательство не меняется** `[БТ §1.3.3-4]`, отказ автоматически **не** создаётся |
| Ошибки | 400 `qty_must_be_positive`, `reason_required`; 409 `line_closed`, `order_cancelled` |
| Проекция | **нет** (событие информационное) |
| События | `event kind='short_delivery'`; `audit_log`. Автоматическое создание недопоставки при частичной поставке **не проектируется** (Q-22) |

### 4.6. `POST /supplier-order-lines/{id}/due-date` — перенос срока допоставки

| Параметр | Значение |
|---|---|
| Вход | `dueDate date` (обяз.), `reason string` (обяз. при существующей дате `[БТ §2.2.4]`) |
| Выход 201 | `{ eventId, kind: 'due_date_change', dueDateOld, dueDateNew, line: { dueDate, state, version } }` |
| Проверки | V-5 `dueDate ≥ current_date`, иначе 400 `due_date_invalid`; `reason` при `due_date_old IS NOT NULL`, иначе 400 `reason_required`; `due_date_old` сохраняется `[БТ §2.2.3]`; V-7; T-06 |
| Ошибки | 400 `due_date_invalid`, `reason_required`; 409 `line_closed`, `order_cancelled` |
| Проекция | `due_date = dueDateNew`; `state` не меняется |
| События | `event kind='due_date_change'`. **Первая** дата (при частичной поставке) создаётся не здесь, а проведением поступления (§5.3, `04` §6.2) |

### 4.7. `POST /supplier-order-lines/{id}/corrections` — корректирующее событие

| Параметр | Значение |
|---|---|
| Вход | `correctsBucket text` (обяз.: `confirmed` \| `due_date`), `qty numeric ≠ 0` (знак — обяз.), `reason string` (обяз.). Ссылки на исходное событие **нет** — решение **№131 B**, задание 1.1 |
| Выход 201 | `{ eventId, kind: 'correction', correctsBucket, qty, line: { confirmedQty, refusedQty, dueDate, state, version } }` |
| Проверки | V-6 `reason` непустой; INV-10 — не более одной коррекции на строку и корзину (частичный UNIQUE `(supplier_order_line_id, corrects_bucket)`); корректировка не корректируется (структурно, решение №134); ADR-03 — `delivery` не корректируется; V-7; T-07. Ссылка на событие не требуется |
| Ошибки | 400 `reason_required`, `bad_request` (qty = 0); 409 `already_corrected`; 409 `delivery_not_correctable`; 409 `line_closed`; 404 (событие не найдено `[ПРЕДЛ]`) |
| Проекция | пересчёт корзины корректируемого вида (`04` §6.1): `confirm/reconfirm` → `confirmed += q`; `refuse` → `confirmed −= q`, `refused += q`; `short_delivery` → без изменений; `due_date_change` → переприменение предыдущей даты |
| События | `event kind='correction'`; `audit_log`. Отдельной метки в ленте нет `[БТ §3.2.8]` |

---

## 5. Поступления

### 5.1. `POST /receipts` — создание поступления (обычного и излишка)

| Параметр | Значение |
|---|---|
| Назначение | черновик поступления со строками и количествами (R-01); `isExcess = true` — излишек (X-01) `[ПРЕДЛ]` Q-52 |
| Вход | `isExcess boolean` (default `false`); `warehouseId uuid` (**обяз. для излишка** `[БТ §5.1.3]`); `supplierId?`, `organizationId?`, `contractId?`, `comment?`; `lines[]` (**обяз., ≥ 1**): `nomenclatureId uuid` (обяз.), `lineId uuid` (обяз. для обычного), `supplierOrderLineId uuid` (обяз. для обычного; **должен быть NULL** для излишка), `qty numeric > 0` (обяз.), `price?`, `cellId?`, `batchId?` |
| Выход 201 | `{ id, number, posted: false, approvalStatus, isExcess, version, lines: [{ id, qty }] }` |
| Авторизация | `receipt.create`; `routeRights` `^/receipts$` (есть); A-11 / A-14 |
| Проверки | есть строки; V-1 `qty > 0`; V-9 привязка ровно к одной `supplier_order_line`; V-4/INV-13 `qty ≤ outstanding_qty` под `FOR UPDATE` (только обычное); G-22 `excess_must_not_be_linked`; для излишка `approval_status = 'pending'` (CHECK `receipt_excess_needs_approval_chk`) |
| Ошибки | 403; 400 `bad_request`, `line_not_in_order`, `excess_must_not_be_linked`, `qty_must_be_positive`; 409 `nothing_marked`, `receipt_exceeds_outstanding`; 404 `not_found` |
| Транзакция | BEGIN: `SELECT supplier_order_line FOR UPDATE` по строкам; `insert receipt`; `insert receipt_line` ×N; зеркало `line.receipt_id`; `audit_log`; COMMIT. Движения склада **не создаются** `[АРХ]` |
| Идемпотентность | `Idempotency-Key` обязателен; `If-Match` не нужен |
| События | `supplier_order_event` — нет; `audit_log create`; `stock_move` — нет |
| Правка черновика | `PATCH /receipts/{id}` (R-02): `If-Match` + `Idempotency-Key`, `routeRights` — **новое** правило `PATCH ^/receipts/[^/]+$`; те же проверки; `posted` → 409 `already_posted`; `approved`/`rejected` → 409 `already_decided`; `lines` — полная замена `[ПРЕДЛ]`; BEGIN…COMMIT; событий не создаёт, только `audit_log update` |

### 5.2. `POST /receipts/{id}/post` — проведение (обязательная дата допоставки при остатке)

| Параметр | Значение |
|---|---|
| Назначение | провести обычное поступление: движения склада + события `delivery` (R-03, `[БТ §1.3.2]`) |
| Вход | path `{id}`; `If-Match` `[ПРЕДЛ]` Q-56; тело `{ dueDate?: date }` — **обязательна**, если после проведения `outstanding_qty > 0` (V-11, `[БТ §2.1.1-2]`) |
| Выход 200 | `{ id, posted: true, postedAt, moved, lines, version }` |
| Авторизация | `receipt.create`; `routeRights` `^/receipts/[^/]+/post$` (есть); A-12 |
| Проверки | есть строки; `is_excess = false` (иначе 409 `excess_needs_approval` `[ПРЕДЛ]`); V-4/INV-13 повторно под `FOR UPDATE`; **V-11 до создания движений** (G-19); V-8 — `delivery` создаётся только здесь; V-9 |
| Ошибки | 409 `already_posted`, `nothing_marked`, `receipt_exceeds_outstanding`, `version_conflict`; 400 `due_date_required`, `due_date_invalid`; 403; 404 |
| Транзакция | BEGIN: захват `UPDATE receipt SET posted = true WHERE id = $1 AND NOT posted`; `receipt_line JOIN supplier_order_line FOR UPDATE`; проверка V-4; проверка/установка `due_date`; `insert stock_move(kind='receipt')` ×N; `insert supplier_order_event kind='delivery'` ×N (`qty = receipt_line.qty`, `receipt_line_id`, `author_id`) + `kind='due_date_change'` при первой дате (`due_date_old = NULL`, системный `reason`); пересчёт `delivered_qty`/`state`; автозакрытие строк и заказа; `audit_log`; COMMIT |
| Идемпотентность | `Idempotency-Key`; повтор → 409 `already_posted` `[АРХ]` |
| События | `event delivery` ×N; `event due_date_change` (при первой дате); `audit_log transition`; `stock_move(kind='receipt')` ×N |

### 5.3. `DELETE /receipts/{id}` — отмена черновика

| Параметр | Значение |
|---|---|
| Назначение | отменить не проведённый черновик (R-04); для излишка — только до решения (X-04, **Q-41**) |
| Вход | path `{id}`, тела нет |
| Выход 200 | `{ id, deleted: true }` (мягкое удаление `[АРХ]`) |
| Авторизация | `data.delete` + автор; `guard` + `checkDocAuthor` в обработчике (есть) `[АРХ]` `src/receipts-flow.ts:141-150`; A-13 / A-17 |
| Проверки | `posted = false` (иначе 409 `already_posted`, R-05 — отмена проведённого запрещена, Q-23); `approval_status ≠ rejected` (иначе 409 `rejected_not_deletable`, G-14, `[БТ §5.3.1]`); `pending` для излишка |
| Ошибки | 403 `forbidden`, `not_author`; 404; 409 `already_posted`, `rejected_not_deletable`, `already_decided` |
| Транзакция | BEGIN: отвязка зеркал `line.receipt_id` (+ `line.status='ordered'` для обычного `[АРХ]`); мягкое удаление `receipt`/`receipt_line`; `audit_log`; COMMIT |
| Идемпотентность | `Idempotency-Key`; повтор → 404 `[ПРЕДЛ]` |
| События | нет (движений не было); `audit_log delete`; `stock_move` — нет |

### 5.4. `GET /receipts/{id}` — карточка

| Параметр | Значение |
|---|---|
| Назначение | карточка поступления любого вида с решением по излишку внутри документа `[БТ §5.4.5]` |
| Вход | path `{id}` |
| Выход 200 | `header`: `id, number, date, isExcess, posted, postedAt, approvalStatus, approvedById, approvedAt, rejectReason, warehouseId, version`; `lines[]`: `id, nomenclatureId, lineId, supplierOrderLineId, qty, price, cellId, batchId`; `obligations[]` (для обычного): `supplierOrderLineId, outstandingQty` |
| Авторизация | сессия + `request.view` `[ПРЕДЛ]`; видимость отклонённых — фильтр A-18 `[БТ §5.3.5]`; `hideColumns` для цен |
| Проверки | отклонённый документ виден только автору и админу; остальным — 404 `not_found` (маскировка существования, `[ПРЕДЛ]` `05` §5.2); карточка излишка, заблокированного другим администратором, — 409 `document_locked` (`05` §5.3) |
| Ошибки | 401; 404 `not_found`; 409 `document_locked` |
| События | не создаёт |

### 5.5. `GET /receipts` — список

| Параметр | Значение |
|---|---|
| Назначение | список поступлений |
| Вход | `status?`, `isExcess?`, `approvalStatus?`, `limit?` `[АРХ]` (`ListQuery`); пагинация сверх `limit` — **Q-55** |
| Выход 200 | `{ items[], total }` `[АРХ]` |
| Авторизация | сессия + `request.view` `[ПРЕДЛ]`; излишки `pending`, заблокированные другим администратором, **исключаются** `[БТ §7.1.4]`; `rejected` — только автору и админу (A-18) |
| Ошибки | 400; 401 |
| События | не создаёт |

---

## 6. Излишек и согласование

### 6.1. `GET /receipts/pending-approval` — список «На согласование»

| Параметр | Значение |
|---|---|
| Назначение | вкладка «На согласование»: излишки `approval_status = 'pending'`, доступные этому администратору `[БТ §6.1]` |
| Вход | **параметров нет**: поиск, пагинация и счётчик не поддерживаются `[БТ §6.2.1]`; сортировка только по дате создания, **от старых к новым**, и не изменяется пользователем `[БТ §6.2.1-2]` |
| Выход 200 | `{ items: [{ id, number, date, createdAt, author, linesCount, qtyTotal }] }` — **без** `total` (счётчик запрещён) `[ПРЕДЛ]` Q-50 |
| Авторизация | `receipt.excess.approve` (**только `admin`**); `routeRights` — **новое** правило `GET ^/receipts/pending-approval$` + `guard`; A-15 |
| Проверки | фильтр `approval_status = 'pending' AND NOT EXISTS (SELECT 1 FROM document_lock …)` `[БТ §7.1.4]`; ФИО заблокировавшего не отдаётся `[БТ §7.1.6]` |
| Ошибки | 401; 403 `forbidden` |
| События | не создаёт |
| `[ОГР]` | статический путь обязан регистрироваться **до** `GET /receipts/{id}`, иначе `pending-approval` попадёт в `{id}` и даст 400 по uuid — довод в пользу Q-50 |

### 6.2. `POST /receipts/{id}/approve` — согласование

| Параметр | Значение |
|---|---|
| Назначение | согласовать излишек; согласование **проводит** документ в той же транзакции `[ПРЕДЛ]` Q-30 |
| Вход | path `{id}`; `If-Match` `[ПРЕДЛ]` Q-56; тело `{}` |
| Выход 200 | `{ id, approvalStatus: 'approved', posted: true, approvedById, approvedAt, postedAt, moved, version }` |
| Авторизация | `receipt.excess.approve` (только `admin`); `routeRights` — **новое** правило + `guard`; A-15, `[БТ §5.1.5]` |
| Проверки | X-02: документ `pending`; есть строки; документ **захвачен блокировкой этого администратора** (INV-16); захват предусловием `UPDATE … WHERE approval_status = 'pending'`; CHECK `approved ⇒ posted` |
| Ошибки | 403 `forbidden`; 404; 409 `already_decided`, `document_locked`, `nothing_marked`, `version_conflict` |
| Транзакция | BEGIN: проверка `document_lock`; захват предусловием; `insert stock_move(kind='receipt')` ×N; `approved_by_id`, `approved_at`, `posted_at`; `audit_log`; COMMIT. После COMMIT документ неизменяем (триггер INV-09) |
| Идемпотентность | `Idempotency-Key`; повтор → 409 `already_decided` `[БТ §7.5.2]` |
| События | `supplier_order_event` — **нет** (INV-14); `audit_log transition`; `stock_move(kind='receipt')` ×N |

### 6.3. `POST /receipts/{id}/reject` — отклонение

| Параметр | Значение |
|---|---|
| Назначение | отклонить излишек с обязательной причиной (X-03) |
| Вход | path `{id}`; `reason string` (**обяз.** `[БТ §5.2.2]`); `If-Match` `[ПРЕДЛ]` |
| Выход 200 | `{ id, approvalStatus: 'rejected', rejectReason, version }` |
| Авторизация | `receipt.excess.approve`; `routeRights` + `guard`; A-16 |
| Проверки | `pending`; `reason` непустой; блокировка этого администратора; `posted` остаётся `false` (CHECK `rejected ⇒ NOT posted`); удаление и повторная отправка запрещены `[БТ §5.3.1-2]` |
| Ошибки | 400 `reason_required`; 403; 404; 409 `already_decided`, `document_locked`, `version_conflict` |
| Транзакция | BEGIN: захват предусловием; `UPDATE approval_status = 'rejected', reject_reason`; `audit_log`; COMMIT |
| Идемпотентность | `Idempotency-Key`; повтор → 409 `already_decided` |
| События | `supplier_order_event` — нет; `audit_log transition`; `stock_move` — нет |

### 6.4. Видимость отклонённых

| Ситуация | Поведение | Основание |
|---|---|---|
| Отклонённый виден | `admin` — всегда; автор — свой документ | `[БТ §5.3.5]`, A-18 |
| Отклонённый скрыт | остальным ролям: исключается из `GET /receipts` и `GET /receipts/pending-approval`; карточка → 404 `not_found` | `[ПРЕДЛ]` `05` §5.2 |

---

## 7. Блокировка документа

### 7.1. `POST /receipts/{id}/lock` — открыть документ (acquire)

| Параметр | Значение |
|---|---|
| Назначение | захватить документ согласования излишка; открытие второго документа закрывает первый (L-01…L-04) |
| Вход | path `{id}`; тело `{}`; `admin_id` и `session_id` берутся из сессии (Q-32) |
| Выход 200 | `{ locked: true, acquired: boolean, documentKind: 'receipt_excess', documentId }` |
| Авторизация | `receipt.excess.approve` (только `admin`); `routeRights` — **новое** правило + `guard`; A-19. `[ОГР]` блокировка **не является** авторизацией (риск R-5, `06` §7) |
| Проверки | `pg_advisory_xact_lock(hashtextextended(admin_id))`; `DELETE` своих прочих блокировок + `INSERT … ON CONFLICT DO NOTHING`; владелец = тот же админ и тот же сеанс → 200 `acquired: false`; тот же админ, другой сеанс → `UPDATE session_id` (takeover, **Q-45**) → 200; владелец другой → 409 `document_locked` |
| Ошибки | 403; 404 (недоступен по видимости); 409 `document_locked`; 503 `service_unavailable` (БД недоступна, C-7) |
| Транзакция | BEGIN: advisory-lock; `DELETE`+`INSERT`; COMMIT — обязательно одной транзакцией (L-04, C-3) |
| Идемпотентность | идемпотентно для владельца (повторное открытие → 200 без изменений `[БТ §7.1.8]`); `Idempotency-Key` не требуется |
| События | **никаких**: не `supplier_order_event`, не `audit_log`, не `stock_move` `[БТ §7.1.7]`, `[БТ §10.10]` |

### 7.2. `DELETE /receipts/{id}/lock` — снять (release)

| Параметр | Значение |
|---|---|
| Назначение | завершить сеанс работы с документом (L-05) |
| Вход | path `{id}` |
| Выход 200 | `{ locked: false, released: boolean }` |
| Авторизация | то же правило + `guard` |
| Проверки | `DELETE … WHERE document_kind = $1 AND document_id = $2 AND admin_id = $3 AND session_id = $4 RETURNING 1`; 0 строк → 200 `released: false` — **не ошибка** (идемпотентно, C-6) |
| Ошибки | 403; 503 `service_unavailable` — блокировка при этом **сохраняется** (C-8); 404 не возвращается намеренно |
| Транзакция | одиночный `DELETE` (явная транзакция не требуется) |
| Идемпотентность | да (`06` §6) |
| События | нет |

### 7.3. Поведение при переключении и сбоях

| Сценарий | Результат | Основание |
|---|---|---|
| Открытие другого документа тем же админом | `DELETE` своих + `INSERT` нового в одной транзакции; несохранённые данные теряются | L-04, `[БТ §7.2.2-5]` |
| Два администратора на один документ | один 200, второй 409 `document_locked` (PK) | C-1, INV-16 |
| Обрыв сети | блокировка сохраняется, таймера нет; ошибка release удерживается до ручного повтора | L-06, L-07, `[БТ §7.4.1-2]`, `[БТ §8.1-6]` |
| Принудительное снятие | **операций в API нет** ни для кого | L-08, `[БТ §7.4.3-4]` |
| Перезапуск сервера | `UNLOGGED` + `DELETE` при старте; бизнес-статус не меняется | L-09, `[БТ §7.4.6-7]` |

---

## 8. Изменения существующих эндпоинтов

| Legacy-эндпоинт (`business-processes.md`) | Решение | Обоснование |
|---|---|---|
| `POST /supplier-orders/{id}/confirm` | **[ПРЕДЛ] заменить** на `POST /supplier-orders/{id}/send`; документное подтверждение противоречит построчному `[БТ §1.1.1]`. Вариант совместимости: `confirm` = синоним `send` | `[БТ §1.1.1]`, `[БТ §4.4]`; выбор — Q-53 |
| `POST /supplier-orders/{id}/receive` | **[ПРЕДЛ] заменить**: приёмка выполняется `POST /receipts` + `POST /receipts/{id}/post`; старый путь менял статус строк без количества `[АРХ]` | `[БТ §1.3.2]`, `[БТ §1.3.6]` |
| `POST /supplier-orders/{id}/cancel` | **сохранить**; совпадает с целевым §3.6; правило `routeRights` уже покрывает | `[АРХ]` `src/route-rights.ts:37` |
| `POST /receipts/{id}/post` | **сохранить путь**, изменить семантику: количество из `receipt_line.qty`, обязательный `dueDate` при остатке, события `delivery` | §5.2, `[БТ §2.1.1]` |
| `DELETE /receipts/{id}` | **сохранить**, сузить: `rejected` не удаляется; `GET /supplier-orders` и `GET /supplier-orders/{id}` — расширить (`state` из view, обязательства и просрочка в строках) | `[БТ §5.3.1]`, `02` §7 |
| Регулярное выражение `routeRights` | при замене `confirm`/`receive` **обновляется тем же изменением**, иначе `send` останется без правила | `[ОГР]` `permissions-matrix.md` P1 |

---

## 9. Что НЕ проектируется

| Не проектируется | Почему | Основание |
|---|---|---|
| Уведомления о просрочке, о согласовании, любые системные уведомления | «системные уведомления не используются» | `[БТ §2.3.7]`, `[БТ §6.1.4]`, `[БТ §10.9]` |
| Фоновые задачи, таймеры, планировщик для просрочки и блокировок | «автоматические задачи не создаются», таймера снятия нет | `[БТ §2.3.8]`, `[БТ §7.4.1]` |
| Принудительное снятие блокировки; история блокировок | запрещено ни для кого — операций в API нет; «история технических блокировок не ведётся» | `[БТ §7.4.3-4]`, `[БТ §7.1.7]` |
| Отдельный общий журнал согласований | «не создаётся»; решение хранится в документе | `[БТ §5.4.2]` |
| Повторная отправка отклонённого, отмена согласованного; ручное закрытие и переоткрытие заказа | запрещено; закрытие заказа автоматическое | `[БТ §5.2.4]`, `[БТ §5.3.2]`, `[БТ §4.1.4-5]` |
| Проверка дублирования товаров и сравнение скопированных цен | «не выполняется», предупреждения не показываются | `[БТ §4.2.7]`, `[БТ §4.3.5-6]` |
| Вебхуки, подписки, интеграции (1С), печатные формы, экспорт, массовые операции | вне объёма БТ | `[БТ §10.9]`, `business-processes.md` §13 |
| Эндпоинты УПД (`upd`, `upd_line`) | таблицы спроектированы, API в этом документе не проектируется | `02` §6.3, Q-34, Q-35 |

---

## 10. Открытые вопросы

Ссылки на ранее зафиксированные вопросы — из `01`–`06`; новые помечены Q-49…Q-58 (нумерация
условная до появления `11-decisions-required.md`).

| # | Вопрос | Где возник | Почему решение не выводится из БТ |
|---|---|---|---|
| Q-23 | Отмена проведённой приёмки | §5.3 | БТ запрещает отмену согласованного, но не проведённого обычного поступления |
| Q-27 | Область блокировки: только излишки или все документы | §7 | БТ описывает блокировку в контексте согласования |
| Q-30 | Согласование и проведение — одно действие или два | §6.2 | БТ требует неизменяемости согласованного, но не говорит о моменте проведения |
| Q-31 | Ограничение V-2 на чистое обязательство или на сумму подтверждений | §4.4 | Формулировка `[БТ §1.2.8]` неоднозначна |
| Q-32 | Идентификатор сеанса (`sid` в куке или `sha256` куки) | §7.1 | Требование задания; формат сессии — архитектурный выбор |
| Q-40 | Отмена отправленного заказа при наличии поставок | §3.6 | БТ допускает отмену, но не описывает случай частичных поставок |
| Q-41 | Удаление излишка до решения | §5.3, §6.4 | БТ запрещает удаление отклонённого, но не регламентирует `pending` |
| Q-43 | Кто видит ленту событий строки | §4.1 | БТ не ограничивает доступ к истории |
| Q-49 | Единый `POST …/events` с полем `kind` против шести отдельных путей | §4 | Форма API — проектное решение, не бизнес-правило |
| Q-50 | Путь и форма списка «На согласование»: `/receipts/pending-approval` против фильтра `GET /receipts` | §6.1 | `[ОГР]` конфликт маршрутов с `GET /receipts/{id}`; БТ задаёт только порядок и запрет поиска |
| Q-51 | Форма путей блокировки: `/receipts/{id}/lock` против `/documents/{kind}/{id}/lock` | §7.1-7.2 | БТ не описывает API блокировки; выбор влияет на расширение на другие документы (Q-27) |
| Q-52 | Создание излишка: флаг `isExcess` в `POST /receipts` против отдельного `POST /receipts/excess` | §5.1 | БТ требует отдельный **документ**, но не отдельный маршрут |
| Q-53 | Судьба legacy `confirm`/`receive`: 404, 409 `endpoint_replaced` или синоним; нужен ли `/v1` | §1.1, §8 | Совместимость — проектное решение |
| Q-54 | Жёстко требовать `Idempotency-Key` и `If-Match` или принимать запросы без них | §1.2-1.3 | БТ не описывает HTTP-контракт |
| Q-55 | Пагинация и счётчик для `GET /receipts` и `GET /supplier-orders` | §5.5 | `[БТ §6.2.1]` запрещает пагинацию только для списка «На согласование» |
| Q-56 | `If-Match` на `/post`, `/approve`, `/reject` — не дублирует ли захват предусловием | §1.3, §5.2, §6.2 | Два механизма защиты гонок; БТ говорит только о проверке актуального статуса |
| Q-57 | **Копирование закрытого заказа против `UNIQUE (supplier_order_line.line_id)`** | §3.5 | БТ требует копию заказа, модель 1:1 запрещает переиспользовать `line`; клонирование `line` создаёт фиктивные строки заказа покупателя. **Блокирует** реализацию `POST /supplier-orders/{id}/copy` |

Также открытыми остаются Q-22 (автосоздание недопоставки), Q-26 (нумерация событий в ленте),
Q-45 (takeover блокировки новым сеансом), Q-58 (состав
ответа списка «На согласование»); формулировки — в `01`, `02`, `04`, `06`.
