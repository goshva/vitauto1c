# 10 — Target test matrix (Этап 10)

**Проект:** Vitauto · **Контур:** `proto/` · **Основание:** `88cdba3cf90fef90634d8268707b3724daa5cad7`.
**Тип документа:** проектная матрица тестов TO-BE. **Тесты не создавались, не запускались; SQL не
выполнялся; соединение с БД не открывалось.**
**Основание решений:** `[БТ §X]` · `[АРХ]` · `[ОГР]` · `[ПРЕДЛ]`.
**Источники:** `01-target-domain-model.md`, `02-target-database.md`, `03-state-machines.md`,
`04-business-invariants.md`, `05-target-permissions.md`, `06-document-locking.md`,
`02-migration-impact.md`, `../technical-discovery/test-coverage-report.md`.

**Правило состава:** матрица содержит **только** проверки правил, сформулированных в перечисленных
документах. Правила вне них не изобретаются; места, где формулировка является предложением или
открытым вопросом, помечены `[ПРЕДЛ]` / номером Q.

**Формат строки теста:** ID · правило · предусловия и исходные данные · действие · ожидаемый
результат · события · изменения БД · инварианты. Действия даны в терминах домена
(«создать событие `confirm`», «провести `receipt`») и в терминах HTTP только там, где правило
проверяется маршрутом.

---

## 1. Сводная таблица: группа → число тестов → что покрывает

| Группа | Тестов | Что покрывает |
|---|---:|---|
| **MOD** | 50 | Чистые функции: формулы §2 `04`, валидации V-1…V-11, функция `state` §1.2 `03`, идемпотентность G-08, CHECK-и БД (DDL-тексты), представления `supplier_order_line_view` / `supplier_order_view` |
| **INT** | 28 | Сквозной сценарий §3 `04` (INT-01…08), продолжение §3 INT-09…10, оба примера §4.1/§4.3, все 22 граничных случая §5 G-01…G-22 |
| **API** | 18 | Маршруты и коды ответов: O-01…O-10, R-01…R-06, X-01…X-08, A-02/A-03 — включая переходные сценарии автоматов через HTTP |
| **E2E** | 8 | Браузерные цепочки: вход, полный цикл излишка, обычная приёмка до автозакрытия, скрытие документа, ошибка сеанса, навигация |
| **PERM** | 20 | A-01…A-20 (матрица «действие × роль»), критерии §9 `05`, авторство, видимость отклонённых, закрытость `audit_log`, `/ui/*` без стража |
| **TX** | 8 | Границы транзакций §6 `03`: откат не оставляет событий, движений склада, частичных проекций; автозакрытие и `audit_log` в той же транзакции |
| **CONC** | 9 | Гонки §7 `04` и §4.2 `03`: два администратора, два документа, одновременное согласование/проведение, конкурентная регистрация поставки, двойной release, гонка событий V-2…V-4 |
| **LOCK** | 14 | L-01…L-09, C-1…C-8 `06`, acquire/release идемпотентны, takeover, `UNLOGGED`, очистка на старте |
| **MIG** | 12 | Шаги 1–9 `02-migration-impact.md`, P1…P5 §5, INV-02 после backfill, идемпотентность шагов, триггеры после backfill |
| **REG** | 20 | Сохранность складского контура (16 инвариантов), `line_view`, `audit_log`, идемпотентность, права 5 ролей, отчёты, витрина, гейты `arch`/`migrate`, отсутствие `onec`/`odata` |
| **ИТОГО** | **187** | |

**Приоритеты (проектно):** P0 — INT, API, TX, PERM, LOCK, MIG, REG (блокируют приёмку этапа);
P1 — CONC, E2E; P2 — MOD (быстрые, носят характер регрессионного щита формул).

---

## 2. MOD — модульные тесты

