# 13 · RCA-2.3: сверка модели `line` — map / Drizzle / ADDITIONS / migrations / §4.2

READ-ONLY. Ничего в репозитории не изменялось кроме этого отчёта.

## 1. Executive summary

**Нормативный источник установлен: Drizzle-схема + миграции — `line` = 45 физических столбцов**
(36 из карты + **9** документированных добавлений). Спецификация §4.2 (37 = 36 + `return_id`)
**устарела**: она зафиксирована до появления восьми последующих `ALTER TABLE line`.
Карта `db/map.json` (82 записи) описывает **исходную** таблицу `arm.line`, а не целевую, поэтому
`L + F + M = 44` — это счёт по карте, а `45` — число столбцов целевой таблицы. Тест
`tests/unit/schema.test.ts:122`, требующий `L + F + M = 45`, смешивает эти две величины;
строка 123 (`MARKERS − 45 = 38`) дополнительно предполагает 83 метки при фактических **82**.

## 2. Фактические количества по источникам

| Источник | Файл, строки | Количество | Основание |
|---|---|---:|---|
| Карта | `db/map.json` | **82** ключа | `Object.keys(map).length = 82` |
| Карта по маркерам | `db/map.json` | L36 F6 M2 V8 D12 R7 ✗11 | подсчёт значений по всем 82 ключам |
| Drizzle `line` | `db/schema/line.ts` (164 строки) | **45** полей | подсчёт полей только таблицы `line` (без `line_fact` и `line_mark`, которые лежат в том же файле) |
| ADDITIONS `line` | `tests/unit/schema.test.ts` (с позиции 1969) | **8** извлечено (вероятно 9) | см. §5, пункт про усечение окна |
| Миграции | `db/migrations/*.sql` (36 файлов) | CREATE + **8** явных `ALTER TABLE line ADD COLUMN` + `parent_line_id` (0035) = **9** добавлений | 17 операций с `line` |
| Спецификация | `prototype-spec.md:228,248,522` | **37** (36 + `return_id`) | объявленные значения, не подсчёт |

Суммы: `36 + 6 + 2 = 44` (L+F+M по карте); `8 + 12 + 7 + 11 = 38`; `44 + 38 = 82` ✓ — карта сходится.
Целевая таблица: **36 из карты + 9 добавлений = 45** ✓ — сходится с Drizzle и с заголовком теста.

## 3. Полный список полей Drizzle `db/schema/line.ts` (таблица `line`, 45)

```
id, customerOrderId, supplierOrderId, receiptId, shipmentId, returnId, workOrderId,
parentLineId, operation, nomenclatureId, quantity, supplierId, supplierOfferId, batchId,
status, deleted, salePrice, coefficient, contractId, customerId, comment, orderDate,
internalOrderNumber, processId, processStep, serviceTypeId, urgency, territory, costPrice,
signedOriginal, normHours, executorId, issuedById, rrc, comment2, version, createdAt,
updatedAt, warehouseId, cellId, selfPickup, zoneId, deletedById, deletedAt, extraFlag
```

В том же файле лежат ещё 7 полей `line_fact` (`id, clientOrderNumber, factName, factQty,
vehiclePlate, factArticle, factUnit`) и 3 поля `line_mark` (`id, marked, markedById`) — их
**нельзя** включать в счёт `line` (это разные таблицы в одном файле схемы).

## 4. Добавления, подтверждённые миграциями (хронология)

| Migration | Операция | Поле |
|---|---|---|
| `0000_wealthy_alice.sql` | `CREATE TABLE "line"` | базовый набор |
| `0002_quick_bulldozer.sql` | `ALTER TABLE "line" ADD COLUMN` | `shipment_doc_id` |
| `0010_cynical_ben_grimm.sql` | ALTER ADD COLUMN | `return_id` |
| `0012_bored_hellion.sql` | ALTER ADD COLUMN | `work_order_id` |
| `0014_next_carnage.sql` | ALTER ADD COLUMN ×2 | `executor_id`, `issued_by_id` |
| `0020_loud_shotgun.sql` | ALTER ADD COLUMN | `coefficient` |
| `0025_misty_big_bertha.sql` | ALTER ADD COLUMN | `supplier_offer_id` |
| `0030_process_step.sql` | ALTER ADD COLUMN ×2 | `process_id`, `process_step` |
| `0035_stock_links.sql` | ALTER ADD COLUMN + FK | `parent_line_id` |

**`author_id` в миграциях для `line` отсутствует** — колонки нет ни в `CREATE`, ни в одном `ALTER`.

## 5. `ADDITIONS.line` в тесте

Извлечено **8** имён: `return_id, work_order_id, executor_id, issued_by_id, coefficient,
supplier_offer_id, process_id, process_step`.

**NOT_VERIFIABLE по девятому элементу:** окно извлечения (900 символов) могло обрезать массив;
по миграциям девятое добавление — `parent_line_id` (0035), и именно его нет в извлечённом списке.
Требуется точное чтение блока `ADDITIONS` целиком — в этом прогоне не выполнено.
Тест в заголовке заявляет «9 добавленных = 45», что согласуется с Drizzle и миграциями.

