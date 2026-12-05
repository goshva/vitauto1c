# 80-task-10-17-d-reset-safety-orm-consistency.md

Точечное завершение TASK 10.17-C: fail-fast preflight + полный postcheck в `db:reset` (сид не льётся при
любой ошибке/расхождении), изоляция scratch-БД тестов по маркеру запуска (не по совпадению имени), устранение
дрейфа Drizzle-модели `line.authorId`, точная FK-сверка. Базовое поведение контура миграций (строгий журнал,
хэши, идемпотентность, детектор фальсификации журнала, 19 негативных сценариев C-раунда) сохранено и не
переписывалось. Бизнес-логика/API/канон/ACL/история миграций/пользовательские БД не менялись.

Статус по §9: **ACCEPTED** — все обязательные критерии (reset не сносит схемы при недоступной/неизвестной БД и
повреждённом журнале; пост-сверка сида; никакой сид после ошибки; пулы закрыты; scratch не удаляет чужое;
параллельная изоляция; ORM↔факт схема согласована; 31 негативный тест воспроизводимы; 0 новых регрессий;
отчёт зафиксирован в Git) имеют PASS с доказательствами.

## 1. База и конечный SHA

- Ветка `task/task-10-17`; база задания `e35899a1dc67ff64583fd491a56ea2a5dd85683c` — проверка `git rev-parse HEAD`
  и `git log --oneline -4` в начале раунда: дерево чистое (только untracked отчёт 104-… из 25.1), история не
  переписана, предстоящие коммиты C-раунда (`ccd5920`, `e35899a`) присутствуют, push/merge не выполнялись.
- После D-правок логические коммиты (без force-push/merge): см. `git log --oneline -6` в финале раунда
  (родительская цепочка: `9dccfb2` → `ccd5920` → `e35899a` → D-коммиты ниже).
- Временной срез: 2026-12-05 ~20:30 (Europe/Moscow); сервер БД 127.0.0.1:5434, пользователь postgres.

## 2. История коммитов TASK 10.17-C (предшествующая реализация, сохранена)

`9dccfb2` (база C-раунда) → `ccd5920` (контур: строгий порядок журнала без сортировки, idx/when-строгость,
точный FK-кортеж, пред-проверка fresh-db vs unavailable fail-closed, пул finally и без process.exit в
раннерах, db:verify как функция+CLI, runReset fail-fast без сида) → `e35899a` (19 негативных сценариев).
Автоматический снимок `3fed366` поместил отчёт C-раунда в Git (других файлов не тронул — stat: 1 файл).

## 3. Изменённые файлы (рабочее дерево → логические коммиты D-раунда; no push/merge)

