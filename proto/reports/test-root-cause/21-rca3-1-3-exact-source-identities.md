# 21 · RCA-3.1.3: точная идентификация 50 тестов по исходным объявлениям

Исправлена ошибка отчёта №20: пути из лога (`integration\x.test.ts`) и индекса (`tests/integration/x.test.ts`)
приведены к одному виду (`\` → `/`, снят префикс `tests/`, нормализованы повторные `/`).
Иерархия `describe` восстановлена **из исходников** лексическим проходом с учётом строк и комментариев, а не из отображаемого имени.

## Статистика

| Показатель | Значение |
|---|---:|
| TOTAL FAIL RECORDS | 50 |
| SOURCE DECLARATIONS FOUND | 49 |
| EXACT IDENTITIES | 49 |
| AMBIGUOUS IDENTITIES | 0 |
| NOT_FOUND IDENTITIES | 1 |
| CROSS-FILE CANDIDATES | 0 |
| FILE ATTRIBUTION COMPLETE | 50 из 50 |
| EXACT + AMBIGUOUS + NOT_FOUND + CROSS_FILE | 50 |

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

## Таблица 50 идентичностей

| FAIL ID | Display name | Source file | Describe path > test | Объявление | Match |
|---|---|---|---|---|---|
| FAIL-001 | B. Запчасти: наличие и закупка > B7 ✅ вернуть ошибочную запчасть поставщику [82.27ms] | `business/auto-service.test.ts` | B. Запчасти: наличие и закупка > B7 ✅ вернуть ошибочную запчасть поставщику | business/auto-service.test.ts:244 | EXACT |
| FAIL-002 | POST /lines/transition > переход reserve из new выполняется: статус меняется, отметка снимается [84.00ms] | `integration/api-lines.test.ts` | POST /lines/transition > переход reserve из new выполняется: статус меняется, отметка сним | integration/api-lines.test.ts:140 | EXACT |
| FAIL-003 | аудит · что ещё записывается > смена состояния — отдельным видом действия [102.50ms] | `integration/audit.test.ts` | аудит · что ещё записывается > смена состояния — отдельным видом действия | integration/audit.test.ts:154 | EXACT |
| FAIL-004 | БТ п. 20 · автор записывается при создании > возврат [84.39ms] | `integration/doc-authors.test.ts` | БТ п. 20 · автор записывается при создании > возврат | integration/doc-authors.test.ts:96 | EXACT |
| FAIL-005 | БТ п. 20 · автор записывается при создании > заказ-наряд [80.51ms] | `integration/doc-authors.test.ts` | БТ п. 20 · автор записывается при создании > заказ-наряд | integration/doc-authors.test.ts:110 | EXACT |
| FAIL-006 | БТ п. 20 · чужое удалить нельзя > возврат — та же граница [76.41ms] | `integration/doc-authors.test.ts` | БТ п. 20 · чужое удалить нельзя > возврат — та же граница | integration/doc-authors.test.ts:172 | EXACT |
| FAIL-007 | БТ п. 20 · чужое удалить нельзя > наряд — та же граница [75.60ms] | `integration/doc-authors.test.ts` | БТ п. 20 · чужое удалить нельзя > наряд — та же граница | integration/doc-authors.test.ts:188 | EXACT |
| FAIL-008 | документ на экране и его действия > оформленный возврат виден со своим состоянием на языке оператора [92.36ms] | `integration/documents-ui.test.ts` | документ на экране и его действия > оформленный возврат виден со своим состоянием на языке | integration/documents-ui.test.ts:67 | EXACT |
| FAIL-009 | документ на экране и его действия > на экране только допустимые переходы [80.25ms] | `integration/documents-ui.test.ts` | документ на экране и его действия > на экране только допустимые переходы | integration/documents-ui.test.ts:77 | EXACT |
| FAIL-010 | документ на экране и его действия > действие делегирует в API: состояние меняется [104.22ms] | `integration/documents-ui.test.ts` | документ на экране и его действия > действие делегирует в API: состояние меняется | integration/documents-ui.test.ts:86 | EXACT |
| FAIL-011 | документ на экране и его действия > недоступный переход показывает причину, а не глотает её [80.69ms] | `integration/documents-ui.test.ts` | документ на экране и его действия > недоступный переход показывает причину, а не глотает е | integration/documents-ui.test.ts:98 | EXACT |
| FAIL-012 | документ на экране и его действия > после действия набор кнопок пересчитан [80.79ms] | `integration/documents-ui.test.ts` | документ на экране и его действия > после действия набор кнопок пересчитан | integration/documents-ui.test.ts:110 | EXACT |
| FAIL-013 | месяц действиями сотрудников > все узлы пройдены без отказов [0.31ms] | `integration/econ-month.test.ts` | месяц действиями сотрудников > все узлы пройдены без отказов | integration/econ-month.test.ts:100 | EXACT |
| FAIL-014 | месяц действиями сотрудников > факт совпадает с предварительным расчётом до копейки [0.14ms] | `integration/econ-month.test.ts` | месяц действиями сотрудников > факт совпадает с предварительным расчётом до копейки | integration/econ-month.test.ts:105 | EXACT |
| FAIL-015 | месяц действиями сотрудников > документы действительно созданы: приёмки проведены, отгрузки отгружены [0.17ms] | `integration/econ-month.test.ts` | месяц действиями сотрудников > документы действительно созданы: приёмки проведены, отгрузк | integration/econ-month.test.ts:114 | EXACT |
| FAIL-016 | месяц действиями сотрудников > два отчёта вместе дают выручку месяца: продажи + ремонт [3.77ms] | `integration/econ-month.test.ts` | месяц действиями сотрудников > два отчёта вместе дают выручку месяца: продажи + ремонт | integration/econ-month.test.ts:148 | EXACT |
| FAIL-017 | ФТ п. 17 · уведомления АРМ, а не задачи 1С > уведомление создаётся АРМ при смене состояния [165.80ms] | `integration/refusal-order.test.ts` | ФТ п. 17 · уведомления АРМ, а не задачи 1С > уведомление создаётся АРМ при смене состояния | integration/refusal-order.test.ts:222 | EXACT |
| FAIL-018 | БТ п. 18 · оформление возврата по найденному > отмеченная деталь создаёт возврат клиента [104.58ms] | `integration/returns-find.test.ts` | БТ п. 18 · оформление возврата по найденному > отмеченная деталь создаёт возврат клиента | integration/returns-find.test.ts:214 | EXACT |
| FAIL-019 | БТ п. 18 · оформление возврата по найденному > возврат записывает АВТОРА — опознал конкретный кладовщик [106.33m | `integration/returns-find.test.ts` | БТ п. 18 · оформление возврата по найденному > возврат записывает АВТОРА — опознал конкрет | integration/returns-find.test.ts:232 | EXACT |
| FAIL-020 | БТ п. 18 · оформление возврата по найденному > несколько деталей — один возврат [99.22ms] | `integration/returns-find.test.ts` | БТ п. 18 · оформление возврата по найденному > несколько деталей — один возврат | integration/returns-find.test.ts:241 | EXACT |
| FAIL-021 | БТ п. 18 · право на возврат появилось у API > кладовщик и менеджер возврат оформляют [182.04ms] | `integration/returns-find.test.ts` | БТ п. 18 · право на возврат появилось у API > кладовщик и менеджер возврат оформляют | integration/returns-find.test.ts:298 | EXACT |
| FAIL-022 | POST /returns — оформление (N3) > создаёт возврат и переводит строку в «Возврат» [147.09ms] | `integration/returns.test.ts` | POST /returns — оформление (N3) > создаёт возврат и переводит строку в «Возврат» | integration/returns.test.ts:48 | EXACT |
| FAIL-023 | POST /returns — оформление (N3) > отметка снимается после оформления [107.38ms] | `integration/returns.test.ts` | POST /returns — оформление (N3) > отметка снимается после оформления | integration/returns.test.ts:58 | EXACT |
| FAIL-024 | POST /returns — оформление (N3) > строку нельзя вернуть дважды [90.80ms] | `integration/returns.test.ts` | POST /returns — оформление (N3) > строку нельзя вернуть дважды | integration/returns.test.ts:78 | EXACT |
| FAIL-025 | GET /returns — список и карточка > оформленный возврат виден в списке [93.33ms] | `integration/returns.test.ts` | GET /returns — список и карточка > оформленный возврат виден в списке | integration/returns.test.ts:93 | EXACT |
| FAIL-026 | GET /returns — список и карточка > фильтр по виду различает три процесса возврата [94.46ms] | `integration/returns.test.ts` | GET /returns — список и карточка > фильтр по виду различает три процесса возврата | integration/returns.test.ts:103 | EXACT |
| FAIL-027 | GET /returns — список и карточка > карточка отдаёт возврат вместе со строками [93.67ms] | `integration/returns.test.ts` | GET /returns — список и карточка > карточка отдаёт возврат вместе со строками | integration/returns.test.ts:110 | EXACT |
| FAIL-028 | движение возврата > приём на склад меняет состояние документа И статус строки [163.47ms] | `integration/returns.test.ts` | движение возврата > приём на склад меняет состояние документа И статус строки | integration/returns.test.ts:130 | EXACT |
| FAIL-029 | движение возврата > передача поставщику доступна только из «принят» [86.40ms] | `integration/returns.test.ts` | движение возврата > передача поставщику доступна только из «принят» | integration/returns.test.ts:140 | EXACT |
| FAIL-030 | движение возврата > принять возврат дважды нельзя — причина конкретна [90.94ms] | `integration/returns.test.ts` | движение возврата > принять возврат дважды нельзя — причина конкретна | integration/returns.test.ts:153 | EXACT |
| FAIL-031 | движение возврата > закрытие возможно из «принят» и из «передан поставщику» [95.96ms] | `integration/returns.test.ts` | движение возврата > закрытие возможно из «принят» и из «передан поставщику» | integration/returns.test.ts:166 | EXACT |
| FAIL-032 | движение возврата > закрытый возврат дальше не двигается [89.20ms] | `integration/returns.test.ts` | движение возврата > закрытый возврат дальше не двигается | integration/returns.test.ts:173 | EXACT |
| FAIL-033 | отмена возврата > отмена возвращает строку в «Отгружен» и освобождает её [92.18ms] | `integration/returns.test.ts` | отмена возврата > отмена возвращает строку в «Отгружен» и освобождает её | integration/returns.test.ts:185 | EXACT |
| FAIL-034 | отмена возврата > после отмены строку можно вернуть снова [95.11ms] | `integration/returns.test.ts` | отмена возврата > после отмены строку можно вернуть снова | integration/returns.test.ts:197 | EXACT |
| FAIL-035 | отмена возврата > отменённый возврат исчезает из списка [130.32ms] | `integration/returns.test.ts` | отмена возврата > отменённый возврат исчезает из списка | integration/returns.test.ts:205 | EXACT |
| FAIL-036 | отмена возврата > закрытый возврат отменить нельзя [98.48ms] | `integration/returns.test.ts` | отмена возврата > закрытый возврат отменить нельзя | integration/returns.test.ts:211 | EXACT |
| FAIL-037 | миграция применилась к vitauto_proto > line в БД — 45 столбца: 36 из карты §4.2 + 9 задокументированных [16.84ms | `integration/schema-db.test.ts` | миграция применилась к vitauto_proto > line в БД — 45 столбца: 36 из карты §4.2 + 9 задоку | integration/schema-db.test.ts:37 | EXACT |
| FAIL-038 | резерв: инварианты > 3. частичный резерв: 3 из 5 в резерв, 2 — строка дозаказа [95.29ms] | `integration/stock-contour.test.ts` | резерв: инварианты > 3. частичный резерв: 3 из 5 в резерв, 2 — строка дозаказа | integration/stock-contour.test.ts:81 | EXACT |
| FAIL-039 | отгрузка: инварианты > 6. отгрузка использует собственный резерв строки [112.14ms] | `integration/stock-contour.test.ts` | отгрузка: инварианты > 6. отгрузка использует собственный резерв строки | integration/stock-contour.test.ts:133 | EXACT |
| FAIL-040 | отгрузка: инварианты > 8. недостаток при отгрузке — движений нет [90.40ms] | `integration/stock-contour.test.ts` | отгрузка: инварианты > 8. недостаток при отгрузке — движений нет | integration/stock-contour.test.ts:156 | EXACT |
| FAIL-041 | отгрузка: инварианты > 9. конкурентная отгрузка: остаток не отрицательный [114.93ms] | `integration/stock-contour.test.ts` | отгрузка: инварианты > 9. конкурентная отгрузка: остаток не отрицательный | integration/stock-contour.test.ts:165 | EXACT |
| FAIL-042 | возврат: инварианты > 11. возврат после отгрузки: создан и принят, приход создан [90.68ms] | `integration/stock-contour.test.ts` | возврат: инварианты > 11. возврат после отгрузки: создан и принят, приход создан | integration/stock-contour.test.ts:203 | EXACT |
| FAIL-043 | возврат: инварианты > 15. конкурентная приёмка одного возврата: одно движение return [89.67ms] | `integration/stock-contour.test.ts` | возврат: инварианты > 15. конкурентная приёмка одного возврата: одно движение return | integration/stock-contour.test.ts:242 | EXACT |
| FAIL-044 | возврат: инварианты > 16. права: механик и заказчик не двигают возврат, менеджер и кладовщик — могут [92.38ms] | `integration/stock-contour.test.ts` | возврат: инварианты > 16. права: механик и заказчик не двигают возврат, менеджер и кладовщ | integration/stock-contour.test.ts:255 | EXACT |
| FAIL-045 | цепочка happy целиком через экран > на каждом шаге кнопки пересчитаны под текущий статус [107.36ms] | `integration/ui-chain.test.ts` | цепочка happy целиком через экран > на каждом шаге кнопки пересчитаны под текущий статус | integration/ui-chain.test.ts:104 | EXACT |
| FAIL-046 | переход через HTMX > резерв меняет статус в возвращённой панели [100.08ms] | `integration/ui-lines.test.ts` | переход через HTMX > резерв меняет статус в возвращённой панели | integration/ui-lines.test.ts:119 | EXACT |
| FAIL-047 | переход через HTMX > после резерва кнопки пересчитаны: комплектация есть, резерва нет [94.06ms] | `integration/ui-lines.test.ts` | переход через HTMX > после резерва кнопки пересчитаны: комплектация есть, резерва нет | integration/ui-lines.test.ts:128 | EXACT |
| FAIL-048 | line — столбцы по метке L плюс задокументированные добавления > 36 из карты + 9 добавленных = 45 [0.25ms] | `unit/schema.test.ts` | line — столбцы по метке L плюс задокументированные добавления > 36 из карты + 9 добавленны | unit/schema.test.ts:81 | EXACT |
| FAIL-049 | line — столбцы по метке L плюс задокументированные добавления > имена = метка L карты + ровно задокументированны | `unit/schema.test.ts` | — | — | NOT_FOUND |
| FAIL-050 | 82 столбца распределены без потерь > L + F + M = 45 перенесённых, остальные 38 учтены как V/D/R/✗ [0.16ms] | `unit/schema.test.ts` | 82 столбца распределены без потерь > L + F + M = 45 перенесённых, остальные 38 учтены как  | unit/schema.test.ts:121 | EXACT |

## Проверка особых записей

- **FAIL-019**: raw = "БТ п. 18 · оформление возврата по найденному > возврат записывает АВТОРА — опознал конкретный кладовщик [106.33m" → файл `integration/returns-find.test.ts`, match = EXACT
- **FAIL-037**: raw = "миграция применилась к vitauto_proto > line в БД — 45 столбца: 36 из карты §4.2 + 9 задокументированных [16.84ms" → файл `integration/schema-db.test.ts`, match = EXACT
- **FAIL-049**: raw = "line — столбцы по метке L плюс задокументированные добавления > имена = метка L карты + ровно задокументированны" → файл `unit/schema.test.ts`, match = NOT_FOUND

## Неоднозначности

- FAIL-049 — `line — столбцы по метке L плюс задокументированные добавления > имена = метка L карты + ровно задокументированны` (NOT_FOUND)
