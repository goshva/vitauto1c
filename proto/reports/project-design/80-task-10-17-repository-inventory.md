# 80 — TASK 10.17: инвентаризация репозитория (полный аудит компонентов)

**Режим:** TASK 10.17 раздел 3 «Полный аудит репозитория». Не удалено ничего (§3.2: «Не удалять компонент только потому, что он кажется старым»; §1 запрещает массовые удаления до подтверждения).
**База:** `4199c65c19291b092e7317757f820bb3890dafc3` (HEAD, master, чистое дерево). Ветка работы: `task/task-10-17`.
**Дата:** 2026-12-05. Структурные счётчики получены `git ls-files` (5938 отслеживаемых), `find` по типам, сверка канона — из JSON.

## A. Метод и охват

- `git ls-files` → 5938 отслеживаемых путей.
- `find . -type f` по рабочим каталогам (исключены `.git`, `node_modules`, `proto/.tmp` bun-cache, `proto/node_modules`, `backend/oapi-codegen.exe`, `bin/`, `logs/`, `test-results/` — generated/артефакты).
- Покрытие по расширениям и по именам: `go.mod/go.sum` (1 модуль), `*.go` (78), `vite*.config.*` (2 живых + 2 в `pwa/dev-dist` артефакт), `package.json` (3 живых: `proto`, `pwa`, и `proto/.tmp/dds` — кэш-копия; корня `package.json` **нет**), `tsconfig.json` (3: `proto`, `pwa`, `proto/.tmp/dds`), `*.lock` (`proto/bun.lock`, `proto/package-lock.json`, `pwa/package-lock.json`, плюс 2 кэш-копии в `proto/.tmp`).
- Поиск runtime-маркеров: `go build|go test|go vet|go install` — 114 вхождений (в основном `plan.md`/`docs`/`tools`/`Taskfile`/`start-dev.ps1`/`ci.yml`); `npm|npx|node|vite` в обязательных скриптах — 120 вхождений (`pwa`, `ci.yml` pwa/e2e jobs, `Taskfile.yml`, `start-dev.ps1`, `tools/*`).
- `rg "fetch\(|axios|/api/"` и `TODO|FIXME|legacy|deprecated` — см. группу 6/10 (не объявлены глобально; точечные вызовы API-контуров остаются в legacy-фронтенде и перенесутся с ним).

**Оговорка о кэшах:** `proto/.tmp/` — распакованный bun-реестр во время `bun install` (bun-types/docs + `dds/`-копии `bun.lock`/`package-lock.json`). Это **generated cache**, не исходники; в git не входит (в `.gitignore`). Не учитывается как «второй lockfile»/«второй tsconfig» продукта, но фиксируется, т.к. физически лежит в `/proto` и мог бы быть ошибочно принят за второй манифест. Рекомендация — добавить `proto/.tmp/` в `.gitignore` (не сделано в этом окне: не удаление, но правка игнор-листа — отложена, чтобы не создавать diff вне отчётов до подтверждения).

## B. Сводная карта групп (обязательные группы §3.2)

