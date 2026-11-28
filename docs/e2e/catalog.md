# Каталог e2e — покрытие по модели

> Сгенерировано `node pwa/scripts/e2e-catalog.mjs`. Не править руками:
> источник — `docs/migration/ddd/{domain-model,node-map}.json`.

## Сводка

| Что | Число | Источник |
|---|---|---|
| Узлов в модели | 45 | domain-model.json `nodes` |
| Узлов с метаданными | 45 | node-map.json `nodes` |
| Узлов внутри процессов | 36 | domain-model.json `scenarios` |
| Узлов вне процессов | 9 | производное |
| Процессов (сценариев) | 11 | domain-model.json `scenarios` |
| Шагов во всех процессах | 121 | производное |
| UI-переходов (кнопок) | 7 | domain-model.json `uiTransitions` |
| Серверных переходов FSM | 10 | domain-model.json `transitions` |
| Ролей процесса | 6 | domain-model.json `roles` |

## Узлы по дорожкам ролей

| Роль | Узлов | Узлы |
|---|---|---|
| `manager` (Менеджер) | 17 | M1, M2, M2a, M3, M4, M7, M8, M9, M10, M11, M12, M13, M15, M16, M17, M18, M19 |
| `storekeeper` (Кладовщик / Сборщик) | 8 | K1, K2, K3, K5, K6, K7, K8, K9 |
| `chief_mechanic` (Главный механик) | 8 | G1, G2, G3, G4, G5, G7, G8, G9 |
| `admin` (Администратор) | 5 | A1, A2, A3, A5, A0 |
| `supplier` (Поставщик) | 3 | P1, P2, P3 |
| `client` (Клиент) | 4 | N1, N2a, N3, N4 |

Узлы вне процессов (покрываются поузловым спеком, сквозным прогоном — принципиально нет):

`M2a`, `M18`, `A1`, `A2`, `A5`, `A0`, `G2`, `G7`, `G8`

## Процессы (сценарии)

| Процесс | Группа | Шагов | Первый узел | Последний узел |
|---|---|---|---|---|
| `happy` Основной: закупка → отгрузка | main | 17 | N1 | M15 K7 |
| `stock` Со склада (резерв) | main | 11 | N1 | M15 K7 |
| `mixed_order` Смешанный заказ (склад + закупка) | main | 18 | N1 | M15 K7 |
| `delivery_split` Самовывоз у внешнего поставщика клиентом | main | 16 | N1 | M15 K7 |
| `virtual_buy` Виртуальный закуп (менеджер → админ) | purchase | 5 | N1 | A3 |
| `defect` Контроль комплектации → снова задание (продолжение A) | purchase | 9 | K3 | M15 K7 |
| `cancel_supplier` Отмена заказа у поставщика | purchase | 9 | N1 | P3 |
| `return` Возврат от клиента | returns | 6 | N3 | P3 |
| `return_mgr` Возврат поставщику (от менеджера) | returns | 4 | M16 | M15 K7 |
| `return_internal` Отказ клиента при получении товара | returns | 9 | N2a | M15 K7 |
| `car_repair_in` Поступление машины в ремонт | mechanic | 17 | N1 | G9 |

## UI-переходы (кнопки интерфейса)

| Код | Название | Узел | Роли | Виды | Статусы-источники |
|---|---|---|---|---|---|
| `reserve` | Зарезервировать | M3 | manager, admin | sales | new, in_work, partially_ordered |
| `assembly` | На комплектацию | M9 · G3 | manager, admin, chief_mechanic | sales | reserve, to_stock, acceptance, ready_to_ship, return |
| `ready_to_ship` | Собрано | K3 | storekeeper, manager, admin | sales | assembly |
| `shipped` | Самовывоз | N4 | manager, admin | sales, purchases | paid, in_transit |
| `acceptance` | Принять по УПД | K1 | storekeeper, admin | sales, purchases | shipped |
| `return` | Возврат | N3 · M16 · K6 | manager, storekeeper, admin | sales, purchases | shipped, ordered, paid, in_transit, to_stock, closed |
| `closed` | Закрыть | M15 · K7 · G9 | manager, storekeeper, admin, chief_mechanic | sales, purchases | shipped, ready_to_ship, return, assembly |

