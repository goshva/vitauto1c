# Business processes AS-IS — Vitauto prototype (`proto/`)

**Тип документа:** техническое обследование. **Дата:** 2026-11-29.
**HEAD:** `dd773a3da2d43fcc5bf4a41c43593873d37e57b6`.
**Метод:** только чтение. Подключения к БД не было, SQL не выполнялся, тесты не запускались
(кроме `bun test tests/unit` — см. `test-coverage-report.md`).
Ссылки — `путь:строка` относительно `proto/`.

**[ФАКТ] / [ВЫВОД] / [НЕИЗВЕСТНО]** — см. обозначения в `README.md`.

---

## 0. Общая картина

**[ФАКТ]** Модель описывает **12 процессов**, **131 шаг**, **36 уникальных узлов** в шагах
(`db/process-map.json`, поле `generated`: `scenarios: 12`, `nodes: 45`; пересчёт по шагам даёт 36):

| # | id | Группа | Шагов | Название |
|---|---|---|---:|---|
| 1 | `happy` | main | 17 | Основной: закупка → отгрузка |
| 2 | `stock` | main | 11 | Со склада (резерв) |
| 3 | `mixed_order` | main | 18 | Смешанный заказ (склад + закупка) |
| 4 | `delivery_split` | main | 16 | Самовывоз у внешнего поставщика клиентом |
| 5 | `virtual_buy` | purchase | 5 | Виртуальный закуп (менеджер → админ) |
| 6 | `defect` | purchase | 9 | Контроль комплектации → снова задание |
| 7 | `cancel_supplier` | purchase | 9 | Отмена заказа у поставщика |
| 8 | `return` | returns | 6 | Возврат от клиента |
| 9 | `return_mgr` | returns | 4 | Возврат поставщику (от менеджера) |
| 10 | `return_internal` | returns | 9 | Отказ клиента при получении товара |
| 11 | `car_repair_in` | mechanic | 17 | Поступление машины в ремонт |
| 12 | `repair_stock` | mechanic | 10 | Ремонт со склада (без закупки) |

**[ФАКТ]** Карта процессов — данные, а не код: `db/process-map.json`, читается
`src/domain/process-map.ts:1`; статусы в карте — 11 значений (`new, ordered, paid, in_transit,
acceptance, to_stock, reserve, assembly, ready_to_ship, shipped, return, closed` — 12 записей,
приведены по файлу).

**[ФАКТ]** Сиды: по файлу на процесс — `db/seed/processes/<id>.sql` (12 файлов), плюс
`db/seed/off-process.sql` (девять внепроцессных узлов), `db/seed/showcase.sql`,
`db/seed/sales-history.sql`, `db/seed/nodes.sql`, `db/seed/templates/refs.sql`.
Запуск — `db/seed.ts`, точка входа `bun run db:seed [<process>|--all]` (`db/seed.ts:12-15`, `:50-56`).

**[ФАКТ]** Два независимых способа движения строки: **граф переходов состояний**
(`src/domain/transition.ts:22-50`) и **шаг процесса** (`src/domain/step-move.ts:36-57`).
Панель действий показывает шаги вместо кнопок состояний, если все отмеченные строки в процессе
(`src/views/actions.ts:60-66`).

---

## 1. Поступление заявки (N1 → M1)

**Триггеры [ФАКТ]:** `POST /imports` (`src/imports.ts:36-130`) — API; `POST /ui/lines/paste`
(`src/import-paste.ts:36-107`) — вставка из буфера; `POST /ui/lines/import`
(`src/lines-ui-actions.ts:99-141`) — упрощённая форма.