| ID | Правило | Предусловия · данные | Действие | Ожидаемый результат | События | Изменения БД | Инварианты |
|---|---|---|---|---|---|---|---|
| MOD-01 | §2.1 `04` | `ordered=100`, события `confirm 100`, `refuse 30`, `reconfirm 20` | вычислить `confirmed` | 90 | — | нет | INV-02 |
| MOD-02 | §2.1 `04` | `confirm 100`, `refuse 30`, `reconfirm 20`, `delivery 50` | вычислить `outstanding` | 40 | — | нет | INV-06 |
| MOD-03 | §2.3 `04` | `delivered=90`, `confirmed=90`, `refused=40`, `ordered=100` | вычислить `line_closed` | `true` | — | нет | INV-07 |
| MOD-04 | §2.3 `04` | `delivered=50`, `confirmed=90` | вычислить `line_closed` | `false` (шаг 6 §3 `04`) | — | нет | INV-07 |
| MOD-05 | §2.2 `04` | `closed_at=NULL`, `due=сегодня−1`, `outstanding=40` | вычислить `overdue` | `true` | — | нет | — |
| MOD-06 | §2.2 `04` | `closed_at≠NULL`, `due=сегодня−1`, `outstanding>0` | вычислить `overdue` | `false` | — | нет | — |
| MOD-07 | §2.2 `04` | `due=сегодня−1`, `outstanding=0` | вычислить `overdue` | `false` | — | нет | INV-06 |
| MOD-08 | §2.5 `04` | `outstanding>0` после `delivery`, `due` не передан | выполнить операцию `delivery` | 400 `due_date_required` | нет | нет | INV-11 |
| MOD-09 | §2.5 `04` | `outstanding=0` после `delivery`, `due` не передан | выполнить операцию `delivery` | успех, `due` остаётся `NULL` | `delivery` | `delivered_qty += q`, `state` | INV-11 |
| MOD-10 | §2.5 `04` | `due=01.12`, `outstanding>0`, новая дата не передана | повторное проведение | `due` сохраняется (`01.12`) | нет | нет | INV-11 |
| MOD-11 | V-1 | `q = 0` | валидация | 400 `qty_must_be_positive` | нет | нет | — |
| MOD-12 | V-1 | `q = −5` | валидация | 400 `qty_must_be_positive` | нет | нет | — |
| MOD-13 | V-2 | `confirmed=100`, `ordered=100`, `reconfirm 1` | валидация | 409 `confirmation_exceeds_ordered` | нет | нет | INV-04 |
| MOD-14 | V-3 | `confirmed=90`, `delivered=50`, `refuse 50` | валидация | 409 `refusal_exceeds_obligation` | нет | нет | INV-04, INV-05 |
| MOD-15 | V-3 | `confirmed=90`, `delivered=50`, `refuse 40` | валидация | допускается (`q = outstanding`) | `refuse` | `confirmed −=40`, `refused +=40` | INV-04 |
| MOD-16 | V-4 | `confirmed=90`, `delivered=50`, `delivery 41` | валидация | 409 `receipt_exceeds_outstanding` | нет | нет | INV-13 |
| MOD-17 | V-5 | `due_new = сегодня−1` | валидация `due_date_change` | 400 `due_date_invalid` | нет | нет | — |
| MOD-18 | V-5 | `due_old ≠ NULL`, `reason` пустой | валидация `due_date_change` | 400 `reason_required` | нет | нет | — |
| MOD-19 | V-5, §6.2 | `due_old = NULL`, `reason` не передан | валидация `due_date_change` | допускается; `reason` = системный текст | `due_date_change` | `due_date = new` | — |
| MOD-20 | V-6 | корзина строки уже скорректирована | повторная `correction` той же корзины | 409 `already_corrected` | нет | нет | INV-10 |
| MOD-21 | V-6, решение №134 | попытка адресовать корректировку | `POST …/corrections` с полем `correctsEventId` | 400 `bad_request` — поле не принимается | нет | нет | INV-10 |
| MOD-22 | V-6 | `reason` пустой у `correction` | `correction` | 400 `reason_required` | нет | нет | — |
| MOD-23 | §6.1 `04` | `confirm 100`, `correction −40` | применить коррекцию | `confirmed = 60`; событие `confirm 100` остаётся в ленте | `correction` | `confirmed_qty=60` | INV-02, INV-08 |
| MOD-24 | V-6, INV-10 | строка уже имеет коррекцию по корзине `confirmed` | `correction` по корзине **`due_date`** | разрешено: корзины разные | `correction` | `due` пересчитан | INV-10 |
| MOD-25 | V-6, INV-10 | строка уже имеет коррекцию по корзине `due_date` | повторная `correction` по **`due_date`** | 409 `already_corrected` | нет | нет | INV-10 |
| MOD-26 | §6.1, ADR-03 | корректируемое событие — `delivery` | `correction` | 409 `delivery_not_correctable` | нет | нет | INV-03 |
| MOD-27 | §1.2 `03` | `confirmed=100`, `delivered=0`, `ordered=100` | вычислить `state` | `confirmed` | — | нет | INV-07 |
| MOD-28 | §1.2 `03` | `confirmed=40`, `ordered=100` | вычислить `state` | `partially_confirmed` | — | нет | INV-07 |
| MOD-29 | §1.2 `03` | `confirmed=90`, `delivered=50` | вычислить `state` | `partially_delivered` | — | нет | INV-07 |
| MOD-30 | §1.2 `03` | `confirmed=0`, `refused=0` | вычислить `state` | `awaiting_confirmation` | — | нет | — |
| MOD-31 | §1.2 `03` | `delivered = confirmed = 90`, `refused=0`, `ordered=100` | вычислить `state` | `delivered` (не завершена) | — | нет | INV-07 |
| MOD-32 | §1.2 `03` | `delivered=90`, `confirmed=90`, `refused=40` | вычислить `state` | `closed` | — | нет | INV-07, INV-12 |
| MOD-33 | §2.4 `04` | 3 строки заказа, 2 завершены | вычислить `order_closed` | `false` | — | нет | INV-12 |
| MOD-34 | §2.4 `04` | 3 строки заказа, все завершены | вычислить `order_closed` | `true` → `supplier_order.closed_at` | нет | `closed_at` | INV-12 |
| MOD-35 | §7.2 `02` | заказ: `sent_at≠NULL`, все строки `confirmed=0/refused=0` | вычислить `supplier_order_view.state` | `sent` | — | нет | — |
| MOD-36 | §7.2 `02` | заказ: `sent_at≠NULL`, `closed_at≠NULL` | вычислить `state` view | `closed` (приоритет выше строк) | — | нет | — |
| MOD-37 | §7.2 `02` | заказ: `status='cancelled'`, есть события строк | вычислить `state` view | `cancelled` | — | нет | — |
| MOD-38 | G-08 `[АРХ]` | ключ `Idempotency-Key: K`, тело 1 | повтор запроса с `K` | прежний ответ; второго события нет | одно событие | одна запись события | INV-08 |
| MOD-39 | V-7 | `line.closed_at ≠ NULL` | создать любое событие | 409 `line_closed` | нет | нет | INV-12 |
| MOD-40 | V-7 | `supplier_order.status='cancelled'`, строка открыта | создать событие | 409 `order_cancelled` | нет | нет | — |
| MOD-41 | V-10 | `sent_at IS NULL` | `confirm` | 409 `order_not_sent` | нет | нет | — |
| MOD-42 | V-8 | попытка создать `delivery` вне проведения `receipt` | вызвать обработчик события напрямую | внутренняя ошибка/недостижимо | нет | нет | INV-03 |
| MOD-43 | INV-08 | событие создано | `UPDATE supplier_order_event SET qty=…` | исключение триггера (DDL §3.3 `02`) | нет | нет | INV-08 |
| MOD-44 | INV-08 | событие создано | `DELETE FROM supplier_order_event WHERE id=…` | исключение триггера | нет | нет | INV-08 |
| MOD-45 | INV-08 | события есть | `TRUNCATE supplier_order_event` | исключение (обход только `app.event_maintenance='on'`) | нет | нет | INV-08 |
| MOD-46 | INV-09 | `receipt.approval_status='approved'` | `UPDATE receipt …` / `DELETE` | исключение триггера `receipt_approved_no_change` | нет | нет | INV-09 |
| MOD-47 | INV-15 | `approval_status='approved'`, `posted=false` | `INSERT/UPDATE` набора полей | нарушение CHECK `receipt_approved_is_posted_chk` | — | нет | INV-15 |
| MOD-48 | INV-15 | `approval_status='rejected'`, `posted=true` | то же | нарушение CHECK `receipt_rejected_not_posted_chk` | — | нет | INV-15 |
| MOD-49 | INV-04 | `confirmed_qty > ordered_qty` | `UPDATE` в обход обработчика | нарушение CHECK `supplier_order_line_confirmed_le_ordered` | — | нет | INV-04 |
| MOD-50 | INV-05 | `delivered_qty > confirmed_qty` | `UPDATE` в обход обработчика | нарушение CHECK `supplier_order_line_delivered_le_confirm` | — | нет | INV-05 |
| MOD-51 | INV-17 | попытка записать `cancel` со строкой | `INSERT` с `supplier_order_line_id NOT NULL`, `kind='cancel'` | нарушение CHECK `supplier_order_event_scope_chk` | нет | нет | INV-17 |

**[ОГР]** MOD-43…MOD-50 проверяют DDL-тексты `02-target-database.md` §2–§4; они выполняются только
после реализации миграции и на изолированной БД.

---

## 3. INT — интеграционные тесты и сквозной сценарий

Проверка значений на каждом шаге — обязательная часть сценария `04-business-invariants.md` §3.

