# Permissions matrix — Vitauto prototype (`proto/`)

**Тип документа:** техническое обследование. **Дата:** 2026-11-29.
**HEAD:** `dd773a3da2d43fcc5bf4a41c43593873d37e57b6`.
**Метод:** только чтение. Ссылки — `путь:строка` относительно `proto/`.
**Принцип отбора:** указывается **серверная** проверка, а не наличие кнопки в разметке.

---

## 1. Роли

**[ФАКТ]** Пять ролей (`src/domain/access.ts:10`): `admin`, `municipality`, `manager`, `mechanic`,
`storekeeper`. Проверка существования роли — `src/domain/access.ts:139-142`.
**[ФАКТ]** Роль хранится в учётной записи (`db/schema/app_user.ts:26`), а не выбирается на входе;
роль приходит из подписанной сессии (`src/auth.ts`, `tests/helpers/request.ts:31-32`).
**[ФАКТ]** Роль берётся из **подписанной сессии** (`src/auth.ts:28-29`), а заголовок `X-Role`
работает только как аварийный режим и только при явном флаге окружения:
`src/auth.ts:39-41` — `if (Bun.env.PROTO_ALLOW_X_ROLE === '1') return { userId: null,
role: c.req.header('x-role') ?? 'admin' }`. Без флага и без сессии роль пустая
(`src/auth.ts:43-45`), и страж отвечает 400 `bad_role` (`src/auth.ts:70-71`).
Тест фиксирует поведение по умолчанию: `tests/integration/security.test.ts:61`
(«ЗАГОЛОВОК X-Role БОЛЬШЕ НЕ ДАЁТ РОЛЬ»).
**[ВЫВОД]** При `PROTO_ALLOW_X_ROLE=1` роль снова подделывается заголовком — это отдельный
риск конфигурации, а не модели прав.

---

## 2. Действия и роли (источник: `src/domain/access.ts:93-134`)

| Действие | admin | municipality | manager | mechanic | storekeeper | Строка |
|---|:--:|:--:|:--:|:--:|:--:|---|
| `dashboard.view` | ✔ | — | — | — | — | `:94` |
| `request.create` | ✔ | ✔ | ✔ | — | — | `:95` |
| `line.transition` | ✔ | — | ✔ | — | ✔ | `:97` |
| `receipt.create` | ✔ | — | ✔ | — | ✔ | `:98` |
| `shipment.create` | ✔ | — | ✔ | — | ✔ | `:99` |
| `request.view` | ✔ | ✔ | ✔ | ✔ | ✔ | `:100` |
| `work.execute` | ✔ | — | — | ✔ | — | `:103` |
| `stock.issue` | ✔ | — | — | — | ✔ | `:104` |
| `fleet.edit` | ✔ | — | ✔ | — | — | `:105` |
| `invoice.manage` | ✔ | — | ✔ | — | — | `:106` |
| `data.delete` | ✔ | — | ✔ | — | — | `:115` |
| `purchase.create` | ✔ | — | ✔ | — | — | `:117` |
| `return.create` | ✔ | — | ✔ | — | ✔ | `:119` |
| `audit.read` | ✔ | — | — | — | — | `:121` |
| `job.run` | ✔ | — | — | — | — | `:123` |
| `report.cost` | ✔ | — | ✔ | — | — | `:126` |
| `process.assign` | ✔ | — | ✔ | — | — | `:129` |
| `work_order.history` | ✔ | — | — | ✔ | — | `:133` |

**[ФАКТ]** Отказ всегда называет, у кого есть право: `src/domain/access.ts:154-159`.
**[ФАКТ]** Действие `fleet.edit` объявлено и включено в матрицу, но **не вызывается нигде**:
поиск `guard(..., 'fleet.edit')` не находит вызовов; `PATCH /fleet/{id}` (`src/fleet-card.ts:71-151`)
и `POST /ui/fleet/service` (`src/fleet-ui.ts:126-144`) идут без проверки.

