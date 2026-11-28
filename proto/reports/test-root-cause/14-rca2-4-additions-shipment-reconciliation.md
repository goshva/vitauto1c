# 14 · RCA-2.4: точная сверка `ADDITIONS.line` и `shipment_doc_id`

READ-ONLY. Изменён только этот отчёт.

## 1. `ADDITIONS.line` — полный состав (читан целиком)

`tests/unit/schema.test.ts`, блок `ADDITIONS`:

```ts
ADDITIONS: Record<string, string[]> = {
  line: ['return_id', 'work_order_id', 'executor_id', 'issued_by_id', 'coefficient',
    'supplier_offer_id',
    'process_id', 'process_step'],
};
```

| Проверка | Результат |
|---|---|
| Элементов в `ADDITIONS.line` | **8** (не 9) |
| Список | `return_id`, `work_order_id`, `executor_id`, `issued_by_id`, `coefficient`, `supplier_offer_id`, `process_id`, `process_step` |
| Дубликаты | **нет** |
| Присутствует ли `parent_line_id` | **НЕТ** |
| Присутствует ли `shipment_doc_id` | **НЕТ** |
| Прочие таблицы в `ADDITIONS` | не обнаружены (в блоке только `line`) |

**Вывод: массив содержит ровно 8 элементов.** Девятое добавление — `parent_line_id`
(миграция `0035_stock_links.sql`) — в реестр `ADDITIONS.line` **не внесено**, хотя колонка
существует и в миграциях, и в Drizzle. Это и есть причина, по которой 36 + 8 = 44, а таблица
имеет 45 столбцов.

## 2. `shipment_doc_id` — судьба поля

### Миграция `0002_quick_bulldozer.sql` (файл целиком, 1 строка)

```sql
ALTER TABLE "line" ADD COLUMN "shipment_doc_id" uuid;
```

Тип `uuid`, без `NOT NULL`, без `DEFAULT`, индекс и FK в этой миграции **не создаются**.

### Что произошло дальше

| Проверка | Результат |
|---|---|
| `RENAME COLUMN` для `line` | **не найдено** (единственный `RENAME COLUMN` в 36 миграциях — `0028_audit_details.sql:14`, и он про `audit_log.extra → details`) |
| `DROP COLUMN` | **не найдено** ни в одной миграции |
| Повторное добавление | **не найдено** |
| FK/индексы на `shipment_doc_id` | не найдены; колонка используется в JOIN: `0006_line_view.sql:143` и `0020_loud_shotgun.sql:87` — `LEFT JOIN shipment sh ON sh.id = l.shipment_doc_id` |
| Drizzle | `db/schema/line.ts:32` → **`shipmentId: uuid('shipment_doc_id')`** |
| `db/map.json` | упоминает `shipment` **3** раза (в исходной карте — под своим именем) |
| `ADDITIONS.line` | `shipment` **не упоминается** |

**Вывод (CONFIRMED):** `shipment_doc_id` — это **одно и то же физическое поле**; переименования
не было. Различие только в именах: **физическое SQL-имя `shipment_doc_id`**, свойство Drizzle
**`shipmentId`**. Это стандартный маппинг Drizzle (`property: type('sql_name')`), а не расхождение.

Дополнительно: `shipment_doc_id` **не входит ни в `ADDITIONS.line`, ни в счёт 36 из карты** —
то есть по этому полю источник переноса в реестре добавлений **не задекларирован**
(статус: **NOT_VERIFIABLE** для вопроса «какой метке карты оно соответствует», поскольку
`db/map.json` упоминает `shipment` 3 раза без прямой привязки к имени колонки).

## 3. Пересчёт схемы `line` по физическим именам

| Источник | Состав | Кол-во |
|---|---|---:|
| `CREATE TABLE "line"` (`0000_wealthy_alice.sql`) | базовый набор | 36 |
| `ADDITIONS.line` (тест) | `return_id`, `work_order_id`, `executor_id`, `issued_by_id`, `coefficient`, `supplier_offer_id`, `process_id`, `process_step` | **8** |
| Миграции, добавления вне ADDITIONS | `shipment_doc_id` (0002), `parent_line_id` (0035) | 2 |
| Drizzle `line` | 45 свойств, включая `shipmentId → shipment_doc_id` и `parentLineId → parent_line_id` | **45** |

### Арифметика (все варианты проверены)

```
36 (карта, метка L) + 8 (ADDITIONS) + 1 (parent_line_id, вне ADDITIONS) = 45  ✅
36 + 9 (заявленное в тесте «9 добавленных»)                             = 45  ✅
L + F + M по карте = 36 + 6 + 2 = 44                                    ≠ 45  ❌ (ошибка теста)
MARKERS − 45 = 82 − 45 = 37                                            ≠ 38  ❌ (ошибка теста)
```

**Формула 36 + 9 = 45 подтверждается по физическим именам**, но «9 добавленных» в тесте
не совпадает с содержимым `ADDITIONS.line` (где их 8): девятое — `parent_line_id` — не
задекларировано, а `shipment_doc_id` не входит ни в одно из двух слагаемых.

