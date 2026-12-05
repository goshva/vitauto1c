# 82 — TASK 10.17 §8: единая база данных и миграции (сверка источников схемы + таблица «таблица→миграция→домен»)

**Режим:** §8 «Единая БД и миграции» + §8.1 «единая модель данных / не два независимых описания одной сущности» + §8.2 (миграции через Bun, порядок, диагностика) + §8.3 (provenance). Только чтение и статический анализ + статические гейты; **не изменяет данные БД и не запускает миграции в рабочее хранилище** (§8.3 «не менять существующие данные ради удобства тестов»). Bun-инструменты (db:verify/static; lint/gates) — исполнялись, exit codes зафиксированы.
**База:** `4199c65c…` (ветка `task/task-10-17`). **Дата:** 2026-12-05.

## A. Решён вопрос «двух независимых описаний схемы» (§8 дубль D-2) — факт из файловой системы

| Контур | Путь | Файлов | Содержимое (факт) | Статус |
|---|---|---:|---|---|
| Корневой | `db/*.sql` (21: `0001_core.sql`…`0020_line_reserved_by.sql`, `typed.sql`, `domain.sql`, `app.sql`, …) | 21 | **0 байт каждый** (проверено: `db/0001_core.sql` size=0; `Select-String 'create table'` по `db/*.sql` → 0 совпадений; `Get-ChildItem db -Recurse -File` → 21 файл на диске, git ls-files 21 — файлы существуют, но пустые) | **ИСТОРИЧЕСКИЕ ПУСТЫЕ placeholder**, НЕ живая вторая схема, НЕ источник DDL |
| Целевой (Drizzle/миграции) | `proto/db/migrations/*.sql` | 36 (0000_…_0035_) | реальные DDL `CREATE TABLE` (реестр ниже §C) | **единственный приложенный DDL-источник** (после `db:migrate`) |
| Типовой (Drizzle TS) | `proto/db/schema/*.ts` (`line.ts` line/lineFact/lineMark, и др.) | TS-таблицы | Drizzle-определения, генератором → `proto/db/migrations` | второй слой **того же** Drizzle-contour (схема↔миграции — одна система), не «второй продукт» |

