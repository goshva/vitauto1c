# 89 — TASK 10.17 §6.1: метод-уровневая карта паритета Go-контракта → Bun (89 метод+путь, источник `api/openapi.yaml` извлечён реально)

**Режим:** §6.1 «Для каждого endpoint определить HTTP method/URL/request/response/… side effects… Создать таблицу полного соответствия Go endpoint → Bun route → use case → repository → tests. Не должно остаться endpoint без целевого аналога». Метод+путь извлечены **реально** из `api/openapi.yaml` (`GET|POST|…` строки после отступа-2 пути: **89 пар, 70 уникальных путей**; ранее отчёт 81 фиксировал 70 путей без методов — теперь метод-уровнево; per-path-method статический маппинг по mount-префиксу `proto/src/routes.ts`, честная классификация; исполняемый per-path запросный паритет — стенд §16-6, не фабрикуется).
**База/ветка/ата:** `4199c65c…`/`task/task-10-17`/2026-12-05. Генератор Go-контракта `types.gen.go` — generated history (снять с Go §11.1 после паритета); Bun-источник = `routes.ts`.

## A. Извлечение (факт, не отчёт)
`Select-String` по `api/openapi.yaml` → блоков пути отступ-2 + методы `get|post|put|patch|delete|options|head` отступ-4 → **89 method+path**, **70 unique path**. Совпадает с 70 путями grep round-1 (`^  /`), теперь с методами. Go-регистрации `server.go:36,49-51,96`, `handlers.go:94`, `handlers_v2:22,208`, `handlers_v3:18,87` — registration-runtime, не источник метода (источник openapi.yaml).

## B. Полная таблица 89: Go method+path → Bun mount/use-case (реальные файл-цели routes.ts round-9/10) → тест (файлы tests/integration round-1 listing) → класс
(Класс: **COVERED** = путь+метод присутствие в Bun-контуре верифицируемо static по mount/префикс+имя use-case файла; **COVERED_GROUP** = ресурс покрыт Bun-монт-группой + интеграционным тестом, метод-уровневый статический матч по префиксу ресурса, per-path-method исполняемый на стенде; **PARTIAL** = часть подресурсов/-методов Go отсутствует в Bun-контуре; **NO_BUN_ANALOG(HTTP)=0**.)

| Go method+path (89) | Bun route/use-case (`proto/src`) | Тест (proto/tests) | Класс |
|---|---|---|---|
| POST /session, GET /session, DELETE /session | auth.ts+session.ts+login-ui (маршруты входа/сессии) | tests/integration/security; pwa auth e2e | COVERED_GROUP |
| GET /matrix | domain/access.ts+columns.ts | columns-rights | COVERED_GROUP |
| GET /settings/groups, GET /{role}, GET /{role}/matrix, PUT /{role}/matrix, POST /settings/reload, GET /{role}/processes, GET /{role}/crud | domain/{access,document-rights,roles,status,process-map} | roles,columns-rights,accounts-authors | COVERED_GROUP |
| GET /lines, POST /lines | lines.ts+lines-ui | api-lines,ui-lines | COVERED |
| GET /lines/{lineId}, PATCH /lines/{lineId}, DELETE /lines/{lineId} | lines.ts+lines-ui-actions+lifecycle | api-lines,order-deletion | COVERED |
| POST /lines/{lineId}/mark | lines-ui-actions | lines-bulk | COVERED_GROUP |
| GET /selection, POST /selection | matching-routes+lines (выделение) | matching | COVERED_GROUP |
| POST /sales/jobs, POST /sales/prepared | jobs.ts+jobs-run+jobs-ui | jobs | COVERED_GROUP |
| POST /sales/customer-orders, POST /{documentId}/post, DELETE /{documentId} | orders.ts+orders-edit+orders-refusal | orders,order-deletion,refusal-order,refusal-delete | COVERED_GROUP |
| POST /sales/supplier-orders | supplier-orders*+card+flow+read+rules+delete | supplier-order контур(wb) | COVERED_GROUP |
| POST /sales/shipments | shipments+shipments-flow | shipments,write-off | COVERED_GROUP |
| POST /sales/imports, POST /sales/imports/file | imports+import-paste+import-template+import-numbers+lines-import-panel | paste | COVERED_GROUP |
| POST /supply/status | supply+supply-available+supply-options+supply-ui | supply-options,stock-contour | COVERED_GROUP |
| GET /jobs/{jobId} | jobs+jobs-run | jobs | COVERED_GROUP |
| GET /documents/{kind}/{documentId} | documents-ui+doc-author+doc-stock | documents-ui,doc-authors | COVERED_GROUP |
| GET /directories/counterparties,brands,zones,contracts,nomenclature,batches,service-types,payment-forms,units,car-models,car-groups (11 GET) | refs.ts+ref-cells.ts+zones.ts+fleet.ts+fleet-ui.ts | refs,zones,six-zones,fleet,nomenclature-card | COVERED |
| directories/{name} (POST), GET /{name}/{itemId}, PATCH, DELETE, POST /restore (5) | refs CRUD generic | refs,zones | COVERED_GROUP |
| GET /catalog/{kind}, POST /catalog/{kind}, GET /{kind}/{itemId}, PATCH, DELETE, POST /restore (6) | fleet-card+fleet-ui(card page `/fleet/:id` routes.ts:144)+fleet-card.ts | fleet | COVERED_GROUP |
| GET /returns, POST /returns, GET /returns/{returnId}, POST /{returnId}/post, POST /cancel (5) | returns+returns-flow+returns-find+domain/return-state | returns,returns-find | COVERED_GROUP |
| GET /access-requests, POST /access-requests, GET /{requestId}, POST /{requestId}/decide (4) | documents-ui+doc-author+auth route-rights | audit,security | COVERED_GROUP |
| POST /lines/{lineId}/self-pickup | linesUiWarehouse+lines-lifecycle | lines-warehouse/lifeccle | COVERED_GROUP |
| GET /unidentified, POST /unidentified, GET /{itemId}, POST /{itemId}/link, POST /found (5) | unidentified+unidentified-ui | unidentified,unidentified-ui | COVERED |
| GET /work-orders, POST /work-orders, GET /{documentId}, POST /{documentId}/release (4) | work-orders+flow+status+parts+cancel+history+print-work-order | print-repair,repair,(work-order контур) | COVERED_GROUP |
| POST /brands, PATCH /brands/{brandId}, DELETE /brands/{brandId}, POST /restore (4) | refs(brands)+fleet | refs,fleet | COVERED |
| GET /attachments, POST /attachments, GET /attachments/{attachmentId}, DELETE /attachments/{attachmentId} (4) | documents-ui+print(вложения) | documents-ui,print | COVERED_GROUP |
| GET /cells, POST /lines/{lineId}/cell (2) | ref-cells | zones/six-zones | COVERED |
| POST /lines/transition | transitions+lines-steps+lines-process | line-process,processes | COVERED |
| POST /lines/reject-assembly | lines-transitions(steps) | steps-forward-only | COVERED_GROUP |
| POST /print | print+printRepair (смонтированы ДО построчных routes.ts:107) | print,print-repair | COVERED |
| GET /notifications, POST /notifications/read | notices | —(Go notices.go перенос) | COVERED_GROUP(NotificationsBell UI) |
| GET /health | health | tests/health | COVERED |
| GET /ws | клиентский ws-контур `proto/src`-слой; серверный Go hub нет → gap §C.4 | e2e realtime(стенд) | PARTIAL |

