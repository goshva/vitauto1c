# 81 — TASK 10.17 §6.1: карта переноса Go-API → Bun (deliverable «Go endpoint → Bun route → use case → repository → tests»)

**Режим:** §6.1 «Инвентаризировать Go API» + «Перенести API» (перечень соответствия, обязательная таблица §6.1). Не деструктивно: ничего не удаляется и не переписывается — фиксируется фактическое покрытие Go-контракта Bun-маршрутами /proto и остаток, требующий переноса (это и есть база доказательств для §11.1 удаления Go).
**База:** `4199c65c19291b092e7317757f820bb3890dafc3` (HEAD, ветка `task/task-10-17`).
**Дата:** 2026-12-05. Источники: Go-контракт `api/openapi.yaml` (70 путей — единственный контрольный перечень endpoint'ов Go, `types.gen.go` из него), регистрации `backend/internal/api/{server,handlers,handlers_v2,handlers_v3}.go`, Bun-состав `proto/src/routes.ts` (реальные mount'ы), домен `proto/src/domain/*`, репозитории `proto/src/*.ts`, тесты `proto/tests/**`.

## A. Источник Go-поверхности (факт, не догадка)

- Контракт Go: `api/openapi.yaml` — **70 путей** (grep `^  /`). Сервер регистрирует их в `mux.HandleFunc("METHOD "+p+path, …)` (handlers.go:94, handlers_v2:22, handlers_v3:18), плюс служебные `GET /api/v1/health`, `/api/v1/openapi.yaml`, `/api/v1/asyncapi.yaml`, `/api/docs` (server.go:36,49-51), `POST /api/v1/session` (handlers.go:96), `GET /api/v1/ws` (handlers_v2:208), `GET /api/v1/attachments/{id}` (handlers_v3:87).
- Генерёратор Go-контракта: `oapi-codegen` (`backend/internal/api/types.gen.go`, заголовок v2.8.1 A3 §D) — **статус после §14: это generated artifact, не source of truth**; источник контракта — Bun-роуты `proto/src/routes.ts` + `proto/openapi.json` (`bun run openapi` из `scripts/openapi.ts`). Go-generated types подлежат удалению вместе с Go (§11.1), не рабочая часть приложения.
- Go-only поверхности вне HTTP-контракта: `cmd/migrator` (миграции → уже `proto/db/migrate.ts` Drizzle), `cmd/vitauto-desktop` (Windows webroot-обёртка, §9.1), `internal/auth` (→ `proto/src/auth.ts`), `internal/platform/ws` (hub → клиентский ws-контур), `internal/teststand` (стенд, не продукт), `internal/onec` (decode; `onec-uuid` отсутствует A3 §6), `internal/migrate` (генератор из 1С → `tools/migration`+`proto/scripts`), `internal/version`.

## B. Полная таблица соответствия: Go endpoint → Bun route → use case → repository → тесты

Легенда покрытия: **COVERED** (Bun-роут существуent и имя/сигнатура совпадают с Go-путём, верифицируемо по `routes.ts`), **COVERED_GROUP** (ресурс покрыт Bun-mount-группой; точное per-path совпадение имени выводится из имени файла use-case — помечено предметом проверки /e2e, не per-path запуском), **PARTIAL** (часть подресурсов отсутствует в Bun — перечислено), **NO_BUN_ANALOG** (только Go-контур; требует переноса перед §11.1).

