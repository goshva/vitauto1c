# Database dictionary — Vitauto prototype (`proto/`)

**Тип документа:** техническое обследование (AS-IS), каталог БД.
**Дата:** 2026-11-29. **HEAD:** `dd773a3da2d43fcc5bf4a41c43593873d37e57b6`.
**Источники:** `db/schema/*.ts` (16 файлов) — объявление таблиц; `db/migrations/*.sql` (36 файлов) —
фактический DDL; `db/margins/meta/*.json` — снимки Drizzle (не читались как основной источник).
**Метод:** только чтение файлов. Подключения к БД не было, SQL не выполнялся, схема не менялась.

**Достоверность обозначений:**
**[ФАКТ]** — прочитано в файле, приведена ссылка.
**[НЕИЗВЕСТНО]** — достоверно установить нельзя (например, фактическое число строк: для этого нужен доступ к БД).
Формат ссылок — `путь:строка` относительно `proto/`.

---

## 0. Сводка

**[ФАКТ]** В БД 36 таблиц (`CREATE TABLE` в `db/migrations/*.sql`), 3 представления
(`stock_balance`, `line_totals`, `line_view`), 2 триггера (оба — защита журнала), 10 внешних ключей,
3 CHECK-ограничения, 1 UNIQUE-индекс.

| # | Таблица | Модуль схемы | Колонок | Назначение |
|---|---|---|---:|---|
| 1 | `line` | `db/schema/line.ts:24` | 45 | строка заказа: товар/работа, цены, статус, ссылки на документы |
| 2 | `line_fact` | `db/schema/line.ts:143` | 7 | данные заявки «как написал клиент» (1:1) |
| 3 | `line_mark` | `db/schema/line.ts:157` | 3 | отметка строки (состояние сессии, 1:1) |
| 4 | `customer_order` | `db/schema/doc.ts:21` | 18 | заказ покупателя |
| 5 | `supplier_order` | `db/schema/doc.ts:68` | 16 | заказ поставщику |
| 6 | `receipt` | `db/schema/doc.ts:94` | 16 | приёмка |
| 7 | `shipment` | `db/schema/doc.ts:126` | 18 | отгрузка |
| 8 | `return_order` | `db/schema/doc.ts:161` | 17 | возврат (3 вида) |
| 9 | `invoice` | `db/schema/invoice.ts:18` | 17 | счёт и статус оплаты |
| 10 | `work_order` | `db/schema/work.ts:18` | 16 | заказ-наряд (ремонт) |
| 11 | `notice` | `db/schema/work.ts:65` | 8 | уведомление АРМ |
| 12 | `job` | `db/schema/work.ts:84` | 7 | задание (фоновая обработка) |
| 13 | `nomenclature` | `db/schema/ref.ts:21` | 17 | номенклатура |
| 14 | `unit` | `db/schema/ref.ts:88` | 9 | единицы измерения |
| 15 | `counterparty` | `db/schema/ref.ts:97` | 15 | контрагенты (заказчики и поставщики) |
| 16 | `contract` | `db/schema/ref.ts:116` | 15 | договоры |
| 17 | `organization` | `db/schema/ref.ts:135` | 13 | свои организации |
| 18 | `brand` | `db/schema/brand.ts:21` | 9 | бренды номенклатуры |
| 19 | `car` | `db/schema/ref-auto.ts:20` | 20 | ТС автопарка |
| 20 | `car_attribute` | `db/schema/ref-auto.ts:50` | 10 | атрибуты ТС (EAV: марка, модель, госномер, VIN…) |
| 21 | `payment_form` | `db/schema/ref-auto.ts:64` | 7 | формы оплаты (**ни с чем не связан**) |
| 22 | `service_kind` | `db/schema/ref-auto.ts:71` | 7 | виды услуг |
| 23 | `warehouse` | `db/schema/ref-stock.ts:12` | 10 | склады |
| 24 | `warehouse_zone` | `db/schema/ref-stock.ts:30` | 10 | зоны склада |
| 25 | `storage_cell` | `db/schema/ref-stock.ts:49` | 10 | ячейки хранения |
| 26 | `batch` | `db/schema/ref-stock.ts:63` | 12 | партии |
| 27 | `supplier_offer` | `db/schema/offer.ts:16` | 12 | предложения поставщиков (цена + срок в днях) |
| 28 | `stock_move` | `db/schema/stock.ts:27` | 12 | движения склада — источник остатков |
| 29 | `department` | `db/schema/fleet.ts:22` | 8 | подразделения |
| 30 | `employee` | `db/schema/fleet.ts:41` | 12 | сотрудники |
| 31 | `maintenance_rule` | `db/schema/fleet.ts:67` | 11 | правила регламентного ТО |
| 32 | `app_user` | `db/schema/user.ts:13` | 10 | учётные записи АРМ |
| 33 | `audit_log` | `db/schema/audit.ts:21` | 14 | журнал действий |
| 34 | `idempotency_key` | `db/schema/idempotency.ts:18` | 8 | ключи идемпотентности |
| 35 | `scheduled_job` | `db/schema/job.ts:15` | 8 | состояние расписания заданий |
| 36 | `scheduled_job_run` | `db/schema/job.ts:32` | 8 | история пусков заданий |

