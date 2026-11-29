# 02 — Migration impact (переход к целевой структуре)

**Проект:** Vitauto · **Контур:** `proto/` · **Основание:** `88cdba3cf90fef90634d8268707b3724daa5cad7`.
**Тип документа:** проект перехода. **Миграции не создавались, SQL не выполнялся, данные не менялись.**
Все приведённые запросы — проектные; ни один из них не запускался.

**Действующая фактическая база (для сверки):** 36 таблиц, 36 миграций (`db/migrations/0000…0035`),
10 FK, 3 CHECK, 1 UNIQUE, 2 триггера, 3 представления. Миграции только «вверх»; откатов нет,
вместо них пересоздание базы (`db/migrate.ts:10-11`, `db:reset` — `package.json:15`).

**Целевое состояние:** 42 таблицы (+6), 2 новых представления и изменение `line_view`,
3 новых триггера-стража, 14 новых FK, 26 новых CHECK, 12 обычных индексов и 8 уникальных объектов.

---

## 1. Принципы перехода

1. **Только аддитивные изменения** `[ОГР]`: ни одна таблица, колонка или связь не удаляется и не
   переименовывается (`02-target-database.md` §10).
2. **Сначала структура, потом данные, потом читатели, потом писатели.** Существующий код должен
   продолжать работать на каждом шаге: новые колонки nullable или с DEFAULT, новые таблицы не
   требуются старым обработчикам.
3. **Обратная совместимость через зеркала** `[ПРЕДЛ]`: `line.supplier_order_id`, `line.receipt_id`
   остаются и обновляются вместе с новыми сущностями.
4. **Ни одного триггера с бизнес-логикой** `[АРХ]`: добавляются только стражи неизменяемости.
5. **Каждый шаг идемпотентен** (повторный запуск не меняет результат) — как существующий
   `bun run db:migrate` `[АРХ]`.
6. **Резервная копия обязательна** до применения на любом стенде, кроме локального
   пересоздаваемого (`scripts/backup.ts`, `jobs-backup.ts:21-23`).

---

## 2. Шаги перехода

### Шаг 1. Расширение `line`, `car`, `payment_form`

| Что | Детали |
|---|---|
| DDL | `02-target-database.md` §6.1, §6.2 (4 колонки `line`, 2 колонки `car`, 2 колонки `payment_form`, 6 индексов) |
| Данные | перенос не требуется: все колонки NULL/DEFAULT |
| Зависимости | нет |
| Риск | **конфликт с закрытым списком добавлений**: `tests/unit/schema.test.ts:52-61` требует ровно 9, станет 13. Тест должен быть обновлён в этом же шаге (согласование — Q-33) |
| Дополнительно | в этом же шаге устраняется дефект DEF-2 обследования (`parent_line_id` не внесён в `ADDITIONS`, арифметика `L+F+M`) — иначе гейт этапа 1 остаётся красным |
| Проверка | `bun run arch`; `bun test tests/unit` — 0 падений |
| Восстановление | удаление колонок (обратная миграция не пишется; на стенде — `db:reset`) |

### Шаг 2. `supplier_order`: `sent_at`, `closed_at`

| Что | Детали |
|---|---|
| DDL | 2 колонки, обе NULL |
| Данные | **backfill `sent_at`**: `UPDATE supplier_order SET sent_at = date WHERE status IN ('confirmed','received')` — обоснование: до появления состояния `sent` факт отправки выражался подтверждением `[ПРЕДЛ]` |
| Данные | `closed_at` не заполняется: вычисляется заново по строкам (шаг 3) |
| Риск | существующий `status='received'` теряет смысл; читатели (`src/supplier-orders.ts:52`, `src/domain/supplier-order-state.ts:28-33`) продолжают работать до шага 8 |
| Проверка | число строк с `sent_at IS NOT NULL` = число заказов с legacy-статусами `confirmed|received` |

### Шаг 3. Создание `supplier_order_line` и перенос строк заказов

| Что | Детали |
|---|---|
| DDL | таблица + 2 индекса + 4 CHECK + 2 FK (`02-target-database.md` §2) |
| Backfill | одна строка на каждую `line` с `supplier_order_id IS NOT NULL AND NOT deleted` |

**Правила backfill `[ПРЕДЛ]` (требуют утверждения — Q-36):**

