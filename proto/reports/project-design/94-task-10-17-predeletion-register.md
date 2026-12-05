# 94 — TASK 10.17 §11.1: регистр pre-deletion доказательств Go/pwa блоков (git-history + уникальная логика → bun-цель → статус блокировки удаления)

**Режим:** §11.1 «Перед удалением каждого блока проверить Git history и наличие уникальной логики; перенести нужное поведение в Bun; не удалять без анализа зависимостей». НЕ деструктивно: **ничего не удаляется** (§1, delete-lock до подтверждения аудита + §16). Регистр — обязательный §11.1 evidence-артефакт, разрешающий будущее удаление каждого блока после §16; собирается реальным `git log --oneline -1 -- <path>` + `git ls-files --error-unmatch` per path (раунд-16 выполнение, выход 0) + картам целей 81/82/83/87.
**База/ветка/ата:** `4199c65c…`/`task/task-10-17`/2026-12-05.

## A. Метод (исполнен, exit 0)
`git ls-files --error-unmatch <path>` → tracked/untracked; `git log --oneline -1 -- <path>` → наличие истории (доказательство «проверен Git history», §11.1). Для каждого блока: назначение (80 C.4/C.5), уникальная логика (источник), bun-цель (существующий файл 81 §D/round-9), перенос уже исполнен статически (81 method-parity 89), статус блокировки удаления (0 = можно удалять после стендового паритета §16-6 и per-block git-проверки, 1 = нужен перенос, 2 = provenance/не-восстанавливать, 3 = HISTORICAL не удалять автоматически §11.5).

## B. Go блоки → git-присутствие → уникальная логика → bun-цель → блокировка
| Go блок (путь) | git: tracked / last commit (реальные) | Уникальная логика (анализ) | Bun-цель (существует) | Блокировка удаления |
|---|---|---|---|---|
| `cmd/api/main.go` | tracked / d3d7382 (порт 5434→5432) | регистрация 89 Go method+path (81 §B), authed, problem+json | src/routes.ts+server.ts (89: 0 NO_BUN_HTTP) | **удалять после стендового per-method паритета §16-6** (0-метод статика готова) |
| `cmd/migrator/main.go` | tracked/d3d7382 | Go-мигратор | proto/db/migrate.ts + scripts/db-verify.ts (82 §D db:verify 0, 36 миграций) | **удалять после db-паритета стенда** |
| `cmd/vitauto-desktop/main.go`+webroot | tracked/4d49383 (admin crud directories) | Windows desktop-обёртка PWA + webroot shell (9.1) | proto views html.ts (shell) + public (88/93); webroot заказExel/manifest | §9.1: установить использование → перенести уникальное → удалить контур (1 до подтверждения) |
| `internal/arm/print.go` | tracked/48b7d29 (v2 slice returns/access/selfpickup/unidentified/workshop/realtime) | печать 3 формы (HTML-шаблоны) | views/print*.ts + print-repair (87 B; print покрыто tests/integration/print*) | 0 после паритета печати e2e |
| `internal/arm/reserve.go` | tracked/1ed492e (снять резерв только автору D-03 ФТ10) | резерв/снятие автору (§6.3/§2.5) | domain (transition/step-move/аccess) + receipts/stock; 10.3 concurrency-гарантии 84 | 0 (уникальная бизнес-логика перенесена в TS domain; стенд) |
| `internal/arm/matrix.json` | tracked/9e22442 | историч. матрица прав | spec/canon/acl-matrix.json (канон; 6090 83) | 0 с Go (канон источник; history) |
| `internal/platform/ws/hub.go` | tracked/029d816 DDD hexagon | **ws-серверный hub (realtime)** — §C.4/§16-5 gap | нет bun-серверного hub (pwa ws.js клиент) | **1 — перенос hub в Bun (§16-5) до удаления** (честный partial 89) |
| `internal/auth/auth.go` | tracked/c53f37f | авторизация/сессия | src/auth.ts+session.ts+session-guard.ts+route-rights.ts (единая policy 89/90) | 0 после паритета |
| `internal/migrate/gen.go` | tracked/029d816 | генератор из 1С (документы миграции) | tools/migration (node) + proto/scripts (bun); 82 provenance | §13 конверсия node→bun отдельный шаг (1 до §13) |
| `internal/onec/uuid.go` | tracked/4566ca8 MIG1, **файл на диске отсутствует** (A3 §6 provenance: git-blob история, не восстановлен фабрикой) | 1С decode+uuid | onec-uuid.mjs НЕ существует (A3 §6: отсутствие зафиксировано, фабриковать запрещено) | **2 provenance: не удалять/не фабриковать** (решение владельца формата) |
| `internal/version/version.go` | tracked/4566ca8 | версия монорепы | proto/package.json version 0.1.0 + cmd/о продукте | 0 (нет уникальной логики) |
| `internal/api/types.gen.go` | tracked/4199c65 (autocommit 11:39) | Go oapi-codegen types (generated artifact) | proto/openapi.json (bun генератор детерминирован 85; §14 источник=routes.ts) | **0 с Go** (generated history §14; не рабочая часть продукта) |
| `go.mod/go.sum` + go.sum | tracked/20c22ae | Go-модуль единственный | bun.lock единственный (раунд2 package-lock дубль удалён) | 0 после переноса контуров (delete-lock до §16) |
| `oapi-codegen` + `backend/oapi-codegen.exe` | generated | генератор Go-контракта | bun генератор openapi (85) | 0 с Go (не контур продукта) |