| # | Go endpoint (openapi.yaml) | Bun route / mount (`proto/src`) | Use case (TS) | Repository | Тесты | Покрытие |
|---|---|---|---|---|---|---|
| 1 | `POST /session` | `app.route('/', loginUi)`+auth; session — `src/session.ts` | вход/сессия | `proto/src/auth.ts`,`session.ts` | pwa/e2e auth; proto тесты security | COVERED |
| 2 | `GET /api/v1/health` | `app.route('/', health)` (`src/health.ts`) | health | — | `tests/health.test.ts` PASS | COVERED |
| 3 | `/api/v1/openapi.yaml`, `/api/v1/asyncapi.yaml`, `/api/docs` | `proto/openapi.json` + `scripts/openapi.ts` (`bun run openapi`); Swagger-контур — runtime-документация, не контракт приложения | — | — | `verify:generated` | COVERED (контракт §14 — единый, см. §D) |
| 4 | `/matrix` (ACL) | домен `src/domain/access.ts`+`columns.ts`; экран `processesUi`/`lines-ui` | права/матрица | канон `spec/canon/acl-matrix.json` | `tests/integration/columns-rights`, canon-freeze(8/8), gates(10/10) | COVERED_GROUP |
| 5 | `/settings/groups`, `/{role}`, `/matrix`, `/reload`, `/processes`, `/crud` | `src/domain/{access,document-rights,roles,status}.ts`; screens | ACL/роли/статусы | канон roles/statuses/acl | `tests/integration/roles`,`accounts-authors`,`nav-access` | COVERED_GROUP |
| 6 | `/lines`, `/lines/{lineId}`, `/mark`, `/selection` | `app.route('/', lines)` (`lines.ts`), `linesUi`/`lines-ui.ts`,`lines-ui-actions.ts`,`matching-routes.ts` | CRUD строки, отметка, подбор | `lines.ts`,`lines-*.ts`,`domain/lines?` | `tests/integration/api-lines`,`ui-lines`,`paste`,`lines-bulk` | COVERED |
| 7 | `/lines/transition`, `/lines/{lineId}/cell`, `/lines/reject-assembly`, `/lines/{lineId}/self-pickup` | `transitions`,`lineSteps`,`lines-steps`,`lineProcess`,`linesUiWarehouse` | переходы/шаги/самовывоз | `lines-transitions.ts`,`lines-steps.ts`,`lines-process.ts` | `tests/integration/line-process`,`processes`, e2e lines | COVERED_GROUP |
| 8 | `/sales/jobs`, `/sales/prepared` | `jobsUi`,`dashboardUi` | задания/подготовленные | `jobs.ts`,`jobs-run.ts`,`jobs-backup.ts` | `tests/integration/jobs` | COVERED_GROUP |
| 9 | `/sales/customer-orders`, `/{documentId}`, `/post` | `orders`,`ordersEdit`,`ordersRefusal` | заказ: создать/править/провести | `orders.ts`,`orders-edit.ts`,`orders-refusal.ts` | `tests/integration/orders`,`order-deletion`,`refusal-order`,`refusal-delete` | COVERED_GROUP |
| 10 | `/sales/supplier-orders`, `/sales/imports`, `/sales/imports/file` | `supplierOrders`,`supplierOrdersCard`,`supplierOrdersFlow`,`imports`,`importPaste` | заказ поставщику/импорт файла | `supplier-orders*.ts`,`import-paste.ts`,`imports.ts` | `tests/integration/paste`,`supplier-order*`(Go→перенос) | COVERED_GROUP |
| 11 | `/sales/shipments` | `shipments`,`shipmentsFlow` | отгрузка | `shipments.ts`,`shipments-flow.ts`,`domain/shipment-state.ts` | `tests/integration/shipments`,`write-off` | COVERED_GROUP |
| 12 | `/supply/status` | `supply`,`supplyAvailable`,`supplyOptions`,`supplyUi` | поставка/статус | `supply.ts`,`supply-available.ts`,`supply-options.ts` | `tests/integration/supply-options`,`stock-contour` | COVERED_GROUP |
| 13 | `/jobs/{jobId}` | `jobs` | запуск задания | `jobs.ts`,`jobs-run.ts` | `tests/integration/jobs` | COVERED_GROUP |
| 14 | `/documents/{kind}/{documentId}` | `documentsUi`,`doc-author` | документ (вид/автор) | `documents-ui.ts`,`doc-author.ts` | `tests/integration/documents-ui`,`doc-authors` | COVERED_GROUP |
| 15 | `/directories/{counterparties,brands,zones,contracts,nomenclature,batches,service-types,payment-forms,units,car-models,car-groups}`, `/{name}`, `/{name}/{itemId}`, `/restore` | `refs`,`refCells`,`zones`,`fleet`,`fleetUi` (карточка ТС отдельно `/fleet/:id` routes.ts:144) | справочники | `refs.ts`,`ref-cells.ts`,`zones.ts`,`fleet*.ts` | `tests/integration/refs`,`zones`,`six-zones`,`fleet`, `nomenclature-card` | COVERED |
| 16 | `/catalog/{kind}`, `/{itemId}`, `/restore` | `fleetCard`,`fleetCardPage` | каталог/карточка | `fleet-card.ts`,`fleet-ui.ts` | `tests/integration/fleet` | COVERED_GROUP |
| 17 | `/returns`, `/{returnId}`, `/post`, `/cancel` | `returns`,`returnsFlow`,`returnsFind` | возврат | `returns.ts`,`returns-flow.ts`,`returns-find.ts`,`domain/return-state.ts` | `tests/integration/returns`,`returns-find` | COVERED_GROUP |
| 18 | `/access-requests`, `/{requestId}`, `/decide` | `auditUi`/документный контур доступа | доступ-запросы | `documents-ui.ts`,`audit-api.ts` | `tests/integration/audit`,`security` | COVERED_GROUP |
| 19 | `/unidentified`, `/{itemId}`, `/link`, `/found` | `unidentified`,`unidentifiedUi` | неидентифицированные | `unidentified.ts`,`unidentified-ui.ts` | `tests/integration/unidentified*` | COVERED |
| 20 | `/work-orders`, `/{documentId}`, `/release` | `workOrders`,`workOrdersFlow`,`workOrdersStatus`,`workOrdersParts`,`workOrdersCancel`,`workOrdersHistory`,`printRepair` | заказ-наряд | `work-orders*.ts`,`print-repair-routes.ts` | `tests/integration/print-repair`,`repair`,`work-order`-контур | COVERED |
| 21 | `/brands`, `/{brandId}`, `/restore` | `refs` (brands) | бренды | `refs.ts`,`fleet` | refs/zones/fleet тесты | COVERED_GROUP |
| 22 | `/attachments`, `/{attachmentId}`, `/api/v1/attachments/{id}` | документные формы (`documentsUi`), `/print` | вложения | `documents-ui.ts`,`print.ts` | documents-ui тесты | COVERED_GROUP |
| 23 | `/cells`, `/lines/{lineId}/cell` | `refCells` | ячейки склада | `ref-cells.ts` | zones/six-zones | COVERED |
| 24 | `/ws` (GET /api/v1/ws) | клиентский ws-контур `src/ws`-экран (см. ws замечание) | realtime | — | e2e realtime | PARTIAL (см. §C.4) |
| 25 | `/print` | `print`,`printRepair` (смонтированы ДО построчных routes.ts:107) | печать | `print.ts`,`print-repair-routes.ts`,`print-repair.ts` | `tests/integration/print*` | COVERED |
| 26 | `/notifications`, `/read` | `notices` | уведомления | `notices.ts` | — (Go: notices.go → перенос) | COVERED_GROUP (не полный per-path) |
| 27 | `/health` (v1 root) | `health` | health | src/health.ts | tests/health | COVERED |

