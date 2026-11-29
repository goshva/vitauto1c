# 02 — Target database (Этап 2)

**Проект:** Vitauto · **Контур:** `proto/` · **Основание:** `88cdba3cf90fef90634d8268707b3724daa5cad7`.
**Тип документа:** проект схемы БД TO-BE. **Миграции не создавались, SQL не выполнялся, схема не менялась.**

**Обозначения основания:** `[БТ §X]` бизнес-правило · `[АРХ]` существующая архитектура ·
`[ОГР]` техническое ограничение · `[ПРЕДЛ]` предложение, ожидающее утверждения.

**Действующее состояние (для сверки):** 36 таблиц, 10 FK, 3 CHECK, 1 UNIQUE-индекс, 2 триггера,
3 представления (`database-dictionary.md`). Новых таблиц — **6**, новых представлений — **2**
(плюс изменение существующего `line_view`), изменяемых существующих таблиц — **5**.
Сводно по новым объектам: **13 FK**, **28 CHECK**, **3 триггера-стража**, **9 уникальных
объектов** (6 индексов + 3 ограничения), **12 обычных индексов**.

---

## 1. Сводка изменений

### 1.1. Новые таблицы

| # | Таблица | Класс | Назначение |
|---|---|---|---|
| 1 | `supplier_order_line` | спутник 1:1 к `line` | обязательство по строке заказа поставщику |
| 2 | `supplier_order_event` | журнал событий (append-only) | неизменяемые бизнес-события заказа |
| 3 | `receipt_line` | строка документа | количество по строке поступления; излишек без заказа |
| 4 | `document_lock` | транзитная (UNLOGGED) | техническая блокировка документа при согласовании |
| 5 | `upd` | шапка документа | УПД (ранее утверждённое решение владельца) |
| 6 | `upd_line` | строка документа | связь УПД со строками заказа |

### 1.1a. Новые представления

| # | Представление | Назначение | Раздел |
|---|---|---|---|
| 1 | `supplier_order_line_view` | обязательство, остаток и признак просрочки | §7.1 |
| 2 | `supplier_order_view` | вычисляемое состояние заказа | §7.2 |
| — | `line_view` (**изменяется**) | +колонки обязательства, авто, формы оплаты, УПД, счёта, `extra_flag` | §7.3 |

### 1.2. Изменяемые существующие таблицы

| Таблица | Добавляется | Обоснование |
|---|---|---|
| `supplier_order` | `sent_at`, `closed_at` | `[БТ §4.4]`, `[БТ §4.1.1]` |
| `receipt` | `is_excess`, `approval_status`, `approved_by_id`, `approved_at`, `reject_reason`, `posted_at` | `[БТ §5.1-5.4]` |
| `line` | `car_id`, `payment_form_id`, `expected_delivery_date`, `expected_delivery_source` | решения владельца (ранее утверждены) |
| `car` | `plate_norm`, `vin_norm` (+2 уникальных индекса) | решение владельца (нормализация) |
| `payment_form` | `inactive`, `sort` | решение владельца (деактивация вместо удаления) |

### 1.3. Что НЕ меняется

**[ФАКТ/АРХ]** Не меняются: `line_fact`, `line_mark`, `customer_order`, `shipment`, `return_order`,
`work_order`, `invoice`, `stock_move` (структура), `stock_balance`, `audit_log` (структура),
все справочники кроме `car`/`payment_form`, `app_user`, `idempotency_key`, `scheduled_job*`.
Складской контур «`stock_move` → `stock_balance` как источник остатка» сохраняется без изменений.

---

## 2. `supplier_order_line`

| Поле | Тип | NULL | Default | Ключи/ограничения | Источник |
|---|---|---|---|---|---|
| `id` | uuid | NOT NULL | `gen_random_uuid()` | **PK** | `[АРХ]` образец `line` |
| `supplier_order_id` | uuid | NOT NULL | — | **FK** → `supplier_order(id)` ON DELETE CASCADE; индекс | `[БТ §1.1.2]` |
| `line_id` | uuid | NOT NULL | — | **FK** → `line(id)` ON DELETE RESTRICT; **UNIQUE** | `[БТ §1.1.1]`, `[АРХ]` строки заказа — это `line` |
| `ordered_qty` | numeric(10,2) | NOT NULL | — | **CHECK > 0** | `[БТ §1.2.8]` снимок первоначального количества |
| `confirmed_qty` | numeric(10,2) | NOT NULL | `0` | **CHECK ≥ 0** и `≤ ordered_qty` | `[БТ §1.2.7-8]` проекция |
| `refused_qty` | numeric(10,2) | NOT NULL | `0` | **CHECK ≥ 0** и `≤ ordered_qty` | `[БТ §1.2.3]` проекция |
| `delivered_qty` | numeric(10,2) | NOT NULL | `0` | **CHECK ≥ 0** и `≤ confirmed_qty` | `[БТ §1.3.8]` проекция |
| `due_date` | date | NULL | — | индекс частичный `WHERE closed_at IS NULL` | `[БТ §2.1.1]`, `[БТ §2.2.5]` |
| `state` | text | NOT NULL | `'awaiting_confirmation'` | **CHECK** по перечню (см. ниже) | `[БТ §1.1.2]` проекция |
| `closed_at` | timestamptz | NULL | — | — | `[БТ §4.1.2]` проекция |
| `version` | integer | NOT NULL | `1` | — | `[АРХ]` оптимистическая блокировка |
| `created_at` | timestamptz | NOT NULL | `now()` | — | `[АРХ]` |
| `updated_at` | timestamptz | NOT NULL | `now()` | — | `[АРХ]` |