## 4. Ответы на вопросы задания

1. **Полный ли `ADDITIONS.line` и соответствует ли миграциям?** — Массив прочитан целиком: 8
   элементов без дублей. Миграциям он соответствует **частично**: `parent_line_id` (0035) и
   `shipment_doc_id` (0002) в нём отсутствуют.
2. **`shipment_doc_id` — переименованный `shipment_id`, отдельный столбец или расхождение?** —
   **Ни то, ни другое:** это физическое имя колонки, которой в Drizzle соответствует свойство
   `shipmentId` (`db/schema/line.ts:32`). Переименований и удалений в истории миграций нет.
3. **Подтверждается ли 36 + 9 = 45 по физическим именам?** — **Да** (при девятом добавлении =
   `parent_line_id`), но реестр `ADDITIONS` содержит 8, поэтому формула «36 + ADDITIONS» даёт 44.
4. **Есть ли основания менять тесты `schema.test.ts:122–123`?** — **Да, основания доказаны:**
   – строка 122 сравнивает сумму меток трёх РАЗНЫХ таблиц (`L` — 36 столбцов `line`, `F` — 6
     `line_fact`, `M` — 2 `line_mark`; итого 44) с числом столбцов целевой `line` (45);
   – строка 123 предполагает 83 метки: `82 − 45 = 37 ≠ 38`.
   Решение об изменении тестов принимает владелец; я их **не менял**.
5. **Какие изменения планировать (без выполнения)?** —
   а) привести проверку к разложению **L(36) + ADDITIONS(8) + parent_line_id(1) = 45**;
   б) внести `parent_line_id` в `ADDITIONS.line` (тогда 36 + 9 = 45 станет верным и через реестр);
   в) определиться с учётом `shipment_doc_id` — либо добавить его в реестр, либо явно указать,
      что это перенесённый из карты столбец (тогда 36 уже включает его);
   г) исправить арифметику строки 123 (37 вместо 38) либо обосновать 83-ю метку;
   д) привести §4.2 `prototype-spec.md` (37) в соответствие с фактом 45 — отдельным решением.

## 5. Итоговые статусы

| Пункт | Статус |
|---|---|
| Состав `ADDITIONS.line` (8 элементов, без дублей) | **CONFIRMED** |
| `parent_line_id` отсутствует в ADDITIONS | **CONFIRMED** |
| `shipment_doc_id` = физическое имя для Drizzle-свойства `shipmentId` | **CONFIRMED** |
| Переименование/удаление `shipment_doc_id` | **REFUTED** (в истории миграций нет) |
| Соответствие `shipment_doc_id` метке карты | **NOT_VERIFIABLE** (карта упоминает `shipment` без привязки к имени колонки) |
| Формула 36 + 9 = 45 | **CONFIRMED** (девятое — `parent_line_id`) |
| Ошибки теста в строках 122–123 | **CONFIRMED** |

## 6. Остающиеся неопределённости

1. Какому именно столбцу карты соответствует `shipment_doc_id` (нужна сверка имён в `db/map.json`
   с физическим именем; в этом прогоне не выполнена).
2. Признано ли 36 в тесте значением метки `L` или иной величиной — требуется решение владельца
   о нормативном разложении.
3. Полный перечень 50 FAIL и привязка к K1/K2 — отдельный этап (RCA-3).

Ничего в `src/`, `tests/`, `db/schema/`, миграциях, спецификации, карте и сидах не изменялось;
SQL не выполнялся; БД не подключалась; тесты, миграции и seed не запускались.


---

## Приложение (RCA-2.4, дополнение): сверка множеств по именам

Источники: `db/migrations/*.sql` (36 файлов), `db/schema/line.ts`, `tests/unit/schema.test.ts`, `db/map.json`.

| Показатель | Значение |
|---|---|
| Столбцов в `CREATE TABLE "line"` (0000) | 34 |
| `ALTER TABLE "line" ADD COLUMN` | 10 → `shipment_doc_id`, `return_id`, `work_order_id`, `executor_id`, `issued_by_id`, `coefficient`, `supplier_offer_id`, `process_id`, `process_step`, `parent_line_id` |
| `RENAME COLUMN` для `line` | 0 |
| `DROP COLUMN` для `line` | 0 |
| Итоговых физических имён по миграциям | **44** |
| Свойств Drizzle у `line` | **44** |
| Уникальных SQL-имён Drizzle | 44 |
| **В миграциях, но не в Drizzle** | нет |
| **В Drizzle, но не в миграциях** | нет |
| Элементов `ADDITIONS.line` | **8** |
| `ADDITIONS` вне Drizzle | нет |
| `ADDITIONS` вне миграций | нет |
| Ключи `db/map.json` про shipment | `shipment_date`, `shipment_doc_id`, `shipment_number` |
| Ключи `db/map.json` про parent | нет |

**Вывод:** множества физических имён миграций и Drizzle совпадают **полностью**.
`parent_line_id` в `ADDITIONS.line` отсутствует (8 элементов) — это и объясняет разницу 44 против 45.
