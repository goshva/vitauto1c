# 15 · RCA-2.6: физические столбцы `line` (перегенерация)

> **Исправление:** предыдущая версия отчёта содержала ошибку извлечения — шаблон `"([a-z_]+)"`
> отбрасывал имена с цифрами (потерян `comment2`), а раздел Drizzle оказался пустым из-за неверного
> выделения блока таблицы. Отчёт перегенерирован полностью.

## 1. CREATE TABLE "line" (`0000_wealthy_alice.sql`)

Столбцов: **30**. Ограничений (CONSTRAINT/PRIMARY/FOREIGN/UNIQUE/CHECK) в блоке: 0.

| # | SQL-имя | Определение |
|---:|---|---|
| 1 | `id` | uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL |
| 2 | `customer_order_id` | uuid |
| 3 | `supplier_order_id` | uuid |
| 4 | `receipt_id` | uuid |
| 5 | `operation` | text |
| 6 | `nomenclature_id` | uuid |
| 7 | `supplier_id` | uuid |
| 8 | `batch_id` | uuid |
| 9 | `status` | text |
| 10 | `deleted` | boolean DEFAULT false NOT NULL |
| 11 | `contract_id` | uuid |
| 12 | `customer_id` | uuid |
| 13 | `comment` | text |
| 14 | `order_date` | timestamp |
| 15 | `internal_order_number` | text |
| 16 | `service_type_id` | uuid |
| 17 | `urgency` | text |
| 18 | `territory` | text |
| 19 | `signed_original` | boolean |
| 20 | `comment2` | text |
| 21 | `version` | integer DEFAULT 1 NOT NULL |
| 22 | `created_at` | timestamp with time zone DEFAULT now() NOT NULL |
| 23 | `updated_at` | timestamp with time zone DEFAULT now() NOT NULL |
| 24 | `warehouse_id` | uuid |
| 25 | `cell_id` | uuid |
| 26 | `self_pickup` | boolean DEFAULT false NOT NULL |
| 27 | `zone_id` | uuid |
| 28 | `deleted_by_id` | uuid |
| 29 | `deleted_at` | timestamp with time zone |
| 30 | `extra_flag` | boolean DEFAULT false NOT NULL |

## 2. ALTER TABLE "line" (все 36 миграций)

| # | Поле | Миграция |
|---:|---|---|
| 1 | `shipment_doc_id` | 0002_quick_bulldozer.sql |
| 2 | `return_id` | 0010_cynical_ben_grimm.sql |
| 3 | `work_order_id` | 0012_bored_hellion.sql |
| 4 | `executor_id` | 0014_next_carnage.sql |
| 5 | `issued_by_id` | 0014_next_carnage.sql |
| 6 | `coefficient` | 0020_loud_shotgun.sql |
| 7 | `supplier_offer_id` | 0025_misty_big_bertha.sql |
| 8 | `process_id` | 0030_process_step.sql |
| 9 | `process_step` | 0030_process_step.sql |
| 10 | `parent_line_id` | 0035_stock_links.sql |

RENAME COLUMN: **0** · DROP COLUMN: **0**

## 3. Drizzle `db/schema/line.ts` (только таблица `line`)

Полей: **45**.