| Аспект | API `/imports` | UI «вставка из буфера» |
|---|---|---|
| Право | `guard request.create` (`src/imports.ts:63`), правило `route-rights.ts:48` | то же (`src/import-paste.ts:37`), `route-rights.ts` не покрывает `/ui/*` |
| Позиции | `customerId` обязателен, проверяется (`:68-72`) | заказчик берётся как первый из справочника (`src/lines-ui-actions.ts:113-115`) |
| Заказ | `insert customer_order` с `counterparty_id`, `contract_id`, `author_id` (`:89-95`) | `insert customer_order` (`src/import-paste.ts:64-69`) — **без** `contract_id`/`author_id` |
| Строки | `insert line` c `customer_id`, `contract_id`, `order_date=current_date` (`:101-105`) | `insert line` (`src/import-paste.ts:74-83`) — **без** `customer_id`/`contract_id` |
| Факт заявки | `insert line_fact` (все 7 полей) (`:110-115`) | `insert line_fact` (`src/import-paste.ts:88-93`) |
| Отметка | `insert line_mark(marked=false)` (`:118`) | то же (`:94`) |
| Транзакция | `begin/commit` (`:76`, `:121`) | `begin/commit` (`:54`, `:97`) |

**[ВЫВОД]** Два пути заполняют разные наборы полей: заявки, заведённые вставкой из буфера,
имеют пустые `line.customer_id` и `line.contract_id`, поэтому в списке строк колонки
«Заказчик» и «Договор с заказчиком» пусты (`db/migrations/0020_loud_shotgun.sql:89`, `:91`).
Это подтверждается и отсутствием теста на эти колонки для пути вставки.

**Результат:** `customer_order.status='new'`, строки `line.status='new'`,
`line.marked=false`. **[ФАКТ]** Аудит не ведётся.

---

## 2. Сопоставление номенклатуры (M2) и опознание неопознанных (A1, K8)

**[ФАКТ]** Подсказки: `GET /lines/:id/matches` (`src/matching-routes.ts:51-74`),
`GET /lines/matches/summary` (`:77-99`), экран `GET /ui/unidentified/matches`
(`:102`, метод `.get`, хотя комментарий `:101` говорит `POST`).
Алгоритм — `src/domain/matching.ts` (нормализация, стоп-слова, полосы «подставить/выбрать/нет»),
контекст — `src/matching-lines.ts:35-40`.

**[ФАКТ]** Пакетная привязка: `POST /ui/unidentified/auto-match` — только примерка
(`src/matching-routes.ts:107-142`), `POST /ui/unidentified/auto-match-apply` — запись:
`update line set nomenclature_id=$2, version=version+1, updated_at=now() where id=$1 and
nomenclature_id is null` (`:158-162`) + аудит на каждую строку (`:165-170`).
Право — `request.create` (`:149-150`). **Транзакции нет**: каждая строка — отдельный autocommit.

**[ФАКТ]** Отправка в неопознанные: `POST /lines/{id}/unidentified`
(`src/unidentified.ts:63-116`) — `update line set zone_id=ZONE_UNIDENTIFIED, cell_id=<первая
свободная>, comment, version+1` (`:103-109`); `ZONE_UNIDENTIFIED =
99999999-9999-9999-9999-999999999904` (`:21`). **Права нет, транзакции нет, аудита нет.**

**[ФАКТ]** Опознание: `POST /lines/{id}/bind` (`src/unidentified.ts:120-193`) —
`update line set nomenclature_id=$, zone_id=coalesce($,zone_id), cell_id=coalesce($,cell_id),
version+1` (`:176-183`). Отказы: `already_identified` 409 (`:159-162`),
`bad_request` при неизвестной номенклатуре (`:149-150`).
**Права нет, транзакции нет, аудита нет.** UI-обёртка `POST /ui/unidentified/bind`
(`src/unidentified-ui.ts:90-112`) тоже без права и делегирует в API.

**[ВЫВОД]** Движения склада при опознании и отправке в неопознанные **не создаются**:
меняется только место (`zone_id`/`cell_id`), количество не пересчитывается.

---

## 3. Задание «В работе» (M4)

**[ФАКТ]** `POST /sales/jobs` (`src/operations.ts:76-165`): берёт отмеченные строки, из статусов
`JOB_FROM = ['new','in_work','ready_to_ship','reserve']` (`:24`) переводит в `ordered`
(`:105-107`), создаёт запись задания `insert into job(kind,state)` (`:141`) и закрывает её
(`:157`). Без отметок — 409 `nothing_marked` (`:135-138`).
**Автосоздание заказа поставщику удалено** — решение заказчика 14.11.2026, комментарий
`src/operations.ts:111-122`, тест `tests/integration/ft-decisions.test.ts:113-149`.

