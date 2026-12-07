# 87-main-cutover-plan.md — план замены main (TASK 10.19-R1 §10). НЕ ВЫПОЛНЯТЬ замену main.
Цель: зафиксировать замысел и безопасный порядок; исполнение — только владельцем, после STANDALONE_ACCEPTED, отдельным согласованным шагом.

## 1. Исходная main
- Репозиторий исходника: goshva/vitauto1c (origin/HEAD -> origin/master); локальная ветка `master`, рабочая ветка прогона `task/task-10-17` (не main). BAS_SHA точки выделения `BAS_SHA = e2a17c6156d51661236163b5a0b60c9e9b4db7e5`; HEAD источника `86a32ccaf14da3bc7da1ab384efeb8874af6cbe7`. Ограничение: main/историю не менять, push/merge/rebase/force-push не выполнять — план не содержит ни одной из них.

## 2. Полный SHA standalone extraction-коммита
- Репозиторий: `C:\Bases1C\vitauto-standalone` (после переноса из `C:\Bases1C\vitauto1c\vitauto-standalone`; untracked-каталог, перемещается файловой операцией Move-Item, коммита в исходном репо нет).
- HEAD: `65967d0bc09a1c306336b858756d0ebdbb62e0df` — `standalone: initial identical tree of /proto (BAS_SHA e2a17c6...); parity MISSING=0 CONTENT=0 UNEXPECTED=0; provenance: goshva/vitauto1c task/task-10-17, source path /proto; no node_modules/.env/Go/Vite/parent .git`. Branch `main`. Дерево `main` = 760 файлов (759 обязательных из proto + STANDALONE_PROVENANCE.md).

## 3. Способ сохранения старой истории
- История исходника НЕ затрагивается: standalone — отдельный репозиторий (самостоятельный git root, без gitlink, mode 160000 отсутствует). Старый репозиторий vitauto1c остаётся нетронутым (все его ветки/коммиты/origin/* сохраняются как есть). Никаких операций над main источника не выполняется.

## 4. Резервная ветка или тег
- Резерв исходного репо: существующая ветка `backup/master-before-consolidation` + локальный `master` + все origin/* (не удалять, не пушить). Для standalone: тег `standalone/pre-cutover-65967d0` на коммите 65967d0 ДО публикации (чистый указатель, без history rewrite). Создание тега — локальная операция владельца (не push), выполняется финальным шагом после приёмки, не в песочнице.

## 5. Backup
- Файловый бэкап каталога `C:\Bases1C\vitauto1c\vitauto-standalone` (полный, включая `.git`) в архив `C:\Bases1C\backups\standalone-pre-cutover-65967d0.zip` ПЕРЕД Move-Item (на случай отмены). В песочнице не выполняется (запись C:\Bases1C вне workspace → BLOCKED_ENV); у владельца в runner-е предусмотрено копирование до переноса. Руководство: runner фактически не удаляет исходник до подтверждения целевого дерева (Move-Item атомарно переименовывает в пределах одного тома).

## 6. Состав нового корня
- `C:\Bases1C\vitauto-standalone` (после Move-Item): корень standalone-прототипа (package.json, bun.lock, src/, db/, tests/, e2e/, scripts/, spec/canon/, public/, docs/, reports/, openapi.json, manual.md, STANDALONE_PROVENANCE.md, EXCLUSION_MANIFEST.md + собственный `.git`). НЕ входят: node_modules (gitignored runtime), .pgdata (gitignored scratch), logs-10.19-* (логи запуска), .env (секрет, нетрекнутый). Полный состав = git ls-tree main (760) + EXCLUSION_MANIFEST.md категории A-D.

## 7. Rollback
- Шаг переноса (Move-Item) откатывается обратным Move-Item `C:\Bases1C\vitauto-standalone -> C:\Bases1C\vitauto1c\vitauto-standalone` (тот же том, атомарно; история 65967d0 уже в нём; прерывание до шага 5 runner-а ничего не перенесло).
- Публикация main не выполнялась → rollback main не нужен. Если тег создан — удалить локальный тег (git tag -d), в удалённый не пушилось. Scratch-БД `vitauto_proto_round_*` — дропнуть (DROP DATABASE на собственной scratch-БД; НЕ пользовательская).
- Возврат node_modules/.pgdata к исходному состоянию не требуется (нетрекутые, создавались в этом прогоне).

## 8. Проверка после публикации (чек-лист владельца, после приёма)
- git -C C:\Bases1C\vitauto-standalone rev-parse --show-toplevel == каталог; HEAD == 65967d0...e0df; `git ls-tree -r main | wc -l` == 760; обязательные 759 на месте (EXCLUSION_MANIFEST §B: только dist/server.js + .tmp финал-pg.out + manifest-82 вне content-identity, причины задокументированы).
- `git ls-files --stage -- vitauto-standalone` в исходном репо = пусто (нет gitlink); исходный toplevel = C:\Bases1C\vitauto1c; standalone toplevel = C:\Bases1C\vitauto-standalone (соседние независимые каталоги).
- Секреты не перенесены: `vitauto-standalone/.env` отсутствует, `vitauto-standalone/e2e/.auth/admin.json` отсутствует (нетрекнутые, исключены §A); их содержимое никогда не выводилось.
- Миграции: 37/37, журнал совпадает (migrate+verify exit 0 на scratch); канон/ACL/контракты blob-идентичны (parity: CONTENT_MISMATCH_REQUIRED=0).
- Запуск: clean `bun install --frozen-lockfile --no-cache` exit 0 + lockfile неизменен; scratch-ПГ (свой порт, уникальная БД, не пользовательская), migrate/verify/seed exit 0; HTTP жив; полный `bun test tests` pass>0, fail=0, error=0 (exit 0 — НЕ ложный PASS); e2e pass.
- Ничего из ограничений не нарушено: main/история/бизнес-правила/ACL/канон/миграции не менялись; push/merge/rebase/force-push нет; старый проект не удалён.

## Статус
- План зафиксирован. Выполнение переноса main ЗАПРЕЩЕНО до STANDALONE_ACCEPTED и отдельного явного запроса владельца. В песочнице перенос = BLOCKED_ENV (runner готов).