---

## 3. Четыре механизма серверной проверки

| # | Механизм | Где | Что проверяет |
|---|---|---|---|
| 1 | Сессия | `src/server.ts:30` → `src/session-guard.ts:25-48` | вход; открыты только `/health`, `/ready`, `/login`, `/logout`, `/static/*`, `/__test__/*` при `PROTO_TEST_HOOKS=1` |
| 2 | Таблица «путь+метод → действие» | `src/server.ts` → `src/routes.ts:95` → `src/route-rights.ts:24-69` | 16 правил по регулярным выражениям |
| 3 | Проверка в обработчике (`guard`) | вызовы в 20+ модулях | точечные действия поверх таблицы |
| 4 | Закрытые колонки | `src/domain/columns.ts:24-55` | удаление полей из ответа и запрет правки |

Плюс отдельно: **право по автору документа** — `src/domain/document-rights.ts:20-39` +
`src/doc-author.ts:19-48` (таблицы `customer_order, supplier_order, receipt, shipment,
return_order, work_order, invoice`), и **CSRF/лимит** — `src/csrf-guard.ts` (только
POST/PATCH/PUT/DELETE; отказ 403 `cross_site`), `src/rate-limit.ts` (только `/login`,
15 попыток за 5 минут, 429 + `Retry-After`).

**[ФАКТ] Порядок middleware** (`src/server.ts:27-41`): `requestId` → `requireSession` → `csrfGuard`
→ `loginRateLimit` (только `/login`) → `idempotency` → статика → `onError`;
`routeRights` подключается позже, в `src/routes.ts:95`.

**[ФАКТ]** `routeRights` монтируется **после** регистрации `dashboardUi, health, linesBulk,
linesLifecycle, documentsUi, auditUi, returnsFind` (`src/routes.ts:80-87`) и **до** остальных
(`:98-174`). Ни один путь из `RULES` не зарегистрирован выше `:95`, поэтому фактического пропуска
проверки из-за порядка нет — но правило держится на совпадении списков, а не на структуре.

---

## 4. Правила таблицы `routeRights` (`src/route-rights.ts:24-49`)

| Метод | Путь (regex) | Действие | Строка |
|---|---|---|---|
| POST | `/lines/transition` | `line.transition` | `:26` |
| POST | `/lines/step` | `line.transition` | `:27` |
| POST | `/supply/available` | `line.transition` | `:28` |
| POST | `/receipts` | `receipt.create` | `:30` |
| POST | `/receipts/{id}/post` | `receipt.create` | `:31` |
| POST | `/shipments` | `shipment.create` | `:32` |
| POST | `/shipments/{id}/ship` | `shipment.create` | `:33` |
| POST | `/stock/moves` | `stock.issue` | `:34` |
| POST | `/supplier-orders` | `purchase.create` | `:36` |
| POST | `/supplier-orders/{id}/(confirm\|cancel\|receive)` | `purchase.create` | `:37` |
| POST | `/invoices` | `invoice.manage` | `:38` |
| POST | `/invoices/{id}/transition` | `invoice.manage` | `:39` |
| POST | `/work-orders` | `work.execute` | `:41` |
| POST | `/work-orders/{id}/(labor\|part\|transition)` | `work.execute` | `:42` |
| POST | `/returns` | `return.create` | `:45` |
| POST | `/returns/{id}/(accept\|supplier\|close)` | `return.create` | `:46` |
| POST | `/imports` | `request.create` | `:48` |

**[ФАКТ]** Правил для `/ui/*` нет **ни одного**.

---

## 5. Матрица маршрутов: где проверка есть, а где её нет

### 5.1 Изменяющие маршруты (JSON API)