**[ВЫВОД]** Комментарии в схемах указывают меньшее число колонок, чем фактическое
(например `db/schema/doc.ts:20` — «12 столбцов», фактически 18 с учётом `stamp()` и миграций).
Комментарии отражают состояние до добавления `author_id` (0024) и других колонок; **достоверны
только фактические списки ниже**.

**[НЕИЗВЕСТНО]** Количество строк в каждой таблице: для получения нужен доступ к БД,
запрещённый ограничениями обследования. Косвенная оценка есть только в отчётах
(`reports/pre-demo-final/08-final-go-no-go.md:34` — «79 строк, 78 заказов, 52 приёмки, 15 отгрузок,
4 возврата, 58 закупок, 2 наряда, 46 движений»), но это данные другого прогона.

---

## 1. Ограничения целостности (фактически созданные в БД)

### 1.1. Внешние ключи — всего 10

| # | Ограничение | Колонка → цель | ON DELETE | Миграция |
|---|---|---|---|---|
| 1 | `line_fact_id_line_id_fk` | `line_fact.id` → `line.id` | CASCADE | `db/migrations/0000_wealthy_alice.sql:55` |
| 2 | `line_mark_id_line_id_fk` | `line_mark.id` → `line.id` | CASCADE | `db/migrations/0000_wealthy_alice.sql:56` |
| 3 | `nomenclature_unit_id_unit_id_fk` | `nomenclature.unit_id` → `unit.id` | NO ACTION | `db/migrations/0019_chubby_pride.sql:15` |
| 4 | `nomenclature_brand_id_brand_id_fk` | `nomenclature.brand_id` → `brand.id` | NO ACTION | `db/migrations/0019_chubby_pride.sql:16` |
| 5 | `nomenclature_analog_fk` | `nomenclature.analog_id` → `nomenclature.id` | SET NULL | `db/migrations/0022_modern_ben_parker.sql:6-7` |
| 6 | `supplier_offer_nomenclature_fk` | `supplier_offer.nomenclature_id` → `nomenclature.id` | CASCADE | `db/migrations/0026_offer_links.sql:7-8` |
| 7 | `supplier_offer_supplier_fk` | `supplier_offer.supplier_id` → `counterparty.id` | CASCADE | `db/migrations/0026_offer_links.sql:11-12` |
| 8 | `line_supplier_offer_fk` | `line.supplier_offer_id` → `supplier_offer.id` | SET NULL | `db/migrations/0026_offer_links.sql:17-18` |
| 9 | `line_parent_line_fk` | `line.parent_line_id` → `line.id` | SET NULL | `db/migrations/0035_stock_links.sql:18-19` |
| 10 | `return_order_shipment_fk` | `return_order.shipment_id` → `shipment.id` | SET NULL | `db/migrations/0035_stock_links.sql:23-24` |

**[ВЫВОД — существенно]** Связи `line → customer_order / supplier_order / receipt / shipment /
work_order / return_order / nomenclature / batch / cell / warehouse / zone / counterparty /
contract / service_kind` **не обеспечены внешними ключами**. То же относится к
`invoice.*`, `stock_move.*`, `audit_log.entity_id`, `work_order.car_id`, `shipment.car_id`,
`notice.customer_order_id`. Из ~60 связей, читаемых кодом, ограничением покрыто **10**.
Ссылочная целостность обеспечивается только приложением.

### 1.2. CHECK-ограничения — всего 3

| Ограничение | Выражение | Миграция |
|---|---|---|
| `nomenclature_analog_self_chk` | `analog_id IS NULL OR analog_id <> id` | `db/migrations/0022_modern_ben_parker.sql:12-13` |
| `supplier_offer_price_chk` | `price >= 0` | `db/migrations/0026_offer_links.sql:22` |
| `supplier_offer_days_chk` | `delivery_days IS NULL OR delivery_days >= 0` | `db/migrations/0026_offer_links.sql:24` |

### 1.3. Уникальные индексы — всего 1

| Индекс | Таблица | Колонки | Миграция |
|---|---|---|---|
| `idempotency_key_uniq` | `idempotency_key` | `(key, method, path)` | `db/migrations/0032_unusual_menace.sql:10` |

**[ФАКТ]** Индекс `app_user_login_idx` объявлен как **неуникальный** (`db/schema/user.ts:34`),
хотя комментарий `db/schema/user.ts:17` утверждает «Уникален среди активных».
**[ФАКТ]** Уникальности `(car_id, attr_kind)` в `car_attribute` нет: дубль атрибута возможен,
а чтение берёт «что найдётся» (`src/fleet-query.ts:14-15`).

### 1.4. Триггеры — всего 2

| Триггер | Таблица | Назначение | Источник |
|---|---|---|---|
| `audit_log_no_change` | `audit_log` | запрет UPDATE/DELETE записей журнала | `db/migrations/0033_audit_immutable.sql:19`, функция `:11` |
| `audit_log_no_truncate` | `audit_log` | запрет TRUNCATE журнала | `db/migrations/0034_audit_no_truncate.sql:27`, функция `:16` |