```sql
CREATE TABLE supplier_order_line (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_order_id uuid NOT NULL REFERENCES supplier_order(id) ON DELETE CASCADE,
  line_id           uuid NOT NULL REFERENCES line(id) ON DELETE RESTRICT,
  ordered_qty       numeric(10,2) NOT NULL CHECK (ordered_qty > 0),
  confirmed_qty     numeric(10,2) NOT NULL DEFAULT 0 CHECK (confirmed_qty >= 0),
  refused_qty       numeric(10,2) NOT NULL DEFAULT 0 CHECK (refused_qty  >= 0),
  delivered_qty     numeric(10,2) NOT NULL DEFAULT 0 CHECK (delivered_qty >= 0),
  due_date          date,
  state             text NOT NULL DEFAULT 'awaiting_confirmation',
  closed_at         timestamptz,
  version           integer NOT NULL DEFAULT 1,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (line_id),
  CONSTRAINT supplier_order_line_confirmed_le_ordered CHECK (confirmed_qty <= ordered_qty),
  CONSTRAINT supplier_order_line_refused_le_ordered   CHECK (refused_qty   <= ordered_qty),
  CONSTRAINT supplier_order_line_delivered_le_confirm CHECK (delivered_qty <= confirmed_qty),
  CONSTRAINT supplier_order_line_state_chk CHECK (state IN
    ('awaiting_confirmation','partially_confirmed','confirmed',
     'partially_delivered','delivered','closed'))
);
CREATE INDEX supplier_order_line_order_idx ON supplier_order_line (supplier_order_id);
CREATE INDEX supplier_order_line_due_idx   ON supplier_order_line (due_date) WHERE closed_at IS NULL;
```

**Почему CHECK `confirmed_qty ≤ ordered_qty` корректен, несмотря на повторные подтверждения:**
в примере `[БТ §1.2]` (100 → отказ 30 → повторное подтверждение 20) **чистое** обязательство равно
90 ≤ 100. Ограничение накладывается на **чистое** обязательство, а не на сумму подтверждений
(120). Это прямое следствие примера БТ; неоднозначность формулировки §1.2.8 вынесена в Q-31.

**Обращение со снимком `ordered_qty`** `[ПРЕДЛ]`: количество фиксируется в момент отправки заказа
(`sent`). Если строка заказа покупателя изменится позже, обязательство не пересчитывается —
`[БТ §4.4]` «состав заказа фиксируется». Это защищает сверку «подтверждено ≤ заказано» от
редактирования `line.quantity`.

---

## 3. `supplier_order_event`

### 3.1. Назначение

Единственный источник истины по обязательству и единственная лента истории строки
`[БТ §1.2.7]`, `[БТ §3.1]`. Только INSERT: изменение и удаление запрещены
`[БТ §1.2.2]`, `[БТ §3.3.1]`.

| Поле | Тип | NULL | Default | Ключи/ограничения | Источник |
|---|---|---|---|---|---|
| `id` | uuid | NOT NULL | `gen_random_uuid()` | **PK** | `[АРХ]` |
| `supplier_order_id` | uuid | NOT NULL | — | **FK** → `supplier_order(id)` ON DELETE RESTRICT; индекс `(supplier_order_id, at)` | `[БТ §5.2]` «документ» |
| `supplier_order_line_id` | uuid | NOT NULL | — | **FK** → `supplier_order_line(id)` ON DELETE RESTRICT; индекс `(supplier_order_line_id, at)` | `[БТ §1.1.1]` |
| `kind` | text | NOT NULL | — | **CHECK** по перечню | `[БТ §1.2]`, `[БТ §2.2]`, `[БТ §3.3]` |
| `qty` | numeric(10,2) | NULL | — | **CHECK** по виду (см. ниже) | `[БТ §1.2.4]` |
| `due_date_old` | date | NULL | — | **CHECK** только для `due_date_change` | `[БТ §2.2.3]` |
| `due_date_new` | date | NULL | — | **CHECK** только для `due_date_change` | `[БТ §2.2.4]` |
| `reason` | text | NULL | — | **CHECK** обязателен для `refuse`, `short_delivery`, `due_date_change`, `correction` | `[БТ §1.2.4]`, `[БТ §2.2.4]`, `[БТ §3.3.3]` |
| `corrects_bucket` | text | NULL | — | только для `kind='correction'`; значения `confirmed`, `due_date`; **UNIQUE** частичный `(supplier_order_line_id, corrects_bucket)` | `[БТ §3.3.2]`, `[БТ §3.3.7]`, решение **№131 B** (задание 1.1) |
| `receipt_line_id` | uuid | NULL | — | **FK** → `receipt_line(id)` ON DELETE RESTRICT | `[БТ §1.3.2]` |
| `author_id` | uuid | NULL | — | — | `[БТ §1.1.4]`, `[БТ §3.3.4]` |
| `at` | timestamptz | NOT NULL | `now()` | индекс | `[БТ §1.1.4]` |

```sql
CREATE TABLE supplier_order_event (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_order_id      uuid NOT NULL REFERENCES supplier_order(id)      ON DELETE RESTRICT,
  supplier_order_line_id uuid REFERENCES supplier_order_line(id) ON DELETE RESTRICT, -- NULL только для kind='cancel' (задание 1.2)
  kind                   text NOT NULL,
  qty                    numeric(10,2),
  due_date_old           date,
  due_date_new           date,
  reason                 text,
  corrects_bucket         text,                 -- задание 1.1: ссылки на исходное событие НЕТ (решение №131 B)
  receipt_line_id        uuid REFERENCES receipt_line(id)         ON DELETE RESTRICT,
  author_id              uuid,
  at                     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT supplier_order_event_kind_chk CHECK (kind IN
    ('confirm','refuse','reconfirm','delivery','short_delivery','due_date_change','correction','opening','cancel')),
  CONSTRAINT supplier_order_event_qty_chk CHECK (
       (kind IN ('confirm','refuse','reconfirm','delivery','short_delivery') AND qty > 0)
    OR (kind = 'correction' AND qty IS NOT NULL AND qty <> 0)
    OR (kind IN ('due_date_change','opening','cancel') AND qty IS NULL)),
  CONSTRAINT supplier_order_event_due_chk CHECK (
       kind <> 'due_date_change' OR (due_date_new IS NOT NULL AND reason IS NOT NULL)),
  CONSTRAINT supplier_order_event_correction_chk CHECK (
       kind <> 'correction' OR (corrects_bucket IS NOT NULL AND reason IS NOT NULL)),
  CONSTRAINT supplier_order_event_bucket_chk CHECK (
       corrects_bucket IS NULL OR (kind = 'correction' AND corrects_bucket IN ('confirmed','due_date'))),
  CONSTRAINT supplier_order_event_delivery_chk CHECK (
       kind <> 'delivery' OR receipt_line_id IS NOT NULL),
  CONSTRAINT supplier_order_event_reason_chk CHECK (
       kind NOT IN ('refuse','short_delivery','cancel') OR reason IS NOT NULL),
  CONSTRAINT supplier_order_event_scope_chk CHECK (
       (kind = 'cancel') = (supplier_order_line_id IS NULL))
);
-- задание 1.1: ограничение «одна коррекция» перенесено с события на КОРЗИНУ строки
CREATE UNIQUE INDEX supplier_order_event_correction_uniq
  ON supplier_order_event (supplier_order_line_id, corrects_bucket) WHERE kind = 'correction';
-- задание 1.2: не более одной отмены на заказ (решение №150)
CREATE UNIQUE INDEX supplier_order_event_cancel_uniq
  ON supplier_order_event (supplier_order_id) WHERE kind = 'cancel';
CREATE INDEX supplier_order_event_line_idx  ON supplier_order_event (supplier_order_line_id, at);
CREATE INDEX supplier_order_event_order_idx ON supplier_order_event (supplier_order_id, at);
```