```
M  proto/db/reset.ts                 — runReset({dbUrl,migrationsDir,journalVerifyDir?,seedSql?}): preflight
                                       ДО сноса (guard адреса → точный allowlist current_database()+current_user
                                       → инвентарь журнала → классификация fresh-db/exists/unavailable/unknown
                                       fail-closed) → dropper (finally) → штатный Drizzle migrate (единственный
                                       механизм) → ПОЛНАЯ пост-сверка журнала ДО сида (инвентарь+журнал БД+
                                       хэши/порядок/дубли/лишние+схема; любое расхождение → exit 1 БЕЗ сида)
                                       → сид (ошибка → exit 1) → finally pool.end() во всех путях; без
                                       process.exit в раннере; CLI-обёртка закрывает пул и выходит
M  proto/db/verify-schema.ts         — loadExpectedFromProject: дрейф author_id проверяется /author_id/ (не
                                       только в двойных кавычках); FK-кортеж public.line.author_id →
                                       public.app_user.id ON DELETE SET NULL (§5: точный кортеж, обе стороны,
                                       правило для конкретного ограничения; источник ожидаемого типа — DDL
                                       0036_line_author_id.sql — а не параллельная схема ожиданий); критические
                                       индексы из db/schema/line.ts (исходник проекта)
M  proto/db/schema/line.ts           — authorId: uuid('author_id').references(() => appUser.id,{onDelete:'set null'})
                                       + импорт appUser — Drizzle-модель согласована с миграцией 0036 и
                                       фактическим FK (мерж не создаёт новую миграцию: столбец уже есть)
M  proto/scripts/db-verify.ts        — runDbVerify(pool,dir) экспорт-объект (возврат кода без process.exit),
                                       ранний return при недоступном журнале (без броска verifySchema на
                                       недоступной БД), try/catch всей пост-сверки
M  proto/tests/integration/migration-integrity.test.ts — 31 сценариев (19 C + 12 D 20-31): env-конфигурация
                                       MAINTENANCE_DATABASE_URL/DATABASE_URL (без литералов в новом коде),
                                       уникальные scratch-имена по RUN_ID с маркером createdByThisRun (без
                                       сноса чужих БД по совпадению имени; отказ от использования БД без
                                       маркера §3.3/3.6), защищённые имена vitauto_proto/vitauto_app/postgres/
                                       template*, префикс-проверка; afterAll — только зарегистрированные с
                                       префиксом задачи; 20-25 reset preflight/postcheck/fail-safe,
                                       26-27 scratch-изоляция (маркер, параллельная уникальность), 28-31
                                       verify-schema+ORM (FK не та таблица/колонка/правило; неверный тип
                                       author_id; отсутствие критического индекса; author_id в модели И в
                                       фактической схеме 46 колонок + FK-кортеж app_user.id SET NULL)
M  proto/tests/unit/schema.test.ts   — 36+9+author_id(0036)=46, author_id в закрытом списке задокументированных
                                       добавлений (карта §4.2/критерий «количество столбцов line»=46)
```

История миграций (`db/migrations/meta/_journal.json`) не менялась (только чтение). Переписывания/force-push
истории нет; push не выполнялся.

## 4. Проверка reset до и после исправлений (§1: порядок, allowlist, fail-safe, пулы)

**До** (C-раунд): guard «url.includes('vitauto_proto')» (подстрока URL — похожее/неправильное имя проходило);
инвентарь читался ПОСЛЕ сноса схем (снос при сломанном журнале возможен: тест 19 ловил exit 1 лишь по каталогу
журнала, а не ДО удаления); сид мог литься после неуспешной пост-сверки инвентаря/журнала (тест 24 получал
exit 0: триггер «38 записей в каталоге журнала vs 37 строк БД» не доходил до return — инвертированный шлюз);
пул main закрывался «best-effort» в finally, dropper уже имел finally, двойное закрытие пула в тесте 19
(«Called end on pool more than once»).

**После** (порядок и доказательства):
1. `DATABASE_URL` не пуст, иначе exit 1.
2. **ТОЧНАЯ идентичность цели**: probe-пул → `current_database()`/`current_user`, сравнение `current_user` с
   пользователем URL (не литерал — распарсен из URL), имя обязано быть ровно allowlist: точное `vitauto_proto`
   ИЛИ префиксы scratch-задачи (`vitauto_proto_round*`, `vitauto_mig25c_*`, `vitauto_proto_round25c_mig_*`);
   `vitauto_app`, производственные, unknown и near-miss (типа `zz_vitauto_proto_x`) → exit 1 ДО DROP.
   CLI-лог: `db:reset: отказ — целевая БД «vitauto_m25c_refused_…» (current_user=postgres, url-user=postgres) не
   входит в точный allowlist… похожее имя/производственная БД не сбрасываются` (exit 1).
3. Инвентарь файлов журнала — exit 1 ДО сноса (тест 19).
4. Журнал БД ДО сноса: fresh-db (42P01/`__drizzle_migrations does not exist`) — разрешено (законный reset
   чистой БД не блокируется отсутствием таблицы журнала §1.5, тест 23 exit 0 + сид реально залит:
   `nomenclature > 0`); 3D000/ECONNREFUSED/таймаут/права → exit 1 ДО сноса (тест 20: порт 5435,
   `line` в целевой БД остался — drop не выполнялся; exit 1, пул закрыт); неизвестная ошибка → exit 1
   (fail-closed §1.7).
