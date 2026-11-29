# State machine report — Vitauto prototype (`proto/`)

**Тип документа:** техническое обследование (AS-IS). **Дата:** 2026-11-29.
**HEAD:** `dd773a3da2d43fcc5bf4a41c43593873d37e57b6`.
**Метод:** только чтение (`read`/`grep`). Подключения к БД не было, SQL не выполнялся.
Ссылки — `путь:строка` относительно `proto/`.

**[ФАКТ]** / **[ВЫВОД]** / **[НЕИЗВЕСТНО]** — см. обозначения в `README.md`.

---

## 1. Два независимых уровня состояний

**[ФАКТ]** В системе сосуществуют два разных понятия, и их смешение запрещено кодом:

1. **Статус СТРОКИ** (`line.status`) — «где товар». 16 значений (`src/domain/status.ts:8-15`).
2. **Состояние ДОКУМЕНТА** — «где документ». Своя таблица состояний у каждого вида:
   `supplier_order` (`src/domain/supplier-order-state.ts:11`), `shipment`
   (`src/domain/shipment-state.ts:10`), `return_order` (`src/domain/return-state.ts:19`),
   `work_order` (`src/domain/work-order-state.ts:11`), `invoice` (`src/domain/invoice-state.ts:7`),
   `car` (`src/domain/fleet-state.ts:8-14`).
   Приёмка (`receipt`) **не имеет таблицы состояний**: только флаг `posted`
   (`db/schema/doc.ts:114`).

**[ФАКТ]** Обоснование разделения зафиксировано в комментариях:
`src/domain/shipment-state.ts:1-4`, `src/domain/return-state.ts:10-12`.

---

## 2. Статусы строки

**[ФАКТ]** `STATUSES` — 16 значений (`src/domain/status.ts:8-15`) с русскими названиями
(`src/domain/status.ts:20-37`):

| Код | Название оператору | Источник названия |
|---|---|---|
| `new` | Новый | `status.ts:21` |
| `in_work` | В работе | `:22` |
| `partially_ordered` | Частично заказан | `:23` |
| `ordered` | Заказан | `:24` |
| `paid` | Оплачен | `:25` |
| `in_transit` | В пути | `:26` |
| `acceptance` | Приёмка | `:27` |
| `to_stock` | На склад | `:28` |
| `reserve` | Резерв | `:29` |
| `assembly` | Комплектация | `:30` |
| `ready_to_ship` | Собрано | `:31` |
| `shipped` | Отгружен | `:32` |
| `return` | Возврат | `:33` |
| `closed` | Закрыт | `:34` |
| `cancelled` | Отменён | `:35` |
| `refused` | Отказался | `:36` |

**[ВЫВОД] Расхождение трёх источников:**
- код: **16** статусов (`src/domain/status.ts:8-15`);
- legacy-контракт колонок: **15** статусов, среди них `awaiting_receipt` (`../pwa/src/odata/matrix.json`,
  блок `statuses`), которого **в коде нет**; при этом `cancelled`/`refused` в контракте отсутствуют;
- карта процессов: **11** статусов (`db/process-map.json`, поле `statuses`:
  `acceptance, assembly, closed, in_transit, new, ordered, paid, ready_to_ship, reserve, return, shipped`).

**[ФАКТ]** Статус `partially_ordered` объявлен в `STATUSES`, но **не участвует ни в одном переходе**
(`src/domain/transition.ts:22-50`) и не встречается в карте процессов. Комментарий
`src/domain/transition.ts:9` объясняет это сознательным исключением (закрытие дефекта C21).

---

## 3. Граф переходов статуса строки

**[ФАКТ]** Единственный источник — `TRANSITIONS` (`src/domain/transition.ts:22-50`);
кнопки UI строятся из него же (`src/views/actions.ts:32-73`).

