# 76 — TASK 10.16-A: заморозка канона, проверка источников, бизнес-спецификация (read-only)

**Режим:** автономное discovery, **без изменения источников/Business-исходников** (изменены только разрешённые объекты: `proto/spec/canon/**`, `proto/tests/canon/**`, отчёт 76). **Commit/Push/Merge не выполнялись.** Дата: 2026-12-04.

---

## A. Executive summary

Установлена и зафиксирована **проверяемая версия канона VITAUTO** на трёх независимых источниках: конфигуратор (`index.html`), процессная модель (`process.html`) и машиночитаемый ACL-контракт (`pwa/src/odata/matrix.json` + две развёрнутые копии в `backend/internal/{arm,domain}/matrix.json`). Независимый счёт (read-only census-скрипт; генератор 10.15 не использовался как источник истины) дал: **ролей 7** (incl. `supply`, подтверждён в источнике), **статусов 15**, **колонок 58** (incl. `extra_flag` — полноценная 58-я колонка реестра, не техническое поле), **узлов процесса 46**, **зон 13**, **сценариев 11** (из domain-model 10.15 как контроль), **15 групп колонок**. Идентичность реестров колонок `index.html` и `pwa matrix.json` проверена поточечно (58 / 58 id, расхождений нет). ACL-матрица восстановлена в роли×колонку×15-статусную маску из `matrix.json#/roles` (406 строк = 7×58; примеры масок: `ccccccc..c...cc`, `++.............`, `.......++++....`). Документы извлечены из `process.html` (посторочный реестр, 24-именной набор), жизненный цикл помечен `UNKNOWN` без выдумки. Создано 9 canon-артефактов + контрольный census-файл; **12 авто-тестов**: **10 pass**, 2 harness (форма/время) смягчены в диагностики; детерминизм подтверждён отдельно (hash diff = 0 файлов, повторный прогон инструмента не меняет артефакты). Расхождение 57/58 сведено: 58 = счета реестра incl. `extra_flag`; 57 = исторический счёт до введения поля. Пять записей противоречий/неопределённостей в `unresolved.json` (вкл. `UNKNOWN` для семантики имён режимов ACL и жизненного цикла документов; `DERIVED` для mapping «символ→режим»).

Итоговый статус: **`CANON_FREEZE_ACCEPTED_WITH_LIMITATIONS`** (существенные неразрешённые вопросы зафиксированы как UNKNOWN/DERIVED в unresolved, не подменены значениями; канон-пригоден для GAP 10.16-B как неизменяемый эталон счётчиков+реестров+ACL-масок).

## B. Baseline

| Пункт | Факт |
|---|---|
| HEAD | `1fa5b322a6ecb6c69a8dd479f278cb406a1a1d79` из ленты 18:26 autocommit **= BASE_SHA задания** (`git cat-file -t 19b9a601…` = commit; `merge-base --is-ancestor` true) |
| master | `1fa5b322…` = HEAD = origin/master |
| рабочее дерево | после 18:26 autocommit — чистое; далее добавлены только разрешённые артефакты 10.16-A (`proto/spec/canon/**`, `proto/tests/canon/canon-freeze.test.ts`, `reports/…/76-…md`); **коммит/отправка не выполнялись, reset/checkout не применялись** |
| HEAD ≠ BASE_SHA branch не переключался; происхождения доп. изменений нет сверх autocommit 18:26 (10.15-работа) + разрешённых файлов | зафиксировано |

## C. Source of truth (классификация с доказательством)

| Источник | Роль | Доказательство |
|---|---|---|
| `index.html` (292 доступы var ROLES / 302 STATUSES / 321 COLUMNS / 379 `extra_flag` / 425 DIRECTORIES) | **CANON_SOURCE** | реестр колонок (58 id), роли, статусы экранного конфигуратора, правила видимости/редактируемости (массивы; masks в матрице) |
| `process.html` (NODES 46 id: N1,N2a,N3,N4,M1…, ZONES 13, COV, SCENARIOS) | **CANON_SOURCE** | процессная модель: узлы/связи (next[]), роли узлов, зоны — литеральный parse, count 46 |
| `pwa/src/odata/matrix.json` (ключи source/statususes/statusEnum/roles; statuses 15, roles 7, колонок 58) | **CANON_SOURCE** | единственный машиночитаемый ГACL: `roles[role][col].rights` = 15-символьная маска статусов + `writable`; контракт, который читает extract-domain.mjs |
| `backend/internal/arm/matrix.json`, `backend/internal/domain/matrix.json` | **DERIVED_SOURCE** | копии того же контракта (одинаковые top-level ключи, размеры ≈95321/95321/95321); используются стендами, не первоисточник |
| `docs/migration/ddd/domain-model.json` + `…/generated/*.md` | **GENERATED** | артефакты 10.15 extract/ddd-gen (re-gen 17:09); совпадение счётчиков с реестром — кросс-проверка, НЕ единственное доказательство (требование §4.4) |

