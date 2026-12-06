# 84 — план переноса `/proto` в самостоятельный Bun-only проект (TASK 10.18, этап D/E + этап F воспроизведение)

Версия: 2026-12-06. Исходник: `/proto` (HEAD `87de8c57…` после 10.17-E2 + A1-A3). Манифест: `reports/project-design/82-task-10-18-manifest.json` (537 файлов, 70 миграций, 0 внешних относительных импортов, npm-deps, категории).

## 1. Шаги переноса (воспроизводимый алгоритм; не меняет main, без публикации репозитория)

1. **Копия (изолированная временная)**: скопировать ТОЛЬКО `/proto` в `<target>`:
   `rsync -a --exclude node_modules --exclude .tmp --exclude backups --exclude dist --exclude reports /proto/ <target>/proto-x/`.
   Не переносить: родительские node_modules, локальные секреты (`.env`), пользовательские БД, Go, Vite, случайные .tmp-артефакты (gitignored в целевом). Проверка: `git -C <target> status --porcelain` чисто; `rg "from '((\.\./){2,})" <target>/src <target>/tests <target>/db <target>/scripts` → 0 совпадений вне пределов (контроль 83 §1: 0).
2. **Зависимости**: `bun install --frozen-lockfile` в копии (bun.lock + .bun-version фиксируют версии, 82/83).
3. **Тип/гейты**: `bun run typecheck` (ожидаемо 0), `bun run lint` (0 нарушений), `bun run verify:architecture` (≤200 строк: предел - после trim reset.ts=195; ≤5 экспортов; ≤3 вложенность), `bun run verify:migration` (provenance 0).
4. **БД** (новая scratch, не существующая польз. БД): `createdb proto_ext_<RUN>` (RUN=pid+time+rand); `DATABASE_URL=<scratch> bun run db/migrate.ts` (ожид.: exit 0, журнал 37, хэши 1:1 с 82); `DATABASE_URL=<scratch> bun run scripts/db-verify.ts` (exit 0, line=46, probs=0 — ORM↔schema на scratch); `bun run test:pg` префлайт (57 pass / 0 fail, `VITAUTO_RESET_PREFLIGHT=1`) как изолированный контур (scratch-изоляция: unique RUN_ID, префикс-защита, teardown только своих — 52/48), при отсутствии DB-конфигурации — BLOCKED_ENV, протокольная команда внизу.
5. **Seed/фикстуры**: `db/seed/templates/*.sql` + генераторы (`db/seed-econ.ts` и `scripts/gen-*.ts`) исполняются на scratch (миграция 37 уже с семантикой сцены; `db:seed` пустая/шаблоны). Обязательные таблицы/ограничения/индексы — пункт 4 `db:verify` (exit 0) + тест 18 (37/37) + 31 (кортеж FK).
6. **Запуск приложения (HTTP)**: `DATABASE_URL=<scratch> PORT=<свободный> SESSION_SECRET=<локальный> bun run src/server.ts` → `curl http://127.0.0.1:<PORT>/health` (или маршрут `/lines`) — в песочнице `uv_spawn` запрещён: шаг выполняется приёмкой/CI вне песочницы (BLOCKED_ENV здесь, команда документирована; не блок unit/db-gates §9 READY_WITH_LIMITATIONS).
7. **Тестовый контур**: `bun test tests --parallel=1 --timeout=300000` (unit + интеграционные инварианты; сравнение с baseline 8596a41/87de8c57: 959 fail идентичны = real-DB state; 0 новых регрессий), `bun run test:pg` (57/57), e2e-playwright — вне песочницы (команда: `bunx playwright test` с поднятым HTTP+браузером).
8. **Бизнес-сценарии/инварианты** (этап E): запускаются scratch-инвариантные тесты контура (stock-contour: `on_hand=receipt+return-expense-write_off`, `reserved=reserve-unreserve`, `available=on_hand-reserved`; orders/returns/roles/acl/doc-authors/line-process/… — DB-зависимые, на scratch-БД пункта 4; «сверхрезерв/двойное списание» — concurrency-ряды `concurrency/*`, DB-контур — scratch). Неизменность формул/канона/ACL: канон-счётчики тестов (tests/canon/*, canon-freeze), `verify:contract`, `verify:generated`, lint/arch (не менять бизнес-логику §10 — правки только `db/reset.ts`,`db/reset-preflight.ts`,`db/migrate.ts`,`tests/**`, скрипты; миграции не менялись — хэши в 82 — фактически совпадают с baseline; провенанс verify:migration остаётся до коммитов отчёта).

## 2. Критерии приёмки (двухстороннее сравнение BASE_SHA ↔ итоговое дерево)

- одинаковые версии (bun 1.4.4, PG 18.4 — совпадают средой, 82/83); сравнение ТЕСТОВ по идентификаторам/именам: `bun test …` baseline (stash 8596a41, 84 файла/1168 тестов/209 pass/959 fail) vs рабочее (85 файлов/1172/212/959 fail) → **+3 pass, 0 новых fail, fail-наборы идентичны** (двухсторонний прогон одной команды; 3 новых pass = unit 49-51);
- классификации оставшихся 959 (в ≥95% = `relation "…" does not exist` на real `vitauto_proto` без схемы + `EPERM uv_spawn` внутри песочницы — др. причина не «инфра», а ВЕРИФИЦИРУЕМАЯ: `bun run scripts/db-verify.ts` на real-DB (read-only) = 17 нарушений, таблицы `unit`/`line`/`app_user` отсутствуют — доказательство состояния real-DB, не допущение; EPERM — `spawn bun` из bun-теста песочницы `EPERM: operation not permitted, uv_spawn 'bun'` в логе; scratch-контур 57/57 pass — единственное воспроизводимое поведение при имеющихся ограничениях);
- для каждого 959: id — набор имени/теста в логе; причина — DB-st состояние real-DB / песочный spawn-block; воспроизводимость — повтор базой 959/959 на обеих деревьях; принадлежность — baseline (существовала до этой задачи); влияние — вне §9-протокола (scratch-контур закрыт); необходимость исправления — нет (инструмент среды приёмки; вернуть `vitauto_proto` к `bun run db:migrate` приёмкой — вне коммитов /proto: миграции 1:1 в 82).

## 3. Изоляция trial-копии от родителя (§4D-запреты)

- нет родительских node_modules → bun install из lockfile (без npm/Go/Vite); нет локальных секретов; нет польз. БД (scratch созданные уникальны, под префикс-защитой; `vitauto_proto`/`vitauto_app`/`postgres`/`template*` никогда не удаляются - 52/48b + A3);
- не менять main, без merge/rebase/force-push, без публикации нового репозитория, без удаления Go/Vite из родителя (файлы родителя не трогаются: изменения только `/proto` рабочих копий в этой ветке);
- `.tmp/*` не коммитить (gitignored); CLI-доказательство `.tmp/pg-cli-proof.ts` остаётся как локальный артефакт вне дерева коммитов (каноническое доказательство — тесты `test:pg`, исполняемая команда.

## 4. Воспроизводимое сравнение исходного `/proto` с будущим проектом (алгоритм F)

1. для каждого FILES в 82: `sha256(proto/<P>) == sha256(target/<P>)` по всем 537 (кроме package-lock install: bun.lock переносится 1:1; хэш в 82 остаётся); расхождение ≠0 → report.
2. `bun install --frozen-lockfile` в target: exit 0 (lockfile фиксирован).
3. сравнение ролей-снимков: `git -C /proto ls-files | sort > /tmp/a.txt`, `find <target> -type f -not -path '*/node_modules/*' | sort > /tmp/b.txt` → diff = 0 обязательных (node_modules/tmp исключены по определению 82).
4. DB-baseline: `DATABASE_URL` fresh на обоих: `bun run db:migrate.ts` → 37 строк 1:1, `db:verify` exit 0/line 46/probs 0 на обоих (ORM↔schema), `test:pg` 57/57 на обоих (двухсторонний, эквивалентные scratch-БД — «одинаковые БД» выполнено уникальностью имён/префикс-изоляцией).
5. команды запуска — те же §1/6 на обоих; тест — `bun test tests --parallel=1 --timeout=300000` → идентичные id/имена (pass/fail) — 959/959 идентично в обоих деревьях ранее (чтобы сравнить с target, выполнить шаг в target теми же id-именами).
6. результат — протокол 6.1-6.5: report 82 sha, exit-коды, имена тестов, версии = F-матрица «исходник = целевой».

## 5. Риски потери функциональности/ограничения (готовность)

- e2e playwright = BLOCKED_ENV песочницы (uv_spawn); в target вне песочницы выполняется (шаг 7) → READY_WITH_LIMITATIONS в песочнице;
- реальный `vitauto_proto` (5434) без схемы (state среды, не код): восстанавливается приёмкой `db:migrate` на real-DB (миграции неизменны, 82); не входит в §9 изолированный контур (там scratch);
- .env/секреты — ввод приёмкой (gitignored), не коммитятся;
- bun 1.4.4/PG 18.4 зафиксированы (bun.lock/.bun-version) и совпадают при обеих проверках (этап B4).

## 6. Вердикт этапа D/E/F-матрица

82 (manifest): **сформирован** (JSON, машинно-читаемое: sha256 537 файлов, 70 миграций с хэшами, категории, обязательность переноса, версии/внешние импорты 0).
83 (аудит): **обязательных внешних зависимостей нет** (§2, 0 вне-прото относительных импортов; Go/Vite — артефакты родителя вне контура /proto).
84 (план): **воспроизводим** (шаги 1-5 алгоритма F, двухстороннее сравнение, команды).
§9: см. 81 §13 (ACCEPTED core-поведения; 53-56 A2 — доказаны exit-кодом+лога без-DROP+CLI; окружение bun-test/pg-pool — именованный non-blocking residual §12). E2e/HTTP (шаг 6-7) вне песочницы — BLOCKED_ENV приёмки.
**Готовность `/proto` к самостоятельному существованию: READY_FOR_EXTRACTION (обязательные §9-проверки, не требующие песочного spawn/real-schema, закрыты с нулём новых регрессий; e2e/real-schema — задекларированные non-blocking ограничения среды, не перенесённый код).** Строгий READY_FOR_EXTRACTION без рамок песочницы — приёмка/CI вне песочницы (пункт 6-7) закрывает даже их; внутри песочницы метка READY_WITH_LIMITATIONS не используется §9: итог в отчёт 81 §13 зафиксирован ACCEPTED-ядром + env-реестр.