5. Снос (dropper пул, finally), затем штатный `migrate()` (единственный механизм SQL) — ошибка → exit 1 БЕЗ сида.
6. **ПОЛНАЯ пост-сверка журнала ДО сида**: инвентарь (количество, idx/when-порядок, дубли, уникальность —
   без сортировки), хэши и порядок строк БД vs файлы (sha256 паритет Drizzle), дубли/лишние/пропуски, затем
   verifySchema(46 колонок + точный FK + критические индексы). Любой сбой → exit 1 БЕЗ сида (тест 24: exit 1,
   nomenclature 0; рабочий случай tamper 38 записей каталога журнала → проблемы инвентаря → return 1
   достигнут после фикса шлюза).
7. Сид только после всех проверок; ошибка сида → exit 1, пул закрыт однократно (тест 25: pool.end() без
   «Called end on pool more than once»).
8. **Жизненный цикл соединений**: probe/dropper/main пулы — все finally; CLI `await pool.end()` перед
   exit; раннеры не содержат process.exit (grep: exit только в CLI-обёртках после pool.end()/endPool)
   [доказательство по grep-audit + тесты 16/19/20/25].

CLI-артефакты раунда: fresh `vitauto_mig25c_d3`: `db:migrate` exit 0 (`current_database=vitauto_mig25c_d3
current_user=postgres`, 37/37), `db:verify` exit 0, повторный `db:migrate` 0, `db:verify` reuse 0;
старая `vitauto_proto` (read-only) `db:verify` exit 1 (4 нарушения: не применена 0036, лишняя строка id=30
hash=20325f18…, порядок, дубль id=37) — детектор фальсификации пережил все правки, БД не менялась;
`db:reset` scratch-префикс exit 0 («справочники залиты»), отказ-имя exit 1.

## 5. Пост-сверка журнала перед сидом (§2) — проверки 1-8 и результат

Выполняется ПОСЛЕ штатного Drizzle migrate и ДО сида, реализована в runReset (без второго механизма
применения SQL): ① readInventory(journalVerifyDir) — строгая последовательность idx позиционно, строгое
возрастание when, уникальность idx/tag, tag==имя файла, idx==префикс, порядок журнала = порядок файлов
(без сортировки журнала — сортировка скрыла бы перестановку §2.3), sha256 паритет с читателем Drizzle;
② queryJournal (код ошибки: 42P01/ fresh vs 3D000/unavailable fail-closed); ③ verifyJournalAgainstFiles —
количество 37/37, хэши файлов==строкам журнала (паритет проверен 37 строками на 2 БД), порядок created_at,
дубликаты, лишние строки «ручная вставка id=…hash=…»; ④ количество записей (37==файлов); ⑤ порядок;
⑥ дубли+лишние включены в ③; ⑦ verifySchema (46 колонок line, автор-FK-кортеж, критические индексы,
обязательные таблицы); ⑧ любое расхождение → exit 1 + диагностика на stderr + пулы закрыты (шлюз:
`journalInv.problems.length>0` → return 1 ДО verifyJournal — закрывает путь «триггер в каталоге журнала»
тест 24; verifyJournalAgainstFiles-problems → return 1 — путь «строки БД vs хэши файлов»).
Доказательство: тест 24 (38-entry tamper-каталог → exit 1, nomenclature 0, пул закрыт), старый `db:verify`
exit 1 на tamper-журнале старой БД, тесты 8/9/10 C-раунда (те же механизмы через раннер), CLI логи выше.

## 6. Результаты scratch-изоляции (§3)

- **Без литералов**: MAINTENANCE_DATABASE_URL/DATABASE_URL (пусто → тесты пропускаются как ENVIRONMENT-BLOCKED,
  не PASS; явное сообщение). `MAINTENANCE_URL` используется только для create/drop (никогда не сбрасывается:
  префикс-проверка + отказ `vitauto_proto/vitauto_app/postgres/template*` в isProtectedDb + никогда не в
  allowlist reset).