**[ФАКТ]** Триггеров с бизнес-логикой нет; уведомления создаёт приложение (`src/notices.ts:45-80`).
Тест фиксирует закрытый список триггеров: `tests/integration/ft-decisions.test.ts:166-171`.

---

## 2. Таблицы: полные словари

Сокращения: `nn` — NOT NULL; `∅` — значение по умолчанию; `stamp()` —
`version integer nn ∅1`, `created_at timestamptz nn ∅now()`, `updated_at timestamptz nn ∅now()`,
`deleted_at timestamptz` (`db/schema/doc.ts:13-18` и аналоги в других файлах).

### 2.1. Ядро строки

#### `line` — 45 колонок (`db/schema/line.ts:24-138`)

| Колонка | Тип | nn | ∅ | Смысл / связь |
|---|---|---|---|---|
| `id` | uuid | ✔ | `gen_random_uuid()` | PK |
| `customer_order_id` | uuid | | | логическая ссылка на заказ покупателя |
| `supplier_order_id` | uuid | | | логическая ссылка на заказ поставщику |
| `receipt_id` | uuid | | | логическая ссылка на приёмку |
| `shipment_doc_id` | uuid | | | логическая ссылка на отгрузку |
| `return_id` | uuid | | | логическая ссылка на возврат |
| `work_order_id` | uuid | | | логическая ссылка на заказ-наряд |
| `parent_line_id` | uuid | | | строка-источник дозаказа; FK → `line.id` SET NULL |
| `operation` | text | | | `sale` \| `purchase` |
| `nomenclature_id` | uuid | | | логическая ссылка на номенклатуру |
| `quantity` | numeric(10,2) | | | количество |
| `supplier_id` | uuid | | | логическая ссылка на контрагента-поставщика |
| `supplier_offer_id` | uuid | | | FK → `supplier_offer.id` SET NULL |
| `batch_id` | uuid | | | логическая ссылка на партию |
| `status` | text | | | статус строки (16 значений, `src/domain/status.ts:8-15`) |
| `deleted` | boolean | ✔ | `false` | мягкое удаление |
| `sale_price` | numeric(15,2) | | | цена продажи |
| `coefficient` | numeric(15,3) | | | коэффициент-множитель (хранимый; NULL = расчётный) |
| `contract_id` | uuid | | | логическая ссылка на договор |
| `customer_id` | uuid | | | логическая ссылка на заказчика |
| `comment` | text | | | комментарий |
| `order_date` | timestamp | | | дата заказа строки |
| `internal_order_number` | text | | | внутренний номер |
| `process_id` | text | | | идентификатор процесса (карта процессов) |
| `process_step` | integer | | | номер шага процесса |
| `service_type_id` | uuid | | | логическая ссылка на вид услуги |
| `urgency` | text | | | метка срочности |
| `territory` | text | | | территория |
| `cost_price` | numeric(15,2) | | | себестоимость единицы |
| `signed_original` | boolean | | | «документ подписан оригинал» |
| `norm_hours` | numeric(15,2) | | | нормо-часы (работа) |
| `executor_id` | uuid | | | исполнитель работы |
| `issued_by_id` | uuid | | | кто выдал запчасть |
| `rrc` | numeric(15,2) | | | РРЦ |
| `comment2` | text | | | второй комментарий |
| `version` | integer | ✔ | `1` | оптимистическая блокировка |
| `created_at` | timestamptz | ✔ | `now()` | |
| `updated_at` | timestamptz | ✔ | `now()` | |
| `warehouse_id` | uuid | | | склад |
| `cell_id` | uuid | | | ячейка |
| `self_pickup` | boolean | ✔ | `false` | самовывоз |
| `zone_id` | uuid | | | зона склада |
| `deleted_by_id` | uuid | | | кто удалил |
| `deleted_at` | timestamptz | | | когда удалил |
| `extra_flag` | boolean | ✔ | `false` | доп. признак (AD) |

Индексы (`db/schema/line.ts:130-137`, `db/migrations/0035_stock_links.sql:27`):
`line_status_idx(status)`, `line_customer_order_idx(customer_order_id)`,
`line_supplier_order_idx(supplier_order_id)`, `line_nomenclature_idx(nomenclature_id)`,
`line_id_version_idx(id, version)`, `line_parent_line_idx(parent_line_id)`.

#### `line_fact` — 7 колонок (`db/schema/line.ts:143-153`)

| Колонка | Тип | nn | ∅ | Смысл |
|---|---|---|---|---|
| `id` | uuid | ✔ | — | PK и FK → `line.id` CASCADE (1:1) |
| `client_order_number` | text | | | номер заказа клиента |
| `fact_name` | text | | | наименование «как написал клиент» |
| `fact_qty` | text | | | количество как текст («1,00») |
| `vehicle_plate` | text | | | госномер из заявки (сырой ввод) |
| `fact_article` | text | | | артикул из заявки |
| `fact_unit` | text | | | единица из заявки |

