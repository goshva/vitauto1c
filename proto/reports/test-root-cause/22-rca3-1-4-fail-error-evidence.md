# 22 · RCA-3.1.4: доказательства ошибок для 50 FAIL

Источник: `%TEMP%\3\vitauto-test-diagnostics\test-full.log` (UTF-16LE). Идентификация — по отчёту №21 (49 EXACT).
Тесты не запускались, БД не затрагивалась.

## Метод

Для каждой из 50 записей **тела прогона** собран блок строк до следующего маркера `(fail)/(pass)/(skip)` или до конца файла;
из блока извлечены: строка `error:` (тип), строки `Expected:` / `Received:`, строки `at …` (stack), строка код-фрейма с `expect(`.
Общий `error: script "test" exited with code 1` не использовался; сообщения соседних тестов не переносились.

## Статистика

| Показатель | Значение |
|---|---:|
| TOTAL FAIL RECORDS | 50 |
| ASSERTION_CONFIRMED | 22 |
| ERROR_CONFIRMED | 2 |
| STACK_CONFIRMED | 0 |
| PARTIAL_EVIDENCE | 6 |
| NOT_AVAILABLE | 20 |
| AMBIGUOUS | 0 |
| FAIL-049 SOURCE STATUS | `UNIQUE_SOURCE_MATCH_BY_ORDER` — имя в логе обрезано, объявление установлено по позиции между FAIL-048 и FAIL-050 (не EXACT_NAME_MATCH) |

## Распределение по файлам

| Файл | Падений |
|---|---:|
| `business/auto-service.test.ts` | 1 |
| `integration/api-lines.test.ts` | 1 |
| `integration/audit.test.ts` | 1 |
| `integration/doc-authors.test.ts` | 4 |
| `integration/documents-ui.test.ts` | 5 |
| `integration/econ-month.test.ts` | 4 |
| `integration/refusal-order.test.ts` | 1 |
| `integration/returns-find.test.ts` | 4 |
| `integration/returns.test.ts` | 15 |
| `integration/schema-db.test.ts` | 1 |
| `integration/stock-contour.test.ts` | 7 |
| `integration/ui-chain.test.ts` | 1 |
| `integration/ui-lines.test.ts` | 2 |
| `unit/schema.test.ts` | 3 |

## Таблица 50 записей