| Поле | Правило | Обоснование |
|---|---|---|
| `supplier_order_id` | из `line.supplier_order_id` | `[АРХ]` |
| `line_id` | `line.id` | `[АРХ]` |
| `ordered_qty` | `coalesce(line.quantity, 0)`; строки с нулём **не переносятся** | `[БТ §1.2.8]`; CHECK `> 0` |
| `confirmed_qty` | `ordered_qty`, если заказ в статусе `confirmed`/`received`; иначе `0` | `[АРХ]` до сих пор подтверждение было документным (`src/supplier-orders-flow.ts:101-102`) — иначе обязательство «потеряется» |
| `refused_qty` | `0` | отказов в legacy не было |
| `delivered_qty` | `sum(receipt_line.qty)` по этому `line_id`, если приёмка `posted` (после шага 4); до него — `0`, затем уточняется | `[АРХ]` `line.receipt_id` + `receipt.posted` |
| `ordered_qty` vs `confirmed_qty` | CHECK `confirmed_qty ≤ ordered_qty` выполняется по построению | — |
| `due_date` | `supplier_order.receipt_date`, если заполнена | единственная дата в legacy `[АРХ]` |
| `state` | вычисляется по значениям (см. `03-state-machines.md` §1) | — |
| `closed_at` | по условию завершения (`04` §5) | `[БТ §4.1.2]` |

**[ВЫВОД] Риск backfill:** правило `confirmed_qty = ordered_qty` для legacy-заказов — это
**допущение** о том, что документное подтверждение означало полное подтверждение. Альтернатива —
`confirmed_qty = 0` с последующим ручным подтверждением. Обе вынесены в Q-36.

### Шаг 4. Создание `receipt_line` и перенос строк приёмок

| Что | Детали |
|---|---|
| DDL | таблица + 2 индекса + UNIQUE + 2 CHECK + 4 FK |
| Backfill | одна строка на каждую `line` с `receipt_id IS NOT NULL`: `receipt_id` ← `line.receipt_id`, `nomenclature_id` ← `line.nomenclature_id`, `line_id` ← `line.id`, `supplier_order_line_id` ← соответствующая `supplier_order_line.id`, `qty` ← `line.quantity`, `price` ← `line.cost_price`, помещение ← `line.warehouse_id/cell_id/batch_id` |
| Пропуск | строки без `nomenclature_id` не переносятся (движение по ним не создавалось: `src/receipts-flow.ts:99`) |
| `is_excess` | `false` для всех существующих приёмок: излишков в legacy не было |
| `approval_status` | `not_required` |
| Проверка | `count(receipt_line) = count(line where receipt_id is not null and nomenclature_id is not null and not deleted)` |

**[ОГР]** Порядок обязателен: шаг 4 зависит от шага 3 (ссылка `supplier_order_line_id`).

### Шаг 5. Создание `supplier_order_event` + миграционное вскрытие `opening`

| Что | Детали |
|---|---|
| DDL | таблица + 3 индекса (включая UNIQUE частичный) + 5 CHECK + 4 FK |
| Данные | по одной записи `kind='opening'` на каждую `supplier_order_line`, где `confirmed_qty > 0` **или** `delivered_qty > 0`: `reason='перенос начального состояния'`, `author_id = supplier_order.author_id` |
| Триггеры | создаются **после** backfill (иначе immutability-триггер заблокирует вставки не требуется — он блокирует UPDATE/DELETE, но порядок всё равно фиксируется для ясности) |
| Проверка | INV-02: для каждой строки `confirmed_qty = Σ(confirm)+Σ(reconfirm)−Σ(refuse)+Δ(correction)+opening(confirmed)` |

### Шаг 6. `document_lock`

| Что | Детали |
|---|---|
| DDL | `CREATE UNLOGGED TABLE` + PK + UNIQUE + CHECK |
| Данные | нет |
| Инфраструктура | очистка при старте сервера (`DELETE FROM document_lock`) и добавление `sid` в сессию (Q-32) |
| Проверка | после перезапуска сервера `count(document_lock) = 0` |

### Шаг 7. `upd`, `upd_line`

| Что | Детали |
|---|---|
| DDL | 2 таблицы + 2 уникальных/частичных индекса + 3 FK + 3 CHECK |
| Данные | перенос не требуется: сущности в legacy-модели прототипа нет (была только карта `db/map.json:75-76`) |
| Открытые вопросы | Q-34 (частичный УПД), Q-35 (объединение заказов) — до ответа таблицы создаются, но обработчики не проектируются к реализации |

### Шаг 8. Представления и переключение читателей