| ID | Правило | Предусловия · данные | Действие | Ожидаемый результат | События | Изменения БД | Инварианты |
|---|---|---|---|---|---|---|---|
| INT-01 | §3 шаг 0 | `ordered=100`, заказ отправлен | прочитать строку | `confirmed=0`, `refused=0`, `delivered=0`, `outstanding=0`, `due=NULL`, `state=awaiting_confirmation` | нет | `sent_at=now()` | INV-02, INV-03 |
| INT-02 | §3 шаг 1, T-01 | после INT-01 | `confirm 100` | `confirmed=100`, `refused=0`, `delivered=0`, `outstanding=100`, `due=NULL`, `state=confirmed` | `confirm(100)` | `confirmed_qty=100`, `state='confirmed'` | INV-02, INV-04 |
| INT-03 | §3 шаг 2, T-03 | после INT-02 | `refuse 30` | `confirmed=70`, `refused=30`, `delivered=0`, `outstanding=70`, `state=partially_confirmed` | `refuse(30)` | проекции | INV-02 |
| INT-04 | §3 шаг 3, T-02 | после INT-03 | `reconfirm 20` | `confirmed=90`, `refused=30`, `outstanding=90`; сумма подтверждений 120, чистое обязательство 90 | `reconfirm(20)` | `confirmed_qty=90` | INV-02, INV-04 |
| INT-05 | §3 шаг 4, T-04 | после INT-04 | создать `receipt` (обычный) со строкой `qty=50` и `dueDate=+7 дней`, провести | `delivered=50`, `outstanding=40`, `due=+7д`, `state=partially_delivered`; `delivery` ссылается на `receipt_line` | `delivery(50)`, `stock_move(kind='receipt')` | `delivered_qty=50`, `due_date`, `receipt.posted=true`, `stock_move` | INV-03, INV-13 |
| INT-06 | §3 шаг 5, T-06 | после INT-05 | `due_date_change` на `+14 дней` с причиной | `due=+14д`, `due_date_old=+7д`, проекции не изменились | `due_date_change` | `due_date`, событие с `due_date_old` | INV-11 |
| INT-07 | §3 шаг 6 | после INT-06 | `refuse 10` (неподтверждённый остаток заказа) | `refused=40`, `confirmed=90`, `delivered=50`, `state=partially_delivered` | `refuse(10)` | проекции | INV-04 |
| INT-08 | §3 шаг 7, T-09 | после INT-07 | второе `receipt` `qty=40`, провести | `delivered=90`, `outstanding=0`, `state=closed`, `closed_at=now()` | `delivery(40)`, `stock_move` | `delivered_qty=90`, `closed_at` | INV-07, INV-12 |
| INT-09 | §3 шаг 8, O-06 | после INT-08 | прочитать заказ | все строки завершены → `supplier_order.closed_at≠NULL`; ручного закрытия нет | нет | `supplier_order.closed_at` | INV-12 |
| INT-10 | §3, примечание Q-31 | после INT-04 | `reconfirm 11` | 409 `confirmation_exceeds_ordered` (101 > 100) | нет | нет | INV-04 |
| INT-11 | §4.1 | `confirm 60` | `refuse 60` | `confirmed=0`, `refused=60`, `delivered=0`, `state=closed`; поставка не требуется | `confirm`, `refuse` | `closed_at` | INV-07 |
| INT-12 | §4.3 | `ordered=100`, `confirmed=100` | поставка 40, затем поставка 60 | после первой: `outstanding=60`, `due` обязательна; после второй: `outstanding=0`, `closed` | 2 × `delivery` | проекции, `closed_at` | INV-03, INV-11 |
| INT-13 | G-01 | строка открыта | `confirm` с `qty=0` | 400 `qty_must_be_positive`; событие не создано | нет | нет | — |
| INT-14 | G-02 | строка открыта | `confirm` с `qty=−5` | 400 `qty_must_be_positive`; событие не создано | нет | нет | — |
| INT-15 | G-03 | `confirmed=100`, `ordered=100` | `confirm 1` | 409 `confirmation_exceeds_ordered` | нет | нет | INV-04 |
| INT-16 | G-04 | `confirmed=100`, `delivered=0` | `refuse 110` | 409 `refusal_exceeds_obligation` | нет | нет | INV-04 |
| INT-17 | G-05 | `confirmed=100`, `delivered=100` | `refuse 1` | 409 `refusal_exceeds_obligation` | нет | нет | INV-05 |
| INT-18 | G-06 | `confirmed=100`, `delivered=60` | приемка `qty=41` | 409 `receipt_exceeds_outstanding` | нет | движения нет | INV-13 |
| INT-19 | G-07 | `confirmed=0` | `confirm 50`, затем `confirm 50` | допускается: обязательство суммируется (100); это факт, не дубль | 2 × `confirm` | `confirmed_qty=100` | INV-02 |
| INT-20 | G-08 | ключ `K` | повтор запроса с ключом `K` | прежний результат, второго события нет | одно | одна запись | INV-08 |
| INT-21 | G-09 | `outstanding=10`, два кладовщика | одновременная регистрация 10 и 10 по одной строке | первый проходит, второй — 409 `receipt_exceeds_outstanding` (или `version_conflict`) | одно `delivery` | одно движение | INV-13 |
| INT-22 | G-10 | заказ закрыт | попытка правки состава/количества | 409 `order_closed`; операций правки закрытого заказа нет | нет | нет | INV-12 |
| INT-23 | G-12 | `approval_status='approved'` | повторное решение | 409 `already_decided` | нет | нет | — |
| INT-24 | G-13 | излишек `pending` | отклонить без `reason` | 400 `reason_required`; CHECK БД подтверждает | нет | нет | — |
| INT-25 | G-14 | излишек `rejected` | удалить документ | 409 `rejected_not_deletable` | нет | нет | INV-09 |
| INT-26 | G-15 | излишек `rejected` | повторно отправить | 409 `rejected_not_resubmittable` | нет | нет | — |
| INT-27 | G-16 | строка/заказ закрыт | корректирующее событие | 409 `order_closed` | нет | нет | INV-12 |
| INT-28 | G-21, G-22 | обычное поступление; излишек | строка без заказа поставщику; излишек со ссылкой на заказ | 400 `line_not_in_order`; 400 `excess_must_not_be_linked` | нет | нет | INV-01, INV-14 |

Граничные G-11 (совпадает с G-06/INT-18), G-17 (MOD-20), G-18 (MOD-26), G-19 (MOD-08/API-14),
G-20 (MOD-17) — покрыты отдельными тестами в указанных группах.

---

## 4. API — тесты маршрутов и кодов ответа

| ID | Правило | Предусловия · данные | Действие (метод + путь) | Ожидаемый результат | События | Изменения БД | Инварианты |
|---|---|---|---|---|---|---|---|
| API-01 | O-01, A-03 | заказ `new`, есть строка | `POST /supplier-orders/{id}/send` | 200; `sent_at=now()`; состав зафиксирован | нет | `sent_at` | — |
| API-02 | O-01, A-03 | заказ `new` без строк | тот же вызов | 409 `order_not_editable` | нет | нет | — |
| API-03 | O-02, A-04 | заказ `sent` | `POST /supplier-orders/{id}/lines/{lineId}/events` (`confirm`) | 200/201, тело события | `confirm` | проекции, `state` | INV-02 |
| API-04 | O-03 | заказ `sent` | событие `refuse` с `reason` | 200; `refused_qty` вырос | `refuse` | проекции | INV-02 |
| API-05 | O-04 | после отказа | событие `reconfirm` | 200; обязательство выросло, но ≤ `ordered_qty` | `reconfirm` | проекции | INV-02, INV-04 |
| API-06 | O-05, R-03 | черновик приёмки | `POST /receipts/{id}/post` | 200; `posted=true`, `posted_at` | `delivery` ×N, `stock_move` ×N | `receipt`, проекции, `stock_move` | INV-03 |
| API-07 | R-03 | уже проведённое поступление | повторный `POST /receipts/{id}/post` | 409 `already_posted` | нет | нет | — |
| API-08 | R-01, A-11 | строка с `outstanding>0` | `POST /receipts` (обычное поступление) | 201; `receipt_line` созданы, движений нет | нет | `receipt`, `receipt_line` | — |
| API-09 | R-04, A-13 | черновик, автор = текущий | `DELETE /receipts/{id}` | 200; мягкое удаление; зеркала `line.receipt_id` отвязаны | нет | `deleted_at`, зеркала | INV-01 |
| API-10 | R-05 | поступление проведено | `DELETE /receipts/{id}` | 409 `already_posted` (отмена запрещена) | нет | нет | INV-03 |
| API-11 | R-06 | ошибочное проведённое поступление | создать новое обычное поступление | новая запись без ссылки на исходную | нет | `receipt` | — |
| API-12 | X-01, A-14 | `is_excess=true`, склад указан | `POST /receipts` (излишек) | 201; `approval_status='pending'`, `posted=false` | нет | `receipt`, `receipt_line` без `supplier_order_line_id` | INV-14 |
| API-13 | X-02, A-15 | излишек `pending`, блокировка у текущего админа | `POST /receipts/{id}/approve` | 200; `approved`, `posted=true`, `approved_by_id/at`; документ неизменяем | `stock_move(kind='receipt')` | `receipt.*`, `stock_move` | INV-09, INV-15 |
| API-14 | X-03, A-16 | излишек `pending` | `POST /receipts/{id}/reject` с `reason` | 200; `rejected`, `posted=false`; в учёт не попадает | нет | `receipt.approval_status`, `reject_reason` | INV-15 |
| API-15 | X-03 | излишек `pending` | `reject` без `reason` | 400 `reason_required` | нет | нет | — |
| API-16 | X-04, A-17 | излишек `pending`, автор = текущий | `DELETE /receipts/{id}` | 200; документ удалён до решения | нет | мягкое удаление | — |
| API-17 | O-07, A-09, INV-17 | заказ `sent`, `delivered=0` у всех строк | `POST /supplier-orders/{id}/cancel` с причиной | 200; `status='cancelled'`; причина сохранена | `cancel` (уровень заказа) | `supplier_order_event`, `status` | INV-17 |
| API-18 | O-07, Q-40 | заказ с поставками | `POST /supplier-orders/{id}/cancel` | 409 `order_has_deliveries` | нет | нет | INV-17 |
| API-19 | решение №150 | заказ `sent` | `POST /supplier-orders/{id}/cancel` **без** `reason` | 400 `reason_required`; отмены нет | нет | нет | INV-17 |