| Метод и путь | Проверка | Файл:строка |
|---|---|---|
| POST `/lines/transition` | правило `line.transition` | `src/lines-transitions.ts:27-42`, `route-rights.ts:26` |
| POST `/lines/step` | правило `line.transition` | `src/lines-steps.ts:38`, `route-rights.ts:27` |
| PATCH `/lines/{id}` | **правила нет**; только закрытые колонки и `If-Match` | `src/lines-fields.ts:91-124` |
| POST `/lines/bulk-field` | **правила нет, стража нет** | `src/lines-bulk.ts:93` |
| DELETE `/lines/{id}` | `guard data.delete` | `src/lines-lifecycle.ts:37-39` |
| POST `/lines/{id}/restore` | **ничего** | `src/lines-lifecycle.ts:76` |
| POST `/lines/bulk-delete` | `guard data.delete` | `src/lines-lifecycle.ts:106-108` |
| POST `/lines/{id}/mark` | **ничего** | `src/lines-transitions.ts:180` |
| POST `/lines/{id}/cell` | **ничего** | `src/operations.ts:48` |
| POST `/lines/{id}/zone` | **ничего** | `src/zones.ts:93` |
| POST `/lines/{id}/unidentified` | **ничего** | `src/unidentified.ts:81` |
| POST `/lines/{id}/bind` | **ничего** | `src/unidentified.ts:141` |
| POST `/lines/{id}/process` | `guard process.assign` | `src/lines-process.ts:55-57` |
| POST `/lines/{id}/supply-option` | `guard purchase.create` | `src/supply-options.ts:134-136` |
| POST `/sales/jobs` | **ничего** | `src/operations.ts:124` |
| POST `/supply/status` | **ничего** | `src/supply.ts:52` |
| POST `/supply/available` | правило + `guard line.transition` | `src/supply-available.ts:44-46` |
| POST `/imports` | правило + `guard request.create` | `src/imports.ts:60-64` |
| POST `/receipts` | правило | `src/receipts.ts:134`, `route-rights.ts:30` |
| POST `/receipts/{id}/post` | правило | `src/receipts-flow.ts:48`, `route-rights.ts:31` |
| DELETE `/receipts/{id}` | `guard data.delete` + автор | `src/receipts-flow.ts:141-150` |
| POST `/shipments` | правило | `src/shipments.ts:121`, `route-rights.ts:32` |
| POST `/shipments/{id}/ship` | правило | `src/shipments-flow.ts:115`, `route-rights.ts:33` |
| POST `/shipments/{id}/close` | **правила нет** (regex покрывает только `/ship`) | `src/shipments-flow.ts:116`, `route-rights.ts:33` |
| DELETE `/shipments/{id}` | `guard data.delete` + автор | `src/shipments-flow.ts:133-142` |
| POST `/supplier-orders` | правило | `src/supplier-orders.ts:130`, `route-rights.ts:36` |
| POST `/supplier-orders/{id}/{confirm,receive,cancel}` | правило | `src/supplier-orders-flow.ts:56`, `route-rights.ts:37` |
| DELETE `/supplier-orders/{id}` | `guard data.delete` + автор | `src/supplier-orders-flow.ts:127-136` |
| POST `/returns` | правило + `guard return.create` | `src/returns.ts:117-122` |
| POST `/returns/{id}/{accept,supplier,close}` | правило | `src/returns-flow.ts:57`, `route-rights.ts:46` |
| DELETE `/returns/{id}` | `guard data.delete` + автор | `src/returns-flow.ts:146-155` |
| POST `/work-orders` | правило | `src/work-orders.ts:135`, `route-rights.ts:41` |
| POST `/work-orders/{id}/labor` | правило + `guard work.execute` | `src/work-orders-flow.ts:75-79` |
| POST `/work-orders/{id}/part` | правило | `src/work-orders-parts.ts:43`, `route-rights.ts:42` |
| POST `/work-orders/{id}/transition` | правило + `guard work.execute` | `src/work-orders-status.ts:38-42` |
| DELETE `/work-orders/{id}` | `guard data.delete` + автор | `src/work-orders-cancel.ts:32-41` |
| POST `/invoices` | правило | `src/invoices.ts:97`, `route-rights.ts:38` |
| POST `/invoices/{id}/transition` | правило | `src/invoices-flow.ts:36`, `route-rights.ts:39` |
| POST `/stock/moves` | правило + `guard stock.issue` + автор резерва | `src/stock.ts:105-143` |
| PATCH `/orders/{id}` | **правила нет**; только автор | `src/orders-edit.ts:45-70` |
| POST `/orders/{id}/close` | **ничего** | `src/orders-edit.ts:101` |
| POST `/orders/{id}/refuse` | **ничего** | `src/orders-refusal.ts:52` |
| DELETE `/orders/{id}` | `guard data.delete` (без проверки автора) | `src/orders-edit.ts:155-157` |
| PATCH `/fleet/{id}` | **ничего** (`fleet.edit` не используется) | `src/fleet-card.ts:92` |