| # | Целевой статус | Название кнопки | Узел | Из каких статусов | Особое условие |
|---|---|---|---|---|---|
| 1 | `reserve` | Зарезервировать | M3 | `new`, `in_work` | требует номенклатуру, количество > 0 и свободный остаток (`src/reserve.ts:145-163`) |
| 2 | `assembly` | На комплектацию | M9 · G3 | `reserve`, `to_stock`, `acceptance`, `ready_to_ship`, `return` | — |
| 3 | `ready_to_ship` | Собрано | K3 | `assembly` | — |
| 4 | `shipped` | Самовывоз | N4 | `paid`, `in_transit` | — |
| 5 | `acceptance` | Принять по УПД | K1 | `shipped` | — |
| 6 | `return` | Возврат | N3 · M16 · K6 | `shipped`, `ordered`, `paid`, `in_transit`, `to_stock`, `closed` | — |
| 7 | `closed` | Закрыть | M15 · K7 · G9 | `shipped`, `ready_to_ship`, `return`, `assembly` | если из `shipped` — обязателен `signed_original` (`src/domain/transition.ts:79-80`) |
| 8 | `cancelled` | Отменить | N2a · M15 | `new`, `in_work`, `ordered`, `paid`, `in_transit`, `acceptance`, `to_stock`, `reserve`, `assembly` | — |
| 9 | `refused` | Клиент отказался | N2b | `ready_to_ship`, `shipped` | — |

**[ФАКТ]** Проверка перехода возвращает **конкретную причину** (`src/domain/transition.ts:62-76`),
а не булево значение; при нулевом результате обработчик отдаёт **409**, а не «успех»
(`src/lines-transitions.ts:148-152`).

### 3.1. Обработчик перехода и его побочные эффекты

**[ФАКТ]** Единственный обработчик группового перехода — `POST /lines/transition`
(`src/lines-transitions.ts:27-162`):

| Шаг | Что делает | Ссылка |
|---|---|---|
| 1 | проверка известности статуса → 400 | `:45-48` |
| 2 | `begin`, выбор отмеченных строк `for update of l` | `:57`, `:59-72` |
| 3 | нет отметок → 409 `nothing_marked` (rollback) | `:74-78` |
| 4 | на каждую строку: проверка перехода → `skipped` с причиной | `:86-92` |
| 5 | требование `signed_original` при `shipped → closed` | `:93-96` |
| 6 | при `to = reserve`: ручной резерв (см. ниже) | `:100-112` |
| 7 | при выходе из `reserve` (кроме `assembly`): движение `unreserve` | `:116-124` |
| 8 | `update line set status`, `version+1` | `:126-129` |
| 9 | запись в журнал `action='transition'`, `field='status'` | `:132-135` |
| 10 | снятие отметки `line_mark.marked=false` | `:136` |
| 11 | уведомление АРМ `notifyStatus` | `:138` |
| 12 | ноль обработанных → **rollback** и 409 `nothing_transitioned` | `:148-152` |
| 13 | `commit` | `:154` |

**[ФАКТ] Побочные эффекты, специфичные для перехода:**

- **`reserve`** — `reserveManual()` (`src/reserve.ts:140-172`): advisory-lock по номенклатуре
  (`:157`), расчёт свободного остатка (`:158`), отказ при нехватке (`:159-163`), вставка
  `stock_move(kind='reserve')` (`:165-166`), `line.status='reserve'` (`:167-170`).
  При отказе строка попадает в `skipped`, статус **не** меняется (`src/lines-transitions.ts:104-105`).
- **Выход из `reserve`** — движение `stock_move(kind='unreserve')` на удержанное количество
  (`src/lines-transitions.ts:119-122`).
- **Уведомления** — `notifyStatus()` (`src/notices.ts:45-80`) вставляет строки в `notice` по ролям
  шага процесса; сбой уведомления не откатывает переход (`src/notices.ts:77-79`).

**[ФАКТ] Чего переход НЕ делает:** не пишет `line_mark.marked_by_id` (всегда `null`),
не проверяет права (правило `line.transition` покрывает маршрут, но не роль владельца строки),
не проверяет `signed_original` ни для чего, кроме `closed`.

---

## 4. Второй механизм изменения статуса: движение по шагам процесса

**[ФАКТ]** `POST /lines/step` (`src/lines-steps.ts:38-142`) двигает строку **строго на соседний шаг
её процесса**; целевой статус берётся из карты процессов (`src/domain/step-move.ts:36-57`).

| Правило | Где |
|---|---|
| Строка вне процесса (нет `process_id`/`process_step`) → 409 `outside_process` | `src/lines-steps.ts:82-88` |
| Все отмеченные должны стоять на одном шаге и в одном процессе → иначе 409 `different_steps` | `:92-100` |
| Границы процесса: первый шаг — назад нельзя, последний — вперёд нельзя → 409 `at_boundary` | `:102-110` |
| Запись: `status`, `process_step`, `version+1`, журнал `action='step'`, снятие отметки, уведомление | `:113-127` |