## 6. Спецификация §4.2 — устаревшее утверждение

| Строка `prototype-spec.md` | Утверждение |
|---|---|
| 21 | «`arm.line` = 82 столбца» |
| 36 | «`arm.line` — **82 столбца**, источник `information_schema.columns`» |
| 116, 131 | «82 столбца раскладываются на шесть групп» / «Полная карта 82 столбцов» |
| 228 | «`line` | **37** (36 + `return_id`)» |
| 248 | «Итог: `line` = **37** (36 из карты + 1 добавленный). Список добавленных закрытый» |
| 522 | «`arm.line` столбцов 82 → **≤ 37** (36 из карты + `return_id`)» |

**Вывод:** «список добавленных закрытый» перестал быть верным: после `return_id` в `line` были
добавлены ещё восемь полей (`work_order_id`, `executor_id`, `issued_by_id`, `coefficient`,
`supplier_offer_id`, `process_id`, `process_step`, `parent_line_id`), и **`shipment_doc_id`**
в `0002`. Спецификация описывает состояние на момент `0002/0010`, а не текущее.

## 7. Выявленные противоречия

| # | Противоречие | Источник | Статус |
|---|---|---|---|
| 1 | §4.2 говорит 37, Drizzle и миграции дают 45 | `prototype-spec.md:248` против `db/schema/line.ts` + 9 `ALTER` | **CONFIRMED** (спецификация устарела) |
| 2 | Тест требует `L + F + M = 45`, а карта даёт 44 | `tests/unit/schema.test.ts:122` против `db/map.json` | **CONFIRMED** (смешение «столбцы таблицы» и «метки карты») |
| 3 | `MARKERS − 45 = 38` предполагает 83 метки | `tests/unit/schema.test.ts:123` против 82 ключей карты | **CONFIRMED** (арифметика теста не сходится: 82 − 45 = 37) |
| 4 | `shipment_doc_id` есть в миграции `0002`, но в Drizzle-списке его нет | `0002_quick_bulldozer.sql` против `db/schema/line.ts` | **PARTIAL** — вероятно переименование (`shipmentId`/`shipment_doc_id`); требуется сверка маппинга колонок |
| 5 | `author_id` нет у `line`, но ошибка БД упоминает его | миграции против `test-full.log` | **NOT_VERIFIABLE** (источник SQL не найден — см. RCA-2.1/2.2) |

## 8. Нормативный источник — обоснование

1. **Миграции** — единственная полная и воспроизводимая история физической схемы: `CREATE TABLE line`
   плюс девять `ALTER TABLE line ADD COLUMN`. Итог: **45**.
2. **Drizzle-схема** (`db/schema/line.ts`) — фактическая модель приложения; независимый подсчёт дал
   те же **45** полей. Совпадение двух независимых источников делает 45 доказанным.
3. **`db/map.json`** — карта **исходной** `arm.line` (82 столбца) и назначения переноса; она по
   определению не содержит добавленных полей, поэтому её `L+F+M = 44` — не число столбцов целевой
   таблицы, а число перенесённых по метке.
4. **§4.2** — проектное решение, зафиксированное до восьми последующих изменений; как источник
   факта о текущей схеме **устарела**, но остаётся источником **намерения** (что считать добавлением).

**Источник истины по количеству: миграции + Drizzle = 45.**
Не выбираю 45 «по большинству»: выбор обоснован совпадением двух независимых технических
источников и хронологией миграций.

## 9. Итоговый статус

**RCA-2.3 = CONFIRMED (с одним NOT_VERIFIABLE пунктом).**

- Карта: 82 ключа, маркеры L36 F6 M2 V8 D12 R7 ✗11 — пересчитано независимо.
- Drizzle `line`: **45** полей — пересчитано по физическим полям (без `line_fact`/`line_mark`).
- Миграции: **9** добавлений + `shipment_doc_id` — прочитаны все 36 файлов в части `line`.
- §4.2: 37 — устарело; расхождение 37/45 объяснено.
- ADDITIONS: 8 имён извлечено, девятое (`parent_line_id`) — NOT_VERIFIABLE по полноте извлечения.
- `author_id` у `line` нет ни в миграциях, ни в Drizzle.

## 10. Что требуется для устранения расхождений (без исправлений)

1. **Владельцу проекта — решение:** привести §4.2 в соответствие с фактом (45 = 36 + 9) либо
   обосновать сохранение 37 как нормативного и тогда пересмотреть реализацию.
2. Точное чтение блока `ADDITIONS` в `tests/unit/schema.test.ts` (9 элементов?) и решение по
   тесту, который смешивает `44` (метки карты) и `45` (столбцы таблицы).
3. Проверка маппинга `shipment_doc_id` ↔ `shipmentId` (переименование или двойное поле).
4. Отдельный этап RCA-3 — привязка 50 FAIL к K1/K2 и расследование `author_id`/UUID.
5. Учесть ранее найденное отдельно: у роли `municipality` **нет** учётной записи в
   `db/seed/templates/users.sql` (4 пользователя на 5 ролей).

Никаких изменений в код, тесты, схему, миграции и сиды не вносилось.