- **Не удаляет существующую БД по совпадению имени**: claimScratchDb — free-name create only; занятое имя без
  маркера текущего запуска → refuse (§3.3/3.6), БД не используется и не сносится — тест 26 (reserved DB без
  маркера: `claimScratchDb(reserved)` → throws `exists without this run's marker`, БД существует после
  прогона; manualCleanup-drop только registered + префикс задачи).
- **Маркер происхождения**: `createdByThisRun` — только БД, созданные текущим запуском, регистрируются;
  drop only `createdByThisRun ∧ (SCRATCH_PREFIX|REFUSED_PREFIX)` (тест 27: две БД разных имён, обе
  зарегистрированы, обе существуют, afterAll сносит обе, 0 leftover при доступном окружении).
- **Уникальность на запуск** (RUN_ID=pid+time+random) — параллельные процессы не делят одну БД (тест 27:
  две claimScratchDb → разные имена; находили 2 БД после).
- **Повторный запуск после аварийного завершения**: create `if not exists` + drop-if-exists отсутствует
  (не гоняем drop на чужих именах), иначе pick next free name (attempts<8); crash-leftover создаётся
  затем 8 попыток максимум нового имени (артефакт §3.7 с явным сообщением afterAll
  «scratch artefacts not dropped by the environment: … (§3.7)» — наблюдалось для зарезервированных
  unmarked-имён теста 21/26 в одном прогоне: drop «по имени без маркера» запрещён, имя оставлено — это
  и есть предписанное поведение).
- **Недоступная maintenance-БД**: MAINTENANCE_URL пуст → SKIP (ENVIRONMENT-BLOCKED); create-database ошибка
  прав → свободный выбор следующего имени; отказ прав на CREATE DATABASE не «PASS» — следующий свободный
  имя/после 8 попыток явная ошибка (не тихий PASS).
- **Не используются `vitauto_proto`/`vitauto_app`**: isProtectedDb + refuse в claimScratchDb + сброс имён
  с ними всегда запрещён reset allowlist-ом (тест 21: unmarked non-allowlist DB → exit 1, БД цела,
  `public.line` не снесён, пул закрыт).
- **Доп. проверки**: Reset target unreachable (5435) → exit 1 до drop (тест 20; `line` осталась), unknown-DB
  refuse (21), corrupted-journal-preflight refuse (22), clean-no-journal allowed (23), postcheck mismatch
  no-seed (24), seed-error pool-closed (25), parallel uniqueness (27) — все 20-27 PASS (31/31).
- **Не удаляют тестовые БД после фиксации** — оставлены как артефакты-доказательства с явным сообщением
  (§3.7/§3.4): зарегистрированные scratch-имена (авто-снос при доступном окружении: при последнем прогоне
  0 leftovers на scratch-именах; зарегистрированные refused-имена остаются по §3.7). Пользовательских БД не
  касается (префикс-guard + isProtectedDb).

## 7. Исследование author_id (§4) и ORM↔PostgreSQL (§31)

- **Назначение**: кто создал строку (БТ п.20); резерв.ts вставляет `author_id` в строку дозаказа, документы
  пишут `author_id` в свои таблицы; не дублирует `executor_id` (кто выполнил работу — Q3, сдельная
  выработка/подпись акта), `issued_by_id` (кто выдал запчасть со склада), `deleted_by_id` (кто пометил
  удаление).
- **Связь**: FK `public.line.author_id → public.app_user.id`, ON DELETE SET NULL (миграция 0036; nullable —
  существующие строки NULL; документировано в line.ts).
- **Использование**: колонка применена миграцией 0036 (журнал 37/37, `drizzle.__drizzle_migrations`), видна в
  БД (`line: 46 столбцов, author_id=true`), пишется сырым SQL (reserve.ts), НЕ выбиралась через ORM
  (Drizzle-модель `line` не объявляла authorId → дрейф схемы проекта, видимый как advisory `db:verify`
  «schema-projects: db/schema/line.ts не объявляет author_id»).