### 3.2. Семантика `qty` по видам

| `kind` | Знак `qty` | Что означает | Влияние на проекцию |
|---|---|---|---|
| `confirm` | `> 0` | подтверждено поставщиком | `confirmed_qty += qty` |
| `reconfirm` | `> 0` | подтверждено после отказа | `confirmed_qty += qty` |
| `refuse` | `> 0` | отказ по количеству | `confirmed_qty −= qty`, `refused_qty += qty` |
| `delivery` | `> 0` | поставлено фактически | `delivered_qty += qty` |
| `short_delivery` | `> 0` | зафиксирован факт недопоставки | **не меняет** `[БТ §1.3.3-4]` |
| `due_date_change` | `NULL` | перенос срока | не меняет количества; `due_date = due_date_new` |
| `correction` | `≠ 0` (знак) | компенсация ошибки в корзине строки | применяется к корзине `corrects_bucket` (`confirmed` \| `due_date`); ссылки на событие нет (см. `04-business-invariants.md` §6) |
| `cancel` | `NULL` | **отмена отправленного заказа** (уровень заказа, `line_id IS NULL`) | `supplier_order.status = 'cancelled'`; проекции строк **не меняются**; строки без поставок → `cancelled` (см. §3.7) |
| `opening` | `NULL` | **миграционное** вскрытие начального состояния (только при переносе legacy-данных) | задаёт начальные `confirmed_qty`/`delivered_qty` одной записью; бизнес-действием не создаётся |

**[ВЫВОД] Зачем `opening`.** Существующие заказы поставщику имеют документное подтверждение
(`src/supplier-orders-flow.ts:101-110`) и, возможно, проведённые приёмки, но **ни одного события**
в новой модели. Если проекции заполнить напрямую, нарушится инвариант INV-02 «проекция = сумма
событий». Поэтому перенос оформляется одной записью `opening` на строку: она фиксирует начальные
значения, остаётся неизменяемой и видна в ленте как «начальное состояние (перенос)». Правило
создания: только миграцией, только один раз на строку; иных способов создать `opening` нет
(`04-business-invariants.md` §6.3).

**[ПРЕДЛ] Что можно корректировать (после задания 1.1 — по корзинам).** `correction` допускается
для корзин `confirmed` (ошибка в подтверждённом количестве, независимо от того, каким событием оно
создано) и `due_date` (ошибка в сроке). Для поставленного количества (`delivery`) корректировка
**запрещена**: поставка уже создала `stock_move(kind='receipt')`, и её отмена
изменила бы остаток в обход складского контура `[АРХ]`; исправление ошибочного поступления
выполняется новым документом `[БТ §5.2.6]`. Следствие: `delivered_qty` может только расти —
вынесено в Q-29.

### 3.3. Неизменяемость

```sql
CREATE OR REPLACE FUNCTION supplier_order_event_immutable() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'События заказа только дополняются: изменение и удаление запрещены';
END $$;                                            -- [БТ §1.2.2], [БТ §3.3.1]

CREATE TRIGGER supplier_order_event_no_change
  BEFORE UPDATE OR DELETE ON supplier_order_event
  FOR EACH ROW EXECUTE FUNCTION supplier_order_event_immutable();

CREATE OR REPLACE FUNCTION supplier_order_event_no_truncate() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('app.event_maintenance', true) = 'on' THEN RETURN NULL; END IF;
  RAISE EXCEPTION 'События заказа только дополняются: очистка запрещена';
END $$;

CREATE TRIGGER supplier_order_event_no_truncate
  BEFORE TRUNCATE ON supplier_order_event
  FOR EACH STATEMENT EXECUTE FUNCTION supplier_order_event_no_truncate();
```

**[АРХ]** Оба триггера — **стражи**, они не меняют бизнес-данные; это точно та же конструкция,
что уже применена к `audit_log` (`db/migrations/0033_audit_immutable.sql:11-21`,
`0034_audit_no_truncate.sql:16-29`) и не нарушает правило «триггеров с бизнес-логикой нет».

---

### 3.4. Авторство событий (задание 1.6)

**[ФАКТ]** В текущей модели поле объявлено как `author_id uuid,` — **NULL разрешён**
(§3.1, строка `author_id`), в таблице полей §2 — «`author_id` | uuid | **NULL**».
Основание в документе: `[БТ §1.1.4]`, `[БТ §3.3.4]` — автор события отображается в истории.

**Предлагаемое правило `[ПРЕДЛ]` (Q-66):**

| Вид события | Автор | Обоснование |
|---|---|---|
| `opening` | **NULL** — техническое событие миграции, исполнителя нет | ADR-10; создаётся только миграцией, через API недоступно (§3.2) |
| `confirm`, `reconfirm` | **NOT NULL** | `[БТ §1.1.4]` — «сохраняются дата, время, автор» |
| `refuse` | **NOT NULL** | `[БТ §1.2.4]`, `[БТ §3.3.4]` — причина и автор отказа в истории |
| `short_delivery`, `due_date_change` | **NOT NULL** | `[БТ §2.2.4]`, `[БТ §3.1]` — автор действия в ленте |
| `correction` | **NOT NULL** — автор корректировки | `[БТ §3.3.4]`; автор исправляемого события сохраняется, событие неизменяемо |
| `delivery` | **NOT NULL** — автор = пользователь, проведший поступление | `[БТ §1.3.2]`; **[ФАКТ]** фонового проведения нет: `src/jobs.ts` не содержит операций с `receipt` |

