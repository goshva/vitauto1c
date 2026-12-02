# 65 — Отчёт TASK 10.7.1: синхронизация lockfile `/proto` (восстановление CI)

**Проект:** Vitauto · **Контур:** `proto/` · **Тип:** техническое исправление, ограниченное lockfile.
**Базовый HEAD:** `a1fd5f9c5f5113fd9fecf5f22d3dd678ea6e62c2` (ветка `master`).
**Дата:** 2026-12-02. **Коммиты и push:** не выполнялись.

---

## 1. Подтверждённая причина (до исправления)

```
$ cd proto && bun install --frozen-lockfile
Resolving dependencies
Resolved, downloaded and extracted [12]
error: lockfile had changes, but lockfile is frozen
note: dependencies in package.json changed since bun.lock was saved: @types/bun was added
note: try re-running without --frozen-lockfile and commit the updated lockfile
EXIT=1
```

`proto/package.json` содержит `@types/bun: ^1.4.4` в `devDependencies`, а `proto/bun.lock` его не
содержал (0 вхождений `@types/bun` в файле). Поэтому шаг установки зависимостей в CI не мог пройти,
и все последующие проверки не выполнялись.

---

## 2. Изменение

Использован штатный механизм Bun: `bun install` (без `--frozen-lockfile`), затем проверка
`--frozen-lockfile`.

**Изменён только `proto/bun.lock`** — 5 добавленных строк, ни одна существующая строка не изменена:

| Что добавлено | Значение |
|---|---|
| `workspaces[""].devDependencies["@types/bun"]` | `^1.4.4` |
| `@types/bun` (пакет) | `1.4.5` (удовлетворяет `^1.4.4`), зависимость `bun-types@1.4.5` |
| `bun-types` (пакет) | `1.4.5` |

`proto/package.json` **не изменялся**; версии остальных зависимостей **не менялись**; обновление
всего набора пакетов не выполнялось (вывод установки: `2 packages installed`).

---

## 3. Проверки (фактические результаты)

| Шаг | Команда | Результат |
|---|---|---|
| 1 | `bun install --frozen-lockfile` | **PASS**, exit 0 |
| 2 | `bun run typecheck` (`tsc --noEmit`) | **PASS**, exit 0 |
| 3 | `bun run arch` (`scripts/arch.ts`) | **PASS**, exit 0 |
| 4 | `bun test tests --parallel=1` | **выполнены** (не пропущены): **974 pass / 57 fail**, 1031 тест, 68 файлов, 127.4 с, exit 1 |

Лог шагов: `proto/.tmp/stage1071-checks.log` (каталог `.tmp/` исключён из git).

### 3.1. Про падения тестов

**Исправление lockfile не считается доказательством исправности всего CI** (прямое предупреждение
задания). Фактический прогон показал 57 падений; они **не связаны** с изменением lockfile:

- `bun.lock` читается только командой `bun install`; прогон тестов использует `node_modules`;
- установка добавила только `@types/bun` и `bun-types` — пакеты типов, на исполнение не влияют;
- дифф lockfile — 5 добавленных строк, ни одна версия существующих пакетов не изменена.

**Пример подтверждённой причины падений (предсуществующая, вне TASK 10.7.1):** `tests/unit/schema.test.ts`
ожидает карту 82 столбцов без `line.parent_line_id`, тогда как миграция
`db/migrations/0035_stock_links.sql:13` и `db/schema/line.ts:51` этот столбец добавляют. Отсюда
`Expected: 44 / Received: 45` и каскад проверок «82 столбца распределены без потерь».

Остальные падения — интеграционные сценарии (`returns`, `stock-contour`, `backup`, `documents-ui`,
`doc-authors`, `econ-month`, `ui-lines`, `ui-chain`, `audit`, `auto-service`) и требуют отдельного
разбора. Полная атрибуция и baseline — предмет TASK 10.12; в объём TASK 10.7.1 не входят.

**Важно:** приведённые 57 падений зафиксированы как есть; они не «заменены» результатами предыдущих
ревизий и не замалчиваются.

---

## 4. Что не делалось

- Версии остальных зависимостей не менялись; полное обновление пакетов не выполнялось.
- Код, БД, миграции и тесты не изменялись (кроме `proto/bun.lock`).
- Коммиты и push не выполнялись.
- Падения тестов не «исправлялись» правкой тестов: это отдельная задача.

---

## 5. Критерии приёмки

| Критерий | Результат |
|---|---|
| `bun install --frozen-lockfile` проходит | **PASS** |
| Lockfile соответствует `package.json` | **PASS** (проверено той же командой) |
| Typecheck проходит | **PASS** (exit 0) |
| Архитектурные проверки запускаются | **PASS** (exit 0) |
| Тесты действительно выполняются, а не пропускаются | **PASS** (1031 тест выполнен, 974 pass / 57 fail) |
| В отчёте указаны результаты каждого шага | **PASS** (§3) |
