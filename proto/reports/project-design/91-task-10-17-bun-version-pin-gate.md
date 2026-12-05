# 91 — TASK 10.17 §12.1: точная версия Bun закреплена (не `latest`), исполняемый гейт контура и CI

**Режим:** §12.1 «Закрепить Bun в точной версии. Не использовать `latest` для критических генераторов. Зафиксировать зависимости через `bun.lock`. Повторная установка воспроизводима». Не деструктивно; добавляет исполняемый статический гейт `tests/architecture/bun-version-pin.test.ts` + пин-файлы.
**База/ветка/ата:** `4199c65c…`/`task/task-10-17`/2026-12-05.

## A. Что исполнено (реальные файлы + гейт, exit 0)
- Создан **`.bun-version` на репозитории (`C:\Bases1C\vitauto1c\.bun-version`)** и **`proto/.bun-version`** — содержимое `1.4.4` (точная semver). CI `oven-sh/setup-bun@v2` уже пин `bun-version: '1.4.4'` (A3 §3, ci.yml:88). Теперь локальный контур и CI несут **один и тот же точный пин** (воспроизводимость §12.1 «повторная установка воспроизводима» — пин единый; `bun.lock` слой source-of-truth с round-2 package-lock дубль удалён).
- Новый гейт `tests/architecture/bun-version-pin.test.ts` (bun, static read, без БД, 3 теста, exit 0):
  1. оба `.bun-version` (root + proto) существуют, непусты, точная semver `^\d+\.\d+\.\d+`, **не** `latest`/не пуст;
  2. пин из файла === `bun-version` в `.github/workflows/ci.yml` (регэксп по `bun-version: '1.4.4'`) — CI и локаль один точный пин (воспроизводимость CI);
  3. `proto/package.json` скрипты не содержат плавающего `latest` (единственный bun-контур §11.3/§17).
- `bun.lock` остаётся единственным lockfile proto (package-lock дубль удалён раунд-2, §5); `bun install --frozen-lockfile` exit 0 (раунд 2). Слой воспроизводимости §12.1 закрыт: точная версия (пин) + frozen install (exit 0) + единый bun-only контур (lint 0 latest-ref 0).

## B. Счёт (после добавления гейта)
`tests/architecture` **16/16 0** (было 13; +bun-version 3) · `tests/canon` 16/16 0 (policy 4/4 + 6090 12/12) · `tests/unit` 98/98 · `tests/concurrency` 4/4 · `tsc --noEmit` **0** (строгое; новый файл компилируется) · `lint` 0 · `verify:contract`/`verify:generated`/`verify:architecture` 0 (221 файл) · `db:verify` 0 · `bun build --target node` 0 · scratch dbs LEFT=NONE · pwa/backend не удалены (delete-lock §1).

## C. Границы (честно)
- §12.1 «закрепить Bun точной версией» теперь machine-enforced для /proto контура и CI (`.bun-version`+проверка равенства). `bun.lock` слой уже единственный (раунд 2). Остальные части CI (job `contracts` node --test, job `backend` go, job `pwa` npm/vite, job `e2e` go+vite) — удаление только после переноса контуров §16-17 (массовые удаления запрещены §1; не тронуты, честно не «CI Bun-only»).
- Гейт пинует версию и отсутствие `latest` в *скриптах proto*; он не управляет версиями node в других job'ах (они legacy/удаляемые после переноса, зафиксированы 80 C.4/5).

**Вердикт:** `BUN_VERSION_PIN_EXACT(1.4.4 root+proto == ci.yml oven-sh bun-version; semver not latest; package.json no latest refs; 3/3 gate 0)` · `LOCAL_PIN_EQUALS_CI(воспроизводимость §12.1)` · `FROZEN_LOCKFILE_ONLY(bun.lock единственный, frozen install exit 0 раунд-2)` · `ARCH_SET 16/16` · `CANON/POLICY/UNIT/CONC 0` · `TSC/LINT/BUILD/CONTRACT/GEN/ARCH/DBV 0` · `NOTHING_DELETED`.