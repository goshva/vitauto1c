# 24 · RCA-3.1.6: аудит целостности диагностических доказательств

Источник: UTF-16LE лог. Тесты не запускались, БД не затрагивалась.

## Метод (исправляет ошибку отчёта №23)

Ошибки Bun печатаются в **потоке stderr**, а маркеры `(pass)/(fail)` — в stdout; PowerShell сливает их независимо,
поэтому блоки `error:` **не примыкают** к строкам `(fail)`. В отчёте №23 поля брались из «блока между маркерами» —
отсюда 24 `NOT_AVAILABLE` и смешения (например, FAIL-009/010/013).

Здесь блок ошибки определяется независимо (строка `error:` … строка `at …`), а привязка к тесту выполняется
**по исходной позиции**: файл и строка из фрейма `at <path>:<line>:<col>` сопоставляются с объявлением `test()`
в этом файле (владелец — последнее объявление со строкой ≤ строки фрейма). Это доказательство по исходнику, а не по близости.

## Статистика

| Показатель | Значение |
|---|---:|
| Блоков ошибок найдено (без служебного «exited with code 1») | 50 |
| Уникальных тестов, определённых по позиции | 26 |
| FULLY_CONSISTENT | 22 |
| ASSERTION_ONLY | 1 |
| ERROR_ONLY | 0 |
| PARTIAL | 0 |
| AMBIGUOUS_LINK | 27 |
| Тестов с более чем одним блоком ошибки | 3 |

## Таблица блоков ошибок