| FAIL ID | Source file | Test declaration | Error type | Assertion | Expected | Received | Stack | Evidence status |
|---|---|---|---|---|---|---|---|---|
| FAIL-001 | `business/auto-service.test.ts` | B. Запчасти: наличие и закупка > B7 ✅ вернуть ошибочную запчасть поставщику | — | — | — | — | — | NOT_AVAILABLE |
| FAIL-002 | `integration/api-lines.test.ts` | POST /lines/transition > переход reserve из new выполняется: статус меняется, отметка снимается | — | — | — | — | — | NOT_AVAILABLE |
| FAIL-003 | `integration/audit.test.ts` | аудит · что ещё записывается > смена состояния — отдельным видом действия | — | — | — | — | — | NOT_AVAILABLE |
| FAIL-004 | `integration/doc-authors.test.ts` | БТ п. 20 · автор записывается при создании > возврат | — | — | — | — | — | NOT_AVAILABLE |
| FAIL-005 | `integration/doc-authors.test.ts` | БТ п. 20 · автор записывается при создании > заказ-наряд | — | — | — | — | — | NOT_AVAILABLE |
| FAIL-006 | `integration/doc-authors.test.ts` | БТ п. 20 · чужое удалить нельзя > возврат — та же граница | — | — | — | — | — | NOT_AVAILABLE |
| FAIL-007 | `integration/doc-authors.test.ts` | БТ п. 20 · чужое удалить нельзя > наряд — та же граница | — | — | — | — | — | NOT_AVAILABLE |
| FAIL-008 | `integration/documents-ui.test.ts` | документ на экране и его действия > оформленный возврат виден со своим состоянием на языке оператора | error: expect(received).toContain(expected) | 82 /     expect(body).toContain(`data-testid="doc-action-${id}-accepted"`); | to contain: "data-testid=\"doc-action-undefined-accepted\"" | "<!doctype html>\n<html lang=\"ru\">\n<head>\n  <meta charset=\"utf-8\">\n  <meta name=\"viewport\" content=\ | — | ASSERTION_CONFIRMED |
| FAIL-009 | `integration/documents-ui.test.ts` | документ на экране и его действия > на экране только допустимые переходы | error: expect(received).toContain(expected) | 90 /     expect(status).toBe(200); | to contain: "Принят на склад" | "<!doctype html>\n<html lang=\"ru\">\n<head>\n  <meta charset=\"utf-8\">\n  <meta name=\"viewport\" content=\ | — | ASSERTION_CONFIRMED |
| FAIL-010 | `integration/documents-ui.test.ts` | документ на экране и его действия > действие делегирует в API: состояние меняется | error: expect(received).toContain(expected) | 103 /     expect(body).toContain('data-testid="document-error"'); | to contain: "Оформлен" | "<!doctype html>\n<html lang=\"ru\">\n<head>\n  <meta charset=\"utf-8\">\n  <meta name=\"viewport\" content=\ | — | ASSERTION_CONFIRMED |
| FAIL-011 | `integration/documents-ui.test.ts` | документ на экране и его действия > недоступный переход показывает причину, а не глотает её | error: expect(received).toContain(expected) | 114 /     expect(body, 'кнопка пройденного перехода осталась').not.toContain(`data-testid="doc-action-${id}-ac | to contain: "data-testid=\"doc-action-undefined-to_supplier\"" | "<!doctype html>\n<html lang=\"ru\">\n<head>\n  <meta charset=\"utf-8\">\n  <meta name=\"viewport\" content=\ | — | ASSERTION_CONFIRMED |
| FAIL-012 | `integration/documents-ui.test.ts` | документ на экране и его действия > после действия набор кнопок пересчитан | — | — | — | — | — | NOT_AVAILABLE |
| FAIL-013 | `integration/econ-month.test.ts` | месяц действиями сотрудников > все узлы пройдены без отказов | error: expect(received).toBeCloseTo(expected, precision) | 101 /     expect(run.actions.length).toBeGreaterThan(0); | 13683.3 | 4723.8 | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\integration\econ-month.test.ts:106:40) | ASSERTION_CONFIRMED |
| FAIL-014 | `integration/econ-month.test.ts` | месяц действиями сотрудников > факт совпадает с предварительным расчётом до копейки | error: expect(received).toBeGreaterThan(expected) | 115 /     expect(actual.facts.postedReceipts).toBeGreaterThan(0); | > 0 | 0 | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\integration\econ-month.test.ts:117:39) | ASSERTION_CONFIRMED |
| FAIL-015 | `integration/econ-month.test.ts` | месяц действиями сотрудников > документы действительно созданы: приёмки проведены, отгрузки отгружены | — | — | — | — | — | NOT_AVAILABLE |
| FAIL-016 | `integration/econ-month.test.ts` | месяц действиями сотрудников > два отчёта вместе дают выручку месяца: продажи + ремонт | — | — | — | — | — | NOT_AVAILABLE |
| FAIL-017 | `integration/refusal-order.test.ts` | ФТ п. 17 · уведомления АРМ, а не задачи 1С > уведомление создаётся АРМ при смене состояния | — | — | — | — | — | PARTIAL_EVIDENCE |
| FAIL-018 | `integration/returns-find.test.ts` | БТ п. 18 · оформление возврата по найденному > отмеченная деталь создаёт возврат клиента | TypeError: undefined is not an object (evaluating 'r.rows[0].author_id') | 238 /     expect(r.rows[0]!.author_id, 'автор возврата не записан').toBe(store); | — | — | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\integration\returns-find.test.ts:238:19) | ERROR_CONFIRMED |
| FAIL-019 | `integration/returns-find.test.ts` | БТ п. 18 · оформление возврата по найденному > возврат записывает АВТОРА — опознал конкретный кладовщик | error: на каждую деталь создался свой возврат | 264 /     expect(after, 'на каждую деталь создался свой возврат').toBe(before + 1); | 1 | 0 | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\integration\returns-find.test.ts:264:61) | ASSERTION_CONFIRMED |
| FAIL-020 | `integration/returns-find.test.ts` | БТ п. 18 · оформление возврата по найденному > несколько деталей — один возврат | — | — | — | — | — | NOT_AVAILABLE |
| FAIL-021 | `integration/returns-find.test.ts` | БТ п. 18 · право на возврат появилось у API > кладовщик и менеджер возврат оформляют | error: expect(received).toBe(expected) | 52 /     expect(status).toBe(201); | 201 | 409 | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\integration\returns.test.ts:52:20) | ASSERTION_CONFIRMED |
| FAIL-022 | `integration/returns.test.ts` | POST /returns — оформление (N3) > создаёт возврат и переводит строку в «Возврат» | error: {"code":"not_shipped","status":409,"message":"Нельзя оформить возврат по неотгружен | 37 /   expect(status, JSON.stringify(body)).toBe(201); | 201 | 409 | at makeReturn (C:\Bases1C\vitauto1c\proto\tests\integration\returns.test.ts:37:40) / at async <anonymous> (C:\Bases1C\vitauto1c\proto\tests\ | ASSERTION_CONFIRMED |
| FAIL-023 | `integration/returns.test.ts` | POST /returns — оформление (N3) > отметка снимается после оформления | — | — | — | — | — | NOT_AVAILABLE |
| FAIL-024 | `integration/returns.test.ts` | POST /returns — оформление (N3) > строку нельзя вернуть дважды | — | — | — | — | — | NOT_AVAILABLE |
| FAIL-025 | `integration/returns.test.ts` | GET /returns — список и карточка > оформленный возврат виден в списке | error: {"code":"not_shipped","status":409,"message":"Нельзя оформить возврат по неотгружен | 37 /   expect(status, JSON.stringify(body)).toBe(201); | 201 | 409 | at makeReturn (C:\Bases1C\vitauto1c\proto\tests\integration\returns.test.ts:37:40) / at async <anonymous> (C:\Bases1C\vitauto1c\proto\tests\ | ASSERTION_CONFIRMED |
| FAIL-026 | `integration/returns.test.ts` | GET /returns — список и карточка > фильтр по виду различает три процесса возврата | error: {"code":"not_shipped","status":409,"message":"Нельзя оформить возврат по неотгружен | 37 /   expect(status, JSON.stringify(body)).toBe(201); | 201 | 409 | at makeReturn (C:\Bases1C\vitauto1c\proto\tests\integration\returns.test.ts:37:40) / at async <anonymous> (C:\Bases1C\vitauto1c\proto\tests\ | ASSERTION_CONFIRMED |
| FAIL-027 | `integration/returns.test.ts` | GET /returns — список и карточка > карточка отдаёт возврат вместе со строками | — | — | — | — | — | NOT_AVAILABLE |
| FAIL-028 | `integration/returns.test.ts` | движение возврата > приём на склад меняет состояние документа И статус строки | error: {"code":"not_shipped","status":409,"message":"Нельзя оформить возврат по неотгружен | 37 /   expect(status, JSON.stringify(body)).toBe(201); | 201 | 409 | at makeReturn (C:\Bases1C\vitauto1c\proto\tests\integration\returns.test.ts:37:40) / at async <anonymous> (C:\Bases1C\vitauto1c\proto\tests\ | ASSERTION_CONFIRMED |
| FAIL-029 | `integration/returns.test.ts` | движение возврата > передача поставщику доступна только из «принят» | error: {"code":"not_shipped","status":409,"message":"Нельзя оформить возврат по неотгружен | 37 /   expect(status, JSON.stringify(body)).toBe(201); | 201 | 409 | at makeReturn (C:\Bases1C\vitauto1c\proto\tests\integration\returns.test.ts:37:40) / at async <anonymous> (C:\Bases1C\vitauto1c\proto\tests\ | ASSERTION_CONFIRMED |
| FAIL-030 | `integration/returns.test.ts` | движение возврата > принять возврат дважды нельзя — причина конкретна | error: {"code":"not_shipped","status":409,"message":"Нельзя оформить возврат по неотгружен | 37 /   expect(status, JSON.stringify(body)).toBe(201); | 201 | 409 | at makeReturn (C:\Bases1C\vitauto1c\proto\tests\integration\returns.test.ts:37:40) / at async <anonymous> (C:\Bases1C\vitauto1c\proto\tests\ | ASSERTION_CONFIRMED |
| FAIL-031 | `integration/returns.test.ts` | движение возврата > закрытие возможно из «принят» и из «передан поставщику» | error: {"code":"not_shipped","status":409,"message":"Нельзя оформить возврат по неотгружен | 37 /   expect(status, JSON.stringify(body)).toBe(201); | 201 | 409 | at makeReturn (C:\Bases1C\vitauto1c\proto\tests\integration\returns.test.ts:37:40) / at async <anonymous> (C:\Bases1C\vitauto1c\proto\tests\ | ASSERTION_CONFIRMED |
| FAIL-032 | `integration/returns.test.ts` | движение возврата > закрытый возврат дальше не двигается | error: {"code":"not_shipped","status":409,"message":"Нельзя оформить возврат по неотгружен | 37 /   expect(status, JSON.stringify(body)).toBe(201); | 201 | 409 | at makeReturn (C:\Bases1C\vitauto1c\proto\tests\integration\returns.test.ts:37:40) / at async <anonymous> (C:\Bases1C\vitauto1c\proto\tests\ | ASSERTION_CONFIRMED |
| FAIL-033 | `integration/returns.test.ts` | отмена возврата > отмена возвращает строку в «Отгружен» и освобождает её | error: {"code":"not_shipped","status":409,"message":"Нельзя оформить возврат по неотгружен | 37 /   expect(status, JSON.stringify(body)).toBe(201); | 201 | 409 | at makeReturn (C:\Bases1C\vitauto1c\proto\tests\integration\returns.test.ts:37:40) / at async <anonymous> (C:\Bases1C\vitauto1c\proto\tests\ | ASSERTION_CONFIRMED |
| FAIL-034 | `integration/returns.test.ts` | отмена возврата > после отмены строку можно вернуть снова | error: {"code":"not_shipped","status":409,"message":"Нельзя оформить возврат по неотгружен | 37 /   expect(status, JSON.stringify(body)).toBe(201); | 201 | 409 | at makeReturn (C:\Bases1C\vitauto1c\proto\tests\integration\returns.test.ts:37:40) / at async <anonymous> (C:\Bases1C\vitauto1c\proto\tests\ | ASSERTION_CONFIRMED |
| FAIL-035 | `integration/returns.test.ts` | отмена возврата > отменённый возврат исчезает из списка | error: {"code":"not_shipped","status":409,"message":"Нельзя оформить возврат по неотгружен | 37 /   expect(status, JSON.stringify(body)).toBe(201); | 201 | 409 | at makeReturn (C:\Bases1C\vitauto1c\proto\tests\integration\returns.test.ts:37:40) / at async <anonymous> (C:\Bases1C\vitauto1c\proto\tests\ | ASSERTION_CONFIRMED |
| FAIL-036 | `integration/returns.test.ts` | отмена возврата > закрытый возврат отменить нельзя | — | — | — | — | — | PARTIAL_EVIDENCE |
| FAIL-037 | `integration/schema-db.test.ts` | миграция применилась к vitauto_proto > line в БД — 45 столбца: 36 из карты §4.2 + 9 задокументированных | — | — | — | — | — | PARTIAL_EVIDENCE |
| FAIL-038 | `integration/stock-contour.test.ts` | резерв: инварианты > 3. частичный резерв: 3 из 5 в резерв, 2 — строка дозаказа | — | — | — | — | — | NOT_AVAILABLE |
| FAIL-039 | `integration/stock-contour.test.ts` | отгрузка: инварианты > 6. отгрузка использует собственный резерв строки | — | — | — | — | — | NOT_AVAILABLE |
| FAIL-040 | `integration/stock-contour.test.ts` | отгрузка: инварианты > 8. недостаток при отгрузке — движений нет | error: expect(received).toContain(expected) | 173 /     expect([ra.status, rb.status]).toContain(200); | to contain: 200 | [ 400, 400 ] | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\integration\stock-contour.test.ts:173:36) | ASSERTION_CONFIRMED |
| FAIL-041 | `integration/stock-contour.test.ts` | отгрузка: инварианты > 9. конкурентная отгрузка: остаток не отрицательный | — | — | — | — | — | NOT_AVAILABLE |
| FAIL-042 | `integration/stock-contour.test.ts` | возврат: инварианты > 11. возврат после отгрузки: создан и принят, приход создан | — | — | — | — | — | NOT_AVAILABLE |
| FAIL-043 | `integration/stock-contour.test.ts` | возврат: инварианты > 15. конкурентная приёмка одного возврата: одно движение return | error: expect(received).toContain(expected) | 262 /     expect([200, 403, 409]).toContain(mech.status); | to contain: 400 | [ 200, 403, 409 ] | at <anonymous> (C:\Bases1C\vitauto1c\proto\tests\integration\stock-contour.test.ts:262:29) | ASSERTION_CONFIRMED |
| FAIL-044 | `integration/stock-contour.test.ts` | возврат: инварианты > 16. права: механик и заказчик не двигают возврат, менеджер и кладовщик — могут | — | — | — | — | — | PARTIAL_EVIDENCE |
| FAIL-045 | `integration/ui-chain.test.ts` | цепочка happy целиком через экран > на каждом шаге кнопки пересчитаны под текущий статус | — | — | — | — | — | NOT_AVAILABLE |
| FAIL-046 | `integration/ui-lines.test.ts` | переход через HTMX > резерв меняет статус в возвращённой панели | error: expect(received).not.toContain(expected) | 131 /     expect(body).not.toContain('data-testid="action-reserve"'); | to not contain: "data-testid=\"action-reserve\"" | "<div id=\"lines-panel\" data-testid=\"lines-panel\" data-rows=\"2\">\n  <div id=\"actions\"><div id=\"action | — | ASSERTION_CONFIRMED |
| FAIL-047 | `integration/ui-lines.test.ts` | переход через HTMX > после резерва кнопки пересчитаны: комплектация есть, резерва нет | — | — | — | — | — | NOT_AVAILABLE |
| FAIL-048 | `unit/schema.test.ts` | line — столбцы по метке L плюс задокументированные добавления > 36 из карты + 9 добавленных = 45 | error: expect(received).toEqual(expected) | 83 /     expect(names(line).length).toBe(45); | — | — | — | ERROR_CONFIRMED |
| FAIL-049 | `unit/schema.test.ts` | line — столбцы по метке L плюс задокументированные добавления > имена = метка L карты + ровно задокументированны | — | — | — | — | — | PARTIAL_EVIDENCE |
| FAIL-050 | `unit/schema.test.ts` | 82 столбца распределены без потерь > L + F + M = 45 перенесённых, остальные 38 учтены как V/D/R/✗ | — | — | — | — | — | PARTIAL_EVIDENCE |

## Повторяющиеся сообщения

- **11×** `error: {"code":"not_shipped","status":409,"message":"Нельзя `
- **6×** `error: expect(received).toContain(expected)`

Причины не классифицируются и исправления не предлагаются (по заданию этапа).