#### `line_mark` — 3 колонки (`db/schema/line.ts:157-163`)

| Колонка | Тип | nn | ∅ | Смысл |
|---|---|---|---|---|
| `id` | uuid | ✔ | — | PK и FK → `line.id` CASCADE (1:1) |
| `marked` | boolean | ✔ | `false` | отметка строки оператором |
| `marked_by_id` | uuid | | | **не заполняется ни одним обработчиком** (`src/lines-transitions.ts:187` пишет `null`) |

### 2.2. Документы

#### `customer_order` — 18 колонок (`db/schema/doc.ts:21-61`)

`id` uuid PK · `number` text · `date` timestamptz nn ∅now() · `operation` text ·
`client_order_number` text · `counterparty_id` uuid · `contract_id` uuid · `organization_id` uuid ·
`ship_date` timestamptz · `total` numeric(15,2) · `status` text nn ∅`'new'`
(`new|in_work|closed|cancelled|refused`, `db/schema/doc.ts:45-47`) · `refused_at` timestamptz ·
`refusal_reason` text · `author_id` uuid · `stamp()`.
Индекс: `customer_order_number_idx(number)`.

#### `supplier_order` — 16 колонок (`db/schema/doc.ts:68-91`)

`id` uuid PK · `number` text · `date` timestamptz nn ∅now() · `status` text nn ∅`'new'`
(`new|confirmed|received|cancelled`) · `operation` text · `counterparty_id` uuid · `contract_id` uuid ·
`organization_id` uuid · `customer_order_id` uuid · `receipt_date` timestamptz ·
`total` numeric(15,2) · `author_id` uuid · `stamp()`.
Индексы: `supplier_order_number_idx(number)`, `supplier_order_status_idx(status)`.
**[ФАКТ]** Строк заказа поставщику как отдельной сущности **нет**: строки — это `line` с
`line.supplier_order_id`. Требование БТ (`supplier_order_line` с подтверждениями) не покрыто.

#### `receipt` — 16 колонок (`db/schema/doc.ts:94-119`)

`id` uuid PK · `number` text · `date` timestamptz nn ∅now() · `operation` text ·
`counterparty_id` uuid · `contract_id` uuid · `organization_id` uuid · `warehouse_id` uuid ·
`zone_id` uuid · `total` numeric(15,2) · `posted` boolean nn ∅`false` · `author_id` uuid · `stamp()`.
Индекс: `receipt_number_idx(number)`.
**[ФАКТ]** Полей статуса согласования, причины отказа, признака «излишек», ссылки на заказ поставщику
в таблице нет.

#### `shipment` — 18 колонок (`db/schema/doc.ts:126-151`)

`id` uuid PK · `number` text · `date` timestamptz nn ∅now() · `status` text nn ∅`'new'`
(`new|shipped|closed`) · `operation` text · `counterparty_id` uuid · `contract_id` uuid ·
`organization_id` uuid · `customer_order_id` uuid · `warehouse_id` uuid · `zone_id` uuid ·
`car_id` uuid · `total` numeric(15,2) · `author_id` uuid · `stamp()`.
Индексы: `shipment_number_idx(number)`, `shipment_status_idx(status)`.

#### `return_order` — 17 колонок (`db/schema/doc.ts:161-190`)

`shipment_id` uuid (FK → `shipment.id` SET NULL) · `id` uuid PK · `number` text ·
`date` timestamptz nn ∅now() · `kind` text (`client|supplier|internal`) · `status` text nn ∅`'new'`
(`new|accepted|to_supplier|closed`) · `operation` text · `counterparty_id` uuid · `contract_id` uuid ·
`organization_id` uuid · `warehouse_id` uuid · `total` numeric(15,2) · `author_id` uuid · `stamp()`.
Индексы: `return_order_number_idx`, `return_order_kind_idx`, `return_order_status_idx`.

#### `invoice` — 17 колонок (`db/schema/invoice.ts:18-47`)

`id` uuid PK · `number` text · `date` timestamptz nn ∅now() · `status` text nn ∅`'draft'`
(`draft|sent|paid`) · `kind` text nn ∅`'outgoing'` (`incoming|outgoing`) · `counterparty_id` uuid ·
`organization_id` uuid · `customer_order_id` uuid · `supplier_order_id` uuid ·
`amount` numeric(15,2) · `paid_at` timestamptz · `comment` text · `author_id` uuid · `stamp()`.
Индексы: `invoice_status_idx`, `invoice_order_idx(customer_order_id)`,
`invoice_supplier_order_idx(supplier_order_id)`.
**[ВЫВОД]** Связь «заказ → счета» — **1:N без ограничений**: уникальности нет, `POST /invoices`
создаёт новый счёт при каждом вызове (`src/invoices.ts:124-135`).

#### `work_order` — 16 колонок (`db/schema/work.ts:18-59`)

`id` uuid PK · `number` text · `date` timestamptz nn ∅now() · `status` text nn ∅`'new'`
(`new|in_work|closed`) · `car_id` uuid · `counterparty_id` uuid · `organization_id` uuid ·
`service_type_id` uuid · `total` numeric(15,2) · `comment` text · `author_id` uuid ·
`closed_at` timestamptz · `stamp()`.
Индексы: `work_order_number_idx`, `work_order_status_idx`, `work_order_closed_idx(closed_at)`.