Вывод (честно): дубль «вторая активная схема» из отчёта 80 §C.3 **снят** — корневые `db/*.sql` пусты (0 байт), реальной второй DDL-модели там нет. Это не «два описания сущности», а пустые исторические файлы + один Drizzle-контур (TS-схема + 36 её миграций) + исторические корневые .sql (классифицировать HISTORICAL/EMPTY §11.5, не удалять автоматически). Единая модель данных §8.1 = Drizzle-схема `/proto/db/schema/*.ts` + её миграции `/proto/db/migrations` (применяются через `bun run db:migrate` единственный способ §17). Поправка к отчёту 80 C.3 (там «db/*.sql (источник)» — источник пустой; фактически применённый источник — Drizzle).

## B. §14/§4.5 + §7.1 изоляция runtime от legacy-HTML/PWA-матрицы — новый статический гейт (прошёл)
`tests/architecture/gates.test.ts` получил группу §4.5/§7.1: runtime-дерево `proto/src/*.ts` не содержит модульной загрузки (`from/require/Bun.file/readFileSync`) `index.html|process.html|pwa/src/odata/matrix.json` и не импортирует модуль `pwa/` (второй frontend). Проходы по `src` → 0 попаданий. Упоминания в `proto/src` — **только комментарии provenance** (`transition.ts:4`, `negotiate.ts:8`, `processes-ui.ts:15`, `nav.ts:20`) и строки `pwa/` — комментарии, не runtime-загрузка; `spec/canon/tools/*.mjs` и `tests/canon/*` читают исторические источники для ГЕНЕРАЦИИ канона (разрешённые производители §13, не runtime приложения) — исключены из гейта преднамеренно (иначе ложное срабатывание на легитимной provenance-генерации). Раньше (проба) широкий substring-гейт давал ложные срабатывания на provenance-полях `source_path` строк канона и даже на собственном тексте теста — заменён на честный runtime-import гейта. Гейты: 13/13, exit 0.

## C. §8.1 реестр таблиц: таблица → Drizzle-миграция (введена) → доменная сущность/use-case (репозиторий TS)

Фактический DDL извлечён из `proto/db/migrations/*.sql` (реальный, 0000..0035). Счётчик таблиц в миграциях — применяемый DDL (не «выдуман»; источник — grep `create table`).

| Таблица (DDL) | Миграция (вводит) | Доменная сущность / use-case | Репозиторий TS (`proto/src`) | Домен |
|---|---|---|---|---|
| `line`, `line_fact`, `line_mark` | 0000_wealthy_alice | строка заказа (ядро) | `lines.ts`,`lines-*.ts`,`domain/columns.ts`,`schema/line.ts` | line/lineFact/lineMark (§4.1: L/F/M - 82 карты) |
| `batch` | 0001_neat_expediter | партия (FIFO) | `domain/fifo.ts`,`stock.ts` | stock/supply |
| `car`, `car_attribute`, `contract`, `counterparty` | 0001 | ТС/контрагент/контракт | `fleet*.ts`,`refs.ts` | каталог/справочники |
| `customer_order` | 0001 | заказ покупателя | `orders.ts`,`orders-edit.ts`,`orders-refusal.ts` | sales |
| `job` | 0001 | задание | `jobs.ts`,`jobs-run.ts` | jobs |
| `nomenclature` | 0001 | номенклатура | `refs.ts` (справочник) | directories |
| `notice` | 0001 | уведомление | `notices.ts` | notifications |
| `organization`, `department`(0014), `employee`(0014) | 0001/0014 | org/отдел/сотрудник | `staff.ts`,`refs.ts` | staff |
| `payment_form`, `service_kind`, `unit` | 0001 | справочники оплаты/вида услуги/ед. | `refs.ts` | directories |
| `receipt` | 0001 | приход | `receipts.ts`,`receipts-flow.ts` | receipts |
| `return_order` | 0001 | возврат | `returns.ts`,`returns-flow.ts`,`returns-find.ts` | returns |
| `shipment` | 0001 | отгрузка | `shipments.ts`,`shipments-flow.ts` | shipments |
| `storage_cell`, `warehouse`, `warehouse_zone` | 0001 | ячейки/склады/зоны | `ref-cells.ts`,`zones.ts`,`lines-ui-warehouse.ts` | stock |
| `supplier_order` | 0001 | заказ поставщику | `supplier-orders*.ts` | supplier-orders |
| `work_order` | 0001 | заказ-наряд | `work-orders*.ts` | work-orders |
| `invoice`(0014) | 0014 | счёт | `invoices.ts`,`invoices-flow.ts`,`invoices-ui.ts` | invoices |
| `stock_move` | 0003 | движение склада (резерв/приход/отгрузка/возврат/списание) | `stock.ts`,`domain/shipment-state.ts`,`reserve`-контур | stock-moves |
| `idempotency_key` | 0007 | идемпотентность API | `idempotency.ts` | API |
| `maintenance_rule`(0014) | 0014 | правило ТО | `fleet*.ts` | fleet |
| `brand`(0019) | 0019 | бренд | `refs.ts`,`fleet` | directories |
| `app_user`(0023) | 0023 | пользователь/сессия/автор | `auth.ts`,`session.ts`,`doc-author.ts` | auth |
| `supplier_offer`(0025) | 0025 | предложение поставщика | `supply.ts`,`supply-available.ts` | supply |
| `audit_log`(0027) | 0027 | аудит (1 событие на операцию) | `audit-api.ts`,`audit.ts`,`audit-line.ts`,`audit-ui.ts` | audit §6.4 |
| `scheduled_job`, `scheduled_job_run`(0029) | 0029 | планировщик/задания | `scheduler.ts`,`jobs.ts` | jobs |

Непокрытых таблиц в DDL-реестре нет (все 0000..0035 `CREATE TABLE` сопоставлены домену). Таблицы `line_fact`/`line_mark` (0000) — 1:1 к строке (`tests/unit/schema.test.ts` 7/3 столбца F/M) — согласовано с 82-картой (§4.1).

## D. §8.2 миграции через Bun — исполнение (статический порядок + диагностика)
- Порядок: `scripts/db-verify.ts` (bun, exit 0): 36 миграций 0000..0035, числовой префикс монотонен, без дублей/нарушений, файлы непустые. Drizzle `schema_versions` (таблица `drizzle`) — механизм идемпотентности повторного применения (каждая .sql применяется ровно один раз; §8.2 «идемпотентны в допустимом смысле»).
- Диагностика БД: при `DATABASE_URL` подключается (exit 0), `to_regclass('public.drizzle')` → на рабочем контуре `null` (миграции не приложены в этом workspace — ожидаемо, не дефект; CI прикладывает `db:migrate` с созданием БД `vitauto_proto`). `db:migrate` — единственная команда миграций (§17), исполняется на стенде/CI; здесь не запускалась (§8.3 не менять данные).
- Миграции уже исполняются через Bun (`bun run db:migrate`/`db:verify`) — §8.2 выполнено для командной части. Перевод `tools/migration/*.mjs` (node) в Bun-генераторы — §13 (отдельный шаг), node-контур остаётся в `tools/` (не в `/proto`), не часть целевого продукта.

## E. §8.3 provenance
- `docs/migration/source/meta-vitauto_dev.jsonl` — восстановлен из собственного git-blob (A3 §G; 5 698 359 б, 7 498 строк «Перечисление…») → НЕ удалять (зависимость Go-теста migrate, исторический provenance). Не является источником схемы целевого продукта (схема = Drizzle), является историческим provenance перечислений 1С §11.5.
- `tools/migration/onec-uuid.mjs` — не существует (A3 §6); отсутствие зафиксировано, фабрик не создан. Реализация — только по решению владельца формата.
- Дубли источники данных (§8.1 «не два описания»): канон `spec/canon/*.json` — единственный runtime-source of truth для прав/статусов/колонок/процессов/документов; `pwa/src/odata/matrix.json` и `backend/internal/arm/matrix.json` — исторические (гейт §4.5 выше это изолирует).

## F. Счёт/гейты (повтор после правок)
`bun run typecheck` 0 · `bun run lint` 0 · `bun test tests/architecture` **13/13** (было 10; +3: runtime-изоляция HTML/PWA-матрицы ×2 + осознанный дубль §7.4; gates-тест скорректирован: substring-гейт заменён честным runtime-import гейтом после ложных срабатываний на provenance) · `bun run db:verify` 0 · `bun test tests/unit` 98/98 0 · `bun run verify:generated` 0 · `bun run verify:architecture` 0 (220 файлов, 0).

## G. Границы (честно)
- Полный паритет схемы «Drizzle-миграции ↔ реальное состояние БД» исполняется только на стенде с `db:migrate`+`db:seed` (CI proto job); здесь не запускалось (данные не трогаем). Статический порядок/непустота/таблица-покрытие — доказаны.
- Перевод node-генераторов `tools/migration/*.mjs`→Bun и удаление корневых пустых `db/*.sql` (HISTORICAL/EMPTY, §11.5, с проверкой git-history перед любым удалением) — отдельные шаги §13/§11, не в этом окне; удаления не производилось.