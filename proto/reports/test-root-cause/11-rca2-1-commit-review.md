# 11 · RCA-2.1: проверка коммита `06bf82c4` и уточнение K1/K2

READ-ONLY. Исходный код, тесты, схема и данные не изменялись.

## 1. Исходный HEAD и проверенный commit

| Параметр | Значение |
|---|---|
| HEAD | `06bf82c4b5f8c36c7f8afac3b91715ef66583f23` — **совпадает** с заданием |
| Ветка | `master`, `## master...origin/master` (расхождений с origin не показано) |
| Родитель коммита | `99c28c449ced3db6d3f307adb4192aa85b3e748f` |
| Автор/коммиттер | `Your Name <you@example.com>` — **placeholder-метаданные** (замечание, конфигурация Git не менялась) |
| Дата | Sat Nov 28 19:09:48 2026 +0300 |

## 2. Содержимое коммита

```
13-js-literal-parser-audit.md                  |  75 ++++++++++
16-sql-parser-stabilization.md                 | 104 +++++++++++++-
reports/admin-full-control/tools/sql-parse.ts  |   2 +-
test-root-cause/09-fail-investigation-50.md    | 144 +++++++++++++++++
test-root-cause/10-rca2-root-causes.md         | 159 +++++++++++++++++++++
5 files changed, 482 insertions(+), 2 deletions(-)
```

| Вопрос | Ответ |
|---|---|
| Файлов всего | **5** |
| Из них в `proto/src/`, `proto/tests/`, `proto/db/` | **0** |
| Отчёты | 4 файла (`13-…`, `16-…`, `09-…`, `10-…`) |
| Исполняемый код | **1 строка** в `tools/sql-parse.ts` — правка `isIdent()` (принятый I.8) |
| Миграции / SQL-сиды / схема / фикстуры | **не затронуты** |

**Вывод:** коммит `06bf82c4` («pre-demo-fix») **не менял приложение** — только отчёты и одну строку
аудиторского инструмента. На 50 FAIL он повлиять не мог; тесты и исходный код в нём отсутствуют.

## 3. K1 — расследование `author_id`

### 3.1 Контракт `doc-author.ts` — гипотеза RCA-2 **опровергнута (REFUTED)**

```
src/doc-author.ts
 24: export type DocumentTable = (typeof TABLES)[number];      ← ЗАКРЫТОЕ объединение имён таблиц-документов
 32: export async function checkDocAuthor(
 34:   table: DocumentTable,                                   ← параметр ограничен типом, `line` в него не входит
 41: const r = await pool.query(… `select author_id from ${table} where id = $1` …)
 47: return checkAuthor(c, r.rows[0]!.author_id);
```

Фактические вызовы, найденные в `src/`:

| Файл | Строка | Вызов |
|---|---:|---|
| `src/receipts-flow.ts` | 149 | `await checkDocAuthor(c, 'receipt', id)` |
| `src/returns-flow.ts` | 13 | импорт `checkDocAuthor` (вызов — за пределами первых найденных строк) |
| `src/orders-edit.ts` | 69 | `checkAuthor(c, current.rows[0]!.author_id)` — другая функция, таблица не `line` |

**Ответы на вопросы задания:**
1. Может ли `checkDocAuthor()` получить `line` штатным типизированным вызовом? — **Нет**: параметр ограничен `DocumentTable`.
2. Есть ли реальный вызов `checkDocAuthor(c, 'line', …)`? — **Не найден**.
3. Есть ли обход через `as`/динамическую переменную? — **Не найден** в прочитанных фрагментах (полный поиск по всем вызовам не завершён).
4. Какие таблицы передаются фактически? — подтверждён `'receipt'`; остальные вызовы не перечислены полностью.

### 3.2 Где `author_id` встречается рядом с вставками

| Файл | Строка | Что видно |
|---|---:|---|
| `src/import-paste.ts` | 65 | `organization_id, total, author_id)` — список колонок **документа**, не `line` (строка 74 — уже `insert into line (…)` без `author_id` в видимой части списка) |
| `src/import-paste.ts` | 74 | `insert into line (customer_order_id, operation, status, quantity, order_date, …` |
| `src/imports.ts` | 101 | `insert into line (customer_order_id, operation, status, customer_id, contract_id, order_date) …` |
| `src/imports.ts` | 118 | `insert into line_mark (id, marked) values ($1, false)` |

Всего упоминаний `author_id` в `proto/`: **46** (`src/` 24, `tests/` 14, `db/migrations/` 8) — по данным RCA-2.
Колонка есть у документов; в `line` её нет ни в одной миграции.