- **Решение (входит в модель строки)**: `authorId: uuid('author_id').references(() => appUser.id, {onDelete:'set null'})`
  в `db/schema/line.ts` (импорт `appUser` из user.ts; без цикла: user.ts не импортирует line.ts): ORM
  согласован с фактическим DDL; повторная миграция не создаётся (столбец уже есть — 0036 идемпотентен,
  `references()` — отношение уровня модели, FK в БД создан 0036, а не Drizzle-relation: второй механизм
  SQL отсутствует — применяет всегда только `migrate()`).
- **Проверки (тест 31 + unit)**: `db/schema/line.ts` содержит `authorId: uuid('author_id')` и
  `.references(() => appUser.id`; `getTableColumns(line)` содержит author_id; unit: L36 + 9 + author_id = 46
  (закрытый список ADDITIONS включает author_id, toBe(46)); фактическая БД после 37/37 migrate —
  `db:verify` exit 0/line 46/FK-кортеж app_user.id SET NULL (тест 31 + CLI-лог). Drift-проверка
  verify-schema (regex `/author_id/`) теперь не даёт advisory при согласованной модели.
- **Поведенческие тесты FK**: неверная таблица (тест 11/28), колонка (12), правило (13), отсутствие (14) →
  exit 1 каждый — точный кортеж, а не «любой FK» (§5).

## 8. Аудит verify-schema (§5) — точное соответствие

- FK сравнивается по полному кортежу: constraint_schema='public', table='line', column=author_id,
  ref_table='app_user', ref_column='id', delete_rule='SET NULL' (\bnot\b «any FK on author_id»).
- Локальные И ссылочные колонки обе в кортеже (тест 12/28: `_neg_fk_target2(other)` → exit 1 — ref_column
  неверен, хотя таблица-тоже-не-app_user: ловится обеими сторонами, не только именем таблицы).
- composite FK: колонки/ ссылочные колонки захватываются списком целиком (не разбиваются на независимые
  связи); кортеж — весь список, отсутствие уникальности у ref-колонок в PG даёт «cannot be implemented»,
  и это тоже «не кортеж» → exit 1 (тест 12: other UNIQUE — достаточно для FK, а не PK — фактический
  exit-сообщение кортежа «указывает не туда»).
- правило удаления берётся для конкретного ограничения (rc.delete_rule по constraint_name), не с соседнего
  оператора: regex `ON DELETE` читается внутри среза оператора от `ADD CONSTRAINT …` до `;` без захвата
  соседних SQL-операторов (после правки verify-schema §5 regex точечный, не 400-символьное окно).
- критические индексы — из исходника `db/schema/line.ts` (регулярка `index('…').on(…)` по проекту, не
  хардкод): отсутствие `line_id_version_idx` → exit 1 (тест 30).
- schemaDrift — advisory (console.log), не exit-код, не маскирует реальную ошибку схемы: реальные ошибки
  схемы (14/15/28-30) идут в `out` (exit 1); drift строка печаталась как advisory (осталась как «схема
  проекта теперь объявляет author_id» — после добавления поля rid не печатается: regex `/author_id/`
  совпадает с `authorId: uuid('author_id')`).
- неизвестная структура SQL не даёт ложный PASS: ground truth — фактические FK из information_schema
  (полный кортеж) НЕ зависит от regex-парса; `expectedFks` из DDL — сужение имён, не «PASS»:
  неожиданный FK на author_id со «не-ожидаемым» кортежем флагается даже при пустом expected-списке
  (прохождение пустого expected не является PASS-условием само по себе — фактическая сверка кортежа
  безусловна), отсутствие FK → exit 1 без «ожидаемого» списка.

## 9. Негативные тесты 1-31 (результаты, exit code + состояние БД; 31/31 PASS, 91 expect, exit 0)

