# 12 · A5.3 (завершение): класс WARNING, полнота разбора, A5 закрыт

**Инструмент:** `tools/sql-parse.ts` · SQL **не выполнялся**; SQL-сиды не изменялись.

## 1. Что исправлено в этом ходе

1. **Ошибка классификации** (была в A5.2): `нет списка колонок — сопоставление значений колонкам
   невозможно` давало `PASS` → теперь **BLOCKING → NOT_VERIFIABLE**.
2. **Классификация — таблица точных префиксов**, а не широкие регулярные выражения; каждое
   сообщение `parseInserts()` и `tokenize()` перечислено явно. Неизвестное сообщение → `UNKNOWN`
   → `NOT_VERIFIABLE` (неизвестная ошибка **не может** дать PASS).
3. **Класс `WARNING` стал достижимым.** Раньше он не использовался ни одним сообщением, поэтому
   строку «некритичное предупреждение → PASS_WITH_WARNINGS» подтвердить было нельзя. Добавлена
   диагностика: значение-выражение (`now()`, `coalesce(...)`, идентификатор) — **не литерал**,
   позиционная проверка такого значения невозможна, о чём файл сообщает предупреждением.
4. **Полнота разбора:** `fileStatus(lex, stmt, inserts, insertsInText)` — если в потоке токенов
   `INSERT` больше, чем разобрано операторов, файл получает `NOT_VERIFIABLE`. Слово `INSERT`
   в комментариях и строках не считается: счёт идёт по токенам лексера (`-- insert into fake …`
   и `'insert into fake …'` в токены не попадают).

## 2. Классификация диагностик

| Сообщение (точный префикс) | Класс | Статус файла |
|---|---|---|
| `нет списка колонок` | BLOCKING | NOT_VERIFIABLE |
| `не закрыт список колонок` | BLOCKING | NOT_VERIFIABLE |
| `после INSERT INTO нет имени таблицы` | BLOCKING | NOT_VERIFIABLE |
| `колонок N, значений M` | BLOCKING | NOT_VERIFIABLE |
| `VALUES без строк` | BLOCKING | NOT_VERIFIABLE |
| `незакрытая строка VALUES` | BLOCKING | NOT_VERIFIABLE |
| `незакрытый строковый литерал` / `блочный комментарий` / `dollar-quoted` / `quoted-идентификатор` | BLOCKING | NOT_VERIFIABLE |
| `DEFAULT VALUES` | UNSUPPORTED | NOT_VERIFIABLE |
| `INSERT … SELECT` | UNSUPPORTED | NOT_VERIFIABLE |
| `не найдено VALUES` | UNSUPPORTED | NOT_VERIFIABLE |
| `INSERT найден текстом, но не разобран` | UNSUPPORTED | NOT_VERIFIABLE |
| **`предупреждение: значение … — выражение, а не литерал`** | **WARNING** | **PASS_WITH_WARNINGS** |
| любое иное | UNKNOWN | NOT_VERIFIABLE |

## 3. Тесты

| Набор | Результат |
|---|---|
| Самотесты парсера | **18 из 18** |
| Самотесты `fileStatus` (11 сценариев задания + «неизвестная ошибка») | **12 из 12** |
| Проверка класса | `kindOf('предупреждение: значение «now()» …')` → **WARNING** |

Строка «некритичное предупреждение» теперь проходит **по существу** (через реальный класс
`WARNING`), а не через подмену ожидания.

## 4. Повторный разбор 12 сидов

| Файл | INSERT разобрано / в тексте | VALUES | `status` | ON CONFLICT | Предупреждений | Итог |
|---|---:|---:|---|---|---:|---|
| cancel_supplier.sql | 4 / 4 | 4 | `'ordered'` | есть | 1 | **PASS_WITH_WARNINGS** |
| car_repair_in.sql | 5 / 5 | 5 | `'new'` | есть | 1 | **PASS_WITH_WARNINGS** |
| delivery_split.sql | 4 / 4 | 4 | `'new'` | есть | 1 | **PASS_WITH_WARNINGS** |
| defect.sql | 5 / 5 | 5 | `'assembly'` | есть | 0 | **PASS** |
| happy.sql | 4 / 4 | 4 | `'new'` | есть | 0 | **PASS** |
| mixed_order.sql | 8 / 8 | 8 | `'new'` | есть | 0 | **PASS** |
| repair_stock.sql | 6 / 6 | 6 | `'new'` | есть | 0 | **PASS** |
| return.sql | 4 / 4 | 4 | `'shipped'` | есть | 0 | **PASS** |
| return_internal.sql | 5 / 5 | 5 | `'ready_to_ship'` | есть | 0 | **PASS** |
| return_mgr.sql | 5 / 5 | 5 | `'return'` | есть | 0 | **PASS** |
| stock.sql | 5 / 5 | 5 | `'new'` | есть | 0 | **PASS** |
| virtual_buy.sql | 4 / 4 | 4 | `'new'` | есть | 0 | **PASS** |

Разобрано ровно столько `INSERT`, сколько найдено в токенах (потерь нет).
`status` — по позиции колонки. **`process_id`: 0; `process_step`: 0.**
Итог по файлам: **9 PASS, 3 PASS_WITH_WARNINGS, 0 NOT_VERIFIABLE**.

Три файла получили `PASS_WITH_WARNINGS` **не из-за дефекта**, а потому что в них есть
вычисляемые значения (`now()` и подобные): позиционно такое значение не проверяется, и честная
классификация — предупреждение, а не «чистый PASS».

## 5. Статусы

| Пункт | Статус |
|---|---|
| **A4** (инвентаризация 12 файлов) | **PASS** |
| **A5** (разбор INSERT, классификация всех диагностик, полнота разбора) | **PASS** — 18/18 + 12/12 тестов, потерь INSERT нет, классы BLOCKING/UNSUPPORTED/WARNING/UNKNOWN заданы |
| A1.1 | **PASS** |
| A1.2–A1.8 | **NOT_STARTED** — непроверенные границы: PostgreSQL E-строки, вложенные блочные комментарии, знаки чисел в SQL; шаблонные строки, spread, вычисляемые ключи в JS-парсере |
| A8 | **NOT_STARTED** |
| A2–A3, A6, A7 | **PASS** (ранее) |

## 6. Изменённые файлы и безопасность

Изменены: `tools/sql-parse.ts` (диагностика-предупреждение, класс `WARNING`, обновлённые фикстуры),
`12-sql-insert-analysis.md`.

SQL-сиды, DDD-модель, `process-map.json`, `process.html`, `index.html`, схема БД и бизнес-логика
**не изменялись**; **SQL не выполнялся**; `seed` и `db:reset` не запускались; к `vitauto_app`
и production подключений не было; `commit`/`push`/`merge` не выполнялись.