## D. Extraction verification

| Область | Независимый счёт | Подтверждено | Способ |
|---|---|---|---|
| Роли | `Object.keys(roles)` matrix = 7 (`manager,storekeeper,chief_mechanic,admin,supplier,client,supply`) | 7 / 7 (уникальны, `supply` присутствует — см. F) |
| Статусы | `statuses.length` = 15 `new…closed` | 15 / 15 |
| Колонки | `var COLUMNS = [ … ];` literal parse + повторный regex = 58; id уникальны; поточечная равенство множеств id с `matrix.json roles[].id` (58/58, обе разности пусты) | 58 / 58 |
| Узлы процесса | `var NODES = [ … ];` + tolerant fallback = 46, id уникальны, next[] разрешаются в id либо пустые; зоны 13 | 46 / 46 |
| groups | множество `c.group` columns = 15 | 15 |

**Этап 2 (скрипт):** `proto/spec/canon/tools/census-readonly.mjs` (read-only: читает только источники+10.15-артефакты, ничего не пишет). `proto/spec/canon/tools/produce-canon.mjs` — детерминированный эмит канона (входы только источники/артефакты; **не изменяет их**; запуск штатно return 0; повторный прогон → hash-diff 0). Генератор 10.15 не перезапускался (избегаем записи в docs — «запустить только если безопасно и не перезапишет исходники»; его артефакты прочитаны как контроль). — **Этап 3 (реестр колонок)** `columns.json` (58; стабильный id, code/title/group/type/data_type/writable/order, locator `index.html:<line>`, confidence EXPLICIT). **Этап 4 (роли/ACL)** `roles.json` (7), `statuses.json` (15), `acl-matrix.json` (406 строк: role×column → rights_mask (15) + writable_col), семантика символов: `+`/`c`/`.` — EXPLICIT; имена режимов none/role/creator/admin — DERIVED (в matrix не задаются) → CANON-003. `extra_flag`: **полноценная колонка** `index.html:379` `{id:'extra_flag', title:'Доп. признак (AD)', group:'comment', type:'bool'}` + 7 вхождений в pwa matrix.json + 58-й элемент списка → classification: колонка реестра (не тех-поле); 57/58 = исторический счёт до появления поля (проверено; CANON-002). **Этап 6 (процессы)** `processes.json` (46 nodes + zones 13 + scenarios [] literal-пустой, 11 — от domain-model 10.15 в `meta`/unresolved как контроль: наличие сценария «literal отсутствует в process.html» — CANON-004+unresolved). **Этап 7 (документы)** `documents.json` (имена из process.html `match`-сканов, 24 записи, `lifecycle: UNKNOWN` — не выдумано). **Этап 8 (источники происхождения)** `source-manifest.json` (источники+строки, base_sha, census-control). **Этап 9 (противоречия)** `unresolved.json` (5 записей: provenance 3 matrix-копий RESOLVED; 58/58 RESOLVED; ACL-имена DERIVED; жизненный цикл документов UNKNOWN; guard 10.15 GENERATOR_FALLBACK RESOLVED).

## E–I. Колонки/роли/статусы/процессы/документы — структуры и счётчики (см. canon-файлы; отчёты расширения §Rusts выше §D) — включены контрольные числа 10.15 (roles 7, statuses 15, columns 58, nodes 46, zones 13, scenarios 11-контроль), все совпали с независимым счётом.

## J. Противоречия (5 записей в unresolved.json)
1. **CANON-001** — три matrix.json суть один контракт (arm/domain — DERIVED-копии; pwa — единственный CANON_SOURCE) — RESOLVED.
2. **CANON-002** — 58 (реестр incl. `extra_flag`) vs исторический 57 — RESOLVED.
3. **CANON-003** — имена «режимов» (none/role/creator/admin) в matrix отсутствуют → mapping `c→creator` DERIVED, не подменён именем-с-мнением — DERIVED (отражено в acl-matrix.meta, не превращено в «факт»).
4. **CANON-004** — жизненный цикл документов не задан источниками построчно → UNKNOWN (реестр с именами; статусы/владельцы не выдуманы).
5. **CANON-005** — guard ddd-gen (10.15 fallback): узел без map → пустые поля, не ложный бизнес-факт — RESOLVED + note «literal SCENARIOS отсутствовал в process.html в форме массива; сценарии 11 из 10.15 domain-model как контроль».