### 5.2 Изменяющие маршруты (HTML/HTMX)

| Метод и путь | Проверка | Файл:строка |
|---|---|---|
| POST `/ui/lines/:id/toggle` | **ничего** | `src/lines-ui.ts:126` |
| POST `/ui/lines/unmark` | **ничего** | `src/lines-ui.ts:146` |
| POST `/ui/lines/step` | делегирует в API (наследует правило) | `src/lines-ui.ts:157-170` |
| POST `/ui/lines/transition` | делегирует в API | `src/lines-ui.ts:183-197` |
| POST `/ui/lines/job` | **ничего** | `src/lines-ui-actions.ts:30` |
| POST `/ui/lines/supply` | **ничего** | `src/lines-ui-actions.ts:70` |
| POST `/ui/lines/import` | **ничего** | `src/lines-ui-actions.ts:99` |
| POST `/ui/lines/:id/offer` | делегирует в API | `src/lines-ui-actions.ts:149-163` |
| POST `/ui/lines/zone` | **ничего** | `src/lines-ui-warehouse.ts:30` |
| POST `/ui/lines/cell` | **ничего** | `src/lines-ui-warehouse.ts:67` |
| POST `/ui/lines/paste` | `guard request.create` | `src/import-paste.ts:36-38` |
| POST `/ui/documents/:kind/:id/:to` | делегирует в API | `src/documents-ui.ts:134-146` |
| POST `/ui/invoices/transition` | **ничего** (и без `If-Match`) | `src/invoices-ui.ts:55-80` |
| POST `/ui/fleet/service` | **ничего** | `src/fleet-ui.ts:126` |
| POST `/ui/unidentified/bind` | **ничего** (делегирует в незащищённый API) | `src/unidentified-ui.ts:90` |
| POST `/ui/unidentified/auto-match` | `guard request.create` (только примерка) | `src/matching-routes.ts:107-109` |
| POST `/ui/unidentified/auto-match-apply` | `guard request.create` | `src/matching-routes.ts:148-150` |
| POST `/ui/returns/from-found` | `guard return.create` | `src/returns-find.ts:121-123` |
| POST `/ui/supply/purchase` | `guard purchase.create` | `src/purchase-ui.ts:123-125` |
| POST `/ui/jobs/:name/run` | `guard job.run` | `src/jobs-ui.ts:166-168` |
| POST `/print` | **ничего** | `src/print.ts:59` |
| POST `/__test__/seed` | **ничего**; монтируется только при `PROTO_TEST_HOOKS=1` | `src/routes.ts:97`, `src/test-hooks.ts:28` |

### 5.3 Чтение

**[ФАКТ]** Все `GET`-маршруты защищены только сессией. Права `request.view` для чтения списков
в коде **не проверяются** (комментарий-обоснование: `src/route-rights.ts:18-19`).
Исключения с отдельным правом на чтение: `GET /lines/{id}/history` и `GET /audit` — `guard audit.read`
(`src/audit-api.ts:51`, `:87`); `GET /work-orders/{id}/history` — `guard work_order.history`
(`src/work-orders-history.ts:69`); `GET /reports/*` — `guard report.cost` или `request.view`
(`src/reports.ts:91`, `:133`, `:176`); `GET /jobs` — `guard job.run` (`src/jobs-ui.ts:149`).

