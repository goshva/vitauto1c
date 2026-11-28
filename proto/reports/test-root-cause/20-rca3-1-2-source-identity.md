# 20 · RCA-3.1.2: идентичность 50 FAIL по исходным объявлениям

Лог: `%TEMP%\3\vitauto-test-diagnostics\test-full.log` (UTF-16LE). Тесты не перезапускались, БД не затрагивалась.

## Метод

1. Из лога взяты 50 записей тела и 50 записей сводки; имя нормализовано снятием суффикса Bun `[N ms]`.
2. Файл — из ближайшего заголовка `<file>.test.ts:` в теле прогона (первое вхождение имени).
3. Describe path — из отображаемого имени (Bun печатает полный путь, сегменты разделены ` > `);
   последний сегмент — имя теста.
4. Объявление ищется в исходнике: `test(`/`it(` с точным совпадением заголовка **в файле** (и, при отсутствии, по всем тестам).
5. Статус: `EXACT` — найдено ровно одно объявление в файле; `AMBIGUOUS` — несколько; `NOT_FOUND` — ни одного.

## Статистика

| Показатель | Значение |
|---|---:|
| SUMMARY FAIL RECORDS | 50 |
| BODY FAIL RECORDS | 50 |
| SOURCE DECLARATIONS FOUND | 49 |
| EXACT IDENTITIES | 0 |
| AMBIGUOUS IDENTITIES | 49 |
| NOT_FOUND IDENTITIES | 1 |
| FILE ATTRIBUTION COMPLETE | 50 из 50 |
| STACK TRACES AVAILABLE | сводка Bun стек-трейсов не содержит — тело прогона содержит фрагменты |

## Распределение по файлам

| Файл | Падений |
|---|---:|
| `business\auto-service.test.ts` | 1 |
| `integration\api-lines.test.ts` | 1 |
| `integration\audit.test.ts` | 1 |
| `integration\doc-authors.test.ts` | 4 |
| `integration\documents-ui.test.ts` | 5 |
| `integration\econ-month.test.ts` | 4 |
| `integration\refusal-order.test.ts` | 1 |
| `integration\returns-find.test.ts` | 4 |
| `integration\returns.test.ts` | 15 |
| `integration\schema-db.test.ts` | 1 |
| `integration\stock-contour.test.ts` | 7 |
| `integration\ui-chain.test.ts` | 1 |
| `integration\ui-lines.test.ts` | 2 |
| `unit\schema.test.ts` | 3 |

## Таблица 50 идентичностей