```sql
-- добавляется к §3.1
CONSTRAINT supplier_order_event_author_chk
  CHECK ((kind = 'opening') = (author_id IS NULL))
```

**Дополнительные правила (предложение):**

1. `author_id` берётся **исключительно из сессии** (`src/auth.ts:67-77`), а не из тела запроса:
   в API-схемах поле `authorId` не принимается — подделать авторство клиент не может.
2. Пользовательские операции без установленной сессии невозможны (401), поэтому «анонимных»
   бизнес-событий не существует по построению.
3. Если владелец потребует авторство и для `opening` (например, служебная учётная запись
   миграции), потребуется отдельное решение — **Q-66**; в текущем предложении `opening`
   остаётся без автора, но и без права участия в бизнес-расчётах, кроме начальных значений.

**[ВЫВОД]** Обязательность авторства для пользовательских операций обеспечивается **двумя**
механизмами: CHECK в БД (последняя линия защиты) и получением автора из сессии (первая линия).
Техническое событие `opening` — единственное исключение, и оно помечено признаком вида, а не
«пустым автором у обычного события».

### 3.5. Статус правила «согласование проводит документ»

> ⚠ **[СТАТУС: НЕ УТВЕРЖДЕНО — Q-30]** Правило «согласование излишка **проводит** документ в той же
> транзакции» является **предложением** (§4.1 ниже, `[ПРЕДЛ]` Q-30) и **не должно реализовываться**
> до решения владельца по Q-30 (`11-decisions-required.md` §3.17). Альтернатива — два шага
> (согласовать, затем провести). Проверка по заданию 1.6: во всех документах это утверждение
> сопровождается пометкой `[ПРЕДЛ]` и ссылкой на Q-30 либо раскрыто как развилка.

### 3.6. Корректировка без прямой ссылки на исходное событие (задание 1.1)

**Основание:** задание 1.1; решение **№131 B** — корректировка **не привязывается** к конкретному
исходному событию; решение **№134** — сама корректировка повторно не корректируется;
`[БТ §3.3.5]` — ссылка на исходное событие «не обязательна»; `[БТ §3.3.7]` — «одну ошибочную
запись можно скорректировать только один раз».

**Что изменено:** поле `corrects_event_id` (FK на `supplier_order_event`) **удалено из модели**.
Вместо него — `corrects_bucket` (`confirmed` | `due_date`): признак того, **какую величину**
компенсирует корректировка, а не какое событие.

| Аспект | Было | Стало |
|---|---|---|
| Ссылка на событие | `corrects_event_id`, FK, обязательна | **отсутствует** |
| Ограничение «одна коррекция» | частичный UNIQUE по `corrects_event_id` | частичный UNIQUE `(supplier_order_line_id, corrects_bucket) WHERE kind='correction'` |
| Решение №134 (корректировка не корректируется) | проверка в обработчике («корректируемое — не `correction`») | выполняется **структурно**: корректировки не адресуемы, адресовать нечего |
| Гранулярность ограничения | одна коррекция **на событие** | одна коррекция **на корзину строки** |
| Число FK в таблице событий | 4 | **3** (`supplier_order_id`, `supplier_order_line_id`, `receipt_line_id`) |

**[ВЫВОД] Честное ограничение механизма.** Без признака, различающего корректируемые записи, «одна
коррекция на запись» механически невыразима: СУБД не отличит «вторую коррекцию той же ошибки» от
«коррекцию другой ошибки». Поэтому введён **минимальный различитель — корзина**, а не ссылка на
событие. Следствие: если на строке ошибочны два разных подтверждения (`confirm 100` и
`reconfirm 20`), исправить их можно только **суммарно, одной** коррекцией корзины `confirmed`.

**Технические варианты** (задание 1.1 требует обозначить их отдельно):

| # | Механизм | Плюсы | Минусы | Статус |
|---|---|---|---|---|
| **V1** | **Корзина** `corrects_bucket` + частичный UNIQUE `(строка, корзина)` | Ссылки на событие нет — решение №131 B соблюдено буквально; ограничение обеспечивает БД; просто | Одна коррекция на корзину, а не на конкретную запись | **принят в проекте**; требует подтверждения — **Q-67** |
| **V2** | Технический указатель остаётся в БД, но **не** принимается от клиента и **не** отображается: сервер сам определяет корректируемое событие (последнее в корзине) | Точная гранулярность «одна коррекция на запись» | Поле-ссылка физически существует — буквальное прочтение №131 B может считаться нарушенным | альтернатива |
| **V3** | Одна коррекция **на строку**: `UNIQUE (supplier_order_line_id) WHERE kind='correction'` | Максимально просто | Нельзя исправить и количество, и срок на одной строке | отклонён как слишком узкий |
| **V4** | Механического ограничения нет: только причина, автор и лента | Ничего не менять | Противоречит `[БТ §3.3.7]` | отклонён |

**[ПРЕДЛ] Q-67:** подтвердить V1 либо выбрать V2, если требуется точность «одна коррекция на
конкретную запись».

**Затронутые документы** (обновлены в этом же задании): `04` §6.1 и INV-10 · `07` §4.7 и §4.1 ·
`08` форма M-7 · `05` A-07 · `01` ER и V-6 · `10` MOD-20/21 · `12` трассировка.

### 3.7. Отмена отправленного заказа (задание 1.2)

**Основание:** задание 1.2; решение **№150** (отмена отправленного заказа согласована отдельно); `[БТ §4.2]`.

**[ФАКТ] Было:** отмена выражалась только сменой `supplier_order.status` и записью в `audit_log` —
то есть смешивалась с техническим журналом и не оставляла бизнес-события. Событие уровня заказа
было невозможно: `supplier_order_line_id` объявлялся `NOT NULL`.