## C. pwa/Vite блоки → git-присутствие → bun-цель → блокировка
| pwa блок | git tracked/last | уникальная логика | bun-цель | блокировка |
|---|---|---|---|---|
| `pwa/vite.config.js` (Vite-статика+BUILD+PWA) | tracked/48b7d29 | **сборка pwa (единственный build pwa, Vite §11.2)**; runtime-доставка теперь Bun (93 /pwa public). SFC-компилятор Vue | proto серверный HTMX shell (87, 92); сборка bun продукта (`bun build` 0) | **1 до §16-7**: перенос Vue-экранов shell→HTMX (карта 87), production shell без Vite, pwa install e2e (§7.4), потом удаление vite §11.2 |
| `pwa/src/App.vue` shell | tracked/42ea628 | shell/тема/меню/modal | views/html.ts layout + nav + ui-script (87 B; shell уже HTMX) | 0 после e2e pwa install (§7.4) |
| `pwa/src/views/LinesView.vue` | tracked/1ed492e | реестр строк/карточка | lines-ui+lines* (87 B) | 0 после паритета строк e2e |
| `pwa/package.json`+package-lock | tracked/42ea628 | pwa node-контур | proto/package.json (единственный bun 27 команд, 86 dup-dangling 0) | 0 после §16-7/§11.3 (npm не обязателен для продукта) |
| `pwa/public/sw.js`/registerSW/workbox | public/sw не найден на диске (dist/sw.js да, 92/93) | offline-shell workbox | proto/public/sw.js offline-shell (88, write 1129б) | 0 публично раздаётся /pwa (93); e2e offline стенд |
| `pwa/dist`,`dev-dist` | dist сгенерирован | Vite-build артефакты | раздаются /pwa bun (92/93) | удалить с Vite §11.2 после §16-7 (артефакты bun-раздачи заменяемы собранным HTMX shell) |

## D. §11.5 историческое — НЕ удалять автоматически (git-history provenance)
- `docs/migration/source/meta-vitauto_dev.jsonl` (подлинник restored git-blob 5 698 359б, 7 498 строк, A3 §G) — **источник provenance**, не удалять (зависимость go migrate тест; исторический).
- `index.html`/`process.html`/`pwa/src/odata/matrix.json`/`backend/.../matrix.json` — исторические источники канона (§4.5/§11.5), git-history есть (provenance); НЕ удалять пока канон единственный runtime (83/K — runtime-изоляция 13/13, канон source) — удаление после §4.5 решения владельца (SHA источника снять перед удалением §4.5 шаг5 — файлы не менялись с A3).
- корневые `db/*.sql` — 0 байт (82 §A) = EMPTY historical placeholder; не удалять до git-history проверки (это файлы-маркер; 82).
- `onec-uuid.mjs` — не существует (2 Не фабриковать).

## E. Условия снятия блокировок (§16 шаги + данная проверка)
1. стендовый per-method Go→Bun паритет 89 (§16-6) → удаление cmd/api + internal/api + types.gen.go + oapi (0-ready сейчас статика).
2. db-паритет стенд → cmd/migrator (db:migrate/verify bun единственное 82).
3. ws-hub перенос bun (1) → internal/platform/ws.
4. vitauto-desktop/§9.1 решение использования → перенос/удаление (1).
5. node-генераторы §13 (1) → tools/migration gen.
6. **pwa shell HTMX + install e2e (§16-7/§7.4) → `pwa/vite.config` + dist + package.json/lock удаление §11.2** (1, единственный Vite-обязательный build остаток; runtime-доставка уже bun 93).
7. provenance 2/§11.5 не удалять (D).
ни один блок не удалён (delete-lock §1; массовые удаления запрещены до подтверждения аудита).

## F. Доказательства выполнения §11.1 «проверить Git history перед удалением»
- каждый Go/pwa блок: `git ls-files --error-unmatch` tracked=True **и** `git log --oneline -1 -- <path>` реальный commit (колонка B/C; выход 0, раунд 16). Нет блока без git-истории → ни один не удалён «потому что старый» (§3.2).
- onec/uuid.go: tracked + история MIG1 есть, но **на диске отсутствует** (A3 provenance восстановление утверждал не фабриковать) → уникальный случай 2.
- bun-цели существуют (round-9/10/14/15 ссылки на реальные файлы); 89 method-parity (0 NO_BUN_HTTP) — перенос HTTP-контракта в bun исполнен статически.

**Вердикт:** `PREDELETION_REGISTER(каждый Go/pwa блок: git-history present+last-commit реальный; уникальная логика → bun-цель реальная; блокировка 0/1/2 проставлена)` · `GO_BLOCKS_BLOCKED_UNTIL(x1 ws-hub §16-5; x2 vitauto-desktop §9.1; x3 node-gen §13; pwa shell §16-7; остальные 0-ready after стендового паритета)` · `PWA_VITE_BUILD_REMAINS_SINGLE_VITE_PREREQUISITE(runtime-доставка bun 93; сборка pwa Vite до §16-7)` · `HISTORICAL_NOT_DELETED(provenance jsonl/index.html/process.html/matrix/empty root db/*.sql/onec-uuid §11.5)` · `NOTHING_DELETED(Е; delete-lock)` · evidence `git` per path exit0.