**[ФАКТ]** Дублирующий UI-путь: `POST /ui/lines/job` (`src/lines-ui-actions.ts:30-56`) —
тот же перевод в `ordered`, но **дополнительно** вставляет `supplier_order` с номером
`'ЗП-' || to_char(now())` и первым поставщиком справочника (`:47-52`).
**[ВЫВОД]** Это ровно то автосоздание, которое в API отключено: два пути расходятся, и
тест `ft-decisions` проверяет только API-путь.

**Результат:** `line.status='ordered'`, отметки сняты. **[ФАКТ]** Аудита нет ни в API, ни в UI.

---

## 4. Заказ поставщику (P1)

### 4.1 Создание

**[ФАКТ]** `POST /supplier-orders` (`src/supplier-orders.ts:115-196`):
- право `purchase.create` (`route-rights.ts:36`; roles manager|admin — `src/domain/access.ts:117`);
- отбор отмеченных строк без привязки к заказу, статусы `ORDERABLE = ['new','in_work','ordered']`
  (`:22`, `:133-141`);
- номер `ЗП-NNNN` (`:154-158`);
- `insert supplier_order (number,status,counterparty_id,customer_order_id,organization_id,receipt_date,author_id)`
  (`:160-168`) — поставщик берётся из `supplierId ?? ready[0].supplier_id`;
- на каждую строку `update line set supplier_order_id=$2, version+1` (`:174-178`) и снятие отметки;
- аудит `create` **после** commit (`:186-189`).

**[ФАКТ]** Поле `receiptDate` объявлено как «Ожидаемая дата поступления» (`:122`), но форма
закупки его не отправляет (`src/purchase-ui.ts:144-149`), а UI не показывает.

### 4.2 Подтверждение, получение, отмена

**[ФАКТ]** `POST /supplier-orders/{id}/{confirm|receive|cancel}` —
`src/supplier-orders-flow.ts:37-98`, регистрация `:101-110`:
`confirm` — только из `new`; `receive` — только из `confirmed`, статус строк `to_stock`;
`cancel` — из `new|confirmed`, статус строк `new`. Переход документа — предусловие в UPDATE
(`:75-78`), каскад статуса строк (`:80-87`).
**[ФАКТ]** Аудита нет. Данных о подтверждении строки (кто, когда, сколько) нет — см. §12.

### 4.3 Удаление

**[ФАКТ]** `DELETE /supplier-orders/{id}` (`:114-181`): право `data.delete` (`:128`),
проверка автора (`:135`), только черновик (`:146-151`), отвязка строк (`:157-161`),
мягкое удаление (`:162-165`), аудит `delete` (`:170-173`).

---

## 5. Приёмка (K1) и размещение (K2)

| Шаг | Маршрут | Право | Ключевые записи | Аудит |
|---|---|---|---|---|
| Создание | `POST /receipts` (`src/receipts.ts:118-199`) | `receipt.create` (`route-rights.ts:30`) | `insert receipt` (`:164-175`), `line.receipt_id` (`:180-183`), снятие отметок (`:184`) | ✓ `create` (`:191`) |
| Проведение | `POST /receipts/{id}/post` (`src/receipts-flow.ts:35-124`) | `receipt.create` (`route-rights.ts:31`) | `receipt.posted=true` предусловием (`:71-76`), `insert stock_move(kind='receipt')` на номенклатуру прихода (`:100-105`), `line.status='to_stock'` (`:110-114`) | ✗ |
| Отмена | `DELETE /receipts/{id}` (`:128-197`) | `data.delete` + автор | `line.receipt_id=null`, `line.status='ordered'` (`:173-177`), мягкое удаление (`:178-181`) | ✓ `delete` (`:186-189`) |
| Размещение | `POST /lines/{id}/cell` (`src/operations.ts:30-72`), `POST /ui/lines/cell` (`src/lines-ui-warehouse.ts:67-96`) | ✗ ни правила, ни стража | `line.cell_id`, `version+1` (`src/operations.ts:63-66`) | ✗ |

**[ФАКТ]** Годные статусы приёмки: `RECEIVABLE = ['ordered','in_transit','acceptance']`
(`src/receipts.ts:26`). Одна приёмка собирает отмеченные строки **любых** заказов
(`:136-143`) — ограничения по заказу нет.