---

## 6. Закрытые колонки

**[ФАКТ]** Скрыты от ролей `storekeeper` и `mechanic` (`src/domain/columns.ts:24-27`):
`costPrice`, `costSum`, `cost_price`, `cost_sum`, `total`, `price` — оба написания, camelCase и
snake_case, намеренно (`:17-23`).
**[ФАКТ]** `hideColumns` **удаляет** поля, а не обнуляет (`:47-55`); `deniedColumn` запрещает
правку (`:63-66`).
**[ФАКТ]** Цена продажи не закрыта — записано как решение (`src/domain/columns.ts:29-36`,
тест `tests/unit/roles-reference.test.ts:106`).
**[ФАКТ]** Вызовы: `GET /lines` (`src/lines.ts:109`), `GET /lines/{id}` (`:139`),
выгрузка CSV (`src/lines-bulk.ts:180`), список и карточка заказа поставщику
(`src/supplier-orders.ts:63`, `:108`, `:109`), правка поля (`src/lines-fields.ts:108`),
экран строк (`src/views/lines.ts:143`).

---

## 7. Права по автору документа

**[ФАКТ]** Правило: администратор — всегда; документ без автора — любому с правом; без
пользователя в сессии — любому (демо и тесты) (`src/domain/document-rights.ts:20-39`).
**[ФАКТ]** Охваченные таблицы (`src/doc-author.ts:19-22`): `customer_order`, `supplier_order`,
`receipt`, `shipment`, `return_order`, `work_order`, `invoice`. **`line` в список не входит.**
**[ФАКТ]** Где вызывается: `DELETE /receipts/{id}`, `DELETE /shipments/{id}`,
`DELETE /supplier-orders/{id}`, `DELETE /returns/{id}`, `DELETE /work-orders/{id}`,
`PATCH /orders/{id}`, `POST /stock/moves` (проверка автора резерва — `src/stock.ts:140-143`).
**[ФАКТ]** `DELETE /orders/{id}` автор **не** проверяет (`src/orders-edit.ts:155-157` —
только `data.delete`).
**[ФАКТ] `invoice` объявлен в списке, но проверка не вызывается ни разу**: поиск
`checkDocAuthor(c, 'invoice', …)` не находит вызовов, и счёт **не записывает `author_id`** при
создании (`src/invoices.ts:128-135` перечисляет колонки без `author_id`). То есть счёт имеет
колонку автора (`db/schema/invoice.ts:39`), но она всегда пуста.
**[ФАКТ]** Проверки автора нет ни у одного **перехода** документа: проведение приёмки,
отгрузка/закрытие, подтверждение/получение/отмена заказа поставщику, переходы возврата и наряда
(кроме удаления) авторство не сверяют.

---

## 8. Интерфейс и права

**[ФАКТ]** Разделы панели перечислены в одном месте (`src/views/nav.ts:25-42`);
ограничен **один** — «Сводка», только администратору (`:29-30`). Остальные восемь открыты всем,
и это записано как открытый вопрос (`src/views/nav.ts:17-23`, `docs/access-matrix.md`).
**[ФАКТ]** Признак `data-role-only` скрывает пункт клиентским скриптом
(`src/views/nav.ts:57-63`), но серверная разметка роли не знает.
**[ФАКТ]** Тесты фиксируют текущее состояние: `tests/integration/nav-access.test.ts:45-70`
(«ОГРАНИЧЕН ОДИН»), `:78-98` («остальные восемь открыты ВСЕМ ролям»).

---

## 9. Матрица «маршрут × проверка»: итог

**[ВЫВОД]** Из **48** изменяющих маршрутов (JSON + UI):