**[ВЫВОД]** Статус строки может быть изменён **двумя разными механизмами** (граф переходов и шаг
процесса), причём их множества состояний не совпадают: карта процессов знает 11 статусов,
граф переходов — 14 (кроме `partially_ordered` и `acceptance`… см. таблицу §2).

---

## 5. Прочие пути изменения статуса строки (вне обоих механизмов)

**[ФАКТ]** Статус меняют также (перечень подтверждён чтением обработчиков и `grep`):

| Обработчик | Что ставит | Ссылка | Аудит |
|---|---|---|---|
| `POST /supply/status` | `paid`, `in_transit`, `acceptance`, `to_stock`, `assembly`, `ready_to_ship` по правилам `SUPPLY_RULES` | `src/supply.ts:23-30`, `:77-80` | **нет** |
| `POST /supply/available` | `reserve` (через `reserveAvailable`) + создание строк дозаказа | `src/supply-available.ts:44-95`, `src/reserve.ts:44-127` | **нет** |
| `POST /sales/jobs` | `ordered` | `src/operations.ts:105-107` | **нет** |
| `POST /ui/lines/job` | `ordered` (+ вставка `supplier_order`) | `src/lines-ui-actions.ts:39-52` | **нет** |
| `POST /ui/lines/supply` | те же 6 статусов канбана | `src/lines-ui-actions.ts:61-92` | **нет** |
| `POST /receipts/{id}/post` | `to_stock` | `src/receipts-flow.ts:110-114` | **нет** |
| `DELETE /receipts/{id}` | `ordered` | `src/receipts-flow.ts:173-177` | **нет** |
| `POST /shipments/{id}/ship` | `shipped` | `src/shipments-flow.ts:98-103` | **нет** |
| `POST /shipments/{id}/close` | `closed` | `src/shipments-flow.ts:98-103` | **нет** |
| `DELETE /shipments/{id}` | `ready_to_ship` | `src/shipments-flow.ts:162-167` | **нет** |
| `POST /supplier-orders/{id}/receive` | `to_stock` | `src/supplier-orders-flow.ts:80-87` | **нет** |
| `POST /supplier-orders/{id}/cancel` | `new` | там же | **нет** |
| `POST /returns` | `return` | `src/returns.ts:171-173` | **нет** |
| `POST /returns/{id}/{accept,supplier,close}` | по `RETURN_STATES` | `src/returns-flow.ts:109-111` | **нет** |
| `DELETE /returns/{id}` | `shipped` | `src/returns-flow.ts:176-177` | **нет** |
| `POST /orders/{id}/close` | `closed` всем строкам заказа | `src/orders-edit.ts:127-129` | **нет** |
| `POST /work-orders/{id}/transition` | `closed` (запчасти наряда) + `stock_move(write_off)` | `src/work-orders-status.ts:78-80`, `:154-156` | ✓ `:93` |
| `POST /lines/{id}/process` | процесс и шаг (`status` не меняется) | `src/lines-process.ts:88-90` | ✓ `:95` |

**[ВЫВОД — ключевой]** Из **19** путей изменения статуса строки журнал ведут только два
(`/lines/transition`, `/lines/step`) плюс `/work-orders/{id}/transition`. Остальные 16 меняют
состояние **без следа** в `audit_log`. Это прямо противоречит требованию БТ §10 п.2
(«текущее состояние рассчитывается по событиям»).

---

## 6. Состояния документов

### 6.1. Заказ поставщику (`src/domain/supplier-order-state.ts:28-33`)

| Состояние | Название | Статус строк (`lineStatus`) | Далее |
|---|---|---|---|
| `new` | Черновик | `null` (не менять) | `confirmed`, `cancelled` |
| `confirmed` | Подтверждён | `null` (не менять) | `received`, `cancelled` |
| `received` | Получен | `to_stock` | — |
| `cancelled` | Отменён | `new` | — |

**[ФАКТ] Обработчик** `POST /supplier-orders/{id}/{confirm|receive|cancel}`
(`src/supplier-orders-flow.ts:37-98`): проверка допустимости (`:67-70`), `update supplier_order`
(`:75-78`), каскад статуса строк (`:80-87`), `commit`. Журнал **не ведётся**.
Разрешение на переход задаётся параметром `allowedFrom` при регистрации
(`:101-110`): `confirm` — только из `new`, `receive` — только из `confirmed`, `cancel` — из `new|confirmed`.