#### `notice` — 8 колонок (`db/schema/work.ts:65-78`)

`id` uuid PK · `node` text nn · `kind` text nn · `recipient_role` text nn · `text` text nn ·
`created_at` timestamptz nn ∅now() · `is_read` boolean nn ∅`false` · `customer_order_id` uuid.
Индексы: `notice_node_idx`, `notice_unread_idx(is_read)`. Поля `stamp()` нет.

#### `job` — 7 колонок (`db/schema/work.ts:84-96`)

`id` uuid PK · `kind` text nn · `state` text nn ∅`'new'` · `message` text ·
`processed` boolean nn ∅`false` · `created_at` timestamptz nn ∅now() · `finished_at` timestamptz.
Индекс: `job_state_idx(state)`.

### 2.3. Справочники

| Таблица | Колонки (тип) | Индексы |
|---|---|---|
| `nomenclature` (`db/schema/ref.ts:21-72`) | `id` uuid PK · `code` text · `name` text nn · `article` text · `full_name` text · `unit_id` uuid FK→unit · `kind` text (`good\|service`) · `brand_id` uuid FK→brand · `ext_code` text · `analog_id` uuid FK→nomenclature SET NULL · `price` numeric(15,2) · `price_type_id` uuid · `comment` text · `stamp()` | `nomenclature_code_idx`, `nomenclature_article_idx`, `nomenclature_name_idx`, `nomenclature_ext_code_idx`, `nomenclature_analog_idx` (частичный, `WHERE analog_id IS NOT NULL` — `db/migrations/0022_modern_ben_parker.sql:15-16`) |
| `unit` (`db/schema/ref.ts:88-95`) | `id` uuid PK · `code` text · `name` text nn · `full_name` text · `intl_code` text · `stamp()` | — |
| `counterparty` (`db/schema/ref.ts:97-114`) | `id` uuid PK · `code` text · `name` text nn · `full_name` text · `legal_form` text · `inn` text · `kpp` text · `is_customer` boolean nn ∅false · `is_supplier` boolean nn ∅false · `inactive` boolean nn ∅false · `comment` text · `stamp()` | `counterparty_name_idx`, `counterparty_inn_idx` |
| `contract` (`db/schema/ref.ts:116-133`) | `id` uuid PK · `code` text · `name` text · `contract_no` text · `contract_date` timestamptz · `counterparty_id` uuid · `organization_id` uuid · `price_type_id` uuid · `kind` text · `inactive` boolean nn ∅false · `comment` text · `stamp()` | `contract_counterparty_idx` |
| `organization` (`db/schema/ref.ts:135-146`) | `id` uuid PK · `code` text · `name` text nn · `full_name` text · `short_name` text · `inn` text · `kpp` text · `ogrn` text · `prefix` text · `stamp()` | — |
| `brand` (`db/schema/brand.ts:21-33`) | `id` uuid PK · `code` text · `name` text nn · `country` text · `comment` text · `stamp()` | `brand_name_idx` |
| `payment_form` (`db/schema/ref-auto.ts:64-69`) | `id` uuid PK · `code` text · `name` text nn · `stamp()` | — |
| `service_kind` (`db/schema/ref-auto.ts:71-76`) | `id` uuid PK · `code` text · `name` text nn · `stamp()` | — |
| `warehouse` (`db/schema/ref-stock.ts:12-20`) | `id` uuid PK · `code` text · `name` text nn · `organization_id` uuid · `is_warehouse` boolean nn ∅true · `is_main` boolean nn ∅false · `stamp()` | — |
| `warehouse_zone` (`db/schema/ref-stock.ts:30-47`) | `id` uuid PK · `code` text · `name` text nn · `purpose` text · `sort` integer nn ∅0 · `predefined` boolean nn ∅false · `stamp()` | `warehouse_zone_code_idx` |
| `storage_cell` (`db/schema/ref-stock.ts:49-61`) | `id` uuid PK · `warehouse_id` uuid · `zone_id` uuid · `code` text · `capacity` numeric(15,2) · `blocked` boolean nn ∅false · `stamp()` | `storage_cell_zone_idx` |
| `batch` (`db/schema/ref-stock.ts:63-77`) | `id` uuid PK · `code` text · `name` text nn · `batch_no` text · `supplier_id` uuid · `status` text · `expires_at` timestamptz · `inactive` boolean nn ∅false · `stamp()` | `batch_supplier_idx` |
| `supplier_offer` (`db/schema/offer.ts:16-43`) | `id` uuid PK · `nomenclature_id` uuid nn FK CASCADE · `supplier_id` uuid nn FK CASCADE · `price` numeric(15,2) nn · `delivery_days` integer · `article` text · `comment` text · `actual_from` timestamptz nn ∅now() · `stamp()` | `supplier_offer_nomenclature_idx`, `supplier_offer_supplier_idx`, `supplier_offer_pair_idx` (частичный по `(nomenclature_id, supplier_id)`, `WHERE deleted_at IS NULL` — `db/migrations/0026_offer_links.sql:27-28`; **не уникальный**, дубли предложений возможны) |