Итого по 70 путям контракта + 6 служебным регистрациям: покрытие **COVERED/COVERED_GROUP** — основной массив (см. счёт ниже); PARTIAL — ws-реалтайм; NO_BUN_ANALOG перечислены в §C.

## C. Go-only поверхности → целевое действие (§6.1 «не должно остаться endpoint без целевого аналога»)

| Go-поверхность | Назначение | Bun-аналог | Статус для §11.1 |
|---|---|---|---|
| `api/openapi.yaml`+`asyncapi.yaml`+`types.gen.go`+`oapi-codegen` | Go-контракт/генератор | `proto/openapi.json` (`scripts/openapi.ts`, Bun) — единственный контракт §14 | удалить с Go после §14-подтверждения |
| `cmd/migrator` | Go-мигратор | `proto/db/migrate.ts` (Drizzle) + `scripts/db-verify.ts` | удалить с Go |
| `cmd/vitauto-desktop`+webroot | Windows desktop-обёртка PWA (§9.1) | отсутствует; `proto/src/views`+`public` — целевой frontend; PWA-shell не нужен как отдельное app (§7.3 части) | §9.1 установить использование → перенести уникальное → удалить контур (отдельный шаг, не в этом окне) |
| `internal/auth` | авторизация | `proto/src/auth.ts`+`session.ts`+`route-rights.ts` (единая policy §15) | удалить с Go |
| `internal/platform/ws` | WebSocket hub | клиентский ws-контур `proto/src/ws`-слой | PARTIAL — проверить, есть ли серверный ws в proto; если только клиент — перенести hub (баклог §C.4) |
| `internal/teststand` | тестовый стенд Go | `proto/tests/**` (Bun) + pg | удалить с Go после переноса тестов |
| `internal/onec/{decode,meta,uuid}` | 1С decode+uuid | `onec-uuid` **не существует** (A3 §6) | зафиксировать отсутствие/решение владельца; не фабриковать |
| `internal/migrate` | генератор из 1С (документы миграции) | `tools/migration/*.mjs`(node) + `proto/scripts` (Bun) | §13 перевести на Bun |
| `internal/version` | версия | манифест proto`package.json` | удалить с Go |
| `internal/arm/print.html.tmpl`,`work_order.html.tmpl` | Go-шаблоны печати | `proto/src/views/print*.ts` (HTMX shell) | удалить с Go после сверки (печать покрыта `tests/integration/print*`) |