**[ВЫВОД]** Проверки «принято не больше заказанного» нет: движение создаётся на `line.quantity`
(`src/receipts-flow.ts:100-105`). Место прихода — склад из шапки приёмки, ячейка и партия не
задаются (`:101-104`).

---

## 6. Резерв (M3) и дозаказ

**[ФАКТ]** Два пути:
1. `POST /lines/transition {to:'reserve'}` — ручной резерв `reserveManual`
   (`src/reserve.ts:140-172`): отказ, если нет номенклатуры или не хватает свободного остатка
   (`:145-163`); иначе `stock_move(kind='reserve')` (`:165-166`) и `line.status='reserve'` (`:167-170`).
2. `POST /supply/available` (`src/supply-available.ts:25-100`) — частичный резерв
   `reserveAvailable` (`src/reserve.ts:44-127`): резервирует доступное, остаток выносит
   **новой строкой дозаказа** со ссылкой `parent_line_id` (`:87-100`), копирует факт заявки
   (`:105-110`), создаёт отметку (`:111`), при частичном резерве уменьшает количество исходной
   строки и дописывает комментарий (`:114-119`).
   Право — `line.transition` (`route-rights.ts:28`) **и** `guard` в обработчике
   (`src/supply-available.ts:45`).

**[ФАКТ]** Снятие резерва: переход из `reserve` в любой статус, кроме `assembly`, создаёт
`stock_move(kind='unreserve')` на удержанное количество (`src/lines-transitions.ts:116-124`).
Ручное снятие через склад: `POST /stock/moves {kind:'unreserve'}` с проверкой автора резерва
(`src/stock.ts:133-143`).

**[ФАКТ]** Все записи склада идут через единственный модуль `src/stock-moves.ts:40-49`;
advisory-блокировки по номенклатуре — в сортированном порядке (`:85-90`) против deadlock.

---

## 7. Комплектация, сборка, отгрузка (M9 → K3 → M12 → K5 → M15)

**[ФАКТ]** Канбан снабжения `POST /supply/status` (`src/supply.ts:52-86`):
`ordered→paid→in_transit→acceptance→to_stock→assembly→ready_to_ship`
(`SUPPLY_RULES`, `:23-30`). Права нет; аудита нет.
Дублирующий UI-путь `POST /ui/lines/supply` (`src/lines-ui-actions.ts:70-95`) — та же таблица,
тоже без прав и аудита.

| Шаг | Маршрут | Ключевые записи | Аудит |
|---|---|---|---|
| Создание отгрузки | `POST /shipments` (`src/shipments.ts:106-191`) | `insert shipment(...,car_id,...)` (`:152-161`), `line.shipment_doc_id` (`:168-172`); годные статусы `SHIPPABLE=['ready_to_ship','paid','in_transit']` (`:104`) | ✓ `create` (`:180-183`) |
| Отгрузка | `POST /shipments/{id}/ship` (`src/shipments-flow.ts:115`) | `shipStock()`: `unreserve` при своём резерве + `expense` на количество строки (`src/doc-stock.ts:70-85`); проверка свободного остатка (`:48-68`); `line.status='shipped'` (`src/shipments-flow.ts:97-103`) | ✗ |
| Закрытие | `POST /shipments/{id}/close` (`:116`) | `line.status='closed'` | ✗ |
| Отмена | `DELETE /shipments/{id}` (`:120-187`) | строки → `ready_to_ship`, отвязка (`:162-167`), мягкое удаление | ✓ `delete` (`:176-179`) |

**[ФАКТ]** `POST /shipments/{id}/close` **не покрыт** таблицей прав: регулярное выражение
`route-rights.ts:33` совпадает только с `/ship`.

**[ВЫВОД]** Отгрузка — единственный контур, где списание строго сверяется с остатком
(`src/doc-stock.ts:48-68`) и возвращает 409 `insufficient_stock` (`src/shipments-flow.ts:93-95`).

---

## 8. Возвраты (N3, K6, M16, P3, N2a)