Переходы O-08, O-09, O-10, R-02, R-06, X-05…X-08 не имеют собственного маршрута-действия и
проверяются через отсутствие операции и через INT-22, INT-25, INT-26, API-11, API-12 (см. §11).

---

## 5. E2E — сквозные тесты в браузере

| ID | Правило | Предусловия · данные | Действие | Ожидаемый результат | События | Изменения БД | Инварианты |
|---|---|---|---|---|---|---|---|
| E2E-01 | `[БТ §5.1.5]` | витрина засеяна (`db:seed.ts --all`) | вход `admin`, открыть вкладку «На согласование» | список содержит излишки | нет | нет | — |
| E2E-02 | §4.2 `03`, X-02 | излишек `pending` | открыть документ, нажать «Согласовать» | документ `approved`, движения появились, документ неизменяем | `stock_move` | `receipt`, `stock_move` | INV-09, INV-15 |
| E2E-03 | O-01…O-06 | заказ `new` | отправить заказ → события строк → приёмка → автозакрытие | заказ `closed`, кнопки ручного закрытия нет | `confirm`, `delivery` | проекции, `closed_at` | INV-12 |
| E2E-04 | A-18 | излишек `rejected` | вход под автором, затем под третьим администратором | автор видит документ, третий — нет (404) | нет | нет | — |
| E2E-05 | L-07, `[БТ §8]` | документ открыт | имитировать ошибку завершения сеанса | сообщение «Ошибка соединения с сервером» + кнопка «Повторить»; автоповторов нет | нет | блокировка сохраняется | INV-16 |
| E2E-06 | L-04, `[БТ §7.2.5]` | админ открыл документ A | открыть документ Б | A освобождён, Б захвачен; несохранённые данные A потеряны | нет | `DELETE`+`INSERT` | INV-16 |
| E2E-07 | L-03, `[БТ §7.1.4]` | админ A держит документ | вход админом B, список | документ скрыт; прямое открытие → 409 `document_locked` | нет | нет | INV-16 |
| E2E-08 | `[БТ §9.1]` | документ открыт | кнопка «Назад» (`popstate`) | release, возврат к списку, прокрутка в начало | нет | строки блокировки нет | INV-16 |

---

## 6. PERM — права доступа

Матрица-основание — §3 и §4 `05-target-permissions.md`; коды отказа — §7 того же документа.

| ID | Правило | Роль · объект | Действие | Ожидаемый результат | События | Изменения БД | Инварианты |
|---|---|---|---|---|---|---|---|
| PERM-01 | A-15, §9 `05` | `storekeeper` | `POST /receipts/{id}/approve` | 403 `forbidden`; решения нет | нет | нет | INV-15 |
| PERM-02 | A-15, §9 `05` | `manager` | тот же вызов | 403 `forbidden` | нет | нет | INV-15 |
| PERM-03 | A-15, §9 `05` | `admin` (владелец блокировки) | тот же вызов | 200; документ `approved` | `stock_move` | `receipt`, `stock_move` | INV-09 |
| PERM-04 | A-16 | `storekeeper`, `manager` | `POST /receipts/{id}/reject` | 403 `forbidden` | нет | нет | — |
| PERM-05 | A-15 | роль неизвестна/пуста | `approve` | 400 `bad_role` | нет | нет | — |
| PERM-06 | A-18, §5.2 `05` | `admin` | `GET /receipts?status=rejected` | документ виден | нет | нет | — |
| PERM-07 | A-18, §5.2 `05` | автор документа | `GET /receipts/{id}` | 200; документ виден | нет | нет | — |
| PERM-08 | A-18, §5.2 `05` | третий пользователь (не автор, не админ) | `GET /receipts/{id}` | 404 `not_found` (маскировка существования) | нет | нет | — |
| PERM-09 | A-18 | третий пользователь | `GET /receipts` (список) | отклонённого документа в списке нет | нет | нет | — |
| PERM-10 | §5.1 `05`, A-10 | `audit.read` отсутствует (`manager`, `storekeeper`) | `GET /audit` | 403 `forbidden` | нет | нет | — |
| PERM-11 | §5.1 `05` | `admin` | `GET /audit` | 200; журнал доступен | нет | нет | — |
| PERM-12 | A-10, Q-43 | все 5 ролей с `request.view` | `GET` истории событий строки | 200 у каждой роли | нет | нет | — |
| PERM-13 | A-10 | без сессии | тот же вызов | 401 | нет | нет | — |
| PERM-14 | A-13, §6 `05` | не автор, без `data.delete` | `DELETE /receipts/{id}` (черновик) | 403 `not_author` | нет | нет | — |
| PERM-15 | A-13, §6 `05` | `admin` (не автор) | тот же вызов | 200 | нет | мягкое удаление | — |
| PERM-16 | A-04, §6 `05` | `manager`, автор ≠ текущий | событие `confirm` чужой строки | 200 — авторство не ограничивает | `confirm` | проекции | INV-02 |
| PERM-17 | A-01, A-11 | `storekeeper` | `POST /supplier-orders`; `GET /supplier-orders` | 403 `forbidden` на создание; чтение разрешено | нет | нет | — |
| PERM-18 | §2.3 `05` | инвентаризация маршрутов | поиск мутирующего `/ui/*` без `guard` | ни одного маршрута без стража | — | нет | — |
| PERM-19 | DEF-15 | `POST /shipments/{id}/close` | вызов под ролью без права | 403 (правило `route-rights.ts` добавлено) | нет | нет | — |
| PERM-20 | DEF-16 | `PATCH /fleet/{id}` | вызов под `storekeeper` | 403 `forbidden` (`guard fleet.edit`) | нет | нет | — |

---

## 7. TX — транзакции и откаты

