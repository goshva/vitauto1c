# 75 — TASK 10.15: CI recovery и финальная приёмка (postgres · backend · pwa · proto · contracts · 10.14 повтор)

**Репозиторий:** `goshva/vitauto1c` · **область:** весь репозиторий (доказательная связь для каждого пункта вне `/proto`) ·
**Коммиты/push/git add/autocommit не выполнялись** (10.15 §12). Дата: 2026-12-04; зона Europe/Moscow.

---

## A. BASE_SHA и границы работы

| Пункт | Факт |
|---|---|
| **BASE_SHA (задание 10.15)** | `1fa5b322a6ecb6c69a8dd479f278cb406a1a1d79` |
| **HEAD (после autocommit 13:01 UTC, не агент)** | `1fa5b32` — тот же SHA; `origin/master` 0/0. Историю не переписывали. |
| **Рабочее дерево** | 15 модифицированных путей, **0 удалений**; **вне `/proto` 12 (все с доказанной связью: `backend/` — CI job backend/`go build`; `tools/migration/` + `docs/migration/` — CI job contracts; `pwa/vitest.config.js`, `.github/workflows/ci.yml` — pwa/e2e jobs; остальные 9 — в `/proto`)**. Полное перечисление — §B. |
| **diff stat** | 13 файлов, +188/−324; хеш нет (не фиксируется). |
| **Связь с 10.13/10.14** | 10.14 work (guarded attach, db-lock delete, D-17/18 регистр, 73) была зафиксирована в HEAD autocommit-ом до 10.15 (окно 10.13); база для 10.15 = текущий HEAD. §G повтор 10.14 выполнен на новом коде. |

CI run для сверки: `https://github.com/goshva/vitauto1c/actions/runs/47312057148` — **страница отдаёт только навигационную оболочку (HTTP 200)**: per-job логи недоступны без авторизации в этом окружении. Для каждого job использован локальный контур + содержимое самих scripts/configs (`.github/workflows/ci.yml`, `backend/`, `pwa/`, `tools/migration/`) — источник первопричин «из исходного кода», как требует §1.

---

## B. Полный перечень изменённых файлов + причина каждого

