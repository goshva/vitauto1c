# 16 · Стабилизация SQL-парсера: контроль и рефакторинг

**HEAD:** `6e5b1996b4562d12cb1a6c8b04c9e67d2d58abde` — совпадает с baseline.
Рабочее дерево: `sql-parse.ts` изменён; `sql-lexer.ts`, `sql-status.ts` созданы;
отчёты `15-stage-a-status.md`, `16-sql-parser-stabilization.md` — новые. Запрещённые файлы не менялись.

## Контрольный прогон ДО изменений (воспроизведён, сохранён как история)

| Показатель | Ожидалось | Получено |
|---|---|---|
| Тесты парсера / `fileStatus` | 18/18 / 12/12 | **18/18 / 12/12** |
| Файлов разобрано | 12 | **12** |
| PASS / PASS_WITH_WARNINGS / NOT_VERIFIABLE | 9 / 3 / 0 | **9 / 3 / 0** |
| `process_id` / `process_step` | 0 / 0 | **0 / 0** |
| Потерянных INSERT | 0 | **0** |

Три предупреждения сохранены (вычисляемые значения `now()` и подобные) — удалять их ради
12 PASS не стали. Полнота INSERT проверена парами токенов `INSERT` + `INTO`; фикстура
`-- insert into fake (a) values (1);` + `insert into t (a) values ('insert into fake2 …')`
дала по токенам **1** и разобрано **1** — комментарии и строки не учитываются.

## РЕФАКТОРИНГ ВЫПОЛНЕН

### Созданные и изменённые файлы

| Файл | Строк | Что внутри |
|---|---:|---|
| `tools/sql-lexer.ts` | **79** | `Token`, `tokenize()` — только лексика, независим от разбора |
| `tools/sql-parse.ts` | **157** | `Stmt`, `parseInserts()`, `valueOf()`, `selfTest()` + реэкспорты |
| `tools/sql-status.ts` | **63** | `PKind`, таблица классов, `kindOf()`, **единственная** `fileStatus()`, `fileStatusSelfTest()` |

Все три файла ≤ 200 строк. Циклических импортов нет: `sql-parse.ts` → `sql-lexer.ts`;
`sql-status.ts` не импортирует парсер (только строки диагностик).

**Расположение публичных функций:** `tokenize` — `sql-lexer.ts`; `parseInserts`, `valueOf`,
`selfTest` — `sql-parse.ts`; `kindOf`, `fileStatus`, `fileStatusSelfTest` — `sql-status.ts`.
`sql-parse.ts` реэкспортирует `tokenize`/`Token`/`kindOf`/`fileStatus`/`fileStatusSelfTest`/`PKind`
для совместимости прежних запусков — **реализаций в нём нет**.

**Единственность `fileStatus()`:** проверено поиском — реализаций `function fileStatus(`
в наборе **1** (в `sql-status.ts`); в `sql-parse.ts` и `sql-lexer.ts` — 0. Устаревшая копия
из A5.2 удалена; интерфейс `Stmt` перенесён из лексера в парсер (нашлось отдельной проверкой типов).

### Результаты тестов ПОСЛЕ рефакторинга

| Проверка | Результат |
|---|---|
| Самотесты парсера | **18/18** |
| Самотесты `fileStatus` | **12/12** |
| `kindOf('предупреждение: значение …')` | **WARNING** |
| Повторный разбор 12 сидов | **9 PASS, 3 PASS_WITH_WARNINGS, 0 NOT_VERIFIABLE** |
| Потерянных INSERT | **0** |
| `process_id` / `process_step` | **0 / 0** |
| Статусы по файлам | совпали с контрольными (`ordered`, `new`, `assembly`, `shipped`, `ready_to_ship`, `return`, `new`…) |
| Основной `bun run typecheck` | **exit 0, 0 ошибок** |
| Отдельная проверка инструментов (`reports/` вне tsconfig) | **exit 0, 0 ошибок** |

Отдельная проверка выполнялась так (файлы вне `include` основного tsconfig):

```powershell
cd proto
bunx tsc --noEmit --ignoreConfig --strict --skipLibCheck --target esnext --module esnext \
  --moduleResolution bundler --allowImportingTsExtensions --types node (Get-ChildItem reports/admin-full-control/tools/*.ts).FullName
```

Именно она и выявила дефект разделения (`Cannot find name 'Stmt'`): рантайм Bun типы стирает,
и без отдельной проверки ошибка осталась бы незамеченной. После переноса `Stmt` — 0 ошибок.

### Сравнение до/после (12 сидов)

| Показатель | До | После |
|---|---|---|
| PASS / PASS_WITH_WARNINGS / NOT_VERIFIABLE | 9 / 3 / 0 | **9 / 3 / 0** |
| Потерянных INSERT | 0 | **0** |
| `process_id` / `process_step` | 0 / 0 | **0 / 0** |
| `sql-parse.ts` строк | 306 | **157** |
| Реализаций `fileStatus()` | 3 | **1** |

Семантика не изменилась: распределение статусов, статусы по файлам и полнота разбора совпадают
с контрольными.

### Git diff summary

```
 M proto/reports/admin-full-control/tools/sql-parse.ts     (306 → 157 строк, лексер и классификатор вынесены)
?? proto/reports/admin-full-control/tools/sql-lexer.ts     (новый, 79)
?? proto/reports/admin-full-control/tools/sql-status.ts    (новый, 63)
?? proto/reports/admin-full-control/16-sql-parser-stabilization.md
?? proto/reports/admin-full-control/15-stage-a-status.md
```

### Соблюдение ограничений

Работа только в `proto/reports/admin-full-control/`. **SQL не выполнялся**; `seed` и `db:reset`
не запускались; схема БД, SQL-сиды, DDD-модель, `process-map.json`, `index.html`, `process.html`
и бизнес-логика приложения **не изменялись**; к production и `vitauto_app` подключений не было;
пользовательские изменения не удалялись; `commit`/`push`/`merge` не выполнялись.

## Условия завершения Части I

| # | Условие | Состояние |
|---|---|---|
| 1 | Созданы три модуля | **выполнено** |
| 2 | Каждый ≤ 200 строк | **выполнено** (79 / 157 / 63) |
| 3 | Одна реализация `fileStatus()` | **выполнено** |
| 4 | Полнота INSERT по токенам сохранена | **выполнено** (0 потерь) |
| 5 | Все тесты пройдены | **выполнено** (18/18, 12/12) |
| 6 | Отдельный TypeScript-check пройден | **выполнено** (exit 0) |
| 7 | Основной typecheck пройден | **выполнено** (exit 0) |
| 8 | Результат 12 сидов = baseline | **выполнено** (9/3/0, статусы совпали) |
| 9 | Запрещённые файлы не изменены | **выполнено** |
| 10 | SQL и БД не затрагивались | **выполнено** |

**Часть I закрыта.** A1.2–A1.8, A8 и Этап B не начаты.