| ID | Правило | Предусловия · данные | Действие | Ожидаемый результат | События | Изменения БД | Инварианты |
|---|---|---|---|---|---|---|---|
| TX-01 | §6 `03`, T-01 | строка открыта, `ordered=100`, `confirmed=0` | `confirm 100`, затем в той же транзакции ошибка после проверки | полный откат: события нет, проекции не изменились | нет | нет | INV-02, INV-08 |
| TX-02 | §6 `03`, V-2 | `confirmed=100` | `reconfirm 1`: проверка V-2 падает внутри транзакции | откат; `confirmed` прежний; событие не создано | нет | нет | INV-04 |
| TX-03 | §6 `03`, R-03 | `outstanding=40` | проведение `receipt` со строкой 50: проверка V-4 падает | откат; `receipt.posted=false`; `stock_move` не создан | нет | нет | INV-13 |
| TX-04 | §2.5 `04`, G-19 | `outstanding>0`, `due` не передан | проведение `receipt` без `dueDate` | 400 `due_date_required` **до** создания движений; `stock_move` = 0 | нет | нет | INV-11, INV-13 |
| TX-05 | §6 `03`, X-02 | излишек `pending` | согласование, сбой на записи `approved_*` | откат: `stock_move` не создан, статус `pending` | нет | нет | INV-09 |
| TX-06 | §6 `03`, L-04 | админ держит A | переключение на B со сбоем `INSERT` | откат целиком: A остаётся занятым | нет | `document_lock` без изменений | INV-16 |
| TX-07 | §6 `03`, T-09 | `delivered` достигнут последней строкой | завершение строки и автозакрытие заказа | `closed_at` строки и заказа — в одной транзакции, промежуточного состояния нет | нет | `closed_at` ×2 | INV-12 |
| TX-08 | §1.1 `01`, INV-01 | `line.supplier_order_id` заполнен | создание/изменение `supplier_order_line` | зеркало и источник истины меняются в одной транзакции; расхождения нет | нет | `line`, `supplier_order_line` | INV-01 |

---

## 8. CONC — конкурентность

| ID | Правило | Предусловия · данные | Действие | Ожидаемый результат | События | Изменения БД | Инварианты |
|---|---|---|---|---|---|---|---|
| CONC-01 | C-1, §4.2 `03` | излишек `pending`, два админа A и B | одновременный `approve` | один 200, второй 409 `already_decided`; ровно одно согласование | одно решение | `receipt`, один набор `stock_move` | INV-15 |
| CONC-02 | C-1, L-01 | излишек `pending`, админы A и B | одновременное открытие документа | один 200, второй 409 `document_locked` | нет | одна строка `document_lock` | INV-16 |
| CONC-03 | C-2, L-04 | админ A, документы X и Y | одновременное открытие X и Y | запросы сериализуются; остаётся **одна** блокировка — на последнем | нет | `document_lock` = 1 строка | INV-16 |
| CONC-04 | C-3 | A держит X; B держит Y | B открывает X | транзакция B откатывается: B сохраняет Y и получает 409 | нет | `document_lock` без изменений | INV-16 |
| CONC-05 | C-6 | админ держит X | два одновременных release | идемпотентно: `released:true` и `released:false` | нет | строки нет | INV-16 |
| CONC-06 | C-5 | takeover выполнен новым сеансом | запоздавший release старого сеанса | 0 строк → 200 `released:false`; блокировка сохраняется | нет | `document_lock` без изменений | INV-16 |
| CONC-07 | G-09, §7 `04` | `outstanding=10`, два кладовщика | одновременная регистрация поставки по одной строке | один 200, второй 409 `receipt_exceeds_outstanding` (проверка под `FOR UPDATE`) | одно `delivery` | одно движение | INV-13 |
| CONC-08 | §7 `04` | `outstanding=10`, два черновика по 10 | одновременное проведение двух поступлений | проходит одно; второе — 409 `receipt_exceeds_outstanding`; `delivered_qty=10` | одно `delivery` | проекции корректны | INV-05, INV-13 |
| CONC-09 | §7 `04` | `ordered=100`, `confirmed=90` | два одновременных `reconfirm 20` | проходит одно (110 > 100 отклонено), итог `confirmed ≤ 100` | одно `reconfirm` | `confirmed_qty=100` при допустимом | INV-04 |

**[АРХ]** CONC-01…CONC-09 используют только существующие приёмы: `FOR UPDATE`
(`src/lines-transitions.ts:71`), захват предусловием (`src/receipts-flow.ts:71-81`),
advisory-lock (`src/stock-moves.ts:85-90`). Новых механизмов не вводится.

---

## 9. LOCK — техническая блокировка документа

| ID | Правило | Предусловия · данные | Действие | Ожидаемый результат | События | Изменения БД | Инварианты |
|---|---|---|---|---|---|---|---|
| LOCK-01 | L-01 | документа в `document_lock` нет | открыть документ (acquire) | 200 `{locked:true, acquired:true}` | нет | `INSERT` | INV-16 |
| LOCK-02 | L-02, C-4 | блокировка у того же админа и сеанса | повторное открытие | 200 `{locked:true, acquired:false}`; изменений нет | нет | нет | INV-16 |
| LOCK-03 | L-01, Q-45 | блокировка у того же админа, другой `session_id` | открыть документ новым сеансом | `session_id` обновлён → 200 (takeover) | нет | `UPDATE session_id` | INV-16 |
| LOCK-04 | L-03 | блокировка у другого админа | открыть документ | 409 `document_locked` + текст «Документ уже обработан другим Администратором» | нет | нет | INV-16 |
| LOCK-05 | L-04 | админ держит документ A | открыть документ Б | в одной транзакции: `DELETE` своих + `INSERT` B; промежуточного состояния нет | нет | одна строка | INV-16 |
| LOCK-06 | L-05, §3.2 `06` | блокировка своя | release | 200 `{locked:false, released:true}` | нет | `DELETE` | INV-16 |
| LOCK-07 | L-05, C-6 | строки нет | повторный release | 200 `{locked:false, released:false}` — идемпотентно | нет | нет | INV-16 |
| LOCK-08 | L-06, `[БТ §7.4.1-2]` | блокировка установлена | имитировать обрыв сети / истечение 12 ч сессии | блокировка сохраняется; таймера снятия нет; `heartbeat_at` снятие не выполняет | нет | нет | INV-16 |
| LOCK-09 | L-08, `[БТ §7.4.3-4]` | блокировка у другого админа | попытка принудительного снятия | операции нет в API; снятие невозможно никому | нет | нет | INV-16 |
| LOCK-10 | L-09, `[БТ §7.4.6]` | блокировки есть | перезапуск сервера | `DELETE FROM document_lock` при старте; после старта 0 строк; бизнес-статус не изменился | нет | таблица пуста | INV-16 |
| LOCK-11 | §2 `06`, БТ §7.1.7 | блокировка установлена/снята | проверить журналы | в `audit_log` и `supplier_order_event` записей о блокировке нет | нет | нет | INV-08 |
| LOCK-12 | §5.3 `05` | админ A держит документ X | список документов у админа B | X отсутствует в списке; ФИО блокирующего не показывается | нет | нет | INV-16 |
| LOCK-13 | C-7 | БД недоступна | открытие документа | 503 `service_unavailable`; блокировка не установлена; интерфейс даёт «Повторить» | нет | нет | — |
| LOCK-14 | C-8, `[БТ §8.1-6]` | БД недоступна | release | ошибка соединения; блокировка **сохраняется**; ожидание ручного повтора | нет | нет | INV-16 |

---

## 10. MIG — миграции и перенос данных