**Стало:** отмена — **самостоятельное бизнес-событие** `cancel` уровня заказа.

| Аспект | Решение |
|---|---|
| Уровень события | заказ: `supplier_order_line_id IS NULL` (CHECK `(kind='cancel') = (line_id IS NULL)`) |
| Причина | **обязательна** — CHECK `supplier_order_event_reason_chk` |
| Автор и время | `author_id` (из сессии, §3.4), `at` — автоматически |
| Кратность | не более одной отмены на заказ — частичный UNIQUE `supplier_order_event_cancel_uniq` |
| Проекции строк | **не меняются**: отмена не отказ и не поставка |
| Состояние заказа | `supplier_order.status = 'cancelled'` — терминальное |
| Состояние строк | строки без поставок → `cancelled` (`03` §1.2, приоритет выше остальных) |
| Строки с поставками | отмена **запрещена** — 409 `order_has_deliveries` (Q-40); случай «отмена с поставками» — Q-59 |
| События после отмены | запрещены — 409 `order_cancelled` (V-7) |
| Журнал | `audit_log` дополнительно фиксирует смену статуса как технический след; **источник истины — бизнес-событие**. Реализовывать отмену одной записью в журнал **запрещено** заданием 1.2 |
| История | событие хранится в `supplier_order_event` и отображается в карточке заказа (причина, автор, время) |

**[ФАКТ] Решение №151 B сохраняется без изменений.** Переоформление заказа (O-09) создаёт **новый
независимый** заказ; старый автоматически **не отменяется** и остаётся открытым до явной отмены или
выполнения обязательств `[БТ §4.2.4]`, `[БТ §4.3.7]`. Связь между заказами не создаётся.

## 4. Поступление: `receipt` (изменения) и `receipt_line` (новая)

### 4.1. Изменения `receipt`

| Поле | Тип | NULL | Default | Ограничение | Источник |
|---|---|---|---|---|---|
| `is_excess` | boolean | NOT NULL | `false` | — | `[БТ §5.1.2]` |
| `approval_status` | text | NOT NULL | `'not_required'` | **CHECK** по перечню | `[БТ §5.2.1]` |
| `approved_by_id` | uuid | NULL | — | **CHECK** обязателен при `approved` | `[БТ §5.4.3]` |
| `approved_at` | timestamptz | NULL | — | **CHECK** обязателен при `approved` | `[БТ §5.4.3]` |
| `reject_reason` | text | NULL | — | **CHECK** обязателен при `rejected` | `[БТ §5.2.2]` |
| `posted_at` | timestamptz | NULL | — | — | `[АРХ]` симметрия с `posted` |

```sql
ALTER TABLE receipt ADD COLUMN is_excess      boolean     NOT NULL DEFAULT false;
ALTER TABLE receipt ADD COLUMN approval_status text       NOT NULL DEFAULT 'not_required';
ALTER TABLE receipt ADD COLUMN approved_by_id uuid;
ALTER TABLE receipt ADD COLUMN approved_at    timestamptz;
ALTER TABLE receipt ADD COLUMN reject_reason  text;
ALTER TABLE receipt ADD COLUMN posted_at      timestamptz;

ALTER TABLE receipt ADD CONSTRAINT receipt_approval_status_chk CHECK (approval_status IN
  ('not_required','pending','approved','rejected'));
ALTER TABLE receipt ADD CONSTRAINT receipt_excess_needs_approval_chk CHECK (
  NOT is_excess OR approval_status <> 'not_required');          -- [БТ §5.1.5]
ALTER TABLE receipt ADD CONSTRAINT receipt_rejected_reason_chk CHECK (
  approval_status <> 'rejected' OR reject_reason IS NOT NULL);   -- [БТ §5.2.2]
ALTER TABLE receipt ADD CONSTRAINT receipt_approved_fields_chk CHECK (
  approval_status <> 'approved' OR (approved_by_id IS NOT NULL AND approved_at IS NOT NULL));
ALTER TABLE receipt ADD CONSTRAINT receipt_approved_is_posted_chk CHECK (
  approval_status <> 'approved' OR posted);                      -- [БТ §5.2.5]
ALTER TABLE receipt ADD CONSTRAINT receipt_rejected_not_posted_chk CHECK (
  approval_status <> 'rejected' OR NOT posted);                  -- [БТ §5.2.3]
```

**[ПРЕДЛ] Согласование и проведение — одно действие.** `[БТ §5.2.4-5]` «После согласования
отменить согласование нельзя. Согласованный документ неизменяемый» + `[БТ §5.2.3]` «Отклонённое
поступление не включается в складской учёт». Отсюда: согласование излишка **проводит** документ в
той же транзакции, а `approved` делает документ полностью неизменяемым (триггер ниже, без
исключений для `posted`). Альтернатива (согласование и проведение — разные шаги) вынесена в Q-30.

### 4.2. `receipt_line`

| Поле | Тип | NULL | Default | Ключи/ограничения | Источник |
|---|---|---|---|---|---|
| `id` | uuid | NOT NULL | `gen_random_uuid()` | **PK** | `[АРХ]` |
| `receipt_id` | uuid | NOT NULL | — | **FK** → `receipt(id)` ON DELETE CASCADE; индекс | `[АРХ]` |
| `nomenclature_id` | uuid | NOT NULL | — | **FK** → `nomenclature(id)` ON DELETE RESTRICT | `[БТ §5.1.2]` излишек может быть без строки заказа |
| `line_id` | uuid | NULL | — | **FK** → `line(id)` ON DELETE RESTRICT; **UNIQUE**(`receipt_id`,`line_id`) | `[БТ §1.3.6]` |
| `supplier_order_line_id` | uuid | NULL | — | **FK** → `supplier_order_line(id)` ON DELETE RESTRICT; индекс | `[БТ §1.3.6]` |
| `qty` | numeric(10,2) | NOT NULL | — | **CHECK > 0** | `[БТ §1.3.2]` количество обязательно |
| `price` | numeric(15,2) | NULL | — | — | `[АРХ]` цена прихода для расчётов |
| `warehouse_id` | uuid | NULL | — | — | `[АРХ]` место размещения |
| `cell_id` | uuid | NULL | — | — | `[АРХ]` |
| `batch_id` | uuid | NULL | — | — | `[АРХ]` |
| `comment` | text | NULL | — | — | `[АРХ]` |
| `created_at` | timestamptz | NOT NULL | `now()` | — | `[АРХ]` |