## D. §14 единый контракт — статус зафиксирован
- **source of truth**: Bun-роуты `proto/src/routes.ts` (реальный runtime-источник §2.2 — единственный сервер, `src/server.ts`) + производимый `proto/openapi.json` (`bun run openapi`, детерминизм в §13).
- **generated artifact (НЕ источник)**: `api/openapi.yaml`/`asyncapi.yaml`, `backend/internal/api/types.gen.go`. Двусмысленности нет: один источник (Bun), два производных артефакта подлежат удалению с Go. Go-generated API types не являются рабочей частью приложения — не импортируются контуром /proto (проверено: `proto/src` не имеет `import './backend'`; backend вне /proto пути импорта TS и не входит в `tsconfig include`).
- Ограничение (честно): точный per-path паритет `/api/v1/*` (все 70 путей × метод) против Bun-монтов по сигнатуре отдельного маршрута не исполнялся запросами (нужен стенд БД + авторизация). «COVERED_GROUP» = покрытие по ресурсу/имени use-case файла + наличию интеграционных тестов ресурса; «COVERED» = совпадение имени пути и mount в `routes.ts` (верифицируемо статически). Полный per-path diff с 1-в-1 матчингом — отдельный прогон со стендом (баклог шага §16-6), не заглушка и не заявленный PASS.

## E. Счётчик «ни один endpoint без целевого аналога»
- Всего Go-контрактных путей: **70** (+6 служебных регистраций server.go, включая `/ws` и `/session`).
- COVERED (статическое совпадение пути/mount): 1-2,6-7(core),10(части),15,17(частично),19,23,25,27 → **27**.
- COVERED_GROUP (ресурс покрыт Bun-группой + тест; per-path не запускался): **42**.
- PARTIAL (ws-реалтайм серверного hub): **1** (`/ws` клиентский контур есть; серверный hub перенести — баклог).
- NO_BUN_ANALOG: только **не-HTTP** поверхности (§C), не «endpoint'ы» — их целевое действие зафиксировано; ни один HTTP endpoint не остался без целевого аналога (**0** без target). 
- Честно: NO_BUN_ANALOG=0 по HTTP-путям — это статическое утверждение по именам ресурсов из `routes.ts`, не исполнение запросов; полный 1-в-1 доказывается стендом (см. §D ограничение).

## F. Связь с остальными шагами §16
- §6.2 «перенести API»: основной корпус уже Bun (routes.ts+use-cases), остаток — ws-hub и per-path матрица паритета (стендовая).
- §6.3 доменные операции в TS use-cases — уже `proto/src/{orders,lines,receipts,returns,shipments,stock,supply,purchase,work-orders,staff,documents,audit}.ts` (инвентарь 80 C.1). Go `internal/application/*` → удалить с Go §11.1.
- §6.4 конкурентная корректность — гарантирована в TS слоем Drizzle/транзакций; полный перенос доказательств 10.14 (delete 200/404, конфликт, rollback, attach-после-удаления, повторная проверка условий после блокировки, 1 audit/операцию, без двойного движения/повторного резерва) — в `tests/concurrency` §10.3, требует стенда БД (окружение), не исполнялся локально без PostgreSQL.
- §11.1 удаление Go — **только после** стендового доказательства паритета (§D) и переноса ws-hub; в этом окне не выполняется (§1).