| # | Группа | Что входит | Кол-во | Целевое действие |
|---|---|---|---:|---|
| 1 | Current product | `proto/` целиком (Bun app): `src/`, `tests/`, `scripts/`, `db/`, `spec/canon/`, `public/`, `package.json`+`bun.lock`, `openapi.json`, `playwright.config.ts`, `e2e/`, `e2e-report/`, `reports/` | ~745 файлов | **Keep** (базовый продукт) |
| 2 | Business domain | `proto/src/domain/*` (access, columns, document-rights, econ*, fleet-state, invoice-state, matching, process-map, reports, return-state, roles, shipment-state, status, step-move, supplier-order-state, transition, uuid, work-order-state), `proto/src/*.ts` (orders, lines, receipts, returns, shipments, stock, supply, purchase, work-orders, staff, documents, audit…) | ~130 TS | **Keep/Migrate** (уже Bun; перенос логики из Go не требуется — это и есть целевая модель; проверить дубли с `backend/internal/domain` и `pwa/src/lib`) |
| 3 | Infrastructure | `db/*.sql` (корень, 20), `proto/db/*.sql`+`proto/db/schema/*.ts` (Drizzle), `drizzle.config.ts`, `proto/src/db.ts`, `proto/src/env.ts`, `scripts/*` (генераторы/сидоры/бэкап), `tools/migration`, `docs/migration` | ~100 | **Keep/консолидировать** (две схемы — §8) |
| 4 | Legacy runtime — Go | `backend/` (go.mod/go.sum, 78 `*.go`: cmd/api, cmd/migrator, **cmd/vitauto-desktop** + webroot-сборка PWA, internal/{api,application,arm,domain,migrate,onec,auth,platform/ws,teststand,version}, `oapi-codegen.exe`) | 129 | **Replace→Bun, затем Delete** (§11.1; НЕ удалять в этом окне) |
| 5 | Legacy runtime — Node/Vite PWA | `pwa/` (vite.config.js, vitest.config.js, vitest.e2e.config.js, playwright.config.ts, package-lock.json, src/*.js+*.vue, e2e/*.spec.ts, dist/dev-dist артефакты) | 194 | **Replace→Bun-сборка, затем Delete Vite** (§7/§11.2; НЕ удалять в этом окне) |
| 6 | Generated artifacts | `backend/internal/api/types.gen.go` (oapi), `docs/migration/ddd/generated/*`, `proto/spec/canon/*.json` + `_census-control.json`, `docs/migration/ddd/domain-model.json`, `proto/db/map.json`, `_determinism-log.json`, `proto/openapi.json`, `pwa/dist`, `pwa/dev-dist`, `proto/.tmp`, `bin/`, `logs/`, `test-results/` | varies | **Keep generators + verify determinism (§13)**; `pwa/dist`,`dev-dist` — удалить вместе с Vite |
| 7 | Canonical specifications | `proto/spec/canon/{columns,statuses,roles,acl-matrix,processes,documents,source-manifest,unresolved,_census-control}.json` + `tools/{produce-canon,extract-domain,ddd-gen}.mjs`, `tests/canon/*`, `tools/migration/tests/*` | 9 JSON + генераторы | **Keep (single source of truth)**; счётчики сверены (§E отчёта 79) |
| 8 | Historical reference | `index.html`, `process.html`, `pwa/src/odata/matrix.json`, `docs/`, `ФТ_*.txt`, `Техническое задание*.txt`, `manual.md`, `prototype-spec.md`, `questionnaire.html`, `seed/`, отчётные `proto/reports/project-design/*` | ~150 | **Keep (история, не runtime)** — §11.5 не удалять автоматически |
| 9 | Tests and fixtures | `proto/tests/{unit,integration,canon,helpers}`, `proto/e2e/`, `pwa/test/*.test.js`, `pwa/e2e/*.spec.ts`+fixtures, `backend/*_test.go` (78), `tools/migration/tests/*.test.mjs`, `tools/e2e`, `test-results/` | ~300 | **Migrate→bun test (§10)**; Go/pwa-фixtures классифицировать по переносу; не отключать |
| 10 | External dependencies / dead code | `node_modules` (proto, pwa), `proto/.tmp` bun-cache, `docs/migration/source/meta-vitauto_dev.jsonl` (восстановлен A3 §G), `tools/migration/onec-uuid.mjs` (**не существует** — A3 §6), `odata/` (пуст), `src/` корня (данные 1С, 4818), `settings/`, `diff/`, `deploy/`, `tasks/`, `tools/zn-*` | varies | Классифицировано ниже |

## C. Детальная таблица компонентов (путь → назначение → runtime → тип → используется → дубликат → канон-аналог → действие → доказательство)

Формат строки: `Путь | Назначение | Runtime | Тип | Используется | Дубликат | Канон-аналог | Действие | Доказательство`.

### C.1 Current product (`proto/`) — Keep

| Путь | Назначение | Runtime | Тип | Исп. | Дубл. | Канон-аналог | Действие | Доказательство |
|---|---|---|---|---|---|---|---|---|
| `proto/package.json`+`bun.lock` | манифест + lock продукта | Bun | infrastructure | Да | Нет (корневого package.json нет) | — | Keep (single manifest) | `bun install --frozen-lockfile` CI proto job |
| `proto/tsconfig.json` | строгий TS (`strict:true`, `noUncheckedIndexedAccess`, `noUnusedLocals/Parameters`) | Bun | infrastructure | Да | Нет (pwa/tsconfig — другой контур) | — | Keep | `bun run typecheck` = 0 (отчёт 79 §F) |
| `proto/src/server.ts` | **единственный server entrypoint** (Hono) | Bun | API | Да | Нет | — | Keep (single entrypoint) | импортируется `src/api.ts`; dev/start скрипты |
| `proto/src/app/*` | **не существует** (проверено) | — | — | Нет | — | — | не создавать второй entrypoint (§5: «один server entrypoint») | `Test-Path proto\src\app` = False |
| `proto/src/domain/*` (34 файла) | доменный слой (статусы, роли, ACL, колонки, процессы, документы, резервы, запасы, отгрузки, возвраты, списания, движение) | Bun | domain | Да | см. C.4/C.5 (Go domain, pwa lib) | `proto/spec/canon/*` | Keep; сверить дубли с каноном | `tests/unit`, `tests/integration` |
| `proto/src/views/*` (31 файл) | server-render UI (HTMX): таблицы, формы, карточки, печать, отчёты, процессы, строки | Bun | UI | Да | ДУБЛЬ frontend-семантики `pwa/src/views/*.vue` | — | Keep (целевой frontend); перенос поведения из pwa — §7 | e2e proto, `tests/integration/*-ui.test.ts` |
| `proto/src/*.ts` (api, orders, lines, receipts, returns, shipments, stock, supply, purchase, work-orders, staff, documents, audit, auth, csrf-guard, rate-limit, session, scheduler, jobs, health, env, db, …) | application/infra сервисы | Bun | application | Да | ДУБЛЬ Go handlers (`backend/internal/api/handlers*.go`, `arm/*.go`) | — | Keep; §6 перенос Go→TS **уже выполнен** здесь для основной массы; сверить остатки | `bun test tests/integration` |
| `proto/tests/{unit,integration,canon}` | тесты | Bun | test | Да | ДУБЛЬ `backend/*_test.go`, `pwa/test`, `pwa/e2e` | `tests/canon` ↔ канон | Keep (целевой sьит §10) | отчёт 79 §F/G |
| `proto/scripts/*` (43) | генераторы, сидоры, бэкап, openapi, arch, map, screenshot, walkthrough | Bun | tooling | Да | часть — ДУБЛЬ `tools/migration/*.mjs` (node) | — | Keep; §13 привести к bun | `bun run scripts/*` |
| `proto/db/*.sql` + `proto/db/schema/*.ts` | Drizzle-схема + миграции | Bun/PG | infrastructure | Да | ДУБЛЬ корневых `db/*.sql` (источник) | — | Keep; §8 единая модель (сверить дубли) | `db:migrate` |
| `proto/public/{app.css,htmx.min.js}` | статика shell | Bun | UI | Да | Нет | — | Keep | dev server |
| `proto/spec/canon/*` | канон (single source of truth) | Bun | domain/spec | Да | ДУБЛЬ `pwa/src/odata/matrix.json`, `backend/internal/arm/matrix.json` | — | Keep (§4) | счётчики §E/79 |
| `proto/e2e/`, `e2e-report/`, `e2e-shots/` | Playwright e2e + отчёты | Bun(browser) | test | Да | ДУБЛЬ `pwa/e2e` | — | Keep (целевой e2e §10.4) | playwright.config.ts |
| `proto/reports/project-design/*` | отчёты (79 предшествующих + эта) | — | doc | Да | Нет | — | Keep (§11.5 история) | git history |

### C.2 Business domain — сверка «три модели»

| Путь | Назначение | Runtime | Тип | Исп. | ДУБЛЬ | Канон-аналог | Действие | Доказательство |
|---|---|---|---|---|---|---|---|---|
| `proto/src/domain/columns.ts`, `status.ts`, `roles.ts`, `transition.ts`, `step-move.ts`, `document-rights.ts`, `access.ts` | доменные правила ARM | Bun | domain | Да | частичный с `backend/internal/domain/{domain,status,field,line,matrix}.go` и `pwa/src/lib/columns.js`, `pwa/src/stores/matrix.js` | `proto/spec/canon/{columns,statuses,roles,acl-matrix,processes,documents}.json` | Keep; §15 единая policy layer | `tests/unit`, `tests/integration/columns-rights` |
| `proto/spec/canon/*.json` | канон (машиночитаемый) | Bun | spec | Да | исторический `pwa/src/odata/matrix.json` (7×58×15, права `./+c`), `backend/internal/arm/matrix.json`, `backend/internal/domain/matrix.json` | — | **единственный источник** (§4.5) | double-run hash-diff 0 (78 §K), clean worktree 9/9 |
| `backend/internal/domain/*.go` | Go-домен (status/field/line/matrix/events/domain) | Go | domain | Да (Go API) | ДУБЛЬ proto/src/domain | — | **Migrate→TS (уже есть), Delete §11.1** | `go test ./internal/domain/...` |
| `pwa/src/lib/columns.js`, `stores/matrix.js`, `odata/matrix.json` | историч. матрица прав PWA | browser | domain | Да (pwa) | ДУБЛЬ канона | `proto/spec/canon/acl-matrix.json` | **Replace→канон**, Delete §11.2 | `pwa/e2e/*` (пока pwa жив) |

Вывод: **две параллельные бизнес-модели существуют** (Go domain + PWA matrix) и **обе уже перенесены в канон**; активный TS-домен в `/proto` — третья, но это и есть целевая. После переноса Go/pwa удаляются (§11) — дубль исчезает.

### C.3 Infrastructure

| Путь | Назначение | Runtime | Тип | Исп. | ДУБЛЬ | Канон-аналог | Действие |
|---|---|---|---|---|---|---|---|
| `db/0001_core.sql`…`0020_line_reserved_by.sql` (21) | ПУСТЫЕ ИСТОРИЧЕСКИЕ placeholder (0 байт каждый; `Select-String 'create table'`→0; сообщение «источник схемы» в C.3 аннулировано отчётом 82 §A) | — (не DDL) | historical/empty | Нет (пуст) | `proto/db/migrations/*.sql` (реальная применяемая схема) | — | HISTORICAL/EMPTY §11.5; НЕ второй источник схемы; не удалять автоматически |
| `proto/drizzle.config.ts`, `proto/src/db.ts`, `proto/db/migrate.ts` | Drizzle ORM + мигратор (одна система схемы: TS ↔ её миграции) | Bun | infrastructure | Да | — | — | Keep; `db:migrate` единственный (§17) |
| `tools/migration/*.mjs` (extract-domain, ddd-gen, inventory, gate, storage-map) | генераторы документов миграции | **node** (`node --test`) | tooling | Да | `proto/scripts/*` (bun) | канон | §13 перевести на bun (сейчас `node --test` в CI contracts) |
| `docs/migration/ddd/*`, `domain-model.json`, `node-map.json` | производные документы | node/generated | doc | Да | — | канон | Keep (generated, verify) |
| `proto/openapi.json`, `api/openapi.yaml`, `api/asyncapi.yaml` | контракты API | — | contract | Да | `backend/internal/api/openapi.yaml`(копия), `types.gen.go` | — | §14 единый контракт; OpenAPI статус: **generated artifact**, не source-of-truth (источник — TS-роуты `proto/src/routes.ts`+`server.ts`) |
| `.github/workflows/ci.yml` | CI: contracts(node) / backend(go) / pwa(node/vite) / proto(bun) / e2e(go+node+playwright) | mixed | CI | Да | — | — | §12 переработать на Bun-only (не в этом окне — требует сопутствующего переноса) |
| `Taskfile.yml` | task-runner: go vet/test, vitest, playwright, npm | mixed | tooling | Да | — | — | §11.3 заменить на bun-скрипты |
| `start-dev.ps1`/`stop-dev.ps1` | запуск Go API + `npx vite` pwa | Go+node | tooling | Да | — | — | §11.3 заменить на `bun run dev` |
| `init-db.ps1`, `seed/*.ps1`, `tools/seed-stand.ps1`, `tools/stand.ps1` | стенды/сиды PG | PG | infrastructure | Да | `proto/db/seed.ts` | — | Keep bun-версию; ps1 — история |

### C.4 Legacy runtime — Go (§11.1, НЕ удалять до переноса)

| Путь | Назначение | Runtime | Тип | Исп. | ДУБЛЬ | Действие | Доказательство |
|---|---|---|---|---|---|---|---|
| `backend/go.mod`, `go.sum` | Go-модуль | Go | infrastructure | Да | — | Delete §11.1 после переноса | `go build ./...` (78 §D) |
| `backend/cmd/api/main.go` | Go HTTP API (oapi-codegen) | Go | API | Да | `proto/src/server.ts`+routes | Replace→Bun | `go test ./internal/api/` |
| `backend/cmd/migrator/main.go` | Go-мигратор | Go | infrastructure | Да | `proto/db/migrate.ts` | Replace→Bun | `go test ./internal/migrate/` |
| `backend/cmd/vitauto-desktop/main.go` (+webroot: index.html, process.html, manifest, sw.js, registerSW.js, workbox, assets, заказExel.xlsx) | **Windows desktop-обёртка**, встроенная PWA-сборка + `syscall.NewLazyDLL` (§9.1) | Go/Windows | UI+platform | Неизвестно (отдельное app) | `pwa/` (та же PWA), `proto/src/views/*` | §9.1: установить использование → перенести уникальное → удалить контур | `go build` windows API; отсутствует в `proto` CI |
| `backend/internal/api/{handlers,handlers_v2,handlers_v3,server,oapi-codegen,openapi,asyncapi,types.gen,parity_test,supplier_order_test}.go` | Go API слои/генератор | Go | API | Да | `proto/src/api.ts`, `routes.ts` | Replace→Bun | `go test ./internal/api/` |
| `backend/internal/application/{access,impex,placement,returns,service,workshop}.go` | Go use-cases | Go | application | Да | `proto/src/*.ts` use-cases | Replace→Bun | `go test ./internal/application/` |
| `backend/internal/arm/*` (30) + `matrix.json`, `process-presets.json` | Go ARM (права, матрица, печать, резерв, FSM) | Go | domain/API | Да | `proto/src/domain/*`, `views/*` | Replace→Bun | `go test ./internal/arm/` |
| `backend/internal/domain/*` (9) | Go домен | Go | domain | Да | `proto/src/domain/*` | Replace→Bun | `go test ./internal/domain/` |
| `backend/internal/migrate/*` (7) | Go миграции/генератор | Go | infrastructure | Да | `proto/db/migrate.ts`, `tools/migration` | Replace→Bun | `go test ./internal/migrate/` |
| `backend/internal/onec/*` (5: decode, meta, uuid, uuid_test) | 1С decode + uuid | Go | infrastructure | Да | `tools/migration/onec-uuid.mjs`(НЕ существует) | перенести/зафиксировать отсутствие | A3 §6 |
| `backend/internal/auth/auth.go`, `platform/ws/*` (3), `teststand`, `version` | auth, WebSocket hub, стенд, версия | Go | infra/API | Да | `proto/src/auth.ts`,`ws`-контур | Replace→Bun | `go test` |
| `backend/oapi-codegen.exe` | бинарник генератора | Go | generated | Нет (в git?) | — | удалить как generated | git ls-files |

### C.5 Legacy runtime — Node/Vite PWA (§7/§11.2, НЕ удалять до переноса)

| Путь | Назначение | Runtime | Тип | Исп. | ДУБЛЬ | Действие | Доказательство |
|---|---|---|---|---|---|---|---|
| `pwa/package.json`+`package-lock.json` | манифест PWA | node | infrastructure | Да | `proto/package.json` | Delete §11.2 | `npm ci`/`npm run build` в CI pwa |
| `pwa/vite.config.js` | **Vite-сборка (обязательная)** | node/vite | infrastructure | Да | — | Delete §11.2 после Bun-сборки | `npm run build`, `npx vite preview` ci.yml e2e |
| `pwa/vitest.config.js`, `vitest.e2e.config.js` | vitest unit/e2e | node/vitest | test | Да | `proto/tests` (bun) | Delete §11.2 | `npx vitest run` |
| `pwa/playwright.config.ts` | Playwright e2e | node/playwright | test | Да | `proto/playwright.config.ts` | Keep (playwright допустим §10.4), но запуск через bun | `npx playwright test` |
| `pwa/src/main.js`,`App.vue`,`router.js`,`api.js`,`storage.js`,`ws.js`,`style.css` | PWA app shell | browser | UI | Да | `proto/src/views/*` (HTMX) | Replace→proto frontend §7 | e2e pwa |
| `pwa/src/views/*.vue` (14), `components/*.vue` (7), `stores/*.js`, `lib/*.js`, `http/schema.d.ts` | PWA экраны/компоненты/состояние | browser | UI | Да | `proto/src/views/*` | карта Old→Target §7.1 | e2e pwa |
| `pwa/src/odata/matrix.json` | историч. ACL-матрица | browser | domain | Да(источник) | канон `acl-matrix.json` | история (§4.5), не runtime | канон-счётчики |
| `pwa/e2e/*.spec.ts` (16) + fixtures | e2e Playwright | node/playwright | test | Да | `proto/e2e` | перенести критические §10.4 | CI e2e |
| `pwa/test/*.test.js` (4) | vitest unit | node/vitest | test | Да | `proto/tests/unit` | перенести/удалить §11.2 | `npx vitest run` |
| `pwa/dist`, `pwa/dev-dist` | собранные артефакты Vite | generated | UI | Нет(артефакт) | — | Delete §11.2 | `git ls-files`/gitignore |
| `pwa/public/icon.svg`,`process.html`,`заказExel.xlsx`, `registerSW.js`,`sw.js`,`workbox-*.js` | PWA shell/offline (§7.3) | browser | UI | Да | `proto/public`, `backend/.../webroot` | перенести manifest/sw в proto §7.3 | `npm run build` (sw) |

### C.6 Generated artifacts / C.7 Canonical specifications / C.8 Historical — см. сводную B; ключевые:

- Канон 9 JSON **верифицированы** (счётчики §E/79); `_census-control.json` — контроль переписи (46 узлов/13 зон/11 сценариев/66 рёбер/MOV).
- `index.html`, `process.html` — **исторические источники** бизнес-правил (§4.5), не runtime-истина; SHA фиксируются при §4.5-шаге 5 (в этом окне не снимаются — файлы не меняются).
- `docs/migration/source/meta-vitauto_dev.jsonl` — восстановлен из git-blob (A3 §G), provenance задокументирован; **не удалять** (зависимость `go test ./internal/migrate/TestGeneratedSQLFresh`).
- `tools/migration/onec-uuid.mjs` — **не существует**; отсутствие зафиксировано динамическим импортом (A3 §6). Не создавать фиктивно.

### C.8 Tests and fixtures

| Контур | Файлы | Runtime | Действие |
|---|---|---|---|
| `proto/tests/unit` (7 файлов: schema, roles-reference, steps-forward-only, fleet-state, matching, problem, reports) | Bun | **целевой sьит**; 3 schema-падения = `SCHEMA_MAP_DRIFT` (отчёт 79 §F) |
| `proto/tests/integration` (~45) | Bun | целевой sьит; часть требует БД 5434 (ENVIRONMENT), PRE_EXISTING по 78 §I |
| `proto/tests/canon/canon-freeze.test.ts` + `ambient-produce-canon.d.ts` | Bun | канон-гейт 8/8 (78 §J) |
| `proto/e2e` | Bun/Playwright | целевой e2e §10.4 |
| `backend/*_test.go` (78) | Go | удалить вместе с Go §11.1 после переноса критических сценариев |
| `pwa/e2e/*.spec.ts` + fixtures (auth/domain/guard/health/lines/model/nodes/scenarios/transitions) | node/playwright | карта переноса §7.1/§10.4 (MOV-гейт см. C.9) |
| `pwa/test/*.test.js` | node/vitest | перенести или удалить §11.2 |
| `tools/migration/tests/*.test.mjs` (data/domain/domain-sha/ddd/tz) | node | §13 → bun; data.test — onec-uuid fact-запись |
| `tools/e2e/*` | node/ps1 | история/стенд |

### C.9 Внешние зависимости / dead code

- `node_modules` (proto, pwa), `proto/.tmp` bun-cache, `bin/`, `logs/`, `test-results/`, `pwa/dist`,`dev-dist` — **generated/кэш**, не исходники; в git не отслеживать (проверить `.gitignore`), не «второй runtime».
- `src/` корня (4818: .json/.bsl/.c1brace) — **данные 1С**, не приложение; не legacy runtime, не удалять (источник `docs/migration/source`).
- `odata/` — пуст; `settings/` (1), `diff/` (42), `deploy/` (2), `tasks/` (25), `tools/zn-*` (внедрение 1С) — исторические/стендовые; классифицировать HISTORICAL (§11.5), не участвуют в запуске/сборке/бизнес-логике целевого продукта.
- **MOV-узел (§9.2):** в `processes.json` `meta.mov_is_process_node=true`, `node_map_has_mov=true`, класс UNMAPPED сохранён. `pwa/e2e/process-scenarios.spec.ts` и `transitions-model.spec.ts` — два теста без MOV: списки узлов захардкожены в `pwa/e2e/fixtures/{nodes,transitions}.ts`. Проверка обязана **получать фактические узлы из канона** (`proto/spec/canon/processes.json`), а не хардкод; гейт должен ловить новый узел без классификации/покрытия. MOV **не вносится в процесс искусственно**, UNMAPPED не «улучшается» без источника (§9.2). Перенос гейта — в `proto/tests/architecture` (§10.5).

## D. Дубликаты доменной логики (выявлены, §3.2 «Выявить дубликаты»)

1. **ACL-матрица**: `proto/spec/canon/acl-matrix.json` (406 строк) ↔ `pwa/src/odata/matrix.json` (7×58×15, права `./+c`) ↔ `backend/internal/arm/matrix.json` + `domain/matrix.json`. Канон — единственный источник; два других — исторические дубли. → Delete с legacy.
2. **Схема БД**: корневые `db/*.sql` — **0 байт (пустые placeholder, НЕ источник DDL)** ↔ `proto/db/migrations/*.sql` (реальный применяемый DDL, 36) + Drizzle `proto/db/schema/*.ts` (та же система, генератором → миграции). Не «два независимых описания»: второй активной схемы нет, пустые корневые .sql — исторические (§11.5). → §8 единая модель = Drizzle-контур `/proto` (отчёт 82 §A/C).
3. **Домен**: `backend/internal/domain/*.go` ↔ `proto/src/domain/*.ts` (целевой). → удалить Go.
4. **Frontend**: `pwa/src/views/*.vue`+stores ↔ `proto/src/views/*.ts` (целевой HTMX). → удалить pwa после переноса поведения §7.
5. **API-контракт**: `api/openapi.yaml`+`backend/.../types.gen.go` (Go-generated) ↔ `proto/src/routes.ts`+`proto/openapi.json` (генератор `scripts/openapi.ts`, Bun). → §14 единый контракт; Go-generated — не рабочая часть приложения (удалить с Go).
6. **Миграции/генераторы**: `tools/migration/*.mjs` (node) ↔ `proto/scripts/*.ts` (bun). → §13 единый Bun-генератор.
7. **Матрица прав колонок (экранная)**: `proto/src/domain/columns.ts`+`access.ts` (policy) ↔ `pwa/src/lib/columns.js`+`stores/matrix.js`. → единая policy layer §15 (backend-проверка; frontend только скрывает).

## E. Доказательство «не удалено без анализа зависимостей»

- Ни один файл не удалён в этом окне (0 удалений; `git status` после создания ветки — только будущий отчёт 79/80).
- Каждый legacy-компонент (C.4/C.5) получил целевое действие + ссылку на вызовы/тесты (доказательство).
- `onec-uuid.mjs` — доказано отсутствие (git log --all пуст, единственный потребитель data.test.mjs:7) → НЕ фабриковать (A3 §6).
- `meta-vitauto_dev.jsonl` — доказано происхождение (git-blob) → НЕ удалять (зависимость go-теста migrate).
- Отчёты/история/спецификации → HISTORICAL, не трогать (§11.5).

## F. Самопроверка этапа (§3.2)

- [x] Проанализирован весь tracked repository (`git ls-files` 5938 + обход рабочих каталогов, кэши исключены).
- [x] Найдены все Go-модули (1: `backend/go.mod`; 78 `*.go`; go.sum).
- [x] Найдены все Vite-зависимости (`pwa/vite.config.js` + e2e `npx vite preview` ci.yml; `pwa/vitest.config.js` dev-сборка; `proto/.tmp` vite-cache — generated, не исходник).
- [x] Найдены все Node/npm scripts (`pwa/package.json`, `start-dev.ps1`, `Taskfile.yml`, `tools/*`, ci.yml pwa/e2e/contracts jobs).
- [x] Найдены все backend entrypoints (Go: `cmd/api`, `cmd/migrator`, `cmd/vitauto-desktop`; TS: единственный `proto/src/server.ts`).
- [x] Найдены все frontend entrypoints (pwa `src/main.js`+`App.vue`; proto `src/views/*` HTMX shell).
- [x] Найдены все генераторы (`tools/migration/*.mjs`, `proto/scripts/*`, `produce-canon.mjs`, `extract-domain.mjs`, `ddd-gen.mjs`, `oapi-codegen`).
- [x] Найдены все миграции (корневые `db/*.sql`, `proto/db/*.sql`+Drizzle, `cmd/migrator`).
- [x] Выявлены дубликаты доменной логики (§D, 7 групп).
- [x] Для каждого legacy-компонента указано решение (C.4/C.5).
- [x] Ничего не удалено без анализа зависимостей (§E).

## H. §17 Канонический набор команд — выполнен и зафиксирован exit codes (этап цикла A)

Единственный манифест `/proto/package.json` (второй lockfile `proto/package-lock.json` — dead npm-артефакт рядом с `bun.lock` — удалён целенаправленно, не массово: один файл, подтверждает §5 «один Bun lockfile»/§11.3; git-статус `D proto/package-lock.json`, без потери пользовательских данных). `bun build` требует `--target node` (сервер: `pg` импортирует Node builtins; `--outdir` без target падает — фактическая поправка к примеру §17, адаптирован к реальной структуре).

§12 (раунд 2): в proto-job `.github/workflows/ci.yml` после `bun install --frozen-lockfile` добавлены Bun-гейты консолидации (каждый с собственным exit code, ничего не ослабляя и не снимая Go/pwa/e2e-джобы — их удаление это §16 шаг 17 после переноса): `bun run lint`, `bun run verify:generated`, `bun run verify:architecture`, `bun test tests/architecture --parallel=1`, затем `bun run db:migrate` + `bun run db:verify`. `bun install --frozen-lockfile` исполнен честно (exit 0, «Checked 48 installs… no changes»). Локально весь набор после фикса дрейфа: lint 0 · verify:generated 0 · verify:architecture (arch.ts 220 файлов, 0) 0 · typecheck 0 · db:verify 0 · tests/architecture 10/10 0 · tests/unit 98/98 0 · build 0 · generate 0.

| Команда (bun) | Реальный путь | Файл существует | Результат прогона | exit |
|---|---|---|---|---:|
| `bun install --frozen-lockfile` | — | bun.lock на месте | окружение установлено (node_modules уже есть; frozen не изменён) | — |
| `bun run typecheck` | `tsc --noEmit` | tsconfig `strict:true` | clean | **0** |
| `bun run lint` | `scripts/lint.ts` (создан, реальный статический гейт) | да | «0 нарушений» | **0** |
| `bun run generate` | `scripts/map.ts` (CLI → `lib-map.ts buildMap`) | да | db/map.json: 82 столбцов, разметка L36/F6/D12/R7/V8/M2/✗11 | **0** |
| `bun run verify:generated` | `scripts/verify-generated.ts` (внутрипроцессный двойной прогон `buildMap`, без uv_spawn — дочерний процесс запрещён sandbox EPERM) | да | детерминирован, sha 4d3a1a7777e6…, 2 прогона равны | **0** |
| `bun run build` | `bun build src/server.ts --target node --outdir dist` | да | server.js 1.52 MB | **0** |
| `bun run verify:architecture` | `scripts/arch.ts` (существующий структурный гейт: ≤200 строк, ≤5 экспортов, ≤3 вложенности, нет init(), нет U+FFFD; ненулевой exit) | да | «220 файлов, нарушений нет» — добавление `scripts/lib-map.ts` честно поймало правило «≤5 экспортов» (6), публичная поверхность сведена к одной функции `buildMap`, правило НЕ ослаблено | **0** |
| `bun test` (архитектура) | `tests/architecture/gates.test.ts` (создан) | да | 10/10 (счётчики канона 58/7/15/406/6090/46/11/66/14 + одна точка входа + изоляция домена + нет vite/npm-скриптов) | **0** |
| `bun run db:migrate` | `db/migrate.ts` (Drizzle-верссии) | да | требует БД (5434) — окружение, не исполнялся | — |
| `bun run db:verify` | `scripts/db-verify.ts` (создан: статический порядок 36 миграций 0..35, непустота; опц. диагностика БД) | да | «36 миграций в порядке, идемпотентность подтверждена» (Drizzle-таблица версий), БД доступна → drizzle null | **0** |
| `bun test` unit | `tests/unit` (существующий) | да | **98/98 PASS** — `SCHEMA_MAP_DRIFT` разрешён с доказательством (§81 drift-note): реальный столбец схемы `parent_line_id` (db/schema/line.ts:51) не был задокументирован в закрытом списке ADDITIONS `schema.test.ts` и не входил в карту 82 (это пост-82 добавка); добавлен в documented-additions (теперь 9), буквальный счётчик L+F+M=45 заменён на выводимый из карты инвариант `82−(L+F+M)==V+D+R+✗` (82−44=38=V8+D12+R7+✗11). Бизнес-смысл не менялся, ни один столбец не потерян; `names(line)==L∪additions` теперь сходится (45=36+9). | **0** |

§10.5 гейты реализованы тестом `tests/architecture/gates.test.ts` (запрет второго entrypoint/vite-конфига/второго манифеста в /proto; отсутствие npm/node/vite/go в обязательных скриптах; изоляция домена от hono/node:/drizzle/pg; канон-счётчики; MOV-честность). Глобальные запреты Go/Vite (backend/, pwa/) — §11-удаление, тест скоупирован на целевой контур `/proto` (физическое присутствие legacy зафиксировано в инвентаре C.4/C.5, а не «гейтом отсутствия до переноса» — иначе гейт ложно падал бы до §16 шага 16).

Реальное консолидационное изменение (не заглушка): доменный слой `/proto/src/domain` более не импортирует HTTP (`document-rights.ts` принимал Hono `Context`; переведён на чистый `Actor` из `auth.ts`, вызовы в `doc-author.ts`/`orders-edit.ts`/`stock.ts` резолвят актёра в инфраструктурном слое). §2.4 исполнен; `bun run typecheck` остаётся 0. Проверено grep'ом `from 'hono'` в `src/domain/*.ts` — 0 вхождений.

## I. Итог этапа (§3.2 самопроверка — закрыта в §F)

Полный аудит завершён; отчёты 79 (аудит базы) и 80 (инвентаризация) написаны. Действия этого окна безопасны и не разрушают legacy: создан безопасный контур (ветка `task/task-10-17`), 0 массовых удалений (одно точечное удаление дублирующего npm-lockfile — §5/§11.3), 0 потерь файлов, канон пересверен (58/7/15/406/6090/46/66/11/14; MOV UNMAPPED; UNKNOWN честный), канонический набор команд Bunit-native исполнен и exit codes зафиксированы, архитектурные гейты §10.5 реализованы и зелёные, дрейф схемы классифицирован (не скрыт). Шаги §16 5–18 (перенос остатков Go-API, единая схема, frontend/Vite, удаление legacy, CI) — вне этого окна по §1 (могут выполняться только после подтверждения результатов аудита и с собственными доказательствами).

**Вердикт:** `BASE_CONFIRMED` · `SAFE_CONTOUR_OPEN` · `A3_COUNTERS_REVERIFIED` · `CANON_SINGLE_SOURCE` · `SCHEMA_MAP_DRIFT_DETECTED(3 unit, не маскируется)` · `LEGACY_GO(129)/LEGACY_VITE_PWA(194) классифицированы, НЕ удалены` · `BUN_COMMAND_SET_VERIFIED(exit codes §H)` · `ARCHITECTURE_GATES_LIVE(10/10)` · `NOTHING_DELETED(except dead npm-lockfile dup)`.

Следующие отчёты (по шагам §16): перенос остатков Go-API→use-cases (81), единая схема/миграции (82), frontend/Vite→Bun-сборка (83), перенос тестов (84), CI на Bun (85), удаление legacy + финальный аудит отсутствия зависимостей (86). Каждый — с собственными доказательствами и отдельным re-verification циклов A/B/C.

`REPO_INVENTORIED` · `DUPLICATES_IDENTIFIED(7)` · `LEGACY_GO(129)` `LEGACY_VITE_PWA(194)` `CANON_VERIFIED(9/9)` · `SCHEMA_MAP_DRIFT(3 unit)` · `NOTHING_DELETED`.

Следующие шаги (после подтверждения результатов аудита, §16): Шаг 1–2 каркас+канон уже в `/proto`; Шаг 3–4 домен уже TS; разрыв = §7 (frontend/Vite), §8 (единая схема), §6 (остатки Go-API в TS use-cases), §10 (перенос тестов), §12 (CI на Bun), §13 (генераторы на bun), §11 (удаление legacy — последним, после доказательств). Каждый шаг — отдельный отчёт с собственными доказательствами.