```sql
CREATE TABLE receipt_line (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_id             uuid NOT NULL REFERENCES receipt(id) ON DELETE CASCADE,
  nomenclature_id        uuid NOT NULL REFERENCES nomenclature(id) ON DELETE RESTRICT,
  line_id                uuid REFERENCES line(id) ON DELETE RESTRICT,
  supplier_order_line_id uuid REFERENCES supplier_order_line(id) ON DELETE RESTRICT,
  qty                    numeric(10,2) NOT NULL CHECK (qty > 0),
  price                  numeric(15,2),
  warehouse_id           uuid, cell_id uuid, batch_id uuid,
  comment                text,
  created_at             timestamptz NOT NULL DEFAULT now(),
  UNIQUE (receipt_id, line_id)
);
CREATE INDEX receipt_line_receipt_idx ON receipt_line (receipt_id);
CREATE INDEX receipt_line_sol_idx     ON receipt_line (supplier_order_line_id);
```

**Правило заполнения (проверяется обработчиком, не БД):**
обычное поступление (`is_excess = false`) → `line_id` и `supplier_order_line_id` заполнены;
излишек (`is_excess = true`) → `supplier_order_line_id IS NULL`, `line_id` может быть NULL,
`warehouse_id` обязателен `[БТ §5.1.3]`.

**[ВЫВОД]** Межтабличных CHECK в PostgreSQL нет, поэтому это правило живёт в обработчике под
транзакцией и покрывается тестом INV-05 (`10-target-test-matrix.md`). Дублирующая проверка
в БД потребовала бы триггера с бизнес-логикой — запрещено `[АРХ]`.

### 4.3. Неизменяемость согласованного

```sql
CREATE OR REPLACE FUNCTION receipt_approved_immutable() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Согласованное поступление излишка неизменяемо';
END $$;                                        -- [БТ §5.2.5]

CREATE TRIGGER receipt_approved_no_change
  BEFORE UPDATE OR DELETE ON receipt
  FOR EACH ROW WHEN (OLD.approval_status = 'approved')
  EXECUTE FUNCTION receipt_approved_immutable();
```

**[ВЫВОД]** Отклонённый документ защищается **приложением**, а не триггером: `[БТ §5.3.1]`
запрещает удаление, но `[БТ §5.3.2]` запрещает и повторную отправку; при этом запрет удаления —
правило доступа (`data.delete` + состояние), а не неизменяемость полей. Тест INV-08.

---

## 5. `document_lock`

| Поле | Тип | NULL | Default | Ключи/ограничения | Источник |
|---|---|---|---|---|---|
| `document_kind` | text | NOT NULL | — | **PK (составной)**; **CHECK** по перечню | `[БТ §7.1]` |
| `document_id` | uuid | NOT NULL | — | **PK (составной)** | `[БТ §7.1]` |
| `admin_id` | uuid | NOT NULL | — | **UNIQUE** | `[БТ §7.2.1]` один документ на администратора |
| `session_id` | uuid | NOT NULL | — | индекс | `[БТ §7.3.1]` привязка к серверному сеансу |
| `acquired_at` | timestamptz | NOT NULL | `now()` | — | `[БТ §7.1.1]` |
| `heartbeat_at` | timestamptz | NULL | — | — | диагностика `[ПРЕДЛ]` (не основание для снятия) |

```sql
CREATE UNLOGGED TABLE document_lock (
  document_kind text NOT NULL,
  document_id   uuid NOT NULL,
  admin_id      uuid NOT NULL,
  session_id    uuid NOT NULL,
  acquired_at   timestamptz NOT NULL DEFAULT now(),
  heartbeat_at  timestamptz,
  PRIMARY KEY (document_kind, document_id),
  UNIQUE (admin_id),
  CONSTRAINT document_lock_kind_chk CHECK (document_kind IN ('receipt_excess'))
);
```

**[ОГР] `UNLOGGED` выбран осознанно:** `[БТ §7.4.6]` «при перезапуске сервера все технические
блокировки автоматически сбрасываются». UNLOGGED-таблица очищается при сбое и перезапуске — это
требуемая семантика, а не побочный эффект. Дополнительно сервер выполняет `DELETE FROM
document_lock` при старте (чистый перезапуск без сбоя).

**[ВЫВОД]** Ограничения БД делают невозможными обе гонки: два администратора на один документ
(`PRIMARY KEY`) и один администратор на два документа (`UNIQUE (admin_id)`). Прикладной код не
может нарушить правило даже при ошибке. Полная проработка — `06-document-locking.md`.

**`session_id` `[ПРЕДЛ]`:** в существующей сессии (`src/session.ts:14`, `:57-65`) идентификатора
сеанса нет — payload это `userId:role:until`. Предлагается добавить `sid` (uuid), генерируемый на
входе. Альтернатива без изменения формата куки — хранить `sha256` значения куки. Выбор в Q-32.

---

## 6. Ранее утверждённые решения владельца

### 6.1. `line` — новые связи

```sql
ALTER TABLE line ADD COLUMN car_id  uuid REFERENCES car(id) ON DELETE SET NULL;
ALTER TABLE line ADD COLUMN payment_form_id uuid REFERENCES payment_form(id) ON DELETE RESTRICT;
ALTER TABLE line ADD COLUMN expected_delivery_date date;
ALTER TABLE line ADD COLUMN expected_delivery_source text;
ALTER TABLE line ADD CONSTRAINT line_expected_delivery_source_chk CHECK (
  expected_delivery_source IS NULL OR expected_delivery_source IN ('manual','offer','supplier_order'));
CREATE INDEX line_car_idx          ON line (car_id);
CREATE INDEX line_payment_form_idx ON line (payment_form_id);
CREATE INDEX line_expected_delivery_idx ON line (expected_delivery_date);
```