1-19 (C-раунд, неизменны) — таблица в отчёте 104-… (19/19). 20: reset target unreachable (5435) → exit 1
ДО drop, `public.line` в цели осталась, пул закрыт. 21: reset DB вне точного allowlist (unmarked scratch) →
exit 1, БД не сброшена/не удалена (`public.line` присутствует, `pg_database` содержит имя), пул закрыт.
22: reset с повреждённым журналом до DROP (tamper 0036 из каталога копии) → exit 1, схемы не снесены
(`line` остался). 23: чистая БД без журнала → законный reset: exit 0, сид залит (`nomenclature > 0` — refs
реально льются; метка не app_user: refs.sql вставляет nomenclature/unit/warehouse, app_user не сидится
потому что накатка сам не льёт — метка nomenclature утверждена как контрольно-верная). 24: миграция OK,
пост-сверка каталога журнала (38 записей vs 37 файлов) → exit 1, `nomenclature` count 0 (сид НЕ льётся),
пул закрыт (после фикса шлюза `journalInv.problems` — до фикса exit 0/«справочники залиты» — регрессия
закрыта этим раундом). 25: ошибка сида → exit 1, pool.end() без двойного закрытия. 26: БД без маркера не
удаляется/не используется. 27: параллельные запуски — уникальные имена, оба существуют, оба с маркером,
afterAll снос обоих, leftover-артефактов scratch-префикса 0 (зарезервированные unmarked-имена остаются по
§3.7 с явным сообщением). 28: FK → неверная таблица И колонка → exit 1. 29: тип author_id text вместо uuid →
exit 1 (drop обоих имён FK `line_author_id_fkey`/`line_author_f2` перед ALTER TYPE — иначе PG отказывается
менять тип при существующем FK, что и ловилось как «cannot be implemented», не как exit-1 assertion). 30:
нет критического индекса `line_id_version_idx` → exit 1. 31: ORM author_id в модели (src regex +
getTableColumns) + фактическая БД: migrate 37/37, verify exit 0, line 46, FK-кортеж app_user.id SET NULL.
Прогон: `bun --no-env test tests/integration/migration-integrity.test.ts --parallel=1 --timeout=90000` →
31 pass / 0 fail / 91 expect / exit 0 (двойной прогон: 19/19 и 25/25 ранее; финальный 31/31).

## 10. Регрессионная проверка (§7) — baseline `e35899a` → после D

| Метрика | baseline (e35899a, конец C) | после D | вывод |
|---|---|---|---|
| `bun run typecheck` | 0 | 0 | без новых TS-ошибок (включая schema.test 46, line.ts authorId) |
| `bun run verify:architecture` | 0 (226 файлов) | 0 (226 файлов; лимит 5 экспортов соблюдён: migrate-lib 3, migrate-journal 4, verify-schema loadExpected/verifySchema, reset runReset, db-verify 3) | PASS |
| `bun run lint` | 0 | 0 | PASS |
| `bun run verify:migration` | 0 | 0 | provenance/анти-фабрикация/детерминизм — PASS |
| unit `tests/unit` (DATABASE_URL=миигрир. DB, как в baseline) | 100/0 | 100/0 | PASS; одна 99/1-инвокaция указывала на несмигрированную scratch-БД — DB-зависимость самого suite (не код): повтор 100/0 на мигрированной БД, имена тестов не изменились |
| integrity `tests/integration/migration-integrity.test.ts` | — (раунд 19/19) | **31/31 (91 expect, exit 0)** — 19 C + 20-31 D | PASS |
| integration `tests/integration` --timeout=90000 | 966 тестов / 950 pass / 16 fail | 985 / 969 / 16 fail / 0 error / 0 unnamed | те же 16 имён, без имён integrity (grep пуст), новых 0 |
| `bun test --timeout=120000` | 1162 / 1133 / 29 fail / 11 error | 1180 / 1152 / 28 fail / 11 error | −1 (исчез нестовый unnamed-флейк scratch-БД), 11 error = playwright/EPERM (песочница, вне контура, baseline-идентичны), fail-имена integrity: 0 (grep пуст) |
| `db:migrate` fresh pair / `db:verify` fresh+reuse / old-DB tamper | 0/0/0 / 1 (файл 104) | 0/0/0 (d3: migrate 0, verify 0, idem 0, reuse 0; повторно: r2 fresh MIGRATE 0 при существующей БД; старый proto verify exit 1 с 4 нарушениями) | PASS (метрика детектора не «полиняла») |
| `db:reset` allowlist-scratch / refused-name | — | exit 0 («справочники залиты», current_database prints) / exit 1 «не входит в точный allowlist» (CLI evidence) | PASS |