| ID | Правило | Предусловия · данные | Действие | Ожидаемый результат | События | Изменения БД | Инварианты |
|---|---|---|---|---|---|---|---|
| MIG-01 | шаг 1 | legacy-схема, бэкап снят | применить DDL шага 1 | 4 колонки `line`, 2 `car`, 2 `payment_form`, 6 индексов; перенос данных не требуется | нет | DDL | — |
| MIG-02 | шаг 2 | legacy-статусы `confirmed`/`received` | backfill `sent_at` | число `sent_at IS NOT NULL` = число заказов с legacy-статусами | нет | `supplier_order.sent_at` | — |
| MIG-03 | шаг 3, P1 | legacy `line` со ссылкой на заказ | backfill `supplier_order_line` | `count(line где supplier_order_id NOT NULL AND NOT deleted)` = `count(supplier_order_line)`; строки с `quantity ≤ 0` не переносятся | нет | `supplier_order_line` | INV-01 |
| MIG-04 | шаг 3, §4 | legacy-приёмки больше подтверждённого | backfill с правилом `confirmed = greatest(ordered_legacy, delivered)` | CHECK `delivered_qty ≤ confirmed_qty` выполняется | нет | проекции | INV-05 |
| MIG-05 | шаг 4 | legacy `line.receipt_id NOT NULL` | backfill `receipt_line` | `count(receipt_line) = count(line where receipt_id NOT NULL and nomenclature_id NOT NULL and NOT deleted)`; `is_excess=false`, `approval_status='not_required'` | нет | `receipt_line` | INV-01 |
| MIG-06 | шаг 5, INV-02 | `supplier_order_line` заполнена | создать `opening` по одной записи на строку, где `confirmed>0` или `delivered>0` | INV-02 выполняется для каждой строки; `reason='перенос начального состояния'`, `author_id = supplier_order.author_id` | `opening` ×N | `supplier_order_event` | INV-02 |
| MIG-07 | шаг 5, M-9 | backfill выполнен | создать триггеры неизменяемости | порядок соблюдён: backfill → триггеры; вставки не заблокированы | нет | 2 триггера | INV-08 |
| MIG-08 | шаг 6 | сервер перезапущен | проверить `document_lock` | `count(document_lock) = 0` после старта | нет | таблица пуста | INV-16 |
| MIG-09 | P3 | миграция данных завершена | проверочный запрос P3 | 0 строк: приёмка не превышает обязательство | нет | нет | INV-13 |
| MIG-10 | P4 | шаг 8 применён | проверочный запрос P4 | `count(line_view) = count(line where NOT deleted)` — размножения нет | нет | нет | — |
| MIG-11 | P5, M-4 | legacy `car` | проверка дублей госномеров до уникального индекса | 0 строк либо ручной разбор до создания `car_plate_norm_uniq` | нет | нет | — |
| MIG-12 | §7 `02-migration-impact` | миграция применена | повторный запуск `bun run db:migrate` | идемпотентность: результат не меняется, ошибок нет | нет | нет | — |

**[ПРЕДЛ]** MIG-02, MIG-04, MIG-06 зависят от правил backfill, требующих утверждения (Q-36, Q-37);
при изменении правила меняется ожидаемый результат этих трёх тестов, но не их состав.

---

## 11. REG — регрессия складского контура и существующих процессов

| ID | Правило | Предусловия · данные | Действие | Ожидаемый результат | События | Изменения БД | Инварианты |
|---|---|---|---|---|---|---|---|
| REG-01 | `[АРХ]` 16 инвариантов | изолированная БД, `bun test tests/integration/stock-contour.test.ts` | запуск существующего файла | 16/16 зелёные: резерв (1–5), отгрузка (6–10), возврат (11–16) без изменений | `stock_move` | `stock_balance` | — |
| REG-02 | резерв: 5 при остатке 3 | остаток 3 | резерв 5 | отказ; движения нет (тест 2) | нет | нет | — |
| REG-03 | частичный резерв | остаток 5 | резерв 3, строка дозаказа на 2 (тест 3) | 3 в резерве, 2 — дозаказ | `stock_move(kind='reserve')` | `stock_balance` | — |
| REG-04 | конкурентный резерв | две строки одной номенклатуры | одновременный резерв (тест 5) | остаток не превышен | — | `stock_balance ≥ 0` | — |
| REG-05 | отгрузка: собственный резерв | резерв строки есть | отгрузка (тест 6) | используется резерв строки | `stock_move(kind='shipment')` | `stock_balance` | — |
| REG-06 | отгрузка: недостаток | остаток меньше | отгрузка (тест 8) | отказ, движений нет | нет | нет | — |
| REG-07 | конкурентная отгрузка | две отгрузки | одновременный запуск (тест 9) | остаток не отрицательный | — | `stock_balance ≥ 0` | — |
| REG-08 | возврат: сверх отгруженного | отгружено 5 | возврат 6 (тест 13) | отказ | нет | нет | — |
| REG-09 | возврат: повторный | возврат принят | повторная приёмка (тест 14) | отказ | нет | нет | — |
| REG-10 | права возврата | — | механик/заказчик (тест 16) | отказ; менеджер/кладовщик — успех | — | — | — |
| REG-11 | P4, шаг 8 | после пересоздания `line_view` | `count(line_view)` vs `count(line NOT deleted)` | совпадение; `line_view` не размножает строки | нет | нет | — |
| REG-12 | `[АРХ]` журнал | журнал заполнен | `tests/integration/audit.test.ts`, `journal-integrity.test.ts` | кто/что/было/стало; неизменяемость; `audit.read` только `admin` | нет | нет | INV-08 |
| REG-13 | G-08 | ключ `K` | `tests/integration/idempotency.test.ts` | повтор по ключу возвращает прежний ответ | нет | нет | INV-08 |
| REG-14 | §3 `05` | 5 ролей | `roles`, `columns-rights`, `nav-access`, `security`, `accounts-authors` | матрица прав не расширилась неявно | нет | нет | — |
| REG-15 | `[АРХ]` экономика | — | `reports`, `reports-ui`, `econ-month` | отчёты считаются по прежним правилам | нет | нет | — |
| REG-16 | `[АРХ]` витрина | `db:seed.ts --all` | `seed`, `seed-coverage`, `showcase` | посев идемпотентен, 12 процессов на месте | нет | нет | — |
| REG-17 | `[АРХ]` UI | — | `screens`, `documents-ui`, `ui-walkthrough`, `ui-chain` | экраны рендерятся, сквозная цепочка проходит | нет | нет | — |
| REG-18 | §9 шаг 9 | заказ `sent` | чтение legacy-читателями (`src/supplier-orders.ts:52`, `src/domain/supplier-order-state.ts:28-33`) | новые колонки аддитивны; чтение не падает | нет | нет | — |
| REG-19 | `[ОГР]` гейты | — | `bun run arch` | 0 нарушений (≤200 строк на файл, ≤5 экспортов) | нет | нет | — |
| REG-20 | `[ОГР]` совместимость 1С | — | `grep onec`, `grep odata` | 0 совпадений; `line_fact`/`line_mark` без изменений | нет | нет | — |

---

## 12. Таблица «инвариант → тесты, которые его проверяют»