**[ФАКТ]** Оформление `POST /returns` (`src/returns.ts:101-198`):
право `return.create` (`route-rights.ts:45`; manager|storekeeper|admin);
отбор отмеченных строк под `for update` (`:136-144`);
валидация `src/return-validate.ts` — коды `nothing_marked`, `not_shipped`,
`multiple_shipments`, `shipment_gone`, `already_in_return` (`:24-75`);
номер `ВЗ-NNNN` (`:154-158`); `insert return_order` (`:160-166`);
`line.return_id` и `line.status='return'` (`:170-173`); привязка к единственной исходной
отгрузке (`:180-183`); аудит `create` (`:187-190`).

**[ФАКТ]** Движение возврата `src/returns-flow.ts:43-122`, регистрация трёх маршрутов `:124-129`:
`accept → accepted`, `supplier → to_supplier`, `close → closed`. Право — только `route-rights.ts:46`.
При `accepted` вызывается `returnStock()` (`src/doc-stock.ts:91-145`): сверка с фактически
отгруженным и ранее возвращённым (`:122-135`), `stock_move(kind='return')` на склад строки
(`:139-141`). Отказы: `not_shipped`, `missing_nomenclature`, `return_exceeds_shipped`
(`src/returns-flow.ts:94-106`). **Аудита нет.**
**[ФАКТ]** Отмена `DELETE /returns/{id}` (`:133-198`): право `data.delete` + автор,
строки → `shipped` (`:175-179`), аудит `delete` (`:188-191`).

**[ФАКТ]** Подбор проданного для возврата — `src/returns-find.ts`: `/returns/find` (`:104`),
`/ui/returns/find` (`:111`), `POST /ui/returns/from-found` (`:121-177`, право `return.create`).
Перед делегированием в API он **сбрасывает все отметки** и ставит отметки только на выбранные
(`:141-147`).

**[ФАКТ]** Отказ клиента — состояние **заказа**: `POST /orders/{id}/refuse`
(`src/orders-refusal.ts:30-92`) ставит `customer_order.status` в `cancelled`/`refused`,
`refused_at`, `refusal_reason` (`:78-84`); статусы строк **не меняются** по замыслу (`:24-26`).
**Права нет, аудита нет, транзакции нет.**

---

## 9. Ремонт (заказ-наряд G1–G9)

| Шаг | Маршрут | Право | Записи | Аудит |
|---|---|---|---|---|
| Открытие | `POST /work-orders` (`src/work-orders.ts:118-163`) | `work.execute` (`route-rights.ts:41`) | `insert work_order(...,car_id,...)` (`:150-156`); проверка авто (`:138-142`) | ✓ `create` (`:158-161`) |
| Работа | `POST /work-orders/{id}/labor` (`src/work-orders-flow.ts:50-170`) | `work.execute` + `guard` (`:78`) | `insert line(...,norm_hours,sale_price,executor_id,process_id='car_repair_in',process_step=1)` (`:115-124`), `insert line_fact` (`:129-132`), пересчёт `work_order.total` (`:140-149`) | ✓ `update/labor` (`:155-162`) |
| Запчасть | `POST /work-orders/{id}/part` (`src/work-orders-parts.ts:20-110`) | `work.execute` (`route-rights.ts:42`) | `insert line(...)` **без** `norm_hours` (`:73-82`), `insert line_fact` (`:85-88`), пересчёт итога (`:119-134`) | ✓ `update/part` (`:95-102`) |
| Переход | `POST /work-orders/{id}/transition` (`src/work-orders-status.ts:20-105`) | `work.execute` + `guard` (`:41`) | `work_order.status`, `closed_at` (`:60-67`); каскад строк (`:77-81`); при закрытии `writeOffParts()` → `stock_move(kind='write_off')` (`:87`, `:122-162`) | ✓ `transition` (`:93-97`) |
| Отмена | `DELETE /work-orders/{id}` (`src/work-orders-cancel.ts:19-80`) | `data.delete` + автор | мягкое удаление строк и наряда (`:56-64`); **движения не разворачиваются** | ✓ `delete` (`:69-72`) |
| История | `GET /work-orders/{id}/history` (`src/work-orders-history.ts:49-110`) | `work_order.history` (`:69`) | чтение `audit_log` без себестоимости (`:39-47`, `:87-92`) | — |

