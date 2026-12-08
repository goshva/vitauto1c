# MANUAL-ACCEPTANCE — приёмка Vitauto 10.19-R3 (контролируемая, вручную)

Цель — реальная приёмка Vitauto, а не развитие автоматики. Существующий pipeline
(`tasks/pipeline/*`) сохраняется как **экспериментальный** и для реальной приёмки
не применяется до исправления находок аудита. Новых версий раннера/оркестраторов
не создаём (оставлены v6-файлы без новых имён).

Правила для всех Gate: команды независимы, исполняются владельцем из
`C:\Bases1C\vitauto1c`; рабочая БД `vitauto_app`/`postgres`/`template*` не
используется и не разрушается; деструктивный reset не выполняется; полная
регрессия и настоящий PostgreSQL в песочнице не запускаются; main, бизнес-правила,
ACL, канон и история миграций исходного Vitauto не изменяются; DATABASE_URL
задаётся явно и проверяется ДО любых операций с БД.

## Gate A — проверка SHA и физический перенос
1. Команда: `git -C C:\Bases1C\vitauto1c rev-parse HEAD` (ожидаемый BASE_SHA
   `0991e8ee2e7c89d3303cb8f9d2420ba0b652efdc`) и
   `pwsh -File tasks/pipeline/stage-01-extract.ps1 -SourceDir <git-root>\vitauto-standalone -TargetDir C:\Bases1C\vitauto-standalone.fake -LogDir <tmp>\stage-01 -ExtractSha <sha> -RunId manual-A`
2. Предусловия: чистый рабочий каталог `target` отсутствует или пуст; `-ExtractSha` обязателен.
3. Ожидаемо: exit 0, `stage-01\stage-01-result.json` status=PASS, target_dir_actual = цел каталог.
4. PASS: actual_sha == BASE_SHA И json PASS И `git status --porcelain` целевого git-корня фиксирован владельцем.
5. СТОП при: exit != 0, status FAIL / 'target equals source' / 'sandbox blocked', расхождение SHA.
6. Доказательство: сохранить `stage-01\stage-01-result.json`, вывод git rev-parse, скриншот каталога target.

## Gate B — чистая установка Bun (изолированная)
1. Команда: `pwsh -File tasks/pipeline/stage-02-install.ps1 -WorkDir <target> -LogDir <tmp>\stage-02 -BunExe bun -TargetDirActual <target> -RunId manual-B -ExtractSha <sha>`
   с `$env:BUN_INSTALL_CACHE`/`BUN_INSTALL` на временный каталог под `<tmp>\.bun-*`.
2. Предусловия: Gate A PASS; сеть/кэш изолированы; lock-файл bun.lock не меняется.
3. Ожидаемо: exit 0, `drizzle-orm`/`hono` резолвятся, bun.lock чистый, node_modules.prev-isolated создан.
4. PASS: 0 И `node_modules\drizzle-orm\package.json` И `node_modules\hono\package.json` И `git status --porcelain -- bun.lock` пуст.
5. СТОП при: exit 21/22, установке с системным BUN_INSTALL вне временного каталога.
6. Доказательство: stage-02 json + `bun.lock` diff (пустой) + переменные окружения.

## Gate C — изолированный PostgreSQL с принадлежностью текущему запуску
1. Команда:
   `pwsh -File tasks/pipeline/stage-03-database.ps1 -PGDataRoot <tmp>\pgdata-manual-C -Port 5438 -DBName vitauto_proto_manual_c -PGHome <реальный PGHome владельца> -LogDir <tmp>\stage-03 -OwnerRunId manual-C -WorkDir <target> -RunId manual-C -ExtractSha <sha>`
   и после запуска `& <psql> -h 127.0.0.1 -p 5438 -U postgres -d postgres -tAc "SHOW data_directory;"`.
2. Предусловия: Gate B PASS; каталог pgdata свежий/немаркированный; реальная рабочая БД НЕ трогается; DATABASE_URL явно:
   `postgres://postgres:postgres@127.0.0.1:5438/vitauto_proto_manual_c` — проверить `& <psql> ... "SELECT current_database();"` ДО migrate.
3. Ожидаемо: preflight proven до CREATE (pid/data_directory/current_database/port/ownership → `stage-03-preflight.txt`), маркер `RUN_MARKER.txt=manual-C`, unit после seed.
4. PASS: exit 0, PG_VERSION присутствует, `stage-03-result.json` PASS, preflight_proven=True, unit_after_seed=present.
5. СТОП при: 32 (нет PG_VERSION после initdb), 33/34 (маркер чужой), 38 (preflight не доказан), 45 (preflight не доказан перед migrate), 35 CREATE без preflight.
6. Доказательство: `stage-03\stage-03-result.json`, `stage-03-preflight.txt`, `RUN_MARKER.txt`, снимок `SELECT current_database();` и `data_directory`.