| Что | Детали |
|---|---|
| DDL | `supplier_order_line_view`, `supplier_order_view`; пересоздание `line_view` (`DROP VIEW` + `CREATE VIEW` — прецедент `db/migrations/0020_loud_shotgun.sql:7`, `:12`) |
| Код | переключение читателей: `line_view.saleSum`/`costSum` приводятся к правилу нормо-часов (DEF-6); `line_view` получает `extra_flag` (DEF-3) и новые колонки |
| Порядок | сначала представление, потом код: старый код продолжает работать, пока не переключён |
| Риск | **размножение строк**: добавление колонок только скалярными подзапросами или JOIN к 1:1 (`database-dictionary.md` §3.1); тест «число строк `line_view` = число строк `line`» обязателен |
| Проверка | `tests/integration/views.test.ts` обновляется на новое число колонок (было 50) |

### Шаг 9. Сужение семантики `supplier_order.status` и переключение писателей

| Что | Детали |
|---|---|
| Код | `POST /supplier-orders/{id}/confirm|receive` заменяются построчными операциями; документное подтверждение становится недопустимым |
| Данные | `UPDATE supplier_order SET status='sent' WHERE status IN ('confirmed','received')`; `closed_at` проставляется по условию шага 3 |
| Совместимость | старые API-маршруты либо удаляются (отдельное решение — Q-38), либо возвращают 409 с объяснением |
| Риск | ломаются тесты, проверяющие документное подтверждение: `tests/integration/purchase.test.ts`, `e2e/processes.spec.ts` |
| Проверка | тестовая матрица `10-target-test-matrix.md`, группы REG и API |

---

## 3. Что требует переноса данных (сводно)

| Данные | Объём (оценка) | Источник | Правило |
|---|---|---|---|
| строки заказов поставщику | по числу `line.supplier_order_id IS NOT NULL` | `line` | шаг 3 |
| строки приёмок | по числу `line.receipt_id IS NOT NULL` | `line` + `receipt` | шаг 4 |
| начальные обязательства | по числу перенесённых строк с `confirmed_qty > 0` | `supplier_order.status` | шаг 3 + 5 |
| даты поставки | по числу непустых `supplier_order.receipt_date` | `supplier_order` | шаг 3 |
| моменты отправки | по числу заказов с legacy-статусами | `supplier_order` | шаг 2 |

**[НЕИЗВЕСТНО]** Точные объёмы: содержимое БД не обследовалось (соединение не открывалось).
Косвенная оценка из отчётов: ≈58 заказов поставщику, 52 приёмки, 79 строк
(`reports/pre-demo-final/04-demo-data.md:32`, `08-final-go-no-go.md:34`) — это данные витрины,
а не текущего стенда.

---

## 4. Влияние на существующие ограничения и «узкие места» данных

| Ограничение | Проблема при backfill | Решение |
|---|---|---|
| `car_plate_norm_uniq` (unique partial) | возможны дубли госномеров в `car_attribute` | перед шагом 1 — отчёт о дублях; нормализация и разбор конфликтов вручную (Q-39) |
| `car_vin_norm_uniq` | возможны пустые/дублирующиеся VIN | NULL не участвует в частичном индексе |
| `supplier_order_line.line_id UNIQUE` | одна строка не может быть в двух заказах поставщику — сейчас это возможно теоретически | перед шагом 3 — проверка «строк с более чем одним заказом»; при обнаружении — ручной разбор |
| `supplier_order_line.ordered_qty > 0` | строки с `quantity = 0` или NULL | не переносятся в обязательство (остаются в `line`) |
| `delivered_qty ≤ confirmed_qty` | если приёмок больше, чем подтверждено (legacy подтверждение документа) | правило backfill: `confirmed_qty ≥ delivered_qty`, т.е. `confirmed_qty = greatest(ordered_qty_legacy, delivered)` `[ПРЕДЛ]` |
| `receipt_line UNIQUE (receipt_id, line_id)` | дубли невозможны по определению | — |

---

## 5. Проверочные запросы (проектные; выполняются на этапе реализации)