**[ФАКТ]** Разделение «работа/запчасть» — по признаку `norm_hours IS NULL`
(`src/work-orders-status.ts:131`, `src/work-orders.ts:98`).
Итог наряда — `case when norm_hours is not null then norm_hours*price else quantity*price end`
(`src/work-orders-flow.ts:141-145`, `src/work-orders-parts.ts:125-126`).

**[ВЫВОД]** Ремонт — самый «аудируемый» контур: все шесть операций пишут журнал.

---

## 10. Заказы покупателя и их закрытие

| Операция | Маршрут | Право | Записи | Аудит |
|---|---|---|---|---|
| Правка шапки | `PATCH /orders/{id}` (`src/orders-edit.ts:24-84`) | только автор (`:69`), роли не проверяются | `update customer_order` (`:78-82`), `If-Match` (`:73-76`) | ✗ |
| Закрытие | `POST /orders/{id}/close` (`src/orders-edit.ts:88-134`) | **нет** | `line.status='closed'` для `closable=['shipped','ready_to_ship','return','assembly']` (`:119`, `:126-130`) | ✗ |
| Удаление | `DELETE /orders/{id}` (`src/orders-edit.ts:142-198`) | `data.delete` (`:156`) | мягкое удаление строк и заказа (`:182-189`); запрет при наличии `shipped/closed` строк (`:168-177`) | ✗ |
| Отказ | `POST /orders/{id}/refuse` (`src/orders-refusal.ts:30-92`) | **нет** | `customer_order.status` (`:78-84`) | ✗ |

**[ВЫВОД]** Закрытие заказа — ручная операция по кнопке, без проверки обязательств и без
автоматики по состояниям строк. Требование БТ §4.1 («заказ закрывается автоматически, ручное
закрытие запрещено») текущему поведению **противоречит**.

---

## 11. Склад, счета, автопарк, планировщик

### 11.1 Склад

**[ФАКТ]** Остаток не хранится в строке: `stock_balance` считает его из движений
(`db/migrations/0015_sharp_rocket_raccoon.sql:6-21`).
Ручные операции: `POST /stock/moves` (`src/stock.ts:85-177`), право `stock.issue` (`:107`),
проверка автора при снятии резерва (`:133-143`).
Экран `GET /stock` (`src/stock-ui.ts:37-50`) — чтение `stock_balance`.

**[ФАКТ — дефект] ** Тело запроса допускает виды `shipment` и `transfer`
(`src/stock.ts:18`, `src/stock-moves.ts:24`), но `stock_balance` их **не учитывает**:
`shipment`/`transfer` не меняют ни `on_hand`, ни `reserved`. Движение создаётся, остаток — нет.

### 11.2 Счета

**[ФАКТ]** `POST /invoices` (`src/invoices.ts:78-137`, право `invoice.manage`),
`POST /invoices/{id}/transition` (`src/invoices-flow.ts:18-79`, право `invoice.manage`),
экран `POST /ui/invoices/transition` (`src/invoices-ui.ts:55-80` — **без права и без версии**).
**[ФАКТ]** Аудита нет ни в одном из трёх путей. Уникальности «один счёт на заказ» нет.

### 11.3 Автопарк

**[ФАКТ]** `GET /fleet`, `GET /maintenance`, `GET /fleet/{id}` — чтение;
`PATCH /fleet/{id}` (`src/fleet-card.ts:71-151`) — пробег/состояние/подразделение,
правило «пробег не уменьшается» (`:110-120`); `POST /ui/fleet/service`
(`src/fleet-ui.ts:126-144`) — отметка ТО. **Ни один путь не покрыт правами и аудитом**;
действие `fleet.edit` объявлено, но не используется (`src/domain/access.ts:105`).

### 11.4 Планировщик и копии

**[ФАКТ]** Три задания (`src/jobs.ts:94-119`), расписание — текстом в коде, не cron:

| Задание | Расписание | Что делает | Пишет |
|---|---|---|---|
| `backup` | «каждый день, вечером», 24 ч | внешний `scripts/backup.ts` + проверка копии | файлы `backups/*`, историю пусков |
| `stock-check` | «каждый день, утром», 24 ч | сверка `stock_balance` с суммой движений по строке (`src/jobs.ts:47-55`) | только историю пусков |
| `notices-daily` | «каждый рабочий день, утром», 24 ч | счёт зависших строк (`src/jobs.ts:69-73`) | только историю пусков |