| Состояние проверки | Кол-во | Примеры |
|---|---:|---|
| Покрыт правилом `routeRights` | 22 | `/lines/transition`, `/receipts`, `/shipments`, `/supplier-orders`, `/invoices`, `/work-orders`, `/returns`, `/imports` |
| Только `guard` в обработчике (без правила) | 8 | `DELETE /lines/{id}`, `/lines/{id}/process`, `/supply/available`, `/stock/moves`, `/ui/supply/purchase`, `/ui/jobs/{name}/run`, `auto-match*`, `from-found` |
| Только проверка автора | 1 | `PATCH /orders/{id}` |
| **Проверки нет вообще** | 17 | `/lines/bulk-field`, `/lines/{id}/restore`, `/lines/{id}/mark`, `/lines/{id}/cell`, `/lines/{id}/zone`, `/lines/{id}/unidentified`, `/lines/{id}/bind`, `/sales/jobs`, `/supply/status`, `/shipments/{id}/close`, `/orders/{id}/close`, `/orders/{id}/refuse`, `PATCH /fleet/{id}`, `/ui/lines/*` (toggle, unmark, job, supply, import, zone, cell), `/ui/invoices/transition`, `/ui/fleet/service`, `/print` |

**[ВЫВОД]** Наиболее рискованные непокрытые маршруты по последствиям:
`POST /shipments/{id}/close` (переводит строки в `closed`), `POST /orders/{id}/close`
(массово закрывает строки заказа), `POST /orders/{id}/refuse` (меняет состояние заказа),
`POST /ui/lines/job` и `POST /lines/bulk-field` (массовые изменения),
`PATCH /fleet/{id}` (пробег и состояние ТС).

---

## 10. Пробелы и риски по правам

| # | Пробел | Влияние | Ссылка |
|---|---|---|---|
| P1 | `routeRights` не покрывает ни одного `/ui/*` маршрута | HTMX-действия опираются на стража в обработчике или не проверяются вовсе | `src/route-rights.ts:24-49` |
| P2 | `POST /shipments/{id}/close` без правила и без стража | любая роль закрывает отгрузку | `route-rights.ts:33` |
| P3 | `POST /orders/{id}/close` и `/refuse` без проверки | любая роль закрывает/отменяет заказ | `src/orders-edit.ts:101`, `src/orders-refusal.ts:52` |
| P4 | `PATCH /fleet/{id}` без проверки, действие `fleet.edit` мертво | любая роль меняет пробег и состояние ТС | `src/fleet-card.ts:92`, `src/domain/access.ts:105` |
| P5 | `POST /lines/bulk-field` без проверки | любая роль массово правит комментарии/зону/склад | `src/lines-bulk.ts:93` |
| P6 | `line` не входит в список документов для проверки автора | к строкам нельзя применить БТ п. 20 | `src/doc-author.ts:19-22` |
| P7 | Закрытие колонок действует только на `costPrice/costSum` | «Итого» и цены закупки закрыты, но, например, `rrc`/`salePrice` открыты всем | `src/domain/columns.ts:24-27` |
| P8 | Роль в UI скрывается скриптом, а не сервером | пункт можно вернуть в DOM — серверный отказ всё равно сработает только там, где он есть | `src/views/nav.ts:57-63` |
| P9 | Нет прав на печать: `GET /print/*` и `POST /print` только по сессии | кладовщик/механик видят отгрузочную ведомость с ценами | `src/print.ts:49`, `src/print-repair-routes.ts:44` |
| P10 | БТ требует «согласование только Администратор», механизм отсутствует | нет ни роли-проверки, ни таблицы решений | `requirements-traceability.csv`, `BT-5.1`, `BT-6.1` |

**[НЕИЗВЕСТНО]** Фактическое поведение прав под реальными учётными записями БД не проверялось:
тесты прав не запускались, соединение с БД не открывалось. Всё выше — следствие чтения кода.