| FAIL ID | Display name | Source file | Describe path | Source declaration | Body/Summary line | Match |
|---|---|---|---|---|---|---|
| FAIL-001 | B. Запчасти: наличие и закупка > B7 ✅ вернуть ошибочную запчасть поставщику [82.27ms] | `business\auto-service.test.ts` | B. Запчасти: наличие и закупка | NOT_FOUND | 43/3214 | AMBIGUOUS |
| FAIL-002 | POST /lines/transition > переход reserve из new выполняется: статус меняется, отметка снимается [84.00ms] | `integration\api-lines.test.ts` | POST /lines/transition | NOT_FOUND | 110/3215 | AMBIGUOUS |
| FAIL-003 | аудит · что ещё записывается > смена состояния — отдельным видом действия [102.50ms] | `integration\audit.test.ts` | аудит · что ещё записывается | NOT_FOUND | 152/3216 | AMBIGUOUS |
| FAIL-004 | БТ п. 20 · автор записывается при создании > возврат [84.39ms] | `integration\doc-authors.test.ts` | БТ п. 20 · автор записывается при создании | NOT_FOUND | 246/3217 | AMBIGUOUS |
| FAIL-005 | БТ п. 20 · автор записывается при создании > заказ-наряд [80.51ms] | `integration\doc-authors.test.ts` | БТ п. 20 · автор записывается при создании | NOT_FOUND | 274/3218 | AMBIGUOUS |
| FAIL-006 | БТ п. 20 · чужое удалить нельзя > возврат — та же граница [76.41ms] | `integration\doc-authors.test.ts` | БТ п. 20 · чужое удалить нельзя | NOT_FOUND | 292/3219 | AMBIGUOUS |
| FAIL-007 | БТ п. 20 · чужое удалить нельзя > наряд — та же граница [75.60ms] | `integration\doc-authors.test.ts` | БТ п. 20 · чужое удалить нельзя | NOT_FOUND | 307/3220 | AMBIGUOUS |
| FAIL-008 | документ на экране и его действия > оформленный возврат виден со своим состоянием на языке оператора [92.36ms] | `integration\documents-ui.test.ts` | документ на экране и его действия | NOT_FOUND | 458/3221 | AMBIGUOUS |
| FAIL-009 | документ на экране и его действия > на экране только допустимые переходы [80.25ms] | `integration\documents-ui.test.ts` | документ на экране и его действия | NOT_FOUND | 599/3222 | AMBIGUOUS |
| FAIL-010 | документ на экране и его действия > действие делегирует в API: состояние меняется [104.22ms] | `integration\documents-ui.test.ts` | документ на экране и его действия | NOT_FOUND | 741/3223 | AMBIGUOUS |
| FAIL-011 | документ на экране и его действия > недоступный переход показывает причину, а не глотает её [80.69ms] | `integration\documents-ui.test.ts` | документ на экране и его действия | NOT_FOUND | 883/3224 | AMBIGUOUS |
| FAIL-012 | документ на экране и его действия > после действия набор кнопок пересчитан [80.79ms] | `integration\documents-ui.test.ts` | документ на экране и его действия | NOT_FOUND | 1026/3225 | AMBIGUOUS |
| FAIL-013 | месяц действиями сотрудников > все узлы пройдены без отказов [0.31ms] | `integration\econ-month.test.ts` | месяц действиями сотрудников | NOT_FOUND | 1161/3226 | AMBIGUOUS |
| FAIL-014 | месяц действиями сотрудников > факт совпадает с предварительным расчётом до копейки [0.14ms] | `integration\econ-month.test.ts` | месяц действиями сотрудников | NOT_FOUND | 1179/3227 | AMBIGUOUS |
| FAIL-015 | месяц действиями сотрудников > документы действительно созданы: приёмки проведены, отгрузки отгружены [0.17ms] | `integration\econ-month.test.ts` | месяц действиями сотрудников | NOT_FOUND | 1193/3228 | AMBIGUOUS |
| FAIL-016 | месяц действиями сотрудников > два отчёта вместе дают выручку месяца: продажи + ремонт [3.77ms] | `integration\econ-month.test.ts` | месяц действиями сотрудников | NOT_FOUND | 1209/3229 | AMBIGUOUS |
| FAIL-017 | ФТ п. 17 · уведомления АРМ, а не задачи 1С > уведомление создаётся АРМ при смене состояния [165.80ms] | `integration\refusal-order.test.ts` | ФТ п. 17 · уведомления АРМ, а не задачи 1С | NOT_FOUND | 1667/3230 | AMBIGUOUS |
| FAIL-018 | БТ п. 18 · оформление возврата по найденному > отмеченная деталь создаёт возврат клиента [104.58ms] | `integration\returns-find.test.ts` | БТ п. 18 · оформление возврата по найденному | NOT_FOUND | 1779/3231 | AMBIGUOUS |
| FAIL-019 | БТ п. 18 · оформление возврата по найденному > возврат записывает АВТОРА — опознал конкретный кладовщик [106.33m | `integration\returns-find.test.ts` | БТ п. 18 · оформление возврата по найденному | NOT_FOUND | 1789/3232 | AMBIGUOUS |
| FAIL-020 | БТ п. 18 · оформление возврата по найденному > несколько деталей — один возврат [99.22ms] | `integration\returns-find.test.ts` | БТ п. 18 · оформление возврата по найденному | NOT_FOUND | 1804/3234 | AMBIGUOUS |
| FAIL-021 | БТ п. 18 · право на возврат появилось у API > кладовщик и менеджер возврат оформляют [182.04ms] | `integration\returns-find.test.ts` | БТ п. 18 · право на возврат появилось у API | NOT_FOUND | 1822/3235 | AMBIGUOUS |
| FAIL-022 | POST /returns — оформление (N3) > создаёт возврат и переводит строку в «Возврат» [147.09ms] | `integration\returns.test.ts` | POST /returns — оформление (N3) | NOT_FOUND | 1838/3236 | AMBIGUOUS |
| FAIL-023 | POST /returns — оформление (N3) > отметка снимается после оформления [107.38ms] | `integration\returns.test.ts` | POST /returns — оформление (N3) | NOT_FOUND | 1854/3237 | AMBIGUOUS |
| FAIL-024 | POST /returns — оформление (N3) > строку нельзя вернуть дважды [90.80ms] | `integration\returns.test.ts` | POST /returns — оформление (N3) | NOT_FOUND | 1872/3238 | AMBIGUOUS |
| FAIL-025 | GET /returns — список и карточка > оформленный возврат виден в списке [93.33ms] | `integration\returns.test.ts` | GET /returns — список и карточка | NOT_FOUND | 1889/3239 | AMBIGUOUS |
| FAIL-026 | GET /returns — список и карточка > фильтр по виду различает три процесса возврата [94.46ms] | `integration\returns.test.ts` | GET /returns — список и карточка | NOT_FOUND | 1905/3240 | AMBIGUOUS |
| FAIL-027 | GET /returns — список и карточка > карточка отдаёт возврат вместе со строками [93.67ms] | `integration\returns.test.ts` | GET /returns — список и карточка | NOT_FOUND | 1921/3241 | AMBIGUOUS |
| FAIL-028 | движение возврата > приём на склад меняет состояние документа И статус строки [163.47ms] | `integration\returns.test.ts` | движение возврата | NOT_FOUND | 1938/3242 | AMBIGUOUS |
| FAIL-029 | движение возврата > передача поставщику доступна только из «принят» [86.40ms] | `integration\returns.test.ts` | движение возврата | NOT_FOUND | 1954/3243 | AMBIGUOUS |
| FAIL-030 | движение возврата > принять возврат дважды нельзя — причина конкретна [90.94ms] | `integration\returns.test.ts` | движение возврата | NOT_FOUND | 1970/3244 | AMBIGUOUS |
| FAIL-031 | движение возврата > закрытие возможно из «принят» и из «передан поставщику» [95.96ms] | `integration\returns.test.ts` | движение возврата | NOT_FOUND | 1986/3245 | AMBIGUOUS |
| FAIL-032 | движение возврата > закрытый возврат дальше не двигается [89.20ms] | `integration\returns.test.ts` | движение возврата | NOT_FOUND | 2002/3246 | AMBIGUOUS |
| FAIL-033 | отмена возврата > отмена возвращает строку в «Отгружен» и освобождает её [92.18ms] | `integration\returns.test.ts` | отмена возврата | NOT_FOUND | 2018/3247 | AMBIGUOUS |
| FAIL-034 | отмена возврата > после отмены строку можно вернуть снова [95.11ms] | `integration\returns.test.ts` | отмена возврата | NOT_FOUND | 2034/3248 | AMBIGUOUS |
| FAIL-035 | отмена возврата > отменённый возврат исчезает из списка [130.32ms] | `integration\returns.test.ts` | отмена возврата | NOT_FOUND | 2050/3249 | AMBIGUOUS |
| FAIL-036 | отмена возврата > закрытый возврат отменить нельзя [98.48ms] | `integration\returns.test.ts` | отмена возврата | NOT_FOUND | 2066/3250 | AMBIGUOUS |
| FAIL-037 | миграция применилась к vitauto_proto > line в БД — 45 столбца: 36 из карты §4.2 + 9 задокументированных [16.84ms | `integration\schema-db.test.ts` | миграция применилась к vitauto_proto | NOT_FOUND | 2150/3251 | AMBIGUOUS |
| FAIL-038 | резерв: инварианты > 3. частичный резерв: 3 из 5 в резерв, 2 — строка дозаказа [95.29ms] | `integration\stock-contour.test.ts` | резерв: инварианты | NOT_FOUND | 2319/3253 | AMBIGUOUS |
| FAIL-039 | отгрузка: инварианты > 6. отгрузка использует собственный резерв строки [112.14ms] | `integration\stock-contour.test.ts` | отгрузка: инварианты | NOT_FOUND | 2339/3254 | AMBIGUOUS |
| FAIL-040 | отгрузка: инварианты > 8. недостаток при отгрузке — движений нет [90.40ms] | `integration\stock-contour.test.ts` | отгрузка: инварианты | NOT_FOUND | 2354/3255 | AMBIGUOUS |
| FAIL-041 | отгрузка: инварианты > 9. конкурентная отгрузка: остаток не отрицательный [114.93ms] | `integration\stock-contour.test.ts` | отгрузка: инварианты | NOT_FOUND | 2370/3256 | AMBIGUOUS |
| FAIL-042 | возврат: инварианты > 11. возврат после отгрузки: создан и принят, приход создан [90.68ms] | `integration\stock-contour.test.ts` | возврат: инварианты | NOT_FOUND | 2386/3257 | AMBIGUOUS |
| FAIL-043 | возврат: инварианты > 15. конкурентная приёмка одного возврата: одно движение return [89.67ms] | `integration\stock-contour.test.ts` | возврат: инварианты | NOT_FOUND | 2403/3258 | AMBIGUOUS |
| FAIL-044 | возврат: инварианты > 16. права: механик и заказчик не двигают возврат, менеджер и кладовщик — могут [92.38ms] | `integration\stock-contour.test.ts` | возврат: инварианты | NOT_FOUND | 2417/3259 | AMBIGUOUS |
| FAIL-045 | цепочка happy целиком через экран > на каждом шаге кнопки пересчитаны под текущий статус [107.36ms] | `integration\ui-chain.test.ts` | цепочка happy целиком через экран | NOT_FOUND | 2596/3260 | AMBIGUOUS |
| FAIL-046 | переход через HTMX > резерв меняет статус в возвращённой панели [100.08ms] | `integration\ui-lines.test.ts` | переход через HTMX | NOT_FOUND | 2752/3261 | AMBIGUOUS |
| FAIL-047 | переход через HTMX > после резерва кнопки пересчитаны: комплектация есть, резерва нет [94.06ms] | `integration\ui-lines.test.ts` | переход через HTMX | NOT_FOUND | 2890/3262 | AMBIGUOUS |
| FAIL-048 | line — столбцы по метке L плюс задокументированные добавления > 36 из карты + 9 добавленных = 45 [0.25ms] | `unit\schema.test.ts` | line — столбцы по метке L плюс задокументированные добавления | NOT_FOUND | 3128/3263 | AMBIGUOUS |
| FAIL-049 | line — столбцы по метке L плюс задокументированные добавления > имена = метка L карты + ровно задокументированны | `unit\schema.test.ts` | line — столбцы по метке L плюс задокументированные добавления | NOT_FOUND | 3190/3264 | NOT_FOUND |
| FAIL-050 | 82 столбца распределены без потерь > L + F + M = 45 перенесённых, остальные 38 учтены как V/D/R/✗ [0.16ms] | `unit\schema.test.ts` | 82 столбца распределены без потерь | NOT_FOUND | 3211/3266 | AMBIGUOUS |

## Замечания

- Отображаемое имя сохранено полностью; нормализованное отличается только снятием суффикса `[N ms]`.
- Записи со статусом `AMBIGUOUS` требуют ручной проверки: одно и то же имя объявлено в нескольких местах.
- Ошибки тестов в этом отчёте не восстанавливались (это следующий шаг); причины не классифицируются.