| # | Property TS | SQL-имя | Тип Drizzle | notNull |
|---:|---|---|---|---|
| 1 | `id` | `id` | uuid | — |
| 2 | `customerOrderId` | `customer_order_id` | uuid | — |
| 3 | `supplierOrderId` | `supplier_order_id` | uuid | — |
| 4 | `receiptId` | `receipt_id` | uuid | — |
| 5 | `shipmentId` | `shipment_doc_id` | uuid | — |
| 6 | `returnId` | `return_id` | uuid | — |
| 7 | `workOrderId` | `work_order_id` | uuid | — |
| 8 | `parentLineId` | `parent_line_id` | uuid | — |
| 9 | `operation` | `operation` | text | — |
| 10 | `nomenclatureId` | `nomenclature_id` | uuid | — |
| 11 | `quantity` | `quantity` | numeric | — |
| 12 | `supplierId` | `supplier_id` | uuid | — |
| 13 | `supplierOfferId` | `supplier_offer_id` | uuid | — |
| 14 | `batchId` | `batch_id` | uuid | — |
| 15 | `status` | `status` | text | — |
| 16 | `deleted` | `deleted` | boolean | — |
| 17 | `salePrice` | `sale_price` | numeric | — |
| 18 | `coefficient` | `coefficient` | numeric | — |
| 19 | `contractId` | `contract_id` | uuid | — |
| 20 | `customerId` | `customer_id` | uuid | — |
| 21 | `comment` | `comment` | text | — |
| 22 | `orderDate` | `order_date` | timestamp | — |
| 23 | `internalOrderNumber` | `internal_order_number` | text | — |
| 24 | `processId` | `process_id` | text | — |
| 25 | `processStep` | `process_step` | integer | — |
| 26 | `serviceTypeId` | `service_type_id` | uuid | — |
| 27 | `urgency` | `urgency` | text | — |
| 28 | `territory` | `territory` | text | — |
| 29 | `costPrice` | `cost_price` | numeric | — |
| 30 | `signedOriginal` | `signed_original` | boolean | — |
| 31 | `normHours` | `norm_hours` | numeric | — |
| 32 | `executorId` | `executor_id` | uuid | — |
| 33 | `issuedById` | `issued_by_id` | uuid | — |
| 34 | `rrc` | `rrc` | numeric | — |
| 35 | `comment2` | `comment2` | text | — |
| 36 | `version` | `version` | integer | — |
| 37 | `createdAt` | `created_at` | timestamp | — |
| 38 | `updatedAt` | `updated_at` | timestamp | — |
| 39 | `warehouseId` | `warehouse_id` | uuid | — |
| 40 | `cellId` | `cell_id` | uuid | — |
| 41 | `selfPickup` | `self_pickup` | boolean | — |
| 42 | `zoneId` | `zone_id` | uuid | — |
| 43 | `deletedById` | `deleted_by_id` | uuid | — |
| 44 | `deletedAt` | `deleted_at` | timestamp | — |
| 45 | `extraFlag` | `extra_flag` | boolean | — |

## 4. Сверка множеств

| Показатель | Значение |
|---|---|
| Столбцов в CREATE | **30** |
| ALTER ADD COLUMN | **10** |
| Уникальных физических имён по миграциям | **40** |
| Полей Drizzle | **45** |
| В миграциях, но не в Drizzle | нет |
| В Drizzle, но не в миграциях | `quantity`, `sale_price`, `cost_price`, `norm_hours`, `rrc` |
| `ADDITIONS.line` элементов | **8** |
| `ADDITIONS` вне Drizzle | нет |

## 5. Карта и ADDITIONS

Метка `L` в `db/map.json`: **36** имён; из них присутствуют в целевой схеме — **31**
; вне схемы: `cost_price`, `norm_hours`, `quantity`, `rrc`, `sale_price`

Ключи карты про shipment: `shipment_date`, `shipment_doc_id`, `shipment_number`

### Почему в ADDITIONS 8, а документированных добавлений 9

Восемь — это `return_id`, `work_order_id`, `executor_id`, `issued_by_id`, `coefficient`, `supplier_offer_id`, `process_id`, `process_step`.
Девятое — `parent_line_id` (миграция `0035_stock_links.sql`) — в реестр **не внесено**.
`shipment_doc_id` добавлением не является: это переносимый столбец карты.

## 6. Итог

- CREATE = **30**
- ALTER ADD = **10**
- Итоговая схема = **40**
- Drizzle = **45**
- Множества миграций и Drizzle **расходятся** (см. таблицу)
- Формула `L карты (36) + 9 добавлений = 40` **не подтверждается**
- Требуется: внести `parent_line_id` в `ADDITIONS.line`; выровнять ожидания теста `schema.test.ts:122–123`; согласовать §4.2 (37) с фактом.