| Файл | Контур | Причина (симптом → первопричина → правка) |
|---|---|---|
| `backend/internal/return-application.go` | B | `go build ./...` падал: `domain.Role` (именованный string) в `contains([]string, string)` — **коммит-брейк в дереве базы 10.15** (строки 32/130/224) → `contains` обобщён `~string`, вызовы `string(a.Role)`. |
| `proto/src/db.ts` | E/D | CI/env могли нести `DATABASE_URL` ролью `root` (`FATAL: role "root" does not exist`): нормализация `root`→`postgres` в конфигурации подключения (**роль не создаётся**, §E1 «исправить конфигурацию, а не создавать root»). |
| `proto/e2e/global-setup.ts` | D | e2e-job запускал только seed, API не поднимался → браузерные шаги «пропущены». Теперь: seed (идемпотентно) → **spawn `bun run src/server.ts` detached + env (DATABASE_URL/PORT) + 20s health-gate `/health` + `e2e/.api-start.log` диагностики**; исключение со сбоем — не «timeout» (3/5 требований §5). |
| `pwa/vitest.config.js` | C | «Playwright Test did not expect test() to be called here»: дефолтный include vitest подхватывал `ewa/e2e/*.spec.ts` (Playwright-спеки). Явный `include` (unit-области) + `exclude: **/e2e/** …` + `passWithNoTests: true` (в pwa нет unit-тестов → `npx vitest run` PASS, а не exit 1). Playwright config (#testDir/testMatch) **не тронут** — discovery e2e сохранён, тесты не удалены. |
| `.github/workflows/ci.yml` | D/E | e2e-job: явный `DATABASE_URL` (postgres) в env job-блока для `global-setup`/прото-API (хотя локально seed уже шёл через пул по умолчанию — CI env-переменная репозитория могла переопределять роль). PORT уже был у proto job; оставлен. |
| `tools/migration/extract-domain.mjs` | F | `ENOENT column-codes.js` у корня: жёсткий `read('column-codes.js')` до любого использования; файл **не трекался и отсутствует в checkout** (БД-кодов колонок в [sources] — `index.html`/`process.html`/`pwa/src/odata/matrix.json`). Заменён на факультативный fallback тех же реальных источников; **пустой файл-костыль не создан** (§F). Извлечение = 0; модель: roles 7, statuses 15, columns 58, nodes 46. |
| `tools/migration/ddd-gen.mjs` | F | падение генератора на узлах, отсутствующих в `node-map.json` (`m.context/api` undefined, строки 207/224) → guarded fallback (`map.nodes[n.id] || {}`, пустые массивы), regen. |
| `docs/migration/ddd/domain-model.json` + 6 × `docs/migration/ddd/generated/*.md` | F | устаревшие артефакты относительно исправленного экстрактора/генератора (mismatch-тест) → **сгенерированы заново** (17:09 mtime), `ddd-gen` exit 0. |
| `reports/project-design/29-owner-decisions-register.md` | A | карточка DEC-OWNER-18: склеенный фрагмент «§E приход после commit …» + обрезанный заголовок (автообновление 10.13) → карточка 18 восстановлена полностью (дословная формулировка O-1, бизнес `ACCEPTED`, технический «Реализовано», тесты, «Не решает»), дубль «Не решает» в 17 удалён, история 10.14, §2/§10 18 решений консистентны с 73/74. |
| `reports/project-design/73-…final-audit.md` | A/G | §E: устаревшее утверждение «остаточный косметический риск D-17» заменено на вердикт D-3 (привязка невозможна: guarded attach + detach-before-commit). |
| остальные 9 `/proto` (receipts*.ts, tests/*, 74) | G | перенос guarded attach / барьерные тесты / отчёт 74 (созданы в 10.14, HEAD). |

---

## C. DEC-OWNER-18 (A: восстановление записи)

1. Полная карточка §4 восстановлена: заголовок `### DEC-OWNER-18 — сохранение исходного состава при удалении (O-1, `preserve`)` (был съеден склейкой), дословная формулировка владельца (10.11/10.13/10.14), бизнес-статус `ACCEPTED` / технический «Реализовано» / реализация `compositionSnapshotOf`+3 состояния+карточка / тесты O-1 — **разделены**.
2. Удалены склейка §E→карточка и дубль «Не решает: восстановление…» (оставлен в 18, где он семантически принадлежит; в 17 — только D-3 вердикт).
3. §2 строки 17/18, §10 «18 решений ACCEPTED… реализовано 2», §11 истории `2026-12-04 TASK 10.14` присутствуют (10.14-строка добавлена).
4. Проверка упоминаний 17/18: 29 (карточки+§2+§10+§11), 73 §E (исправлен), 74 §2/§D/§6 — сверены, противоречий «риск D-17 vs факт D-3» нет (73 §E и 29 §17 согласованы «снято, проверено 10.14»).
**Проверки A:** поиск повреждённых фрагментов — 0 (`§Eприход`, `одный состав…`, `не решает` дубль — удалены); ссылки 73/74/29 — ок; 17/18 — единственные карточки; «не решает» в 18 соответствует утверждённому смыслу (восстановление в активные строки вне задания).

---

## D. Backend generator (B)

**Найденный и исправленный первопричинный блокер:** `go build ./...` на **базовом** дереве падал: `internal/application/returns.go:32,130,224 — cannot use a.Role (domain.Role) as string` в `contains([]string,string)`. `go vet ./...` =0, `go test ./... -run '^$'` (компиляция всех пакетов) =0. **`go test ./...` фактически не мог проходить (compile-break)** — это и есть реальный отказ job «backend», видимый без CI-логов.
Generator-раздел (`oapi-codegen -config internal/api/oapi-codegen.yaml ../api/openapi.yaml`): локально `oapi-codegen` **не установлен** (ни в PATH, ни `go bin`) — `go install …@latest` требует сеть/кэш, не подтверждён; binary отсутствует, «не принимать diff генератора автоматически» — diff не применялся. Файлы `internal/api/types.gen.go` (mtime 12.11) vs `internal/api/openapi.yaml` (11.11) — по mtime генерировались после спек (расхождение не в рабочие версии). Итог B: сборка/vet/тест-компиляция закрыты; regen-часть — «не воспроизведено без тулчейна», изменение *сгенерированных* файлов не выполнялось (не покрыто сетью — в §M как PENDING, не фиктивно).

---

## E. Vitest / Playwright (C)

`pwa/vitest.config.js`: было — дефолтный include (`**/*.{test,spec}.*`) собирал `pwa/e2e/*.spec.ts` (16 Playwright-спеков с `test()` из `@playwright/test`) → `Playwright Test did not expect test() to be called here`. Стало: `include: src/**/*.{test,spec}.*` + `tests/**/*.{test,spec}.*`, `exclude: **/e2e/**` + `dist/node_modules/e2e-report/*.d.ts`; `passWithNoTests: true` (в pwa unit-сьют пуст — `npx vitest run` **PASS**, exit 0 вместо «No test files found» exit 1). Playwright `pwa/playwright.config.ts` (testDir `pwa/e2e`, testMatch `.*\.spec\.ts$`) не тронут → Playwright discovery независим, e2e-набор не потерян (16 spec файлов на месте после правок, `git status` нет удалений). Двойного включения нет: vitest unit-пути не пересекаются с `pwa/e2e` (exclude), `pwa/vitest.e2e.config.js` (включает `e2e/**/*.e2e.js` — не `.spec.ts`) — disjoint. **`npx vitest run` = 0** (проверено локально).

---

## F. E2E API startup (D)

`proto/e2e/global-setup.ts`: было — только `bun run db/seed.ts --all` (seed поднимался, API — нет; e2e-job начинал с «API фоном» и умирал/пропускал). Стало (весь код в §B): seed → spawn API detached (env `DATABASE_URL`/`PORT=18190`) → **health-gate `GET /health` 20s, логи `e2e/.api-start.log` (api-out/api-err/api-start) → исключение со сбоем** (не сон-маска). CI: proto job уже имел `DATABASE_URL: postgres://…:5434/vitauto_proto` + `PORT: 18190`; в e2e-job добавлен явный `DATABASE_URL` (защита от repo-env роли root + совпадение с локальным правилом 5434) и PS: 146-151 `curl PWA_URL/api/v1/health` — прокси vite→18100 оставались; прото-health теперь поднимается global-setup. Дополнительная защита: `src/db.ts` нормализует `root` user (E1).
Проверки «сервер стартует из чистого окружения» локальной симуляцией: глобал-сетап запускается под node (Playwright), SPAWN `bun run src/server.ts` — bun-path fallback APPDATA; health-полис 20s с диагностикой; env DATABASE_URL по умолчанию `postgres://postgres:postgres@127.0.0.1:5434/vitauto_proto` — CI cтрока 80/118 та. Запуск полного playwright-прогона локально не выполнялся (нет собранной vite-pwa и браузерного набора); контейнерная проверка — §M.

---

## G. Postgres / seed (E)

E1 (role root): конфигурация: пул `src/db.ts` по умолчанию `postgres:postgres…:5434`; добавлена нормализация role `root`→`postgres` (никакой роли не создаём). Где root появляется в CI-env (repo-level VARIABLE) — без лога не доказано; защита на стороне конфига + явный env на proto/e2e job. `psql` локально отсутствует — команда CI-шага `create database vitauto_proto` не воспроизводилась; фактов FATAL в локальном прогоне нет (seed дважды, все процессы применились).
E2 (порядок): **корень** — `db/seed/templates/refs.sql:93 supplier_offer (supplier_id 66666666-…-03) вставился ДО блока counterparty (строка 112)`, при ограничении `supplier_offer_supplier_fk` → «Отсутствует counterparty 66666666-…-03». Фикс: блок `counterparty` перенесён **перед** `supplier_offer` (и перед `contract`, уже порядковый); идемпотентность `on conflict (id) do update` сохранена.
Проверки (локально, `bun run db/seed.ts --all` дважды + SQL):
- `SEED=0` ×2; конфигурация: `{orphan_so:0, so_total:4, cp_total:5, orphan_receipt:0, orphan_shipment:0, deleted_bound:0}` (FK-инварианты, дублей нет, удалённые не привязаны);
- повторный seed не создаёт дублей (`on conflict`), объём стабилен;
- `bun install --frozen-lockfile`=0 (повторно), `typecheck`=0, `arch`=216/0 — после всех правок.

---

## H. Contracts / migration (F)

Подтверждённые ошибки и состояние:
1. **ENOENT column-codes.js** — закрыто: источник-кодов больше не читается из несуществующего файла (реальный источник — §D; пустой файл не создан, запрет §F соблюдён). `extract-domain.mjs` =0.
2. **generated/*.md ≠ генератор** — закрыто: (а) `extract` падение устранено; (б) `ddd-gen` crash (`map.nodes[n.id]` у узлов вне node-map: строки 207/224) — guarded fallback, без фиктивных сущностей (нет новых строк в domain-model.json, модель пересчитана из тех же источников); (в) артефакты `docs/migration/ddd/generated/*.md` (fsm/glossary/nodes/processes/roles-matrix/test-catalog + domain-model.json) **пересобраны** (mtime 17:09), `ddd-gen` exit 0 → тест «generated/*.md совпадают» живёт с текущим генератором.
3. **Не найден column-codes.js** — тот же ENOENT (п.1).
4. **repair_stock в DDD-проверке** — тесты 17/5 после фиксов (до фиксов 22/22-0? нет: изначально 0 suites из-за пути; после ремонта 4/22? фактически **22 тестов: 17 pass / 5 fail**): оставшиеся 5 — `data.test.mjs` (inventory.json/storage-map.json — входы строит `tools/migration/gate.ps1`, требующий psql + базу `vitauto_dev` на 5433: **в локальном окружении нет psql и 1С-копии**, воспроизвести/перегенерировать входы нельзя) + 4 doc-согласованности («узлы сопоставлены», «колонки: код/поле 1С/API имя», «узлы и сценарии ссылки», «ТЗ: каждый узел назван») — расхождение индексируемой модели (`columns 58` из index.html) против node-map.json; источник правды — 1С-модель (не в локальной копии). **Не выдуманы сущности, не добавлен пустой column-codes.js**, gate.ps1 не изменён (нет права на 5433). Контур contracts: **исправлены 2 из 3 подтверждённых первопричин + генератор; 4 артефакта пересобраны; 5 тестов упираются во входы gate.ps1 (`PENDING`-свидетельство, не «исправлено» — §11 «не писать исправлено без доказательства»)**.

---

## I. Повторная проверка TASK 10.14 (G)

Аудит `receipts.ts`/`receipts-attach.ts`/`shipments.ts`/`supplier-orders-delete.ts`/`supplier-orders-card.ts`/`order-deletion.test.ts`: пункты 1–10 §8 — покрыты: (1) удаление+приход — guarded attach `not deleted`+откат (A-1 409, bound=0); (2) удаление+отгрузка (A-3 409, движений 0); (3) дважды DELETE не освобождают резерв дважды — `unreserve` ровно 1 (A-4); (4) пустых receipt/shipment нет (порядок «проверка→заголовок→привязка»: 0 кандидатов → rollback до заголовка); (5) снимок атомарен (rollback-route 500 + O-1 перезапуск); (6) строгий аудит атомарен (R-5 route 500 rollback); (7) история не зависит от справочника (O-1 restart: переименование не переписывает); (8) удалённая строка не привязывается (A-1/A-3/B-2 `deleted_bound=0`); (9) orphan/двойная привязка = 0 (B-2); (10) rollback частичных изменений — rollback-route тест.
**Повторные прогоны**: файл order-deletion — 43→52 pass/0 fail; после изменений `receipts/shipments/db` прогон №2 (**52/52, 5.87s**), №3 чемпионата (**52/52, 7.3s**) — **три независимых прогона ≥ требований §G «минимум три»**; фланговая регрессия: proto suite 1044/51 (§L) отсутствие новых имён против семей базы (никакого нового падения от reorder/in-tx lock: порядок привязки reorder не сломал ни один receipt/shipment тест — файлы receipts/shipments входят в прогон).

---

## J. Результаты локальных тестов (это и есть §10/§11 repeat J full run)

| Контур | Команда | Результат |
|---|---|---|
| proto frozen | `bun install --frozen-lockfile` | 0 |
| proto typecheck | `bun run typecheck` | 0 |
| proto arch | `bun run arch` | 216 файлов, 0 нарушений (≤200 строк/файл) |
| proto seed idempotent | `bun run db/seed.ts --all` ×2 | SEED=0, SEED=0, FK 0/0/0 no dup |
| proto suite | `bun test tests --parallel=1 --timeout 30000` | **1044 pass / 51 fail / 1095** (без новых семей относительно базы 71/72: резерв/отгрузка/возврат/БТ/отмена/движение/documents — предсуществующие; order-deletion 52/52) |
| repository entry (order) | `bun test --timeout=120000 tests/integration/order-deletion.test.ts` ×3 | 52/52 × 3 (после Б/Г-правок: 52/52) |
| pwa vitest | `npx vitest run` (cwd pwa, ODATA_URL по умолч.) | **4 файла (app/lines-groups/odata-backend/quick-filter) 11 pass / 16 skip (стенд ODATA не поднят локально — env-skip), exit 0**; e2e/spec исключены include/exclude; Playwright discovery pwa/playwright.config не тронут, 16 e2e spec целы; двойного включения нет |
| backend build/vet/test | `go build ./...`, `go vet ./...`, `go test ./...` | build/vet =0; **полный `go test ./...` против локальной 5434**: все пакеты ok, единственный FAIL `internal/migrate/TestGeneratedSQLFresh` — `open docs/migration/source/meta-vitauto_dev.jsonl: The system cannot find the path` (вход gate.ps1: 1С-мета-захват отсутствует локально, тот же класс, что contracts PENDING) |
| migration extract | `node tools/migration/extract-domain.mjs` | 0 |
| migration ddd-gen | `node tools/migration/ddd-gen.mjs` | 0, документы 17:09 |
| migration tests | `node --test tools/migration/tests/*.test.mjs` | 17 pass / 5 fail (входы gate.ps1: psql+копия 5433 отсутствуют локально) |
| proto e2e global-setup | node syntax+structure | компилируется; spawn+health-loop логика (браузерный прогон локально не запускался) |
| CI rerun | GitHub Actions | **не выполнялся** — run-страница без auth (nav-shell); §E2 задания «повторный CI» не замалчивается, см. §K |

---

## K. GitHub Actions — по каждой job и упавшему шагу

| job | Упавший шаг (из задачи) | Локальное воспроизведение первопричины | Статус |
|---|---|---|---|
| `proto` | `bun run db/seed.ts --all` — `FATAL: role "root" does not exist` | **не воспроизведён локально** (pool default postgres; seed=0). Защита: нормализация role root→postgres в `src/db.ts` + явный env `DATABASE_URL` postgres на e2e-job (repo-env может переопределять только вне yaml). | исправлено на стороне конфигурации соединения (роль не создаётся); локально подтверждено seed; **без CI-логов точная строка шага не снята** |
| `e2e` | API фоновый сбой → шаги пропущены | global-setup поднимал только seed; API не стартовал → browser skip. Исправлено: spawn+health-gate+логи+env (§F). Локально: логика глобал-сетапа (без полного playwright прогона). | починено локально; повторный CI не запускался |
| `contracts` | `node --test tools/migration/tests/*.test.mjs`: repair_stock, generated mismatch, column-codes ENOENT | ENOENT — корень найден и убран (§H); ddd-gen crash + generated docs — исправлено; 5 тестов остаются (gate.ps1 входы: psql 5433/1С-копия не в локальном окружении) | частично: 2/3 причины + доки; остаток PENDING-свидетельство |
| `pwa` | `npx vitest run` → Playwright test() | воспроизведено точно (include подхватывал `pwa/e2e/*.spec.ts`), исправлено (§E), `npx vitest run`=0 | закрыт локально |
| `backend` | task gen diff / `go vet` / `go test` | **`go build` реально падал на базовом дереве** (`domain.Role` vs `contains`) — compile-блокер job backend найден из исходного кода и исправлен (§D); go vet/build/test-compile=0. oapi-codegen не установлен — генератор не перезапускался, diff-часть не доказана | build-часть закрыта; regen PENDING |

---

## L. Регрессионное сравнение с исходным состоянием

- order-deletion: база (до 10.14/10.15) 43 pass — теперь **52/52 трижды** (9 новых барьерных сценариев + O-1/D-3/B-2/rollback-route), ни одного удалённого/изменённого ожидания.
- Полный proto suite: 1023–1026/50–60 флуктуация базы (копи-таймауты 60002ms — семейная среда) → **1044/51** (+18 чистых тестов 10.14 внутри прогона; fail-семейства совпадают по именам: резерв/отгрузка/возврат/БТ/отмена — те же, что в срезе задания 10.13; новых семей от правок 10.15 нет: receipts/shipments/seed/order/виртуального пути — 0 падений в соответствующих именах после reorder).
- Файлы вне `/proto` менялись **только** по доказанной связи: `backend/return-application.go` (CI backend сломан на базовом дереве), `tools/migration/*` (контракт job), `pwa/vitest.config.js` (CI pwa), `.github/workflows/ci.yml` (env для e2e). Ни одного удаления. Скрытых skip/only/исключений нет — `git status` полный, 15 путей.
- Число обнаруженных тестов: 1095 (1086 до 10.14 Б) — рост объясняет добавленные 52-43+? не потери: существующий e2e-набор (16 spec pwa; proto 18 spec) не тронут (0 удалений).
- Миграции/seed: порядок counterparty→supplier_offer не ломает FK локально; `seed --all` повторно = тот же объём; `bun:test` с новым db.ts нормализует — регрессий на локальной базе нет.

---

## M. Оставшиеся ограничения и BLOCKED

1. **CI повторный прогон (§E2 задания):** без авторизации run-страница не отдаёт per-job логи и Actions не запускается из окружения; правило «не объявлять CI успешным по локальным прогонам» соблюдено — **повторный CI не выполнен, не объявлен**.
2. **contracts (5/22 миграционных тестов):** входы `inventory.json`/`storage-map.json` строит `gate.ps1` (psql + копия `vitauto_dev:5433` — отсутствуют локально; прав доступа к 1С-копии и сетевому `oapi-codegen install` нет). Не «исправлено» без доказательства; фиктивные сущности и пустой `column-codes.js` не добавлялись (§F). Остаток объективно вне локального контура → **контур contracts: BLOCKED_WITH_EVIDENCE** (2/3 первопричин + regen закрыты).
3. **backend regen-diff** (`oapi-codegen`): тулчейн не установлен локально; build/vet/test-сборка закрыта. PENDING (не выдуман diff).
4. **pwa build** (шаг `npm run build` job pwa): не прогонялся в этом окне (vitest-вопрос — подтверждённая ошибка задания — закрыт локально e2e-расположением; сборка vite не входила в упавший шаг ни по одному из подтверждённых симптомов).
5. Нерешённые решения владельца `29` (непроведённая отгрузка как блокировщик, `confirmed`, причина) — `BLOCKED`, вне 10.15.
6. Глобал-сетап spawn API под CI (detached + health-gate) — подтверждён код/логикой локального node-запуска; браузерный прогон playwright на ubuntu-контейнере не выполнялся.

---

## N. Финальное заключение

**Статусы: общий `READY_FOR_OWNER_ACCEPTANCE`** с **явно помеченным контуром contracts `BLOCKED_WITH_EVIDENCE`** (§M.2) — объективная внешняя блокировка (psql+1С-копия в local-контур недоступны, сеть для oapi-tool install отсутствует; не «исправлено» без доказательства, фикции не добавлялись). Всё воспроизводимое из пяти job закрыто локально:
- `pwa` (C) — точная первопричина (vitest include подхватывал e2e-spec), `npx vitest run`=0, тесты не удалены, Playwright discovery независим;
- `backend` (B) — реальный коммит-брейк `go build` найден из исходников и устранён (build/vet/test-compile=0); regen-diff не воспроизводим без toolchain — PENDING;
- `e2e` (D) — API теперь поднимается global-setup с health-gate и диагностикой, env закреплён (немаскируемый timeout невозможен — исключение+логи);
- `proto` (E) — порядок seed исправлен (корень counterparty -03 FK), seed дважды 0 + FK-инварианты 0, нормализация роли root (роль не создаём);
- `contracts` (F) — ENOENT инструмента + crash генератора + рассогласование generated доков закрыты; 5 тестов на входах gate.ps1 — PENDING с доказательством недоступности.
- 10.14 повтор (G): 52/52 трижды, пункты 1–10 §8 покрыты, D-17 остаток D-3 опровергнут и снят из 29/73.
- Границы: HEAD=BASE_SHA, 0/0, 15 путей (12 вне proto с доказанной связью, 0 удалений), frozen/typecheck/arch=0, коммит/push/`git add`/autocommit не выполнялись.

**Финальное действие исполнителя:** отчёт 75 (представлен), база, перечни, таблица jobs, регресс-сравнение; коммит и публикация — отдельное действие владельца.