### 2.4. Автопарк

| Таблица | Колонки (тип) | Индексы |
|---|---|---|
| `car` (`db/schema/ref-auto.ts:20-46`) | `id` uuid PK · `code` text · `name` text nn · `vin` text · `year` integer · `model_id` uuid · `engine_no` text · `body_no` text · `chassis_no` text · `color` text · `mileage` integer · `mileage_at_service` integer · `last_service_at` timestamptz · `status` text nn ∅`'on_line'` (`on_line\|in_repair\|written_off`) · `department_id` uuid · `comment` text · `stamp()` | `car_vin_idx`, `car_status_idx` |
| `car_attribute` (`db/schema/ref-auto.ts:50-62`) | `id` uuid PK · `car_id` uuid · `attr_kind` text nn · `value_type` text · `value_value` text · `period` timestamptz · `stamp()` | `car_attribute_car_idx`, `car_attribute_kind_idx` |
| `department` (`db/schema/fleet.ts:22-32`) | `id` uuid PK · `code` text · `name` text nn · `head_employee_id` uuid · `stamp()` | `department_code_idx` |
| `employee` (`db/schema/fleet.ts:41-58`) | `id` uuid PK · `full_name` text nn · `role` text nn · `department_id` uuid · `position` text · `phone` text · `email` text · `can_sign` boolean nn ∅false · `stamp()` | `employee_role_idx`, `employee_department_idx` |
| `maintenance_rule` (`db/schema/fleet.ts:67-83`) | `id` uuid PK · `code` text · `name` text nn · `car_model_id` uuid (**таблицы `car_model` нет**) · `mileage_interval` integer · `day_interval` integer · `norm_hours` numeric(10,2) · `stamp()` | `maintenance_rule_model_idx` |

**[ФАКТ]** `attr_kind` принимает значения `brand`, `model`, `aggregate`, `plate`, `chassis`, `vin`,
`engine` — по сиду `db/seed/templates/refs.sql:253-267` (13 строк атрибутов на 4 автомобиля).

### 2.5. Склад

#### `stock_move` — 12 колонок (`db/schema/stock.ts:27-71`)

| Колонка | Тип | nn | Смысл |
|---|---|---|---|
| `id` | uuid | ✔ | PK |
| `nomenclature_id` | uuid | ✔ | номенклатура |
| `warehouse_id` | uuid | | склад |
| `cell_id` | uuid | | ячейка |
| `batch_id` | uuid | | партия |
| `line_id` | uuid | | строка-источник |
| `work_order_id` | uuid | | заказ-наряд |
| `kind` | text | ✔ | `receipt\|expense\|write_off\|reserve\|unreserve\|shipment\|return` (`db/schema/stock.ts:45-47`) |
| `quantity` | numeric(15,3) | ✔ | количество |
| `author_id` | uuid | | автор движения |
| `comment` | text | | комментарий |
| `created_at` | timestamptz | ✔ | ∅now() |

Индексы: `stock_move_nomenclature_idx`, `stock_move_line_idx`, `stock_move_kind_idx`,
`stock_move_place_idx(warehouse_id, cell_id, batch_id)`, `stock_move_work_order_idx`.

**[ФАКТ — расхождение]** Комментарий `db/schema/stock.ts:18-20` перечисляет виды движения как
`receipt, expense, write_off, reserve, unreserve, shipment, return`, а фактический тип допускает
именно их; при этом `stock_balance` учитывает приход только по `receipt` и `return`
(`db/migrations/0015_sharp_rocket_raccoon.sql:12-15`), то есть `shipment` **не уменьшает остаток** —
расход создаётся как `expense` (`src/doc-stock.ts`, см. `events-catalog.md`).
Это подтверждается тестом `tests/integration/views.test.ts:41-52` (`expense` уменьшает `on_hand`).

### 2.6. Системные

| Таблица | Колонки | Примечание |
|---|---|---|
| `app_user` (`db/schema/user.ts:13-35`) | `id` uuid PK · `login` text nn · `password_hash` text nn · `full_name` text nn · `role` text nn · `active` boolean nn ∅true · `version` integer nn ∅1 · `created_at`/`updated_at` timestamptz nn ∅now() · `deleted_at` timestamptz | индекс `app_user_login_idx` — **неуникальный** |
| `audit_log` (`db/schema/audit.ts:21-64`) | `id` uuid PK · `at` timestamptz nn ∅now() · `user_id` uuid · `login` text · `role` text · `entity` text nn · `entity_id` uuid nn · `action` text nn · `field` text · `old_value` text · `new_value` text · `comment` text · `trace_id` uuid · `details` jsonb nn ∅`{}` | индексы `audit_entity_idx(entity,entity_id,at)`, `audit_user_idx`, `audit_at_idx`; 2 триггера неизменяемости |
| `idempotency_key` (`db/schema/idempotency.ts:18-38`) | `id` uuid PK · `key` text nn · `method` text nn · `path` text nn · `body_hash` text · `status` integer · `body` jsonb · `created_at` timestamptz nn ∅now() | UNIQUE `(key,method,path)`; индекс по `created_at` |
| `scheduled_job` (`db/schema/job.ts:15-30`) | `name` text **PK** · `title` text nn · `schedule` text nn · `every_hours` integer nn · `last_run_at` timestamptz · `last_status` text · `failed_streak` integer nn ∅0 · `enabled` integer nn ∅1 | первичный ключ — текстовое имя |
| `scheduled_job_run` (`db/schema/job.ts:32-51`) | `id` uuid PK · `name` text nn · `started_at` timestamptz nn ∅now() · `finished_at` timestamptz · `status` text nn · `message` text · `started_by` text · `duration_ms` integer | индексы `(name, started_at)`, `(started_at)` |

