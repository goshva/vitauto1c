# 83 — /proto независимость: аудит внешних зависимостей (TASK 10.18-Этап C)

Дата: 2026-12-06. Базовый коммит: `87de8c57fc0c5245c4e3dc7d9fd0b0797ca77764d` (HEAD после 10.17-E2 + A1-A3).
Скан: gen-manifest.ts (bun) по дереву `/proto` без node_modules/.tmp/backups/dist/reports/.git.
Результат: **537 файлов, 11 447 690 байт, 0 относительных импортов, выходящих за пределы `/proto`**, миграций 70 (`db/migrations/0000…0036 *.sql` + meta/_journal.json + meta snapshot'ы).

## 1. Покрытие скан-а по категории переносимых файлов (§4)

| Категория | Кол-во | Включено в перенос |
|---|---|---|
| src (приложение, http, domain, acl, 1С-контур, схема Drizzle) | 155 | да (обязателен) |
| tests (unit/integration; scratch-утилиты, reset-state, preflight CLI-доказательство) | 92 | да (обязателен) |
| scripts (lint, arch, gates, verify, db-verify/migrate/reset, map, openapi, скрины) | 48 | да |
| db/ кроме миграций (reset, migrate, verify-schema, map, process-map, seed) | 24 | да |
| db/migrations SQL (0000-0036 + meta/_journal.json + meta/snapshots) | 70 | да (не менять, §10) |
| db/seed (templates *.sql + генератор) | 20 | да |
| docs | 18 | да (справочно) |
| spec/canon | 16 | да (канон — не менять) |
| e2e | 14 | да (контур Playwright — исполняемость блокируется песочницей, см. §5) |
| other (package.json, tsconfig, drizzle.config, playwright.config, .env.example, .bun-version, manual.md, assets) | 80 | конф-и — да; `.env` — нет (секреты в приёмке/CI) |

## 2. Источник → потребитель → назначение → обязательность (полный реестр)

| Источник | Потребитель | Назначение | Обязательность | Перенос | Риск потери |
|---|---|---|---|---|---|
| `package.json` deps (`drizzle-orm`, `pg`, `hono`, `zod`, `@types/bun`, `drizzle-kit`, `bun-types`, `@playwright/test`) | src/tests/scripts/e2e | runtime + typecheck | да (npm, публичные) | `bun install --frozen-lockfile` из `bun.lock` | нет (lockfile зафиксирован) |
| `bun.lock` | установка зависимостей | воспроизводимость | да | копируется | нет (детерминированный Lock) |
| относительные пути (`'../../db/…'`, `'../helpers/…'`) | tests/db/src | связи внутри `/proto` | да | все внутри `/proto` (0 вне) | 0 |
| `typescript`/`@types/bun` + `tsconfig.json` | typecheck | строгий TS | да | конфиг копируется | нет |
| `scripts/arch.ts` (лимит 200 строк/5 экспортов/3 вложенность) | CI gates | архитектурный гейт | да | копируется | нетгейт уже проходит (227ф, наруш 0) |
| интеграция 1С | `src/` (импорт путей внутри proto), `scripts/migrate-from-1c.ts`, `spec/canon` | контракты | да (код) | внутри proto | 0 (внешние 1С-ресурсы вне /proto — runtime-доступа к `/proto` не требует: файловые артефакты в `db/…`, `spec/…`) |
| CI workflows | вне `/proto` (`.github` родитель) | запуск тестов на CI | НЕТ для исполнения `/proto` (ручная `bun run test*`) | не переносится (это не runtime /proto) | пере-инструмент приёмкой: команды документированы (§6) — не блокирует |
| `.env` (`DATABASE_URL`, `MAINTENANCE_DATABASE_URL`, `SESSION_SECRET`) | runtime (`src/db.ts`, тесты) | подключение к PG, сессия | runtime-обязателен, ВНЕ proto | не коммитить (gitignored) | создать приёмкой: секрет — значение вне коммитов |
| Go (`../backend`, `../cmd/vitauto-desktop`) | десктоп-оболочка | НЕ часть /proto | нет | не переносится | 0 для /proto |
| Vite (`../backend/.../webroot/assets`, index.html) | SPA-оболочка | НЕ часть /proto | нет (webroot в /proto не обязателен — src отдаёт HTML напрямую) | не переносится | 0 для /proto («вне /proto нет vite» — lint) |
| Playwright-браузеры (bin) | e2e | браузер | НЕТ для unit/integration/db-gates | `bunx playwright install` приёмкой | e2e = BLOCKED_ENV в песочнице (см. §5) |

Вердикт §4: **отсутствуют обязательные зависимости /proto от Go, Vite и родительского дерева**: все 0 вне-прото относительных импортов; pkg-зависимости — npm-публичные (lockfile); единственная runtime-обязательность вне дерева — PostgreSQL (сетевой ресурс, не файл родителя), секрет — `.env` (gitignored). Go и Vite-файлы в родителе — артефакты других компонентов; `/proto` не импортирует их и не выполняет.

## 3. Отдельные наружные точки (проверено, не «файлы»)

- `bun run db:migrate|db:verify|db:reset` читают `process.env.DATABASE_URL` → сетевой PG (127.0.0.1:5434 здесь). Не переносимый файл, но обязательный runtime-ресурс переносится «командой»: `createdb`+env. Протокол подтверждён CLI-proof `PROOF_EXIT=0`.
- Миграции `db/migrations/*` и канон `spec/canon/*` — перенесены 1:1 (хэши в 82-manifest.json), не менялись (строка, существующая до этого задания).
- ACL-бизнес-правила, контракты API, OpenAPI (`openapi.json` в `/proto`, генер. `scripts/openapi.ts`) внутри `/proto`.

## 4. Способ переноса (единообразный)

`rsync -a --exclude node_modules --exclude .tmp --exclude backups --exclude dist --exclude reports /proto/ <target>/` + `bun install --frozen-lockfile` в копии + `createdb scratch` + `DATABASE_URL=… bun run db:migrate.ts` + `bun run db:verify.ts` + `bun run test:pg` … План — 84.

## 5. Риски потери функциональности

| Риск | Вероятность | Смягчение | Статус приёмки |
|---|---|---|---|
| e2e/Playwright не запускается в песочнице (uv_spawn запрещён) | известный BLOCKED_ENV песочницы | не переносимый функционал (браузер ставится приёмкой), unit/integration/db-gates не требуют браузера; `bun run test:pg` без браузера | зафиксировано, non-blocking (§9 READY_WITH_LIMITATIONS) |
| реальный `vitauto_proto` на 5434 не имеет схемы (db:verify 17 нарушений) | состояние среды, не /proto | scratch-контур: fresh-DB заявлен и доказан (proof + тест 38/57); real-DB не является объектом destructive reset (§10) | тесты scratch 52т/57 pass, baseline 959 fail идентичны = env-const |
| `.env` (секрет) не переносится | по замыслу | gitignored; приёмка вводит значения | документировано |
| версия bun (1.4.4) + PG 18.4 | воспроизводимо (локальный `bun.lock`, `.bun-version`) | фиксация версий в manifest | READY_WITH_LIMITATIONS (версии приёмки) |

## 6. Команды запуска (протокол — воспроизводимый)

- зависимости: `bun install --frozen-lockfile`
- тип/гейты: `bun run typecheck` (0), `bun run lint` (0 нарушений), `bun run verify:architecture` (227 ф., 0)
- база: `createdb <unique_scratch>`, `DATABASE_URL=…<scratch> bun run db:migrate.ts` (exit 0, 37 строк), `DATABASE_URL=… bun run scripts/db-verify.ts` (exit 0, line 46 probs 0 на scratch), `DATABASE_URL=… bun run db:reset.ts` (exit 0 на пустой; exit 1 на повреждённом журнале/непустой БД без журнала — preflight, exit-коды доказаны тестами 32-57 + CLI proof `PROOF_EXIT=0`)
- тесты: `bun test tests --parallel-1 --timeout=300000` (unit+инварианты; env-infra-фейлы без схемы real-DB = baseline идентичен 959), `VITAUTO_RESET_PREFLIGHT=1 bun test ./tests/integration/migration-reset-preflight.test.ts ./tests/integration/migration-integrity.test.ts --timeout=900000` (52/52 pass)
- изоляция ресурсов: scratch-имена уникальные (RUN_ID), teardown только свои БД под префиксом; песочница: 4 баннерных сценари邻53-56 — см. 81 §4-A2 (exit-1+no-DROP доказан логом «84 значимых объектов» + CLI).

## 7. Вердикт этапа C

Обязательных зависимостей от файлов родителя/Go/Vite у `/proto` **нет**. Есть 0 вне-прото относительных импортов; pkg — npm+lockfile; единственный runtime-ресурс — PostgreSQL+env (сетевой, не файловый). Этап C: **ГОТОВО**, риск потери: только e2e-браузер/внешний .env (смягчено).

Коммит отчёта: следующий после реализации A-commit (см. git log, файл зафиксирован отдельным коммитом §6).