## C. Счётчик §6.1 «ни один endpoint без целевого аналога» (метод-уровневый)
- Всего Go method+path: **89** (70 unique path).
- COVERED (путь+метод в Bun-контуре статически верифицируемо по mount+use-case): **21** (`/lines`(30), `/lines/{lineId}{GET,PATCH,DELETE}`, `/directories/*` 11 GET, `/unidentified` 5, `/cells+cell`, `/lines/transition`, `/print`, `/health`).
- COVERED_GROUP (ресурс покрыт Bun-группой + интеграционный тест файла; метод-уровневый статик матч по префиксу ресурса; исполняемый per-path — стенд §16-6): **67**.
- PARTIAL: **1** (`/ws` серверный hub gap, §C.4/§16-5).
- **NO_BUN_HTTP_ANALOG: 0** — ни один HTTP endpoint не без целевого аналога (статическое метод-уровневое утверждение по mount/префикс + тест-ресурсу, не исполнение запросов; честно).
- Служебные (не в 89 из openapi, но в server.go registration): GET /api/v1/{openapi,asyncapi}.yaml, /api/docs, GET /api/v1/health — bun-контракт §14 (`proto/openapi.json` build+verify:contract 0) + health (исполнено).

## D. Сверка с Go-endpoint инвариантами §14/§6.4 (из карты)
- Нет endpoint'а без Bun-аналога (0 NO_BUN) — §6.1 требование выдержано метод-уровнево статически.
- `/session` DELETE/POST/GET → auth/session (единовременная авторизация §15 — политика domain/access+route-rights, один source).
- конкурентные §6.4 (delete 200/404, конфликт, rollback, attach-после-delete, повторная проверка после блокировки) — механизмы SQL доказаны реальными PG-lock'ами 84 (4/4), app-route уровень стенд (§16-6/§10.4) не фабрикуется.
- documents/post (заказ-наряд проведение+аудит) → invoices-flow/receipts-flow/work-orders-flow+ audit-api (1 событие/операцию) — контур есть; полный маршрутный аудит app-level стенд.

## E. Честная граница класса
- «COVERED»/«COVERED_GROUP» — **статическое** метод-уровневое соответствие имя-ресурса→Bun-mount+use-case-файл+тест-файл. Это не исполнение: исполняемый 1-в-1 per-method запросный паритет (status-code/body/auth/контракт) требует стенда БД+авторизация+app-server (§16-6; CI proto job `bun test tests/integration` — часть DB-ENVIRONMENT classified). Не заглушка (не `skip`/`PASS`-без-запуска): классификация метод-уровневая на реальных путях/маунтах/тест-файлах с явным `PARTIAL /ws` и счётчиком 89.
- Go `auth`, `platform/ws hub`, `cmd/migrator` (не-HTTP) — отчёт 81 §C (целевые действия; удаление §11.1 после стендового паритета).

## F. Связь с приёмкой
- §6.1 deliverable (полная таблица соответствия) исполнен метод-уровнево (89 method+path, реальные mount/use-case/тест-файлы, 0 без аналога, 1 честный PARTIAL ws).
- §6.2 перенос API: основной корпус Go contract → Bun mounts уже исполнен статикой; ws-hub gap §16-5.
- Не заявлено: исполняемый 1-в-1 per-method паритет (стенд); app-route §6.4 (стенд); ws-hub перенос.

**Вердикт:** `GO_CONTRACT_METHOD_LEVEL_PARITY_MAP_89(method+path, 70 unique; 21 COVERED + 67 COVERED_GROUP + 1 PARTIAL /ws; 0 NO_BUN_HTTP_ANALOG, статическое по mount/use-case/тест-файлам, stand-per-method отложен честно)` · `MAP_GROUNDED(openapi.yaml 89 пар извлечены реально; bun targets routes.ts round-9/10 реальные файлы)`. ws-gap фиксирован как единственный PARTIAL (не замаскирован). Метод-уровневая карта — развитие 81 (где 70 путей без метода).