**[ОГР] Конфликт:** `line` получает 4 новые колонки, что нарушает закрытый список добавлений
(`tests/unit/schema.test.ts:52-61` — ровно 9) и метрику «`line` ≤ 37 столбцов»
(`../prototype-spec.md:519-523`). Расширение списка **требует утверждения владельца** (Q-20
предыдущего этапа; здесь Q-33). Альтернатива — сателлиты 1:1 (`line_vehicle`, `line_payment`,
`line_delivery`), сохраняющие число колонок `line`, отклонена как порождающая JOIN-лавину
(обоснование — `13-architecture-decisions.md`, ADR-05).

### 6.2. `car` и `payment_form`

```sql
ALTER TABLE car ADD COLUMN plate_norm text;
ALTER TABLE car ADD COLUMN vin_norm   text;
CREATE UNIQUE INDEX car_plate_norm_uniq ON car (plate_norm)
  WHERE plate_norm IS NOT NULL AND deleted_at IS NULL;
CREATE UNIQUE INDEX car_vin_norm_uniq   ON car (vin_norm)
  WHERE vin_norm IS NOT NULL AND deleted_at IS NULL;
ALTER TABLE payment_form ADD COLUMN inactive boolean NOT NULL DEFAULT false;
ALTER TABLE payment_form ADD COLUMN sort     integer NOT NULL DEFAULT 0;
CREATE INDEX payment_form_active_idx ON payment_form (inactive, sort);
```

### 6.3. УПД: `upd`, `upd_line`

```sql
CREATE TABLE upd (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number text NOT NULL,
  date   date NOT NULL,
  kind   text NOT NULL DEFAULT 'incoming',
  status text NOT NULL DEFAULT 'draft',
  supplier_id uuid, organization_id uuid, contract_id uuid,
  supplier_order_id uuid, receipt_id uuid,
  amount numeric(15,2), comment text, author_id uuid,
  posted_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CONSTRAINT upd_kind_chk   CHECK (kind IN ('incoming','outgoing')),
  CONSTRAINT upd_status_chk CHECK (status IN ('draft','posted','cancelled'))
);
CREATE UNIQUE INDEX upd_number_supplier_uniq ON upd (number, date, supplier_id)
  WHERE deleted_at IS NULL AND supplier_id IS NOT NULL;

CREATE TABLE upd_line (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  upd_id uuid NOT NULL REFERENCES upd(id) ON DELETE CASCADE,
  line_id uuid REFERENCES line(id) ON DELETE RESTRICT,
  qty numeric(10,2) NOT NULL CHECK (qty > 0),
  price numeric(15,2), amount numeric(15,2), comment text,
  UNIQUE (upd_id, line_id)
);
CREATE INDEX upd_line_upd_idx  ON upd_line (upd_id);
CREATE INDEX upd_line_line_idx ON upd_line (line_id);
```

**[ПРЕДЛ] Кардинальность УПД ↔ строка:** выбрана связь **M:N** через `upd_line` (одна строка
может входить в несколько УПД, один УПД может закрывать строки разных заказов) — это допускает
частичный УПД и объединение. Требует подтверждения: Q-34 (частичный УПД), Q-35 (объединение
заказов). Ограничение `UNIQUE (upd_id, line_id)` запрещает дубль строки внутри одного документа.

---

## 7. Представления целевой модели

### 7.1. `supplier_order_line_view` — обязательство и просрочка

```sql
CREATE OR REPLACE VIEW supplier_order_line_view AS
SELECT
  sol.id,
  sol.supplier_order_id,
  sol.line_id,
  sol.ordered_qty,
  sol.confirmed_qty,
  sol.refused_qty,
  sol.delivered_qty,
  (sol.confirmed_qty - sol.delivered_qty)                        AS outstanding_qty,
  sol.due_date,
  sol.state,
  sol.closed_at,
  (sol.closed_at IS NULL
     AND sol.due_date IS NOT NULL
     AND sol.due_date < current_date
     AND (sol.confirmed_qty - sol.delivered_qty) > 0)            AS is_overdue,
  sol.version,
  sol.updated_at
FROM supplier_order_line sol;
```

**[ВЫВОД] Просрочка не хранится** — вычисляется при чтении `[БТ §2.3.1]` «система автоматически
определяет просрочку». Отсутствие хранения исключает необходимость фоновых задач, которые
`[БТ §2.3.8]` запрещает.

### 7.2. `supplier_order_view` — вычисляемое состояние заказа

```sql
CREATE OR REPLACE VIEW supplier_order_view AS
SELECT
  so.id,
  so.number,
  so.date,
  so.sent_at,
  so.closed_at,
  CASE
    WHEN so.deleted_at IS NOT NULL THEN 'deleted'
    WHEN so.status = 'cancelled'   THEN 'cancelled'
    WHEN so.sent_at IS NULL        THEN 'new'
    WHEN so.closed_at IS NOT NULL  THEN 'closed'
    WHEN NOT EXISTS (SELECT 1 FROM supplier_order_line l
                      WHERE l.supplier_order_id = so.id
                        AND (l.confirmed_qty > 0 OR l.refused_qty > 0)) THEN 'sent'
    WHEN EXISTS (SELECT 1 FROM supplier_order_line l
                  WHERE l.supplier_order_id = so.id AND l.delivered_qty > 0) THEN 'partially_received'
    ELSE 'partially_confirmed'
  END AS state
FROM supplier_order so;
```

### 7.3. Изменения `line_view` `[ПРЕДЛ]`

Добавляются скалярные подзапросы (без JOIN к 1:N — правило против размножения строк,
`database-dictionary.md` §3.1):
`"supplierOrderDueDate"`, `"supplierOrderConfirmedQty"`, `"supplierOrderOutstandingQty"`,
`"supplierOrderOverdue"`, `"expectedDeliveryDate"`, `"paymentForm"`, `"updNumber"`, `"updDate"`.
Все — через `(SELECT … WHERE … = l.id)` или `LEFT JOIN` к 1:1 (`supplier_order_line`).
**[ОГР]** `extra_flag` (ранее выявленный пробел) добавляется одновременно.
Полный состав 58 колонок и правила выбора для 1:N — в `09-compatibility-impact.md` §6.

---

## 8. Восемь обязательных вопросов этапа