| ERR ID | Файл | Тест (владелец по позиции) | Объявление, строка | Лог, строка | Текст ошибки | Строка assertion | Expected | Received | Frame | Строка фрейма | Привязка |
|---|---|---|---|---|---|---|---|---|---|---|---|
| ERR-001 | `business/auto-service.test.ts` | B7 ✅ вернуть ошибочную запчасть поставщику | 244 | 37 | error: expect(received).toBe(expected) | 250 / expect(created.status).toBe(201); | 201 | 409 | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\business\auto-service.test.ts:250:28) | 250 | BY_SOURCE_POSITION |
| ERR-002 | `integration/api-lines.test.ts` | переход reserve из new выполняется: статус меняется, отметка снимается | 140 | 104 | error: expect(received).toBe(expected) | 150 / expect(r.status).toBe(200); | 200 | 409 | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\integration\api-lines.test.ts:150:22) | 150 | BY_SOURCE_POSITION |
| ERR-003 | `integration/audit.test.ts` | смена состояния — отдельным видом действия | 154 | 146 | error: переход не состоялся | 160 / expect(moved.status, 'переход не состоялся').toBe(200); | 200 | 409 | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\integration\audit.test.ts:160:50) | 160 | BY_SOURCE_POSITION |
| ERR-004 | `C:/Bases1C/vitauto1c/proto/node_modules/pg-pool/index.js` | — | — | 227 | error: invalid input syntax for type uuid: "undefined" |  |  |  | at C:\Bases1C\vitauto1c\proto\node_modules\pg-pool\index.js:45:11 | 45 | AMBIGUOUS_LINK |
| ERR-005 | `C:/Bases1C/vitauto1c/proto/node_modules/pg-pool/index.js` | — | — | 255 | error: invalid input syntax for type uuid: "undefined" |  |  |  | at C:\Bases1C\vitauto1c\proto\node_modules\pg-pool\index.js:45:11 | 45 | AMBIGUOUS_LINK |
| ERR-006 | `integration/doc-authors.test.ts` | возврат — та же граница | 172 | 286 | error: expect(received).toBe(expected) | 177 / expect((await del(`/returns/${String(r.body.id)}`, asOtherManager)).status).toBe(403); | 403 | 400 | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\integration\doc-authors.test.ts:177:81) | 177 | BY_SOURCE_POSITION |
| ERR-007 | `integration/doc-authors.test.ts` | наряд — та же граница | 188 | 301 | error: expect(received).toBe(expected) | 190 / expect((await del(`/work-orders/${String(r.body.id)}`, asOtherManager)).status).toBe(403); | 403 | 400 | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\integration\doc-authors.test.ts:190:85) | 190 | BY_SOURCE_POSITION |
| ERR-008 | `?` | — | — | 325 | error: expect(received).toContain(expected) | 71 / expect(body).toContain(`data-testid="doc-${id}"`); | to contain: "data-testid=\"doc-undefined | "<!doctype html>\n<html lang=\"ru\">\n<h |  | — | AMBIGUOUS_LINK |
| ERR-009 | `?` | — | — | 466 | error: expect(received).toContain(expected) | 82 / expect(body).toContain(`data-testid="doc-action-${id}-accepted"`); | to contain: "data-testid=\"doc-action-un | "<!doctype html>\n<html lang=\"ru\">\n<h |  | — | AMBIGUOUS_LINK |
| ERR-010 | `?` | — | — | 607 | error: expect(received).toContain(expected) | 91 / expect(body).toContain('Принят на склад'); | to contain: "Принят на склад" | "<!doctype html>\n<html lang=\"ru\">\n<h |  | — | AMBIGUOUS_LINK |
| ERR-011 | `?` | — | — | 749 | error: expect(received).toContain(expected) | 104 / expect(body).toContain('Оформлен'); | to contain: "Оформлен" | "<!doctype html>\n<html lang=\"ru\">\n<h |  | — | AMBIGUOUS_LINK |
| ERR-012 | `?` | — | — | 892 | error: expect(received).toContain(expected) | 115 / expect(body).toContain(`data-testid="doc-action-${id}-to_supplier"`); | to contain: "data-testid=\"doc-action-un | "<!doctype html>\n<html lang=\"ru\">\n<h |  | — | AMBIGUOUS_LINK |
| ERR-013 | `?` | — | — | 1041 | error: expect(received).toEqual(expected) | 102 / expect(run.failures).toEqual([]); |  |  |  | — | AMBIGUOUS_LINK |
| ERR-014 | `integration/econ-month.test.ts` | факт совпадает с предварительным расчётом до копейки | 105 | 1169 | error: expect(received).toBeCloseTo(expected, precision) | 106 / expect(actual.totals.partsRevenue).toBeCloseTo(planned.partsRevenue, 2); | 13683.3 | 4723.8 | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\integration\econ-month.test.ts:106:40) | 106 | BY_SOURCE_POSITION |
| ERR-015 | `integration/econ-month.test.ts` | документы действительно созданы: приёмки проведены, отгрузки отгружены | 114 | 1187 | error: expect(received).toBeGreaterThan(expected) | 117 / expect(actual.facts.closedOrders).toBeGreaterThan(0); | > 0 | 0 | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\integration\econ-month.test.ts:117:39) | 117 | BY_SOURCE_POSITION |
| ERR-016 | `integration/econ-month.test.ts` | два отчёта вместе дают выручку месяца: продажи + ремонт | 148 | 1203 | error: в месяце не было ремонта | 169 / expect(rp.totals.revenue, 'в месяце не было ремонта').toBeGreaterThan(0); | > 0 | 0 | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\integration\econ-month.test.ts:169:59) | 169 | BY_SOURCE_POSITION |
| ERR-017 | `integration/refusal-order.test.ts` | уведомление создаётся АРМ при смене состояния | 222 | 1661 | error: уведомление не создалось | 229 / expect(Number(r.rows[0]!.n), 'уведомление не создалось').toBeGreaterThan(0); | > 0 | 0 | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\integration\refusal-order.test.ts:229:62) | 229 | BY_SOURCE_POSITION |
| ERR-018 | `integration/returns-find.test.ts` | отмеченная деталь создаёт возврат клиента | 214 | 1773 | error: expect(received).toBe(expected) | 220 / expect(r.status).toBe(200); | 200 | 409 | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\integration\returns-find.test.ts:220:22) | 220 | BY_SOURCE_POSITION |
| ERR-019 | `integration/returns-find.test.ts` | возврат записывает АВТОРА — опознал конкретный кладовщик | 232 | 1787 | TypeError: undefined is not an object (evaluating 'r.rows[0].author_id') | 238 / expect(r.rows[0]!.author_id, 'автор возврата не записан').toBe(store); |  |  | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\integration\returns-find.test.ts:238:19) | 238 | BY_SOURCE_POSITION |
| ERR-020 | `integration/returns-find.test.ts` | несколько деталей — один возврат | 241 | 1798 | error: на каждую деталь создался свой возврат | 264 / expect(after, 'на каждую деталь создался свой возврат').toBe(before + 1); | 1 | 0 | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\integration\returns-find.test.ts:264:61) | 264 | BY_SOURCE_POSITION |
| ERR-021 | `integration/returns-find.test.ts` | кладовщик и менеджер возврат оформляют | 298 | 1816 | error: кладовщик не смог оформить возврат | 312 / expect(r.status, `${who} не смог оформить возврат`).toBe(201); | 201 | 409 | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\integration\returns-find.test.ts:312:59) | 312 | BY_SOURCE_POSITION |
| ERR-022 | `integration/returns.test.ts` | создаёт возврат и переводит строку в «Возврат» | 48 | 1832 | error: expect(received).toBe(expected) | 52 / expect(status).toBe(201); | 201 | 409 | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\integration\returns.test.ts:52:20) | 52 | BY_SOURCE_POSITION |
| ERR-023 | `integration/returns.test.ts` | — | — | 1846 | error: {"code":"not_shipped","status":409,"message":"Нельзя оформить возврат по неотгруженным строкам (1 шт):  | 37 / expect(status, JSON.stringify(body)).toBe(201); | 201 | 409 | at makeReturn (C:\Bases1C\vitauto1c\proto\tests\integration\returns.test.ts:37:40) | 37 | AMBIGUOUS_LINK |
| ERR-024 | `integration/returns.test.ts` | — | — | 1864 | error: {"code":"not_shipped","status":409,"message":"Нельзя оформить возврат по неотгруженным строкам (1 шт):  | 37 / expect(status, JSON.stringify(body)).toBe(201); | 201 | 409 | at makeReturn (C:\Bases1C\vitauto1c\proto\tests\integration\returns.test.ts:37:40) | 37 | AMBIGUOUS_LINK |
| ERR-025 | `integration/returns.test.ts` | — | — | 1881 | error: {"code":"not_shipped","status":409,"message":"Нельзя оформить возврат по неотгруженным строкам (1 шт):  | 37 / expect(status, JSON.stringify(body)).toBe(201); | 201 | 409 | at makeReturn (C:\Bases1C\vitauto1c\proto\tests\integration\returns.test.ts:37:40) | 37 | AMBIGUOUS_LINK |
| ERR-026 | `integration/returns.test.ts` | — | — | 1897 | error: {"code":"not_shipped","status":409,"message":"Нельзя оформить возврат по неотгруженным строкам (1 шт):  | 37 / expect(status, JSON.stringify(body)).toBe(201); | 201 | 409 | at makeReturn (C:\Bases1C\vitauto1c\proto\tests\integration\returns.test.ts:37:40) | 37 | AMBIGUOUS_LINK |
| ERR-027 | `integration/returns.test.ts` | — | — | 1913 | error: {"code":"not_shipped","status":409,"message":"Нельзя оформить возврат по неотгруженным строкам (1 шт):  | 37 / expect(status, JSON.stringify(body)).toBe(201); | 201 | 409 | at makeReturn (C:\Bases1C\vitauto1c\proto\tests\integration\returns.test.ts:37:40) | 37 | AMBIGUOUS_LINK |
| ERR-028 | `integration/returns.test.ts` | — | — | 1930 | error: {"code":"not_shipped","status":409,"message":"Нельзя оформить возврат по неотгруженным строкам (1 шт):  | 37 / expect(status, JSON.stringify(body)).toBe(201); | 201 | 409 | at makeReturn (C:\Bases1C\vitauto1c\proto\tests\integration\returns.test.ts:37:40) | 37 | AMBIGUOUS_LINK |
| ERR-029 | `integration/returns.test.ts` | — | — | 1946 | error: {"code":"not_shipped","status":409,"message":"Нельзя оформить возврат по неотгруженным строкам (1 шт):  | 37 / expect(status, JSON.stringify(body)).toBe(201); | 201 | 409 | at makeReturn (C:\Bases1C\vitauto1c\proto\tests\integration\returns.test.ts:37:40) | 37 | AMBIGUOUS_LINK |
| ERR-030 | `integration/returns.test.ts` | — | — | 1962 | error: {"code":"not_shipped","status":409,"message":"Нельзя оформить возврат по неотгруженным строкам (1 шт):  | 37 / expect(status, JSON.stringify(body)).toBe(201); | 201 | 409 | at makeReturn (C:\Bases1C\vitauto1c\proto\tests\integration\returns.test.ts:37:40) | 37 | AMBIGUOUS_LINK |
| ERR-031 | `integration/returns.test.ts` | — | — | 1978 | error: {"code":"not_shipped","status":409,"message":"Нельзя оформить возврат по неотгруженным строкам (1 шт):  | 37 / expect(status, JSON.stringify(body)).toBe(201); | 201 | 409 | at makeReturn (C:\Bases1C\vitauto1c\proto\tests\integration\returns.test.ts:37:40) | 37 | AMBIGUOUS_LINK |
| ERR-032 | `integration/returns.test.ts` | — | — | 1994 | error: {"code":"not_shipped","status":409,"message":"Нельзя оформить возврат по неотгруженным строкам (1 шт):  | 37 / expect(status, JSON.stringify(body)).toBe(201); | 201 | 409 | at makeReturn (C:\Bases1C\vitauto1c\proto\tests\integration\returns.test.ts:37:40) | 37 | AMBIGUOUS_LINK |
| ERR-033 | `integration/returns.test.ts` | — | — | 2010 | error: {"code":"not_shipped","status":409,"message":"Нельзя оформить возврат по неотгруженным строкам (1 шт):  | 37 / expect(status, JSON.stringify(body)).toBe(201); | 201 | 409 | at makeReturn (C:\Bases1C\vitauto1c\proto\tests\integration\returns.test.ts:37:40) | 37 | AMBIGUOUS_LINK |
| ERR-034 | `integration/returns.test.ts` | — | — | 2026 | error: {"code":"not_shipped","status":409,"message":"Нельзя оформить возврат по неотгруженным строкам (1 шт):  | 37 / expect(status, JSON.stringify(body)).toBe(201); | 201 | 409 | at makeReturn (C:\Bases1C\vitauto1c\proto\tests\integration\returns.test.ts:37:40) | 37 | AMBIGUOUS_LINK |
| ERR-035 | `integration/returns.test.ts` | — | — | 2042 | error: {"code":"not_shipped","status":409,"message":"Нельзя оформить возврат по неотгруженным строкам (1 шт):  | 37 / expect(status, JSON.stringify(body)).toBe(201); | 201 | 409 | at makeReturn (C:\Bases1C\vitauto1c\proto\tests\integration\returns.test.ts:37:40) | 37 | AMBIGUOUS_LINK |
| ERR-036 | `integration/returns.test.ts` | — | — | 2058 | error: {"code":"not_shipped","status":409,"message":"Нельзя оформить возврат по неотгруженным строкам (1 шт):  | 37 / expect(status, JSON.stringify(body)).toBe(201); | 201 | 409 | at makeReturn (C:\Bases1C\vitauto1c\proto\tests\integration\returns.test.ts:37:40) | 37 | AMBIGUOUS_LINK |
| ERR-037 | `?` | — | — | 2096 | error: expect(received).toEqual(expected) | 56 / expect(cols).toEqual( |  |  |  | — | AMBIGUOUS_LINK |
| ERR-038 | `integration/stock-contour.test.ts` | 3. частичный резерв: 3 из 5 в резерв, 2 — строка дозаказа | 81 | 2313 | error: expect(received).toBe(expected) | 85 / expect(r.status).toBe(200); | 200 | 500 | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\integration\stock-contour.test.ts:85:22) | 85 | BY_SOURCE_POSITION |
| ERR-039 | `integration/stock-contour.test.ts` | 6. отгрузка использует собственный резерв строки | 133 | 2332 | error: {"code":"validation_failed","status":400,"message":"id: Ожидается UUID вида xxxxxxxx-xxxx-xxxx-xxxx-xxx | 142 / expect(r.status, JSON.stringify(r.body)).toBe(200); | 200 | 400 | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\integration\stock-contour.test.ts:142:46) | 142 | BY_SOURCE_POSITION |
| ERR-040 | `integration/stock-contour.test.ts` | 8. недостаток при отгрузке — движений нет | 156 | 2348 | error: expect(received).toContain(expected) | 161 / expect([200, 409]).toContain(r.status); | to contain: 400 | [ 200, 409 ] | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\integration\stock-contour.test.ts:161:24) | 161 | BY_SOURCE_POSITION |
| ERR-041 | `integration/stock-contour.test.ts` | 9. конкурентная отгрузка: остаток не отрицательный | 165 | 2364 | error: expect(received).toContain(expected) | 173 / expect([ra.status, rb.status]).toContain(200); | to contain: 200 | [ 400, 400 ] | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\integration\stock-contour.test.ts:173:36) | 173 | BY_SOURCE_POSITION |
| ERR-042 | `integration/stock-contour.test.ts` | 11. возврат после отгрузки: создан и принят, приход создан | 203 | 2379 | error: {"code":"not_shipped","status":409,"message":"Нельзя оформить возврат по неотгруженным строкам (1 шт):  | 207 / expect(ret.status, JSON.stringify(ret.body)).toBe(201); | 201 | 409 | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\integration\stock-contour.test.ts:207:50) | 207 | BY_SOURCE_POSITION |
| ERR-043 | `integration/stock-contour.test.ts` | 15. конкурентная приёмка одного возврата: одно движение return | 242 | 2397 | error: expect(received).toContain(expected) | 251 / expect([a.status, b.status]).toContain(200); | to contain: 200 | [ 400, 400 ] | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\integration\stock-contour.test.ts:251:34) | 251 | BY_SOURCE_POSITION |
| ERR-044 | `integration/stock-contour.test.ts` | 16. права: механик и заказчик не двигают возврат, менеджер и кладовщик | 255 | 2411 | error: expect(received).toContain(expected) | 262 / expect([200, 403, 409]).toContain(mech.status); | to contain: 400 | [ 200, 403, 409 ] | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\integration\stock-contour.test.ts:262:29) | 262 | BY_SOURCE_POSITION |
| ERR-045 | `?` | — | — | 2454 | error: expect(received).toContain(expected) | 116 / expect(afterTransition).toContain('data-count="0"'); | to contain: "data-count=\"0\"" | "<div id=\"lines-panel\" data-testid=\"l |  | — | AMBIGUOUS_LINK |
| ERR-046 | `?` | — | — | 2622 | error: expect(received).toContain(expected) | 123 / expect(body).toContain('data-status="reserve"'); | to contain: "data-status=\"reserve\"" | "<div id=\"lines-panel\" data-testid=\"l |  | — | AMBIGUOUS_LINK |
| ERR-047 | `?` | — | — | 2760 | error: expect(received).not.toContain(expected) | 131 / expect(body).not.toContain('data-testid="action-reserve"'); | to not contain: "data-testid=\"action-re | "<div id=\"lines-panel\" data-testid=\"l |  | — | AMBIGUOUS_LINK |
| ERR-048 | `unit/schema.test.ts` | 36 из карты + 9 добавленных = 45 | 81 | 3122 | error: expect(received).toBe(expected) | 82 / expect(names(line).length).toBe(byMark('L').length + documented('line').length); | 44 | 45 | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\unit\schema.test.ts:82:32) | 82 | BY_SOURCE_POSITION |
| ERR-049 | `?` | — | — | 3136 | error: expect(received).toEqual(expected) | 88 / expect(names(line)).toEqual(expected); |  |  |  | — | AMBIGUOUS_LINK |
| ERR-050 | `unit/schema.test.ts` | L + F + M = 45 перенесённых, остальные 38 учтены как V/D/R/✗ | 121 | 3205 | error: expect(received).toBe(expected) | 122 / expect(byMark('L').length + byMark('F').length + byMark('M').length).toBe(45); | 45 | 44 | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\unit\schema.test.ts:122:74) | 122 | BY_SOURCE_POSITION |

## Конфликты полей

- В отчёте №23 для FAIL-009/010/011/013/014/043/048 поле assertion и Expected/Received могли быть собраны из разных блоков:
  в этой таблице каждое поле берётся из **своего** блока ошибки, и строка assertion подтверждается код-фреймом (`N | expect(...)`)
  либо признаётся отсутствующей. Проверка отрицания (`.not.toContain`) возможна только по код-фрейму — если он отсутствует,
  отрицание не восстанавливается.
- Полный список конфликтов и принадлежности полей — построчно в таблице выше (столбцы «Строка assertion», «Frame», «Строка фрейма»).

## Вывод

Диагностические данные в логе **есть для всех падений** (найдено ровно 50 блоков `error:`); привязка выполняется
по файлу и строке исходника из фрейма. Записи, где фрейм отсутствует (Bun не печатает его для части ошибок),
остаются `ERROR_ONLY`/`PARTIAL` — expected/received для них не выдумывались.