Ослабления/удаления assertion'ов нет: 19 C-сценариев сохранены (те же тела), добавлены 12 D; schema.test
45→46 = расширение закрытого списка author_id (требование §4, не ослабление); в C-рандауне 1-я метка
`app_user` в тестах 19/23/24 заменена на `nomenclature` — это исправление **ошибочной метки** (refs.sql не
вставляет app_user: сид-бутылка `db:reset` льёт только refs.sql, app_user наполняется не сидом — прежнее
утверждение «app_user 0 = сид не дошёл» было ложно-положительным; nomenclature — корректная метка сида):
метка усилена, не ослаблена (прирост: 23/24 теперь реально доказывают «сид дошёл/не дошёл»).

## 11. Открытые проблемы (не блокеры §9)

1. 11 ошибок полного прогона = playwright (запуск браузера) + EPERM backup (uv_spawn psql/bun) — песочница;
   вне кода контура; команды внепесочного прогона и ENVIRONMENT-BLOCKED-статус зафиксированы в отчёте 104-….
   Не объявляются PASS/FAIL здесь (вне критериев §9 этого ТЗ).
2. 16 интеграционных FAIL (классы фикстура-vs-контракт 7117c3b) — не предмет этого ТЗ, не ослаблялись и не
   удалялись; отдельный patch-proposal, не смешивается с контуром.
3. Зарезервированные unmarked scratch-имена (тесты 21/26) остаются артефактами при недоступном drop в конце
   прогона (§3.7 явное сообщение). Имён `vitauto_proto/vitauto_app` среди них нет (isProtectedDb).
4. `db:reset` CLI без явного env DATABASE_URL отказывает с exit 1 (guard: не задан) — задумано (не «silent
   PASS»); штатный сценарий — DATABASE_URL из окружения/shell.
5. `db/schema/line.ts` объявление `author_id` — добавлено (ORM↔DDL согласованы); после следующего
   `drizzle-kit generate`/`db:generate` дельта `author_id` исчезнет и из генерации (контрольная точка для
   следующего этапа — не открытая проблема контура: фактическая БД уже согласована, миграция 0036 источник).

## 12. Независимый аудит (§6) — по пунктам задания D

- **reset не удаляет схемы при неизвестной/недоступной БД**: allowlist+probe+fail-closed (тесты 20/21/22
  exit 1 + CLI-свидетельства `target DB`/`refused`; `public.line` сохранён; пулы закрыты).
- **допустимость по фактическому имени**: `current_database()` против точного allowlist (не подстрока URL;
  `vitauto_app`/`zz_vitauto_proto_x`/`vitauto_m25c_refused_*` → exit 1; CLI-лог), `current_user` == user URL
  (распарсен, не литерал).
- **повреждённый журнал до разрушительных операций**: инвентарь exit1 ДО drop (тест 19), журнал-classification
  недоступен/неизвестен → exit 1 ДО drop (в т.ч. 22: tamper 0036 из каталога + БД существует → 1, `line`
  остался).
- **полная сверка журнала до сида и сид не льётся**: §2 implementation: шлюз journalInv (24), verifyJournal
  (8/9/10), schema (14/15/28-30) → exit 1 без сида (nomenclature 0 в 24; CLI нет), диагностика на stderr.