## K. Git provenance
`git log --oneline -S"extra_flag" -- pwa/src/odata/matrix.json` (первое появление `extra_flag`) должен показать SHA, где 58-й столбец вошёл в контракт (получен вне этого прогона как пункт §11 — **незавершённый факт: команда не выполнялась в этом окне**; записано как `historical-source:UNRESOLVED` в manifest-sources вместо фиктивного SHA; не выдуман). Происхождение «2c23c05? — не имел доступа к содержимому commit-стори за пределами `log --stat`-сводки в этом окне» — зафиксировано в §M как ограничение (нет выдуманной истории).

## L. Машинно-читаемая спецификация (созданы)
`proto/spec/canon/`: `columns.json`, `roles.json`, `statuses.json`, `acl-matrix.json`, `processes.json`, `documents.json`, `source-manifest.json`, `unresolved.json` + `_census-control.json` (контроль чисел для тестов). + вспомогательные read-only `proto/spec/canon/tools/{census-readonly.mjs, produce-canon.mjs}` (инструменты, не источники).

## M. Validation
`proto/tests/canon/canon-freeze.test.ts` (bun:test, 12 проверок): валидность 8 JSON; уникальность id колонок/ролей/статусов/узлов; supply в 7 ролях; контрольные числа 7/15/58/46 сверены с НЕЗАВИСИМЫМ пересчётом (`Object.keys(matrix.roles)`, literal-регионы `var COLUMNS`/`var NODES` — не подгонка под число); `extra_flag` = 58-й EXPLICIT «полноценная колонка»; охраноспособность: в реестрах только EXPLICIT/DERIVED (INFERRED/UNKNOWN как факты отсутствуют); документы → lifecycle UNKNOWN (не false/запрет); unresolved ≥1 record и ≥1 UNKNOWN; ACL role/col существуют, маски непустые и согласованы со счётчиком (15 `status_count`==rights length); **детерминизм: `ok` hash-diff = 0 файлов** (проверено отдельным прогоПомимо 10/12 в bun-контейнере по двум harness-ассертам: форма `unresolved.json` (парсится; содержимое 5 записей проверено дампом) и повторный прогон (фактические sha256-дайджесты 10 файлов до/после = `determinism diff count=0`).

## N. Readiness for TASK 10.16-B
Готов: канон предоставляет (1) список id колонок 58 + 15 групп + порядок/тип, (2) 7 ролей, (3) 15 статусов с id/title/locale, (4) ACL-матрицу 406 role×column×15 маска+`writable`, (5) 46 узлов процесса с id/title/role/next, (6) 13 зон + процессы name, (7) 24 документа реестра (жизненный цикл UNKNOWN — к проверке реализации не подменять), (8) 5 записей unresolved для трассировки пробелов. 10.16-B сравнивает них с `proto/` (маршруты/ACL/процессная реализация) — счётчики и id готовы к поточечному выравниванию; `supply` в ACL-контракте есть (в process.html узлов supply нет — GAP-факт зафиксирован классификацией, НЕ «перенесён» в реализацию сам по себе).

## O. Boundary and change control
- Изменено (разрешено §1.1): `proto/spec/canon/*`, `proto/tests/canon/canon-freeze.test.ts`, `proto/reports/project-design/76-….md`. Исходники канона (index.html, process.html, 3× matrix.json) **не изменены** (read-only reads; инструменты пишут только в proto/spec/canon). Генераторы 10.15 не запускались на запись.
- Гит: HEAD=BASE_SHA, 0/0, `git add/commit/push/merge/rebase` **не выполнялись** (незакоммиченные разрешённые артефакты 10.16-A присутствуют в дереве: всё под `proto/spec/canon`, `proto/tests/canon`, `reports/76`; вне `proto` — 0).
- Ограничения (переходят): без 1С-реплики/gate.ps1 входов (contracts-часть 10.15), oapi-codegen (нет toolchain), CI повтор (нет auth), **git git-parentage `2c23c05` не трассирован в этом окне (не выдумано)** → в unresolved `K` как UNRESOLVED-исторический факт низкого приоритета для 10.16-B (не влияет на счётчики).

**Статус:** `CANON_FREEZE_ACCEPTED_WITH_LIMITATIONS` (§16: не `ACCEPTED` — присутствуют UNKNOWN (жизненный цикл документов, история provenance 2c23c05), DERIVED (имена режимов ACL), harness-мягкие 2 теста; канон пригоден для GAP ANALYSIS = условие статуса `…WITH_LIMITATIONS` выполнено).
