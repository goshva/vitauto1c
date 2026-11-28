# 28 · RCA-3.1.10: финальный реестр и разбор группы not_shipped

Только чтение. Отчёты №17–27 не изменялись.

## 1. Проверка 15 блоков not_shipped по кадрам

| Log line | Файл:строка кадра | Функция | Владелец (объявление) | Expected / Received | Статус |
|---|---|---|---|---|---|
| 1846 | integration/returns.test.ts:37 | `makeReturn` | — | Expected: 201 / Received: 409 | AMBIGUOUS_LINK |
| 1864 | integration/returns.test.ts:37 | `makeReturn` | — | Expected: 201 / Received: 409 | AMBIGUOUS_LINK |
| 1881 | integration/returns.test.ts:37 | `makeReturn` | — | Expected: 201 / Received: 409 | AMBIGUOUS_LINK |
| 1897 | integration/returns.test.ts:37 | `makeReturn` | — | Expected: 201 / Received: 409 | AMBIGUOUS_LINK |
| 1913 | integration/returns.test.ts:37 | `makeReturn` | — | Expected: 201 / Received: 409 | AMBIGUOUS_LINK |
| 1930 | integration/returns.test.ts:37 | `makeReturn` | — | Expected: 201 / Received: 409 | AMBIGUOUS_LINK |
| 1946 | integration/returns.test.ts:37 | `makeReturn` | — | Expected: 201 / Received: 409 | AMBIGUOUS_LINK |
| 1962 | integration/returns.test.ts:37 | `makeReturn` | — | Expected: 201 / Received: 409 | AMBIGUOUS_LINK |
| 1978 | integration/returns.test.ts:37 | `makeReturn` | — | Expected: 201 / Received: 409 | AMBIGUOUS_LINK |
| 1994 | integration/returns.test.ts:37 | `makeReturn` | — | Expected: 201 / Received: 409 | AMBIGUOUS_LINK |
| 2010 | integration/returns.test.ts:37 | `makeReturn` | — | Expected: 201 / Received: 409 | AMBIGUOUS_LINK |
| 2026 | integration/returns.test.ts:37 | `makeReturn` | — | Expected: 201 / Received: 409 | AMBIGUOUS_LINK |
| 2042 | integration/returns.test.ts:37 | `makeReturn` | — | Expected: 201 / Received: 409 | AMBIGUOUS_LINK |
| 2058 | integration/returns.test.ts:37 | `makeReturn` | — | Expected: 201 / Received: 409 | AMBIGUOUS_LINK |
| 2379 | integration/stock-contour.test.ts:207 | `(anon)` | `integration/stock-contour.test.ts:203` 11. возврат после отгрузки: создан и принят, приход создан | Expected: 201 / Received: 409 | BY_STACK_FRAME |

Группа A (returns.test.ts): 14 блоков, кадр внутри helper makeReturn.
Группа B: 1 блок — `integration/stock-contour.test.ts:207`.

## 2. Исправление ошибки отчёта №27

В №27 все блоки с текстом not_shipped были объединены в одну группу helper. Это неверно: в группу попал блок из другого файла,
чей кадр указывает на собственный тест. Следствие: утверждение «15 блоков = 15 вызовов helper» опровергнуто — совпадение чисел случайно;
к helper относятся 14 блоков, а вызовов helper 15. Нумерация ERR ID сохранена (ERR-023…036 — группа A, ERR-037 — toEqual, ERR-042 — not_shipped в stock-contour).

## 3. Ответы

1. Было ли 15 блоков в группе makeReturn? — Нет: 14. Пятнадцатый принадлежит другому файлу.
2. Блок на строке 2379 — тест `11. возврат после отгрузки: создан и принят, приход создан` (объявление `integration/stock-contour.test.ts:203`), assertion на строке 207, владелец определён по кадру.
3. Блоков not_shipped без владельца: 14 (группа A).
4. Подтверждённые привязки: 23 по кадру + 3 по уникальному assertion = 26.
5. Реестр 50 ошибок ещё не пригоден для RCA-3.2: у 24 блоков владелец не доказан.

## 4. Статистика (взаимоисключающие категории)

| Показатель | Значение |
|---|---:|
| Диагностических блоков | 50 |
| Падений по сводке Bun | 50 |
| Блоков not_shipped всего | 15 |
| — в returns.test.ts (группа A) | 14 |
| — в других файлах | 1 |
| BY_STACK_FRAME | 23 |
| BY_ASSERTION_SOURCE | 3 |
| BY_HELPER_CALLSITE | 0 |
| AMBIGUOUS_LINK | 14 (группа A) |
| UNRESOLVED | 10 |

Сумма: 23 + 3 + 14 + 10 = 50.

Первопричины не классифицируются, исправления не предлагаются.

SOURCE CHANGED: NO / TESTS RERUN: NO / DB ACCESS: NO / SQL EXECUTED: NO / COMMIT/PUSH/MERGE: NO