| Инвариант | Формулировка (кратко) | Тесты |
|---|---|---|
| INV-01 | `line.supplier_order_id` = `supplier_order_line.supplier_order_id` | TX-08, MIG-03, MIG-05, API-09, INT-28 |
| INV-02 | `confirmed = Σ(confirm)+Σ(reconfirm)−Σ(refuse)+Δcorrection+opening` | MOD-01, MOD-23, MOD-24, MOD-25, INT-01…INT-04, INT-19, API-03…API-05, PERM-16, TX-01, MIG-06, REG-12 |
| INV-03 | `delivered = Σ(delivery)+opening` | MOD-02, MOD-26, INT-01, INT-05, INT-08, INT-12, API-06, API-10 |
| INV-04 | `refused ≤ ordered` и `confirmed ≤ ordered` | MOD-13, MOD-14, MOD-15, MOD-49, INT-02, INT-04, INT-07, INT-10, INT-15, INT-16, API-05, TX-02, CONC-09 |
| INV-05 | `delivered ≤ confirmed` | MOD-05, MOD-50, INT-17, MIG-04, CONC-08 |
| INV-06 | `outstanding = confirmed − delivered ≥ 0` | MOD-02, MOD-07, INT-05 |
| INV-07 | строка не завершается при `delivered < confirmed` | MOD-03, MOD-04, MOD-27…MOD-32, INT-08, INT-11 |
| INV-08 | событие невозможно изменить или удалить | MOD-38, MOD-43, MOD-44, MOD-45, TX-01, MIG-07, LOCK-11, REG-12, REG-13 |
| INV-09 | согласованное поступление излишка неизменяемо | MOD-46, INT-25, API-13, E2E-02, TX-05, PERM-03 |
| INV-10 | на одну строку и корзину — не более одной коррекции; корректировка не корректируется | MOD-20, MOD-21 |
| INV-11 | при `outstanding > 0` после поставки `due IS NOT NULL` | MOD-08, MOD-09, MOD-10, INT-06, INT-12, TX-04 |
| INV-12 | заказ закрывается только автоматически и не переоткрывается | MOD-32, MOD-33, MOD-34, MOD-39, INT-09, INT-22, INT-27, API-17, TX-07, E2E-03 |
| INV-13 | приёмка не превышает остаток | MOD-16, INT-05, INT-18, INT-21, TX-03, TX-04, CONC-07, CONC-08, MIG-09 |
| INV-14 | излишек не создаёт событий и не меняет обязательство | INT-28, API-12 |
| INV-15 | `approved` ⇒ `posted`; `rejected` ⇒ `NOT posted` | MOD-47, MOD-48, API-13, API-14, PERM-01, PERM-02, PERM-03, CONC-01 |
| INV-16 | один документ — один Администратор; один Администратор — один документ | LOCK-01…LOCK-12, CONC-02…CONC-06, E2E-05, E2E-06, E2E-07, E2E-08, TX-06, MIG-08 |

**[ВЫВОД]** Все INV-01…INV-16 покрыты. Носители покрытия: обработчик — INV-01…INV-03,
INV-07, INV-11…INV-14; БД (CHECK/PK/UNIQUE/триггер) — INV-04, INV-05, INV-08…INV-10, INV-15, INV-16.

---

## 13. Таблица «правило БТ → тесты» по разделам БТ 1–10

| Раздел БТ | Ключевые требования | Тесты |
|---|---|---|
| §1. Подтверждение заказа поставщиком (построчно, неизменяемость, отказы) | §1.1.1-4, §1.2.1-9, §1.3.1-9 | MOD-01…MOD-04, MOD-11…MOD-16, MOD-27…MOD-32, MOD-39, MOD-41…MOD-45, INT-01…INT-04, INT-13…INT-19, API-03…API-05, API-08, API-11, PERM-16, CONC-07, CONC-09, REG-01…REG-10 |
| §2. Сроки допоставки и просрочка | §2.1.1-2, §2.2.1-5, §2.3.1-9 | MOD-05…MOD-10, MOD-17…MOD-19, INT-05, INT-06, INT-12, API-06, TX-04 |
| §3. История событий строки | §3.1, §3.2.1-9, §3.3.1-12 | MOD-20…MOD-26, MOD-43…MOD-45, INT-05, PERM-12, PERM-13, REG-12, MIG-06 |
| §4. Закрытие и переоформление заказов | §4.1.1-5, §4.2, §4.3.1-9, §4.4 | MOD-33, MOD-34, MOD-39, MOD-40, INT-08, INT-09, INT-11, INT-22, INT-27, API-01, API-02, API-17, API-18, E2E-03 |
| §5. Поступление излишка | §5.1.1-5, §5.2.1-8, §5.3.1-6, §5.4.1-5 | MOD-46…MOD-48, INT-23…INT-26, INT-28, API-12…API-16, PERM-01…PERM-09, PERM-20, API-12…API-16, E2E-01, E2E-02, E2E-04, TX-05, CONC-01, MIG-09 |
| §6. Вкладка «На согласование» | §6.1.4, §6.2.1-2 | PERM-06…PERM-09, LOCK-12, E2E-01 |
| §7. Техническая блокировка документа | №184–210: §7.1.1-8, §7.2.1-5, §7.3.1-2, §7.4.1-7, §7.5.1-4 | LOCK-01…LOCK-14, CONC-02…CONC-06, INT-23, TX-06, E2E-05…E2E-08, MIG-08 |
| §8. Ошибки завершения сеанса | §8.1-6 | LOCK-13, LOCK-14, E2E-05 |
| §9. Навигация и настройки | §9.1 | E2E-08, PERM-18, REG-17 |
| §10. Сводные принципы | §10.2, §10.4, §10.9, §10.10 | MOD-05…MOD-07 (просрочка — не состояние), INT-20, LOCK-11, REG-20, PERM-12 |
| Вне БТ №107–215 (утверждено владельцем) | авто на строке, форма оплаты, УПД, ожидаемая дата | MIG-01, MIG-10, REG-20 |

**[ОГР]** Сопоставление по разделам БТ 1–10 выполнено по ссылкам `[БТ §X]` из перечисленных
документов; трассировка требований №107–215 в существующем репозитории нулевая
(`test-coverage-report.md` §6), поэтому таблица выше — единственная форма трассировки на этапе
проектирования.

---

## 14. Состояние существующего набора и тесты, которые придётся обновить

**[ФАКТ]** Данные — `../technical-discovery/test-coverage-report.md` §1–§3 (прогон выполнен там, в
этой сессии тесты **не запускались**).

| Показатель | Значение |
|---|---|
| Команда unit-прогона | `bun test tests/unit` (Bun 1.4.4) |
| Результат на HEAD `dd773a3d` | **90 pass / 3 fail**, 242 `expect()`, 93 теста в 6 файлах, exit code 1 |
| Три падения | все в `tests/unit/schema.test.ts`: `:81-84`, `:86-89`, `:120-124` |
| Корневая причина | `parent_line_id` (миграция `0035_stock_links.sql:13`, схема `db/schema/line.ts:51`) не внесён в закрытый список `ADDITIONS.line` (`:52-61` — 8 имён вместо 9); плюс арифметически неверное ожидание `L+F+M=45` при фактическом `36+6+2=44` |
| Второй гейт с тем же расхождением | `tests/integration/schema-db.test.ts:37-61` требует 45 столбцов, сравнивает с массивом из 44 |
| Integration/E2E | 60 файлов / 907 тестов и 11 спеков / 69 тестов; на HEAD **не запускались** |
| Достоверный полный прогон на HEAD | отсутствует: записи `reports/` относятся к коммитам `316bc40d`, `0b0b3d56`, `6f98882c` |

**Тесты, которые придётся обновить при реализации (перечень обязательный):**