---

## 3. Представления

### 3.1. `line_view` — действующее определение: `db/migrations/0020_loud_shotgun.sql:7-96`

**[ФАКТ]** 50 колонок, проверено тестом `tests/integration/views.test.ts:104-114`.
Состав: `id`, `operation`, `customer_order_id`, `marked`, `order`, `signedOriginal`, `shipmentDate`,
`shipmentNumber`, `orderDate`, `internalOrderNumber`, `clientOrderNumber`, `customer`, `contract`,
`serviceType`, `supplier`, `factName`, `factArticle`, `factQty`, `factUnit`, `vehiclePlate`,
`urgency`, `territory`, `nomenclature`, `nomenclatureArticle`, `nomenclatureCode`,
`nomenclatureUnit`, `quantity`, `stockQty`, `reserveQty`, `inTransitQty`, `batch`, `status`,
`stockCell`, `costPrice`, `costSum`, `rrc`, `normHours`, `coefficient`, `salePrice`, `saleSum`,
`brand`, `model`, `aggregate`, `plate`, `chassis`, `vin`, `engine`, `comment`, `comment2`,
`coefficientCalculated`.

**[ФАКТ]** Определение из `db/migrations/0006_line_view.sql:53-156` **устарело** и перекрыто
миграцией 0020. Различие принципиальное: в `0006` `coefficient` вычислялся безусловно
(`0006:116-117`), в 0020 — `coalesce(хранимый, расчётный)` плюс признак `coefficientCalculated`
(`0020:52-56`, `:82`).

### 3.2. `stock_balance` — действующее определение: `db/migrations/0015_sharp_rocket_raccoon.sql:6-21`

Колонки: `nomenclature_id`, `warehouse_id`, `cell_id`, `batch_id`, `on_hand`, `reserved`.
`on_hand = Σ(receipt, return) − Σ(expense, write_off)`; `reserved = Σ(reserve) − Σ(unreserve)`.
**[ФАКТ]** Определение из `0006:15-30` устарело: в нём не было `write_off`.

### 3.3. `line_totals` — `db/migrations/0006_line_view.sql:34-44` (перекрытий нет)

Колонки: `line_id`, `quantity`, `sale_sum`, `cost_sum`, `marked`; только для `not deleted`.
`sale_sum = quantity × sale_price`, `cost_sum = quantity × cost_price`.

---

### 3.4. Перекрытые объекты и «пустые» миграции (важно для аудита)

**[ФАКТ]** Часть файлов миграций не отражает итоговое состояние. При чтении «по номеру» легко получить
неверную картину:

| Объект | Сначала | Затем | Действует |
|---|---|---|---|
| `line_view` | `db/migrations/0006_line_view.sql:53-156` | `DROP VIEW` + `CREATE VIEW` — `db/migrations/0020_loud_shotgun.sql:7`, `:12-96` | **0020** |
| `stock_balance` | `db/migrations/0006_line_view.sql:15-30` | `CREATE OR REPLACE` — `db/migrations/0015_sharp_rocket_raccoon.sql:6-21` | **0015** |
| `idempotency_key_uniq` | создан **неуникальным** — `db/migrations/0007_icy_leopardon.sql:11` | `DROP INDEX` + `CREATE UNIQUE INDEX` — `db/migrations/0032_unusual_menace.sql:1`, `:10` | **0032**, уникальный |
| `idempotency_key.status` / `body` | `NOT NULL` — `db/migrations/0007_icy_leopardon.sql:6-7` | `DROP NOT NULL` — `db/migrations/0032_unusual_menace.sql:2-3` | nullable |
| `audit_log.extra` | `extra jsonb` — `db/migrations/0027_known_spitfire.sql:15` | `RENAME COLUMN extra TO details` — `db/migrations/0028_audit_details.sql:14` | `details` |
| `db/migrations/0004_views.sql` | — | файл-заглушка: только комментарии, DDL нет | не влияет |

**[ФАКТ]** Часть миграций меняет **данные**, а не схему:
`db/migrations/0018_rapid_morlun.sql:31-76` (UPDATE/DELETE зон и строк), `db/migrations/0031_long_hellfire_club.sql:3`
(UPDATE нарядов), `db/migrations/0032_unusual_menace.sql:7-8` (DELETE ключей идемпотентности).