**[ФАКТ] Удаление** — только черновик (`:146-151`), с проверкой автора (`:135`) и записью в журнал
(`:170-173`).

**[ВЫВОД]** Подтверждение **документное**, а не построчное; частичные подтверждения, отказы,
повторные подтверждения и даты допоставки отсутствуют. Требования БТ §1 не реализованы.

### 6.2. Приёмка (`receipt`) — не автомат, а флаг

| Действие | Проверка | Побочные эффекты | Ссылка |
|---|---|---|---|
| `POST /receipts` (создание) | строки в статусах `ordered|in_transit|acceptance`, ещё не привязанные к приёмке | `insert receipt`, `line.receipt_id`, снятие отметок, журнал `create` | `src/receipts.ts:134-192` |
| `POST /receipts/{id}/post` | `not posted`, есть строки; захват одним `UPDATE ... where not posted` | `stock_move(kind='receipt')` на каждую строку с номенклатурой, `line.status='to_stock'`; **журнала нет** | `src/receipts-flow.ts:48-117` |
| `DELETE /receipts/{id}` | не проведена; автор документа | `line.receipt_id=null`, `line.status='ordered'`, мягкое удаление; журнал `delete` | `src/receipts-flow.ts:141-190` |

**[ФАКТ]** Полей статуса согласования, причины отказа и признака «излишек» в `receipt` нет
(`db/schema/doc.ts:94-119`). Проверки «количество не больше заказанного» **нет**:
`receipts-flow.ts:100-105` вставляет движение на `line.quantity` без сверки с заказом.

### 6.3. Отгрузка (`src/domain/shipment-state.ts:26-30`)

| Состояние | Название | Статус строк | Далее |
|---|---|---|---|
| `new` | Создана | `null` | `shipped` |
| `shipped` | Отгружена | `shipped` | `closed` |
| `closed` | Закрыта | `closed` | — |

**[ФАКТ]** `addTransition()` (`src/shipments-flow.ts:37-113`): проверка перехода (`:62-63`),
захват предусловием `where id=$1 and status=$3` (`:73-84`), при `shipped` — списание товара
`shipStock()` (`:90-96`), каскад статуса строк (`:97-103`), `commit`. Журнала нет.
**[ФАКТ]** `POST /shipments/{id}/close` **не покрыт** таблицей прав: регулярное выражение
`route-rights.ts:33` совпадает только с `/ship` (`src/route-rights.ts:32-33`).

### 6.4. Возврат (`src/domain/return-state.ts:33-38`)

| Состояние | Название | Статус строк | Далее |
|---|---|---|---|
| `new` | Оформлен | `return` | `accepted` |
| `accepted` | Принят на склад | `to_stock` | `to_supplier`, `closed` |
| `to_supplier` | Передан поставщику | `return` | `closed` |
| `closed` | Закрыт | `closed` | — |

Виды возврата — `client | supplier | internal` (`src/domain/return-state.ts:18`).
**[ФАКТ]** Переходы — `src/returns-flow.ts:44-128`; журнала нет. Удаление — с проверкой автора
(`:154`) и записью `delete` (`:188`).

### 6.5. Заказ-наряд (`src/domain/work-order-state.ts:23-28`)

| Состояние | Название | Статус строк | Далее |
|---|---|---|---|
| `new` | Открыт | `null` | `in_work`, `closed` |
| `in_work` | В работе | `null` | `closed` |
| `closed` | Закрыт | `closed` | — |

**[ФАКТ]** `POST /work-orders/{id}/transition` (`src/work-orders-status.ts:20-160`):
`update work_order set status, closed_at` (`:61-65`), каскад (`:78-80`),
при закрытии — списание запчастей `stock_move(kind='write_off')` (`:154-156`),
журнал `transition` (`:93`). Закрытие устанавливает `closed_at` — дату признания выручки
(`db/schema/work.ts:41-49`).

### 6.6. Счёт (`src/domain/invoice-state.ts:9-13`)

`draft` → `sent` → `paid`. Переход — `POST /invoices/{id}/transition`
(`src/invoices-flow.ts:36-79`): проверка (`:50-56`), `update invoice set status, paid_at=case when
'paid' then now()`, захват предусловием (`:63-75`). **[ФАКТ] Журнала нет.** Альтернативный путь
без проверки версии — `POST /ui/invoices/transition` (`src/invoices-ui.ts:74-80`), тоже без журнала
и без проверки прав.