**[ФАКТ]** Тик — раз в 60 с (`src/scheduler.ts:15`, `:40`), старт с приложением (`src/server.ts:104`).
История — `scheduled_job_run`, состояние — `scheduled_job` (`src/jobs-run.ts:53-105`).
Просрочка задания — `hoursSince >= everyHours * 1.5` (`src/jobs-run.ts:155`).
Экран `GET /jobs` и ручной пуск — право `job.run`, только администратор (`src/jobs-ui.ts:149`, `:167`).

### 11.5 Печатные формы

**[ФАКТ]** Пять форм: три построчных (`assembly_sheet`, `shipment_sheet`,
`shipment_correction` — `src/views/print.ts:35-48`) и две ремонтные (`/print/work_order`,
`/print/work_act` — `src/print-repair-routes.ts:44`, `:52`).
**[ФАКТ]** Ни один печатный маршрут не проверяет права — только сессия.

---

## 12. Чего в процессах НЕТ (сводно, для трассировки БТ)

| Требование БТ | Раздел | Фактическое состояние |
|---|---|---|
| Построчное подтверждение поставщика | 1.1 | нет: подтверждение документное (`src/supplier-orders-flow.ts:101-102`) |
| Неизменяемые события: подтверждение, частичный отказ, повторное подтверждение | 1.2 | нет сущности событий |
| Итоговое обязательство по последовательности событий | 1.2 | понятия обязательства нет |
| Подтверждение ≠ поставка | 1.3 | нет величин «подтверждено» и «поставлено» |
| Запрет приёмки сверх заказанного | 1.3, 5.1 | проверки нет (`src/receipts-flow.ts:100-105`) |
| Дата допоставки обязательна при частичной поставке | 2.1 | поля нет |
| Перенос срока отдельным событием | 2.2 | нет |
| Просрочка с индикатором в колонке «Срок допоставки» | 2.3 | колонки и расчёта нет |
| История событий строки заказа | 3.1–3.3 | есть журнал правок (`src/audit-api.ts:38-55`), бизнес-событий нет |
| Автозакрытие заказа, запрет ручного закрытия | 4.1 | наоборот: ручное закрытие работает (`src/orders-edit.ts:88-134`) |
| Копирование закрытого заказа | 4.3 | нет |
| Блокировка состава после отправки поставщику | 4.4 | отправка не блокирует правку строк |
| Излишек отдельным документом + согласование Администратором | 5.1–5.4 | нет |
| Вкладка «На согласование» | 6.1–6.2 | нет: разделов «Поступления» в панели нет (`src/views/nav.ts:25-42`) |
| Техническая блокировка документа | 7.1–7.5 | нет |
| Обработка ошибок завершения сеанса | 8 | нет |
| «Уведомления отсутствуют» | 2.3.7, 6.1.4, 10.9 | **противоречит**: уведомления создаются (`src/notices.ts:68-71`, вызовы `src/lines-transitions.ts:109`, `:138`, `src/lines-steps.ts:126`) |

**[ФАКТ]** Единственные контуры с полным аудитом: линии заказов (переходы, шаги, массовая
правка, правка полей, сопоставление, назначение процесса) и заказ-наряды. Все документные
переходы (приёмка, отгрузка, возврат, заказ поставщику, счёт) журнал **не ведут**.

---

## 13. Не установлено

**[НЕИЗВЕСТНО]**
1. Фактическое распределение строк по процессам и статусам в живой БД — нужен доступ к БД
   (косвенная оценка: отчёты `reports/pre-demo-final/04-demo-data.md`).
2. Реальное поведение под конкурентной нагрузкой за пределами тестов
   `tests/integration/stock-contour.test.ts` и `tests/integration/posting.test.ts`.
3. Внешние системы: 1С выведена из контура, интеграций нет — подтверждается комментариями
   `src/operations.ts:111-122` и тестом `tests/integration/refusal-order.test.ts:215-222`.