**[ФАКТ]** Миграций только «вверх»: откатов нет, вместо них пересоздание базы (`db/migrate.ts:10-11`,
скрипт `db:reset` — `package.json:15`).

---

## 4. Логические связи без ограничений (полный список)

**[ФАКТ]** Перечислены колонки, читаемые кодом как ссылки, но не обеспеченные FK:

| Таблица | Колонка | Куда указывает | Кто читает |
|---|---|---|---|
| `line` | `customer_order_id` | `customer_order.id` | `db/migrations/0020_loud_shotgun.sql:83-96` |
| `line` | `supplier_order_id` | `supplier_order.id` | `src/supplier-orders.ts:54`, `:103` |
| `line` | `receipt_id` | `receipt.id` | `src/receipts.ts:58`, `:103` |
| `line` | `shipment_doc_id` | `shipment.id` | `db/migrations/0020_loud_shotgun.sql:86` |
| `line` | `return_id` | `return_order.id` | `src/doc-stock.ts:99` |
| `line` | `work_order_id` | `work_order.id` | `src/work-orders.ts:95` |
| `line` | `nomenclature_id` | `nomenclature.id` | `db/migrations/0020_loud_shotgun.sql:87` |
| `line` | `batch_id` | `batch.id` | `0020:93` |
| `line` | `cell_id` | `storage_cell.id` | `0020:94` |
| `line` | `warehouse_id` | `warehouse.id` | `0020:95` |
| `line` | `zone_id` | `warehouse_zone.id` | `src/zones.ts:57` |
| `line` | `customer_id` | `counterparty.id` | `0020:89` |
| `line` | `supplier_id` | `counterparty.id` | `0020:90` |
| `line` | `contract_id` | `contract.id` | `0020:91` |
| `line` | `service_type_id` | `service_kind.id` | `0020:92` |
| `line` | `executor_id`, `issued_by_id`, `deleted_by_id` | `employee.id` / `app_user.id` | `src/work-orders.ts`, `src/lines-lifecycle.ts` |
| `invoice` | `customer_order_id`, `supplier_order_id`, `counterparty_id`, `organization_id` | одноимённые | `src/invoices-query.ts:6-10` |
| `stock_move` | `nomenclature_id`, `warehouse_id`, `cell_id`, `batch_id`, `line_id`, `work_order_id`, `author_id` | одноимённые | `src/stock-moves.ts:42-48` |
| `shipment`, `work_order` | `car_id` | `car.id` | `src/shipments.ts:49`, `src/work-orders.ts:49` |
| `car` | `model_id` | таблицы нет (в legacy `ref.car_model`) | `src/fleet-query.ts:30` |
| `car`, `employee` | `department_id` | `department.id` | `src/fleet-query.ts:18` |
| `maintenance_rule` | `car_model_id` | таблицы нет | `src/fleet-query.ts:30` |
| `batch` | `supplier_id` | `counterparty.id` | `db/schema/ref-stock.ts:70` |
| `notice` | `customer_order_id` | `customer_order.id` | `src/notices.ts:68-71` |
| `audit_log` | `entity_id` | любая таблица (полиморфная) | `src/audit.ts:121-137` |
| `scheduled_job_run` | `name` | `scheduled_job.name` | `src/jobs-run.ts` |

---

## 5. Чего в БД нет (для трассировки БТ)

**[ФАКТ]** Отсутствуют таблицы/колонки, необходимые по документу бизнес-требований:

| Требуется | Фактическое состояние |
|---|---|
| `supplier_order_line` (строка заказа поставщику как сущность) | отсутствует; строки — `line` с `line.supplier_order_id` |
| События подтверждения/отказа/повторного подтверждения с количеством, причиной, автором | отсутствуют полностью |
| Дата допоставки по строке и события переноса срока | отсутствуют |
| Признак просрочки/дата просрочки | отсутствует (есть только расчёт срока ТО в `src/domain/fleet-state.ts`) |
| Согласование поступления излишка (статус, причина отказа, автор решения, дата) | отсутствует |
| Признак «излишек» и поступление без связи с заказом | отсутствует; `receipt` всегда связывается со строками через `line.receipt_id` |
| Техническая блокировка документа (сеанс, автор, время) | отсутствует |
| Форма оплаты у строки | отсутствует (`payment_form` — справочник-сирота) |
| УПД как документ | отсутствует |
| Автомобиль у строки | отсутствует (только `shipment.car_id`, `work_order.car_id`) |
| Печатные формы/согласование: см. `requirements-traceability.csv` | — |

---

## 6. Что не установлено

**[НЕИЗВЕСТНО]**
1. Фактические данные в таблицах (число строк, распределение по статусам) — требуется доступ к БД.
2. Полный список фактических индексов в живой БД: часть индексов создаётся Drizzle-снимками,
   которые в этом обследовании не разбирались построчно; проверены только объявленные в схеме и
   миграциях (`CREATE INDEX`/`CREATE UNIQUE INDEX`).
3. Есть ли в БД объекты, созданные вне миграций (ручные правки стенда) — из репозитория не видно.