### 6.7. Состояние ТС (`src/domain/fleet-state.ts:10-14`)

`on_line` | `in_repair` | `written_off`; меняется через `PATCH /fleet/{id}`
(`src/fleet-card.ts:122-129`) и `POST /ui/fleet/service` (`src/fleet-ui.ts:126-144`).
**[ФАКТ]** Ни один из этих маршрутов не покрыт таблицей прав; действие `fleet.edit`
объявлено (`src/domain/access.ts:21`, `:105`), но **не используется нигде**.
Правило `mileage` не уменьшается (`src/fleet-card.ts:110-120`).

### 6.8. Состояние задания планировщика

`scheduled_job.last_status`, `scheduled_job_run.status` (`ok|failed|running`),
признак просрочки считается как `hoursSince >= everyHours * 1.5`
(`src/jobs-run.ts:153-155`) — это **единственная реализованная логика просрочки** в системе.

---

## 7. Неизменяемость и история

| Механизм | Что защищает | Источник | Проверяется тестом |
|---|---|---|---|
| Триггер `audit_log_no_change` | UPDATE/DELETE записей журнала | `db/migrations/0033_audit_immutable.sql:11-19` | `tests/integration/ft-decisions.test.ts:166-171` |
| Триггер `audit_log_no_truncate` | TRUNCATE журнала | `db/migrations/0034_audit_no_truncate.sql:16-27` | там же |
| Проведение приёмки | повторное проведение → 409 | `src/receipts-flow.ts:59-62`, `:77-81` | `tests/integration/posting.test.ts` |
| Закрытая отгрузка | отмена закрытой → 409 | `src/shipments-flow.ts:152-155` | `tests/integration/shipments.test.ts` |
| Не-черновик заказа поставщику | удаление → 409 | `src/supplier-orders-flow.ts:146-151` | `tests/integration/purchase.test.ts` |
| Версия строки | устаревший `If-Match` → 409 | `src/lines-fields.ts:115-124` | `tests/integration/api-lines.test.ts:89-100` |
| Версия заказа покупателя | устаревший `If-Match` → 409 | `src/orders-edit.ts:31-48` | `tests/integration/orders.test.ts` |
| Идемпотентность | повтор с ключом → тот же ответ | `src/idempotency.ts:32-120` | `tests/integration/idempotency.test.ts` |

**[ВЫВОД]** Неизменяемость **бизнес-событий строки заказа** (подтверждения, отказы, поставки,
переносы сроков — БТ §1.2, §3.3) в системе не реализована: таких событий нет вовсе.

---

## 8. Сводка пробелов по состояниям и переходам

| Требование БТ | Фактическое состояние | Статус |
|---|---|---|
| Подтверждение по каждой строке заказа поставщику | нет: подтверждение только документное | ОТСУТСТВУЕТ |
| Отдельные статусы строк заказа поставщику | строки — `line`, состояния заказа не влияют на подтверждение | ОТСУТСТВУЕТ |
| Частичный отказ с количеством и причиной | нет | ОТСУТСТВУЕТ |
| Повторное подтверждение отдельным событием | нет | ОТСУТСТВУЕТ |
| Дата допоставки и перенос срока | нет | ОТСУТСТВУЕТ |
| Просрочка по дате допоставки с индикатором | нет (есть только просрочка заданий планировщика) | ОТСУТСТВУЕТ |
| Автоматическое закрытие заказа по состояниям строк | нет: статус меняется вручную | ОТСУТСТВУЕТ |
| Запрет ручного закрытия заказа | нет: `POST /orders/{id}/close` закрывает по кнопке | ПРОТИВОРЕЧИТ |
| Излишек отдельным документом | нет; связь `line.receipt_id` обязательна по смыслу | ОТСУТСТВУЕТ |
| Согласование излишка Администратором | нет | ОТСУТСТВУЕТ |
| Техническая блокировка документа | нет | ОТСУТСТВУЕТ |
| Согласованное поступление неизменяемо | есть только `receipt.posted` | ЧАСТИЧНО |
| Копирование закрытого заказа | нет | ОТСУТСТВУЕТ |
| История событий строки | есть `audit_log` + `GET /lines/{id}/history` (`src/audit-api.ts:38-55`), но это журнал правок, а не бизнес-события | ЧАСТИЧНО |

**[НЕИЗВЕСТНО]** Фактические значения `status` в живой БД (распределение строк) — требуется
доступ к БД.
