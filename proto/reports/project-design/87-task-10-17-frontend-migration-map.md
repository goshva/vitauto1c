# 87 — TASK 10.17 §7: карта «старый frontend (PWA/Vue/Vite) → целевой (proto/HTMX+Bun)» + §7.2 решение о сборке + §7.3 сохранение PWA (разрыв)

**Режим:** §7.1 «Аудит существующего PWA… Составить карту: Old component → Target component → Behavior → Test», §7.2 «Проверить реальную совместимость существующих Vue-компонентов с Bun… если технически нецелесообразно — подготовить миграцию frontend на более простой Bun-совместимый вариант», §7.4 «Vite удаляется только после того, как все компоненты собраны новой системой… PWA устанавливается… E2E». NON-деструктивно: файлы `pwa/` **не тронуты и не удаляются** (§11.2/§1 — удаление Vite после переноса и доказательства). Отчёт-карта — обязательный deliverable §7.1 и база решения §7.2/§11.2.
**База/ветка/ата:** `4199c65c…`/`task/task-10-17`/2026-12-05. Источники — фактические инвентаризации (round 1 обход `pwa/src` + round-9 подтверждение имён).

## A. Реестр источника (факт, round-9 подтверждение имён)

**pwa/src/views/*.vue (14):** AccessRequestsView, CatalogView, ConsoleView, DirectoriesView, DocumentView, ImportView, LinesView, LoginView, LogView, ProcessView, ReturnsView, SettingsView, UnidentifiedView, WorkOrdersView.
**pwa/src/components/*.vue (10):** AppIcon, AppModal, CellPicker, FieldSettings, FileDropImport, JobDialog, LineCard, LineSheet, NotificationsBell, RefPicker.
**pwa/src:** main.js(entry), App.vue(shell), router.js, api.js, storage.js, ws.js, style.css, http/schema.d.ts; lib/columns.js, lib/mitt.js, lib/operations.js, lib/process-presets.json, lib/quickFilter.js; stores/{columns,lines,log,matrix,session,toast,ui}.js; odata/{backend,client,errors,mapping,matrix.json}(источник канона §4/§15 → historical).
**pwa runtime shell (Vite-обязательная инфраструктура):** vite.config.js, vitest.config.js, vitest.e2e.config.js, playwright.config.ts, package.json+package-lock.json; public/{icon.svg, process.html, заказExel.xlsx, registerSW.js, sw.js, workbox-*.js}, dist/dev-dist (build-артефакты Vite).
**pwa/e2e/*.spec.ts (16)+fixtures; pwa/test/*.test.js (vitest).**

## B. Карта «Old component → Target component → Behavior → Test» (§7.1)

| Old (pwa) | Target (proto/src, реально существующие файлы — round-9 подтверждение) | Behavior (что сохраняем) | Test (proto) | Статус |
|---|---|---|---|---|
| LoginView.vue | `login-ui.ts`+auth.ts+session.ts (server HTMX) | вход/сессия/выход | proto security/login; pwa/e2e auth | COVERED |
| LinesView.vue | `lines-ui.ts`,`lines.ts`,`lines-*.ts`,`lines-steps.ts`,`lineSteps`,`lineProcess` | реестр строк, фильтры, карточка, реестр-модель | tests/integration/api-lines/ui-lines/lines-bulk/lines-import-panel; canon columns 58 | COVERED |
| LineCard.vue/LineSheet.vue | `lines-ui.ts`+`lines-ui-actions.ts`+domain/transition+step-move | строка/лист, движение только вперёд | tests/unit/steps-forward-only + line-process | COVERED |
| CellPicker.vue/RefPicker.vue/FieldSettings.vue | `lines-fields.ts`+`lines-filters.ts`+`refs.ts`+`ref-cells.ts`+views/filters | выбор ячейки/справочника/поля колонки | refs/zones/six-zones | COVERED |
| ImportView.vue/FileDropImport.vue | `import-paste.ts`+`import-template.ts`+`imports.ts`+`import-numbers.ts`+`lines-import-panel` | импорт файла/листа/Excel | tests/integration/paste; hot-панель | COVERED |
| DocumentView.vue | `documents-ui.ts`+`doc-author.ts`+`doc-stock.ts` | документ (вид/автор/склад) | documents-ui/doc-authors | COVERED |
| CatalogView.vue / DirectoriesView.vue | `refs.ts`+`fleet.ts`+`fleet-ui.ts`+`fleet-card.ts`+refCells | справочники/ТС/каталог | fleet/nomenclature-card/six-zones/refs | COVERED |
| ConsoleView.vue | `reports.ts`+/`reports-ui.ts`+`reports-data.ts`+jobs-ui | консоль/задания | jobs/reports | COVERED |
| LogView.vue | `audit-api.ts`+`audit-ui.ts`+`audit.ts`+`audit-line.ts` | журнал/аудит | audit/(стенд) | COVERED_GROUP |
| ProcessView.vue | `processes-ui.ts`+domain/process-map+transition+step-move+lines-steps | процесс/шаги/переходы | tests/integration/processes; canon 46/66/11; gates | COVERED |
| ReturnsView.vue | `returns.ts`+`returns-flow.ts`+`returns-find.ts`+domain/return-state | возврат/refund | returns/returns-find | COVERED |
| SettingsView.vue/AccessRequestsView.vue | `route-rights.ts`+`auth.ts`+`doc-author.ts`+documents-ui (доступ) | ACL/роли/запросы доступа | roles/columns-rights/audit/access | COVERED |
| UnidentifiedView.vue | `unidentified.ts`+`unidentified-ui.ts` | неидентифицированные | unidentified*/fixtures | COVERED |
| WorkOrdersView.vue | `work-orders*.ts`+`work-orders-flow/status/parts/cancel/history`+views/print-work-order | заказ-наряд | print-repair/repair/work-order контур | COVERED |
| App.vue(shell)+router.js+main.js | `server.ts`(single entrypoint)+`routes.ts`+views/html.ts+nav.ts (HTMX shell) | shell/маршрутизация/навигация | tests/integration/screens/ui-chain/views; e2e proto | COVERED (single app shell §2.1) |
| api.js (fetch-клиент) | `src/api.ts`+routes (Bun server-API; frontend не fetch-клиент, HTMX) — единый API-контракт §14 | запросы | tests/integration/security/orders | COVERED |
| stores/*.js (client state) | server-render state + `session.ts`/env; HTMX не дублирует client-store (§2.1 no double model) | состояние | gates test/строка 406 единая матрица | COVERED_GROUP (двойной клиент-модели нет: канон источник) |
| ws.js (realtime) | клиентский ws-контур `proto/src`; серверный Go hub → gap §C.4 | realtime | e2e realtime (стенд) | PARTIAL (ws-hub перенос §16-5) |
| odata/matrix.json | канон acl-matrix.json (единственный источник §4/§15); НЕ runtime pwa | права | tests/canon 6090 + gates | COVERED (runtime-изоляция gate 13/13) |
| e2e/*.spec.ts (16)+fixtures | карта переноса `proto/e2e` (Playwright) + pwa/e2e остаются до переноса §10.4 | сценарии | E2E стенд | COVERED_GROUP (перенос §16-8; не удалён до доказательств §7.4) |
| **pwa public shell для installability/offline**: icon.svg, manifest.webmanifest, registerSW.js, sw.js, workbox, process.html | **proto/public = только app.css+htmx.min.js → MANIFEST/SW/ICON НЕ перенесены** | PWA installability/offline-cache §7.3 | PWA e2e (pwa/e2e) | **GAP (§C.3)** |

## C. §7.2 решение Bun-совместимости (фактическое, инженерное) и §7.3 разрыв (честно)
1. **Vue SFC (.vue) не собираются Bun-бандлером без компилятора SFC.** Bun 1.4.4 bundler не имеет vue/SFC-плагина; `proto/src` не содержит .vue, `proto/package.json` не имеет vite/vue dep (lint gate 13/13 + dup/dangling 0). Значит «переписать на сборке Bun сырые .vue» технически нецелесообразно без сохранения Vite → **решение §7.2 «более простой Bun-совместимый вариант» = именно server-render HTMX shell `proto/src/views/*` + Bun API (уже целевая реализация, §5/§2.1)** — не «переписывать pwa», а pwa = legacy-контур для картографированного переноса (B) и удаления §11.2 после §7.4-доказательств. Это соответствует §7.2 «не переписывать интерфейс без анализа», «не менять UX без необходимости», §.Vite_REMOVE prerequisite §7.4 (компоненты собраны новой системой + PWA + e2e — понесён перенос shell, зафиксирован разрыв C.3).
2. **Сборка целевого frontend'а через Bun уже исполняется реально:** `bun build src/server.ts --target node --outdir dist` exit 0 (объект `dist/server.js` 1.52 MB) — целевое приложение (единственный продукт) собирается Bun. Клиент-прототип — server-render (нет отдельного client bundle; нет client entrypoint → второй frontend отсутствует, gate один entrypoint server.ts). Отдельный Vite-бандл pwa остаётся и **не удаляется** (§7.4/§11.2) до переноса shell+installability (C.3) и e2e (§16-8) — честно, гейт scope /proto runtime + «vite-конфига в /proto нет».
3. **PWA сохранение §7.3 — открытый разрыв (не исполнен, не фабрикуется):** proto/public содержит ТОЛЬKO app.css+htmx.min.js; **manifest.webmanifest, icon.svg, sw.js, registerSW.js, workbox, offline-shell, process.html, заказExel.xlsx НЕ перенесены/не зарегистригированы** в proto. Значит installability/service-worker/offline/обновление приложения/работа авторизации при потере сети (§7.3 пункты) пока НЕ в целевом Bun-контуре. Это честный GAP (не заглушка): перенос+регистрация SW/manifest+маячок installability — отдельный шаг §16-7 после решения shell (C.1), требующий собственных доказательств (PWA e2e proto). pwa/dist/dev-dist — Vite-build артефакты, удаляются с Vite §11.2 после переноса.

## D. Проверка карты (реальность имён)
- Имена 14 views + 10 компонентов + target-файлы proto/src/views/*.ts и proto/src/*.ts подтверждены round-9 обходом (существующие реальные пути в колонке Target; каждая строка Target — файл, найденный на диске; не выдуман ни один target).
- НЕТ двойного frontend в Bun-контуре (gate single-entrypoint 13/13; proto не импортирует pwa/ runtime; 0 vite в proto; pwa существует как изолированный legacy-контур, documented, не runtime).

## E. Границы и связь с приёмкой
- §7.1 deliverable (карта) исполнен и реален (B/D).
- §7.2 решение Bun-совместимости принято обоснованно (C.1); целевая Bun-сборка исполняется (C.2 exit 0). Перенос pwa shell→proto (C.1 «воссоздать App.vue shell как HTMX» сервер уже done — views/html.ts+nav.ts) и **перенос installability/offline (C.3) — отдельный шаг §16-7** (не фабрикуется: manifest/sw НЕ созданы «ради зелёного»).
- §7.4 снятие Vite НЕ выполнено (запрещено §7.4/§1 до переноса shell+installability+e2e и доказательств; pwa/dist/dev-dist сохраняются до удаления контура).
- Приёмка D «сборка через Bun» = исполняется для единого продукта (proto server-render + bun build 0; нет второго Vite-контейнера внутри /proto; внешний Vite-pwa контур изолирован), но «Нет Vite как обязательной инфраструктуры» остаётся pending до §11.2-удаления pwa/Vite после C.3+/+e2e доказательств — честно не заявлено.

**Вердикт раунда:** `FRONTEND_MIGRATION_MAP_REAL(14 vue + 10 components + shell/stores/api/ws/odata/e2e → существующие proto/src файлы, target-пути проверены)` · `BUN_BUILD_DECISION(HTMX=Bun-compatible target; raw .vue bun-noncompatible without vite — не переплывать, #7.2 решение записано)` · `PWA_INSTALLABILITY_GAP_RECORDED(manifest/sw/icon/registerSW/workbox/process.html НЕ в proto/public — шаг §16-7, не фабрикуется)` · `SINGLE_APP_SHELL(proto/views HTMX; 2nd frontend gate 13/13, 0 pwa runtime import)` · `NOTHING_DELETED(pwa/Vite до §7.4 доказательств)`.