| Файл | Что меняется | Почему | Шаг `02-migration-impact.md` |
|---|---|---|---|
| `tests/unit/schema.test.ts:52-61` | `ADDITIONS.line`: 8 → 9 (добавить `parent_line_id`) | DEF-2: список не обновлён с миграции `0035` | шаг 1 |
| `tests/unit/schema.test.ts:81-84, :86-89` | эталон: `45` → `36 + 9 = 45` с корректным списком; сейчас фактически 44 | три красных теста на HEAD | шаг 1 |
| `tests/unit/schema.test.ts:120-124` | арифметика `L+F+M`: `44`, а не `45` | противоречие внутри файла | шаг 1 |
| `tests/unit/schema.test.ts` (новые) | `line` получает 4 колонки → 49 столбцов; список расширяется до 13 добавлений (Q-33) | шаг 1 `02` §6.1 | шаг 1 |
| `tests/integration/schema-db.test.ts:37-61` | 45 → 49 столбцов `line`, массив ожиданий на 49 элементов | тот же закрытый список (Q-33) | шаг 1 |
| `tests/integration/schema-db.test.ts` (новые) | +6 таблиц, +13 FK, +28 CHECK, +12 обычных индексов и 9 уникальных объектов, +3 триггера, +2 представления и изменение `line_view` — эталон целевой схемы | `02` §9 | шаги 3–7 |
| `tests/integration/views.test.ts` | число колонок `line_view`: 50 → 58 | шаг 8 `02` §7.3 | шаг 8 |
| `tests/integration/purchase.test.ts` | проверки документного `POST /supplier-orders/{id}/confirm|receive` переводятся на построчные события либо на 409 | шаг 9: документное подтверждение недопустимо | шаг 9 |
| `e2e/processes.spec.ts:113` | сценарий `POST /supplier-orders/{id}/cancel` адаптируется к условию `delivered = 0` (Q-40) | шаг 9 | шаг 9 |
| `tests/integration/processes-ui.test.ts:29-30, :95-96` | захардкоженные списки из 11 id — `repair_stock` исключён | пробел §5 `test-coverage-report.md` | при реализации UI |
| `tests/business/auto-service.test.ts:119-126` | вердикт A5 (отсутствие согласований) заменяется на ✅ | согласование излишка появляется | при реализации |
| `tests/integration/orders.test.ts:134-171` | проверяет **ручное** закрытие заказа, запрещённое `[БТ §4.1.4]` | правило меняется на автозакрытие | шаг 9 |
| `tests/helpers/journal.ts` | без изменений (единственный способ очистки неизменяемого журнала — `app.audit_maintenance`); для событий нужен аналогичный `app.event_maintenance` | `02` §3.3 | шаг 5 |

**[ВЫВОД]** Красный unit-набор на HEAD — **не** следствие бизнес-логики, а расхождение
«тест ↔ карта ↔ схема»; гейт этапа 1 сейчас не выполняет свою функцию и после шага 1 матрицы
должен быть приведён в соответствие (Q-33).

---

## 15. Что тестами не покрывается и почему

| Не покрывается | Почему |
|---|---|
| Согласование/проведение УПД (`upd`, `upd_line`) | Обработчики не проектируются к реализации до ответов Q-34 (частичный УПД) и Q-35 (объединение заказов); таблицы создаются, поведение не определено `02-migration-impact.md` §2 шаг 7 |
| Точные объёмы и содержимое переносимых данных | Соединение с БД не открывалось; правило «тест не подключается к БД» и `[НЕИЗВЕСТНО]` §7 `test-coverage-report.md` |
| Расчёт суммы заказа и подтверждённого в деньгах | БТ не требует; цена не участвует в обязательстве (Q-28) `04` §9 |
| Количество дней просрочки | `[БТ §2.3.5]` запрещает показывать |
| Прогноз даты фактической поставки, рейтинг поставщика | Не требуются БТ `04` §9 |
| Уведомления о просрочке и о согласовании | `[БТ §2.3.7]`, `[БТ §6.1.4]`, `[БТ §10.9]` запрещают |
| Автоматические задачи и таймеры (в т.ч. снятие блокировки) | `[БТ §2.3.8]`, `[БТ §7.4.1-2]` |
| Сравнение скопированных цен с актуальными, проверка дублирования между заказами | `[БТ §4.3.5-6]`, `[БТ §4.2.7]` |
| Принудительное снятие чужой блокировки | Операции нет в API `[БТ §7.4.3-4]`; тестируется только её отсутствие (LOCK-09) |
| Несколько экземпляров приложения (R-3 `06`) | `[ОГР]` приложение однофайловое (`src/server.ts:99-120`) |
| Поведение при недоступности БД, кроме 503 на acquire и ошибки на release | C-7, C-8 — единственные спроектированные случаи |
| Нагрузочные и объёмные характеристики (пакеты backfill M-3) | Объём данных мал (десятки строк) `02-migration-impact.md` §6 |
| `GET /api/whoami`, `POST /ui/lines/zone`, `/ui/lines/step`, `/ui/lines/unmark`, `GET /ui/unidentified/matches`, `GET /ui/returns/find` | Пробелы §5 `test-coverage-report.md`; в целевой контур БТ не входят — закрываются **регрессионным** требованием (REG-17), правила в проектных документах для них не сформулированы |
| Мутационное тестирование (`@mutation`) | Тегов нет в репозитории §5 `test-coverage-report.md` |
| Разбор дублей госномеров, конфликтов VIN, строк с несколькими заказами | Требует ручного решения (Q-39, M-4); тест лишь фиксирует 0 строк (MIG-11) |

---

## 16. Итог по переходам автоматов `03-state-machines.md`

| Переход | Тест(ы) | Переход | Тест(ы) |
|---|---|---|---|
| T-01 | INT-02, MOD-11, MOD-12, API-03, TX-01 | O-06 | INT-09, TX-07, E2E-03 |
| T-02 | INT-04, MOD-13, API-05, CONC-09 | O-07 | API-17, API-18 |
| T-03 | INT-03, INT-07, MOD-14, MOD-15, API-04 | O-08 | INT-22 |
| T-04 | INT-05, INT-08, INT-12, API-06, CONC-07 | O-09 | API-11 |
| T-05 | MOD-25 | O-10 | MIG-01…MIG-07 |
| T-06 | INT-06, MOD-17…MOD-19 | R-01 | API-08 |
| T-07 | MOD-20…MOD-26 | R-02 | API-08 (изменение черновика) |
| T-08 | MIG-06 | R-03 | API-06, TX-03, TX-04 |
| T-09 | INT-08, TX-07, MOD-32 | R-04 | API-09 |
| T-10 | INT-22, INT-27, MOD-39 | R-05 | API-10 |
| O-01 | API-01, API-02 | R-06 | API-11 |
| O-02 | API-03, PERM-16 | X-01 | API-12 |
| O-03 | API-04, INT-03 | X-02 | API-13, E2E-02, PERM-03, TX-05, CONC-01 |
| O-04 | API-05, INT-04 | X-03 | API-14, API-15, PERM-04 |
| O-05 | API-06, INT-05 | X-04 | API-16 |
| — | — | X-05…X-08 | INT-25, INT-26, API-11, API-12 |

**L-01…L-09:** L-01 — LOCK-01; L-02 — LOCK-02; L-03 — LOCK-04, LOCK-12, E2E-07; L-04 — LOCK-05,
E2E-06, CONC-03; L-05 — LOCK-06, LOCK-07; L-06 — LOCK-08; L-07 — LOCK-14, E2E-05; L-08 — LOCK-09;
L-09 — LOCK-10, MIG-08.

**[ВЫВОД]** Все переходы §1–§5 `03-state-machines.md` (T-01…T-10, O-01…O-10, R-01…R-06,
X-01…X-08, L-01…L-09) имеют позитивный сценарий. Переходы-запреты (T-10, O-08, R-05, X-05…X-07)
проверяются отсутствием операции и кодами 409 `line_closed` / `order_closed` /
`already_posted` / `rejected_not_deletable` / `rejected_not_resubmittable`.