## Gate D — migrate/verify/seed/public.unit/HTTP/авторизация/ACL
1. Команды (по одному, зависимо):
   `pwsh -File tasks/pipeline/stage-04-runtime.ps1 -Port 5438 -DBUrl <явный DATABASE_URL> -DBName vitauto_proto_manual_c -LogDir <tmp>\stage-04 -BunExe bun -WorkDir <target> -RunId manual-D -ExtractSha <sha>` — ожидаемый smoke health=200/anon_root=401 без реального сервера в песочнице (стаб-файл stage-04-smoke.log), в реальной приёмке — живой сервер с реальными 200/401 и UA-заголовками;
   затем `pwsh -File tasks/pipeline/stage-05-acceptance.ps1 -WorkDir <target> -LogDir <tmp>\stage-05 -BunExe bun -RunId manual-D -ExtractSha <sha>` (реальные typecheck/lint/arch/canon/regression — только в локальной приёмке владельца; в песочнице не выполняется полная регрессия).
2. Предусловия: Gate C PASS (DATABASE_URL подтверждён ДО запуска, значение через `-DBUrl` и `$env:DATABASE_URL` одинаковое); HTTP проверка только после живого сервера.
3. Ожидаемо: stage-04 detail health=200 root=401, received_params содержит явный DBUrl; stage-05 suite_ran>=100, e2e не PASS в песочнице.
4. PASS: 04 status PASS И health/anon точно 200/401 И `received_params` содержит `DBUrl=<явный>` И `DatabaseUrl` в json совпадает; 05 PASS И gates все exit 0 И suite_ran>=100 (реальная) И `targeted>=5`.
5. СТОП при: exit 52/54/55 (DBUrl не совпадает/не подтверждён/защищённое имя), 63 (gates nonzero), 64/91 (fake в owner acceptance), 71 (пустой тест-набор описан как PASS — должен быть FAIL).
6. Доказательство: stage-04/05 json, `stage-04-actual.txt`, `stage-04-smoke.log`/реальные endpoint-ответы, `gate-full_regression.txt`, `gate-e2e.txt`.

## Gate E — typecheck/lint/architecture/canon/F01-F05/регрессия/E2E/бизнес
1. Команды по одной из stage-05 лога `gate-*.txt`: gate-typecheck, gate-lint, gate-arch, gate-canon (существующие локальные имплементации), полный `gate-full_regression` только на машине владельца, FULL E2E только локально, бизнес-сценарии `tests/business/auto-service.test.ts` + F01..F05.
2. Предусловия: Gate D PASS; окружение владельца (реальные node_modules/pg), песочница не исполняет полную регрессию.
3. Ожидаемо: каждый gate PASS, regression exit 0 и suite_ran>=100 (реальная), e2e PASS только локально (`gate-e2e.txt` с e2e_status=PASS доказательством версии playwright — иначе NOT_ACCEPTED).
4. PASS: все gate-файлы содержат PASS И отсутствуют exit != 0 И F01-F05 зелёные в отчёте владельца.
5. СТОП при: любом gate FAIL, exit 62/63/64, e2e PASS получен из песочницы (недействителен).
6. Доказательство: сохранить `gate-*.txt`+артефакты регрессии+версии bun/playwright построчно.

## Gate F — итоговая приёмка и план перехода на новую main
1. Команда: сводка владельца из evidence предыдущих Gate (нет автоматического скрипта); проверка `git rev-parse HEAD` (BASE_SHA), `git status` чисто кроме pipeline-изменений-эксперимента, план перехода: ветка release/R3, merge main без изменений ACL/канона/миграций, приёмочный чек-лист F01-F05.
2. Предусловия: A-E PASS (локальная приёмка), pipeline-эксперимент отдельно от main.
3. Ожидаемо: документы evidence собраны; статусы разделены: fake-прогон = `PIPELINE_INTEGRATION_PASS`, локальная реальная приёмка = `STANDALONE_ACCEPTED`; fake не подтверждает бизнес-функциональность.
4. PASS: нет незакрытых СТОП по A-E; evidence архив (json+логи+снимки) подписан владельцем; план перехода утверждён.
5. СТОП при: любой неуспешный Gate, evidence из смешанных прогонов, fake-результат выдан за STANDALONE_ACCEPTED.
6. Доказательство: MANUAL-ACCEPTANCE-evidence.zip (файлы Gate A-E), commit SHA, подпись владельца, план перехода.

## Аудит-находки и минимальные исправления (уже в этом HEAD, без новых версий)
- чужая живая блокировка не удаляется: lock-только по pid==текущий/мертв; чужой live pid → exit 20 без замены;
- SHA несовпадающие не принимаются: gate 86, expected_sha не перезаписывается из stage-json;
- exit-коды не игнорируются: RunStage дочерний процесс (spawning), stop-коды 14/21/44/53/85/91 доходят, NOT_ACCEPTED → 81 (НЕ 0);
- RunContext между процессами: env `RUN_CONTEXT_JSON` + явные параметры run_id/extract_sha/work_dir/db_* во всех этапах и gate;
- DATABASE_URL заявлен явно и проверен до операций с БД: stage-04 guard 54/55/52 + `-DatabaseUrl` в acceptance;
- путь cleanup: `$LogRoot\pipeline.lock.dir` + проверка из теста по родителю logDir;
- fallback-механизмы ограничены fake: PG_VERSION-fallback только из initdb-стаба в fake-окружении, zero-byte buntest-heal только из `StubEvidencePath` при FAKE_LOG_DIR; реальная приёмка: пустой обязательный лог = FAIL, отсутствующий счётчик = FAIL, PG_VERSION отсутствует после initdb = 32 FAIL, обязательный JSON отсутствует = 84 FAIL, неподтверждённый DATABASE_URL = 54/55 FAIL.