## Серверная таблица FSM

| Код | Статус 1С | Из статусов | Роли |
|---|---|---|---|
| `reserve` | Резервирование | new, in_work, partially_ordered | manager, admin |
| `assembly` | Комплектуется | reserve, to_stock, acceptance | manager, admin |
| `assembly` | Комплектуется | ready_to_ship | manager, admin, chief_mechanic |
| `assembly` | Комплектуется | return | manager, admin |
| `ready_to_ship` | Собран | assembly | storekeeper, manager, admin |
| `shipped` | Отгружено | paid, in_transit | manager, admin |
| `acceptance` | Приходуется | shipped | storekeeper, admin |
| `return` | Возврат | shipped, ordered, paid, in_transit, to_stock, closed | manager, storekeeper, admin |
| `closed` | Выполнено | shipped, ready_to_ship, return | manager, storekeeper, admin |
| `closed` | Выполнено | assembly | chief_mechanic, admin |

## Спеки

Список берётся из каталога `pwa/e2e`, а не задан руками: новый спек попадает в каталог
сам. Описание — первая строка комментария в начале файла.

| Спек | Назначение |
|---|---|
| `e2e/config.spec.ts` | Проверка самой обвязки (Step 0.2): конфиг запускается, браузер стартует, |
| `e2e/health.spec.ts` | Проверка фикстуры доступности (Step 4). Все тесты под общим сторожем: |
| `e2e/manual-app.spec.ts` | Соответствие manual.md работающему приложению (нужен стенд). |
| `e2e/manual-parity.spec.ts` | Соответствие manual.md ↔ код ↔ модель (без стенда). |
| `e2e/nodes-model.spec.ts` | Проверки самой модели узлов (Step 5). Стенд не нужен — это чтение JSON. |
| `e2e/parity.spec.ts` | Шаг 8: сторож модели — главный артефакт (метрика успеха задания §11). |
| `e2e/process-actions.spec.ts` | Действия процесса, ВЫПОЛНЯЕМЫЕ В ПРИЛОЖЕНИИ (не на странице схемы process.html). |
| `e2e/process-edit.spec.ts` | Шаг 10 (аудит 10.1): вкладка «Редактирование процесса» в process.html |
| `e2e/process-nodes.spec.ts` | Шаг 7: один тест на узел модели — 45 тестов + 1 на дорожки (гейт G2: ≥45). |
| `e2e/process-scenarios.spec.ts` | Шаг 12a: ВСЕ 11 процессов от первого узла до последнего (D10, 121 шаг). |
| `e2e/process-transitions.spec.ts` | Шаг 11: переходы процесса в UI — по одному тесту на каждый из 7 uiTransitions. |
| `e2e/process-view.spec.ts` | Шаг 9: раздел «Управление процессами» — то, что изучалось в начале работы |
| `e2e/scripts.spec.ts` | Проверка самих скриптов управления e2e (шаг 13a, решение D11). |
| `e2e/smoke.spec.ts` | Минимальная проверка обвязки входа (Step 1). Не проверяет модель — |
| `e2e/stand-offline.spec.ts` | Доказательство гейта G5: при недоступном стенде фикстура возвращает |
| `e2e/target.spec.ts` | Диагностика цели: что именно отвечает по PWA_URL. |
| `e2e/transitions-model.spec.ts` | Проверки модели переходов и процессов (Step 6). Стенд не нужен. |

Всего спеков: 17. Модельные (`nodes-model`, `transitions-model`)
стенда не требуют — они читают JSON-модель.