### 3.3 Вердикт K1

| Утверждение | Статус |
|---|---|
| `doc-author.ts` вызывает `author_id` для `line` | **REFUTED** (тип `DocumentTable` и найденные вызовы этого не допускают) |
| Существует обращение к `line.author_id` в `src/` | **NOT_VERIFIABLE** — конкретный SQL не найден; похоже, обращение идёт из тестов/фикстур (в `tests/` 14 упоминаний, не исследованы в этом прогоне) |
| Ошибка `column "author_id" of relation "line" does not exist` | **NOT_VERIFIABLE** — источник не установлен; stack trace в прочитанной части лога не показывает точку вызова |
| `uuid: "undefined"` — следствие `author_id` | **HYPOTHESIS** — отдельная цепочка не прослежена |

## 4. K2 — уточнение (частично)

Подтверждено по коду `tests/unit/schema.test.ts` (см. RCA-2, строки 71–76, 83, 122–123):

- разметка §4.2 (L36 F6 M2 V8 D12 R7 ✗11 = 82) подтверждается **проходящим** тестом строки 71;
- `L + F + M = 44`, а не 45; `V + D + R + ✗ = 38`;
- строка 123 (`MARKERS − 45 = 38`) требует **83** метки.

**Не завершено в этом прогоне** (помечаю NOT_VERIFIABLE, а не «подтверждено»):
- независимый пересчёт по `proto/db/map.json` (структура файла не читалась);
- сверка `ADDITIONS.line` по именам;
- фактическое число полей `line` в Drizzle-схеме (`proto/db/schema/line.ts`);
- `ALTER TABLE line` по миграциям как текст;
- утверждение спецификации «36 + 1 = 37» против «36 + 9 = 45».

Поэтому прежний вывод RCA-2 — «45 = 44 перенесённых + 1 добавление» — остаётся **PROBABLE**, а не
CONFIRMED: арифметическое противоречие (44 против 45 и 82 против 83) **доказано**, но какая из
величин первична — **нет**.

## 5. Проверка утверждений старого RCA-2

| Утверждение старого RCA-2 | Проверка | Новый статус | Доказательство |
|---|---|---|---|
| `doc-author.ts` формирует запрос `author_id` для `line` | тип параметра `DocumentTable`; найденные вызовы — `'receipt'` | **REFUTED** | `src/doc-author.ts:24,34,149` |
| `line` = 44 перенесённых + 1 добавление = 45 | арифметика 36+6+2=44 верна; происхождение 45 не доказано | **PROBABLE** | `tests/unit/schema.test.ts:71–76,83,122–123` |
| UUID `"undefined"` — следствие `author_id` | не прослежено | **HYPOTHESIS** | — |
| Разметка: L36 F6 M2 V8 D12 R7 ✗11 = 82 | подтверждено проходящим тестом, но независимый пересчёт по `db/map.json` не сделан | **PROBABLE** | строка 76 |

Старый отчёт `10-rca2-root-causes.md` **не перезаписывался**.

## 6. Что остаётся NOT_VERIFIABLE

1. SQL-операция, из-за которой PostgreSQL видит `author_id` у `line` (источник — вероятно тесты).
2. Происхождение `undefined` в параметре UUID.
3. Число полей `line` по Drizzle, по миграциям и по спецификации (§4.2) — требуется пересчёт.
4. Состав `ADDITIONS.line` и пересечение с картой.
5. Классификация K3–K6 (в этом прогоне не рассматривались).

## 7. Следующий диагностический шаг

1. `grep -n 'author_id' proto/tests/**/*.ts` — найти все обращения тестов и определить, в какой
   INSERT/UPDATE `line` попадает колонка `author_id`.
2. Прочитать `proto/db/schema/line.ts` и посчитать поля; сравнить с `ADDITIONS.line` из
   `tests/unit/schema.test.ts` и с разметкой `db/map.json`.
3. Прочитать миграции `line` как текст: найти все `ALTER TABLE line` и первоначальный `CREATE`.
4. Сверить §4.2 `prototype-spec.md` (36 + 1 = 37?) с фактическим составом.
5. Только после этого формулировать план исправлений.

## 8. Ограничения

`src/`, `tests/`, `db/schema/`, миграции, SQL-сиды, фикстуры и ожидания **не изменялись**;
SQL не выполнялся; БД не подключалась; миграции и seed не запускались; полный набор тестов
не запускался; API, маршруты и HTML не менялись; `commit`/`push`/`merge`/`rebase`/`reset`/
`checkout`/`restore` не выполнялись. Изменён только этот отчёт.