```sql
-- P1. Полнота переноса строк заказов поставщику
SELECT (SELECT count(*) FROM line WHERE supplier_order_id IS NOT NULL AND NOT deleted) AS legacy,
       (SELECT count(*) FROM supplier_order_line)                                     AS target;

-- P2. Инвариант INV-02: проекция = сумма событий (для каждой строки)
SELECT sol.id, sol.confirmed_qty,
       coalesce(sum(CASE e.kind WHEN 'confirm' THEN e.qty WHEN 'reconfirm' THEN e.qty
                                WHEN 'refuse'  THEN -e.qty WHEN 'correction' THEN e.qty
                                WHEN 'opening' THEN sol.confirmed_qty ELSE 0 END), 0) AS from_events
FROM supplier_order_line sol LEFT JOIN supplier_order_event e ON e.supplier_order_line_id = sol.id
GROUP BY sol.id, sol.confirmed_qty
HAVING sol.confirmed_qty <> coalesce(sum(CASE e.kind WHEN 'confirm' THEN e.qty WHEN 'reconfirm' THEN e.qty
                                WHEN 'refuse'  THEN -e.qty WHEN 'correction' THEN e.qty
                                WHEN 'opening' THEN sol.confirmed_qty ELSE 0 END), 0);

-- P3. Инвариант: приёмка не превышает обязательство
SELECT rl.id FROM receipt_line rl JOIN supplier_order_line sol ON sol.id = rl.supplier_order_line_id
WHERE rl.qty > sol.confirmed_qty - sol.delivered_qty + rl.qty;   -- ожидается 0 строк

-- P4. Размножение строк представления
SELECT (SELECT count(*) FROM line_view) AS view_rows,
       (SELECT count(*) FROM line WHERE NOT deleted) AS line_rows;  -- должны совпасть

-- P5. Дубли госномеров (перед уникальным индексом)
SELECT plate_norm, count(*) FROM car WHERE plate_norm IS NOT NULL AND deleted_at IS NULL
GROUP BY plate_norm HAVING count(*) > 1;
```

**P2 — проверка на согласованность, а не на исправление** `[ПРЕДЛ]`: при расхождении строки
блокируются для операций до ручного разбора. Автоматическое «лечение» проекций запрещено:
это скрыло бы ошибку.

---

## 6. Риски перехода

| # | Риск | Проявление | Снижение |
|---|---|---|---|
| M-1 | Допущение о полном подтверждении legacy-заказов | завышенное обязательство у старых заказов | Q-36; отчёт P1 перед backfill; возможность ручной правки событием `correction` после запуска |
| M-2 | Расхождение проекций и событий после backfill | INV-02 нарушен | запись `opening` на строку (шаг 5) + проверка P2 |
| M-3 | Долгие транзакции backfill | блокировки на `line` | выполнять пакетами; объём мал (десятки строк), но правило фиксируется |
| M-4 | Дубли госномеров | отказ создания уникального индекса | P5 до шага 1, ручной разбор |
| M-5 | Строки с `quantity ≤ 0` | отказ CHECK `ordered_qty > 0` | фильтр при переносе; такие строки в обязательство не попадают |
| M-6 | `line.supplier_order_id` и `supplier_order_line.supplier_order_id` расходятся | два источника истины | инвариант INV-01 + тест; обновление в одной транзакции |
| M-7 | Обновление существующих тестов | «зелёный» набор ломается намеренно | изменения тестов перечислены в `09-compatibility-impact.md` §7 и `10-target-test-matrix.md` |
| M-8 | Отсутствие отката | ошибка миграции необратима | резервная копия до применения (`scripts/backup.ts`); на dev — `db:reset` |
| M-9 | Триггеры неизменяемости мешают backfill | вставка после создания триггеров | порядок: backfill → триггеры |

---

## 7. Совместимость порядка применения и существующих гейтов

| Гейт `[АРХ]` | Как затрагивается |
|---|---|
| `bun run db:migrate` идемпотентен | новые шаги оформляются отдельными файлами `00NN_*.sql`; идемпотентность через `IF NOT EXISTS`/`DO $$ … EXCEPTION` |
| `bun run arch` (≤200 строк, ≤5 экспортов) | новые модули проектируются мелкими (`09-compatibility-impact.md` §5) |
| `tests/unit/schema.test.ts`, `tests/integration/schema-db.test.ts` | требуют обновления закрытого списка (шаг 1) |
| `tests/integration/views.test.ts` | требует обновления числа колонок `line_view` (шаг 8) |
| `grep onec` = 0, `grep odata` = 0 | не затрагивается |

---

## 8. Что в этом документе является предположением

**[ПРЕДЛ]** (требует утверждения, см. `11-decisions-required.md`):
Q-33 (расширение списка добавлений `line`), Q-36 (правило backfill обязательства),
Q-37 (миграционные события `opening`), Q-38 (судьба legacy-маршрутов подтверждения),
Q-39 (разбор дублей госномеров), Q-32 (`sid` сессии).

**Ни один шаг перехода не выполнен.** SQL-фрагменты в §5 — проектные тексты для этапа реализации.
