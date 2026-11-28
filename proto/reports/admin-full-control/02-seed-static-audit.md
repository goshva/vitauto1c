# 02 · Статический аудит SQL seed (Часть 1)

**Инструмент:** `reports/admin-full-control/tools/seed-static.ts` · **запуск:** `cd proto ; bun run reports/admin-full-control/tools/seed-static.ts`
SQL **не выполнялся** — файлы читались как текст. Артефакт: `artifacts/seed-normalized.json`.

## Главный результат

> **12 SQL-файлов `db/seed/processes/*.sql` НЕ содержат `process_id` и `process_step`.**
> Они создают только транзакционные данные: заказы, строки, «как написал клиент», отметки,
> а в части процессов — документы и движения склада.

| seed-файл | process_id | process_step | статусы | таблицы |
|---|---|---|---|---|
| cancel_supplier.sql | — | — | — | customer_order, line, line_fact, line_mark |
| car_repair_in.sql | — | — | — | … + work_order |
| defect.sql | — | — | — | … + stock_move |
| delivery_split.sql | — | — | — | customer_order, line, line_fact, line_mark |
| happy.sql | — | — | — | customer_order, line, line_fact, line_mark |
| mixed_order.sql | — | — | — | … + stock_move |
| **repair_stock.sql** | — | — | — | … + stock_move, work_order |
| return.sql | — | — | — | customer_order, line, line_fact, line_mark |
| return_internal.sql | — | — | — | … + stock_move |
| return_mgr.sql | — | — | — | … + stock_move |
| stock.sql | — | — | — | … + stock_move |
| virtual_buy.sql | — | — | — | customer_order, line, line_fact, line_mark |

## Что это означает

| Вопрос задания | Ответ |
|---|---|
| Какой процесс обслуживает файл? | по имени файла и по составу строк — но **в самом SQL привязки к процессу нет** |
| Какие поля записывает? | данные заказа/строки/факта/отметки (+ документы и движения в 6 файлах) |
| Какие `process_id` использует? | **никаких** |
| Какие `process_step` использует? | **никаких** |
| Есть ли ссылки на узлы? | **нет** — ни `process_id`, ни `node_id` |
| Преобразования и вычисления | есть: генерация идентификаторов/номеров, `insert … select`, фиксированные UUID строк |
| Что может быть пропущено | состояние строки: сид задаёт **начальное** состояние процесса, а не все шаги |

**Вывод:** связь «seed → процесс → узел» **в сидах отсутствует по построению**. Привязка к процессу
происходит во время работы: `POST /lines/{id}/process` (назначение процесса, право `process.assign`)
и сдвиг по шагам `POST /lines/step` (`process_step`).

## Ограничение модели, а не ошибка

Каталога процессов и узлов в БД **нет** (39 таблиц, ни одной с `process`/`node` в имени) — модель
живёт в `db/process-map.json` и коде. Поэтому «проверить связь `process_id + node_id` в seed»
нельзя: таких данных в seed не бывает. Это ограничение архитектуры, зафиксировано как
`NOT_VERIFIABLE`, а не как дефект.

## Состав процессов по карте (для сверки)

| Процесс | Шагов | Узлов | Первый шаг | Последний шаг |
|---|---:|---:|---|---|
| happy | 17 | 18 | N1 | M15+K7 |
| stock | 11 | 12 | N1 | M15+K7 |
| mixed_order | 18 | 19 | N1 | M15+K7 |
| delivery_split | 16 | 18 | N1 | M15+K7 |
| virtual_buy | 5 | 5 | N1 | A3 |
| defect | 9 | 10 | K3 | M15+K7 |
| cancel_supplier | 9 | 9 | N1 | P3 |
| return | 6 | 5 | N3 | P3 |
| return_mgr | 4 | 5 | M16 | M15+K7 |
| return_internal | 9 | 10 | N2a | M15+K7 |
| car_repair_in | 17 | 18 | N1 | G9 |
| repair_stock | 10 | 11 | N1 | G9 |

## Статус Части 1

**PASS** по статическому разбору: все 12 файлов прочитаны, состав таблиц и отсутствие
`process_id`/`process_step` установлены. **NOT_VERIFIABLE** по требованию «сверить связи
`process_id + node_id` в seed» — таких связей в сидах нет.

## Статус Части 4 (`repair_stock`)

`repair_stock.sql` **существует** и создаёт строки, движения склада и заказ-наряд — то есть
процесс поддержан и сидом, и кодом. Классификация: **согласованное расширение** (добавлен
по решению заказчика 20.11.2026, описан в `proto/docs/fix-plan.md`, узлы G1…G9 совпадают
с ремонтными узлами `car_repair_in`). Отсутствует в замороженном `process.html` — это ожидаемо,
эталон не менялся по решению Q1 от 13.11.2026.