| # | Вопрос | Ответ проекта |
|---|---|---|
| 1 | **Где хранятся события** | `supplier_order_event` (append-only, 2 триггера-стража). Складские события остаются в `stock_move`, аудит правок — в `audit_log` |
| 2 | **Как рассчитывается текущее обязательство** | Проекция `supplier_order_line.confirmed_qty` = Σ`confirm` + Σ`reconfirm` − Σ`refuse` + Δ`correction`; пересчитывается в транзакции события; остаток `outstanding_qty = confirmed_qty − delivered_qty` вычисляется чтением (`04` §2-3) |
| 3 | **Как определяется просрочка** | Вычисление в `supplier_order_line_view.is_overdue`: `closed_at IS NULL AND due_date < current_date AND outstanding_qty > 0`; не хранится, уведомления не создаются `[БТ §2.3.7-8]` |
| 4 | **Как рассчитывается закрытие строки** | `closed_at` проставляется, когда `delivered_qty ≥ confirmed_qty` **и** `confirmed_qty + refused_qty ≥ ordered_qty` `[БТ §4.1.2]` |
| 5 | **Как определяется закрытие заказа** | `supplier_order.closed_at` проставляется автоматически, когда **все** строки имеют `closed_at IS NOT NULL`; ручное закрытие невозможно `[БТ §4.1.1, §4.1.4]` |
| 6 | **Как обеспечивается неизменяемость истории** | Триггеры `BEFORE UPDATE OR DELETE` и `BEFORE TRUNCATE` на `supplier_order_event`; для согласованного поступления — триггер на `receipt`; для журнала правок — существующие триггеры `audit_log` |
| 7 | **Как исключается приёмка сверх остатка** | Три уровня: ограничение поля в интерфейсе; проверка в обработчике `qty ≤ outstanding_qty` под `FOR UPDATE` на `supplier_order_line`; CHECK-и на `receipt_line`/`supplier_order_line`. Межтабличный инвариант в БД невозможен без триггера с бизнес-логикой (ADR-08) |
| 8 | **Как обеспечивается связь поступления с заказом и строкой** | `receipt_line.supplier_order_line_id` (NOT NULL для обычного поступления) + `receipt_line.line_id`; `UNIQUE (receipt_id, line_id)` запрещает две строки по одной позиции в документе; событие `delivery` ссылается на `receipt_line_id` `[БТ §1.3.6-7]` |

---

## 9. Индексы и ограничения: сводка новых объектов

| Объект | Тип | Таблица | Колонки |
|---|---|---|---|
| `supplier_order_line_order_idx` | index | `supplier_order_line` | `supplier_order_id` |
| `supplier_order_line_due_idx` | partial index | `supplier_order_line` | `due_date WHERE closed_at IS NULL` |
| `supplier_order_event_correction_uniq` | **unique partial** | `supplier_order_event` | `(supplier_order_line_id, corrects_bucket)` WHERE `kind='correction'` |
| `supplier_order_event_line_idx` | index | `supplier_order_event` | `(supplier_order_line_id, at)` |
| `supplier_order_event_order_idx` | index | `supplier_order_event` | `(supplier_order_id, at)` |
| `receipt_line_receipt_idx` / `receipt_line_sol_idx` | index | `receipt_line` | `receipt_id` / `supplier_order_line_id` |
| `receipt_line` UNIQUE | unique | `receipt_line` | `(receipt_id, line_id)` |
| `document_lock` PK / UNIQUE | pk / unique | `document_lock` | `(document_kind, document_id)` / `admin_id` |
| `car_plate_norm_uniq` / `car_vin_norm_uniq` | unique partial | `car` | `plate_norm` / `vin_norm` |
| `line_car_idx`, `line_payment_form_idx`, `line_expected_delivery_idx` | index | `line` | одноимённые |
| `upd_number_supplier_uniq` | unique partial | `upd` | `(number, date, supplier_id)` |
| `upd_line_line_idx` | index | `upd_line` | `line_id` |

**Новые FK: 13** (`supplier_order_line` ×2: `supplier_order_id`, `line_id`;
`supplier_order_event` ×3: `supplier_order_id`, `supplier_order_line_id`,
`receipt_line_id`; `receipt_line` ×4: `receipt_id`, `nomenclature_id`, `line_id`,
`supplier_order_line_id`; `upd_line` ×2: `upd_id`, `line_id`; `line` ×2: `car_id`,
`payment_form_id`; `document_lock` — 0).
**Новые CHECK: 28** — по таблицам: `supplier_order_line` 8, `supplier_order_event` 8,
`receipt` 6, `receipt_line` 1, `document_lock` 1, `upd` 2, `upd_line` 1, `line` 1.
**Новые уникальные объекты: 9** — `supplier_order_line UNIQUE(line_id)`,
`supplier_order_event_correction_uniq` (частичный), `receipt_line UNIQUE(receipt_id, line_id)`,
`document_lock PRIMARY KEY`, `document_lock UNIQUE(admin_id)`, `car_plate_norm_uniq`,
`car_vin_norm_uniq`, `upd_number_supplier_uniq`, `supplier_order_event_cancel_uniq`.
**Новые обычные индексы: 12.** **Новые триггеры: 3.**
**[ОГР]** Триггеров с бизнес-логикой по-прежнему **0**.

---

## 10. Удаления и переименования

**[ФАКТ]** В проекте **не предусмотрено ни одного удаления таблицы, колонки или ограничения** и
**ни одного переименования**. Обоснование: задание запрещает удалять существующие сущности ради
упрощения; совместимость с работающими модулями сохраняется (`09-compatibility-impact.md`).

Отдельно: `supplier_order.status` не удаляется, но **сужается смысл** значений
(`confirmed`/`received` переходят в вычисляемые) — это изменение семантики, требующее
согласования (Q-25, ADR-06).

---

## 11. Проверка Mermaid-совместимости и полноты

- ER-диаграмма: `02-target-er.mmd` (синтаксис проверен: `erDiagram`, связи с указанием
  кардинальности, блок комментариев `%%`).
- Автоматы: `03-state-machines.mmd`.
- Сопоставление «новое поле → правило БТ» приведено в каждой таблице колонкой «Источник».
- Полный перечень миграционных шагов — `02-migration-impact.md`.