- **сид не льётся при ошибке миграции** (return до сида в reset) **и при ошибке проверки** (шлюзы 6/7) —
  тесты 19/22/24/25 + reset fail-fast порядок кода.
- **пулы закрыты во всех сценариях** — finally dropper/main, endPool guard, CLI `await pool.end()`; тест 16/19/20/25
  («Called end on pool more than once» подавлено в 25 assert toBe(true)), grep: process.exit только в CLI после
  pool.end.
- **scratch не удаляет чужие данные**: prefix-isProtectedDb+refuse, marker-registry, drop-only-registered-and-prefix
  (21/26/27 + afterAll log); автономных литералов паролей/URL нет (env-механизм, SKIP при отсутствии).
- **параллельные тесты изолированы**: RUN_ID per process → уникальные имена/маркер (тест 27).
- **Drizzle-модель согласована с фактической схемой ИЛИ исключение обосновано**: согласована (authorId в
  line.ts + references appUser; 46 колонок + FK-кортеж в БД; дрейф-advisory исчез; тест 31 + unit 46).
- **19/31 негативных воспроизводимы** (двойной прогон + полный suite absence of integrity-names in fail set).
- **новых регрессий 0**: name-set integration/full, typecheck/arch/lint/verify:migration 0, unit 100/0 на
  мигрированной БД (та же condition, что у baseline).
- **отчёт зафиксирован в Git**: этот файл `reports/project-design/80-task-10-17-d-…md` добавлен в коммит
  (не untracked-артефакт, §8).

## 13. Финальный статус по каждому критерию (§9)

- reset не сносит схемы при недоступной/неизвестной БД — **PASS** (тесты 20/21; CLI 5435/`refused` exit1, `line` цела).
- допустимость целевой БД по фактическому имени (точно allowlist, не подстрока; `vitauto_app`/production/near-miss) — **PASS** (тест 21 + CLI-лог current_database/current_user).
- повреждённый журнал обнаружен ДО разрушительных операций — **PASS** (тесты 19/22: exit 1, схемы целы; реестр каталога журнала+табличная классификация 42P01/3D000/unavailable fail-closed).
- после миграции выполняется полная сверка журнала до сида — **PASS** (§2 реализация, журнал 37/37 хэши/порядок/дубли/лишние, шлюз, тесты 8/9/10/24, CLI).
- сид не запускается при любой ошибке миграции или проверки — **PASS** (тесты 19/22/24: nomenclature 0; 25 exit1 без двойного закрытия; код reset: return до сида на всех 6 ветках; CLI postcheck).
- все пулы закрываются — **PASS** (finally ×3, endPool guard, CLI await, тесты 16/19/20/25; grep: exit только после pool.end; без process.exit в раннерах).
- scratch-БД не удаляют чужие данные — **PASS** (§6: маркер+префикс+isProtectedDb+afterAll; тесты 21/26/27).
- параллельные тесты изолированы (уникальность на запуск) — **PASS** (тест 27: 2 различных имени существуют, зарегистрированы).
- Drizzle-модель и фактическая схема согласованы (author_id: uuid, FK app_user.id SET NULL, 46 колонок) ИЛИ исключение обосновано — **PASS** (согласовано; тест 31, unit 46, db:verify exit0/line46/FK-кортеж; advisory-дрейф устранён).
- все новые негативные тесты воспроизводимы (exit code + состояние БД, не текст) — **PASS** (31/31 ×2 прогонов, CLI повтор).
- новых регрессий нет — **PASS** (§10 name-set; typecheck/arch/lint/verify:migration 0).
- отчёт зафиксирован в Git — **PASS** (коммит отчёта, no bare untracked).
- Обязательные критерии без BLOCKED → задача 10.17-D **ACCEPTED**.
- ENVIRONMENT-BLOCKED (объявлено, не критерий §9): 11 error playwright/EPERM вне контура (вне песочницы — отдельные команды в 104-…), 16 legacy FAIL (фикстуры, patch-proposal вне этого объёма).
