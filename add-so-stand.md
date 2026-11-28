# add-so-stand.md — переход от «регресс вокруг кода» к «тесты вперёд кода»

Документ отвечает на предложение «Проверка: готов ли стенд к TDD и прогноз первых трёх тестов».
**Направление верное, но шесть утверждений предложения расходятся с кодом** — их надо
исправить до старта, иначе T3 будет написан неверно и «позеленеет» на неправильной цепочке.

Все проверки ниже сделаны по репозиторию, ссылки — `файл:строка`.

---

## Часть 0. Вердикт

**Согласен:** стенд сейчас годится только для регресса, а для «тестов вперёд кода» нужны
изоляция БД, детерминированный сид, сброс между прогонами и снятие opt-in с мутаций.
Пять правок §2 предложения — по делу.

**Не согласен с шестью пунктами** (Часть 2). Два из них критичны: **цепочка T3 неверна**, и
**C21 сформулирован неверно** — блокера, из-за которого предложение откладывает T3, не существует.

**Хорошая новость:** работы меньше, чем в предложении. `testMarker` не нужен, правка сида под
C22 не нужна, второй PostgreSQL не нужен, `data-testid` в `/import` не нужны.

---

## Часть 1. Что в предложении верно (проверено)

| Утверждение | Проверка |
|---|---|
| Тестовая БД сейчас — та же, что у стенда | `VITAUTO_DB=…:5434/vitauto_app`; dev-стек поднимался именно на ней |
| `seed/demo-app.sql` не детерминирован | 154 строки вида, статусы распределены «как получилось»; фиксированных UUID нет |
| Мутации — opt-in, 18 тестов, 2 skip | `E2E_MUTATIONS=1`; skip честно называют причину (`paid`/`in_transit` исчерпаны) |
| Отметки живут на сервере и накапливаются | `arm.line.marked_by`; в `process-actions` есть `clearMarks` именно поэтому |
| Один стек на все 11 процессов мешает изоляции | подтверждено: `process-transitions` и `process-actions` уже мешали друг другу, лечится `--workers=1` |
| Нужен гейт «Red → Green» | `plan.md` §0.5 требует, механической проверки нет |
| Регресс-щит есть | `task e2e` → **111 passed, exit 0** |
| `manual-parity.spec.ts` — сверка инструкции и кода | 5 тестов: 48 кнопок, 45 узлов, 11 процессов, маршруты, расхождения |
| `process-actions` уже делает реальный переход | `reserve`: `in_work` 43→42, `reserve` 3→4 — подтверждено по API |
| 2 skip не спрятаны | сообщение: «нет строк ни в одном из статусов [paid, in_transit]» |

---

## Часть 2. Шесть исправлений к предложению

### 2.1. Цепочка T3 неверна: `happy` идёт **четырьмя разными механизмами**, а не переходами

В предложении:

```ts
{ transition: 'assembly', fromStatus: 'new',     toStatus: 'in_work' },   // ← невозможно
{ transition: 'reserve',  fromStatus: 'in_work', toStatus: 'reserve' },
{ transition: 'assembly', fromStatus: 'reserve', toStatus: 'assembly' },
```

Что не так:

1. **`assembly` из `new` невозможен.** `backend/internal/arm/matrix.go:452-454`: `assembly` разрешён
   из `reserve`, `to_stock`, `acceptance`, `ready_to_ship`, `return`. Из `new` — только `reserve`.
2. **`assembly` не даёт `in_work`.** `matrix.go:452` → `stAssembly`, то есть статус `assembly`.
   `in_work` — это «В работе», он вообще не цель ни одного перехода.
3. **В `happy` вообще нет перехода в `in_work`.** По модели `happy` начинается в `new` и уходит
   в `ordered` — а это **задание 1С**, не переход.

**Настоящая цепочка `happy`** (из `domain-model.json.scenarios` + карты экранов узлов):

| № | Узел | Статус после | Механизм в приложении | Кнопка / вызов |
|---|---|---|---|---|
| 1–2 | N1, M1 | `new` | загрузка листа | `/import` → **«Создать заказ (N)»** → `POST /sales/imports` |
| 3 | M2 | `new` | карточка строки | поле **Номенклатура** → **«Сохранить»** → `PATCH /lines/{id}` |
| 4 | M4 | `ordered` | **задание 1С** | **«В работе»** → `POST /sales/jobs` |
| 5 | P1 | `ordered` | 🔌 внешняя система | — |
| 6 | M7 | `paid` | **канбан снабжения** | `/lines/supply` → **«Оплачено»** → `POST /supply/status` |
| 7 | P2 | `in_transit` | канбан снабжения | **«В пути»** |
| 8 | K1 | `acceptance` | **переход** | **«Принять по УПД»** |
| 9 | K2 | `acceptance` | размещение | **«Разместить в ячейку»** |
| 10 | M8 | `acceptance` | ⚙️ авто | уведомление |
| 11 | M9 | `assembly` | переход | **«На комплектацию»** |
| 12 | K3 | `assembly` | печать | **«Сборочный лист»** |
| 13 | M11 | `ready_to_ship` | переход | **«Собрано»** |
| 14 | M12 | `ready_to_ship` | печать | **«Отгрузочная ведомость»** |
| 15 | K5 | `shipped` | задание 1С | **«В работе»** → `POST /sales/shipments` |
| 16 | N2a | `shipped` | 🔌 внешняя система | — |
| 17 | M15∥K7 | `closed` | переход + **галка** | **«Документ подписан оригинал»** → **«Закрыть»** |

**Следствие для T3:** это не «17 переходов», а проверка четырёх механизмов
(лист → задание → канбан → переходы). Это и делает T3 ценным: он проверяет **операторский
маршрут**, а не таблицу переходов. Но и сложнее: четыре разных способа действия.

### 2.2. C21 сформулирован неверно — блокера для T3 нет

Предложение: «**C21:** `reserve` из `in_work` сейчас **молча пропускается** сервером».

Это не так. **C21 — про `partially_ordered`, а не про `in_work`.** Проверено:

- модель и `LinesView.vue:530` разрешают `reserve` из `['new','in_work','partially_ordered']`;
- таблица бэкенда `matrix.go:451` — только `['new','in_work']`;
- **`in_work` есть в обеих таблицах**, поэтому `reserve` из «В работе» работает;
- расхождение только по `partially_ordered`: кнопку покажут, а `arm/lines.go:744-746` строку
  пропустит («из «partially_ordered» нельзя»).

**Доказательство работоспособности `reserve` из `in_work`** — прогон `process-actions.spec.ts`:
`in_work` 43 → 42, `reserve` 3 → 4. Тест `admin executes «Зарезервировать» (reserve) … and the
status really changes` зелёный.

**Следствие:** «решить C21 до T3» не требуется — `happy` идёт из `new`, а `new` есть в обеих
таблицах. C21 остаётся зафиксированным расхождением (`manual-app`/`process-actions`), но
**T3 не блокирует**.

### 2.3. C22 решается **кликом в UI**, а не правкой сида

Предложение: «В сиде ставить `signed_original = true` для `happy`».

Правка сида не нужна и вредна: она обошла бы то самое действие оператора, которое надо
проверить. Проверено:

- `docs/migration/ddd/domain-model.json`, колонка `doc_signed_original`:
  `{"field":"ДокументПодписанОригинал","dataType":"checkbox","writable":true}`,
  права админа по всем 15 статусам — `+++++++++++++++`;
- значит галка **доступна оператору** в списке/карточке;
- **важная деталь:** `arm/lines.go:458` — при установке галки сервер **снимает отметку**
  (`set = merge(set, unmark)`). То есть после «поставить галку» надо **отметить строку заново**,
  иначе переход `closed` не найдёт отмеченных строк и вернёт `nothing_marked`.

**Следствие для T3, шаг 17:** `поставить галку «Документ подписан оригинал»` → строка
разотмечена → `отметить заново` → **«Закрыть»**. Это ровно операторский сценарий.

### 2.4. `data-testid` в `/import` нет — и они не нужны

Предложение: «`[data-testid="tab-manual"]`, `[data-testid="create-order"]` — вероятно, есть
(проверить по `manual-app.spec.ts`)». **Их нет.** Проверено диагностикой: вкладки объявлены как
`role="tab"` (`ImportView.vue:110,121`), кнопка — `«Создать заказ (N)»` (`ImportView.vue:165-169`).

**Замена:** селекторы по роли и тексту, **0 правок `pwa/src`**:

```ts
await page.getByRole('tab', { name: 'Вставить вручную' }).click();
await page.getByRole('button', { name: /Создать заказ/ }).click();
```

Это уже работает в `manual-app.spec.ts` (тест `«/import»: … вкладки способа ввода` зелёный).

### 2.5. `testMarker` не нужен — маркер уже есть

Предложение: «`testMarker` … сейчас нет, это новая минимальная правка в `ImportView.vue`».

Правка не нужна, и это не «минимальная»: добавление поля в заказ — изменение домена.
Проверено: `POST /sales/imports` (`internal/api/handlers.go:315-330`) принимает
`{CustomerID, ContractID, Rows[]}` и **возвращает 201 с созданным заказом**; в теле строки
есть `ClientNumber` (`Rows[0].ClientNumber` уходит в `CreateOrder`).

**Замена:** тест задаёт **свой номер заказа клиента** (например `E2E-HAPPY-001`) и находит
заказ по нему. Это существующее поле, оно видно в списке и в API — маркер без правок кода.

### 2.6. Порт 5432 свободен: тестовая БД — на 5434, отдельной **базой**

Предложение: `VITAUTO_SO_DSN = postgres://…:5432/vitauto_so_stand`.

Проверено: **5432 свободен**, слушает только **5434** (PG стенда, `tools/stand.ps1 -PgPort 5434`).
Второго PostgreSQL нет, и поднимать его ради тестов не нужно.

**Замена:** тестовая БД — `vitauto_test` на **том же** PG 5434:

```powershell
$env:VITAUTO_DB = "postgres://postgres:postgres@127.0.0.1:5434/vitauto_test"
```

Изоляция достигается **именем базы**, а не портом. Это ровно то, что нужно: ручной стенд
(`vitauto_app`, порт 18180) и тесты (`vitauto_test`) не пересекаются.

### 2.7. `testSkip: …` — такой опции нет, и выражение сломано

Предложение:
```ts
testSkip: process.env.E2E_MUTATIONS !== '1' && process.env.TEST_STAND === '1' ? ... : ...,
```
В Playwright нет опции `testSkip`, а выражение синтаксически неполно.

**Замена:** условие остаётся в спеке, но меняется его смысл — `TEST_STAND=1` становится
**обязательным** признаком тестового стенда, а `E2E_MUTATIONS` уходит:

```ts
test.skip(process.env.TEST_STAND !== '1',
  'мутации выполняются только на тестовом стенде: TEST_STAND=1 (см. add-so-stand.md)');
```

`E2E_MUTATIONS` удаляется из `package.json` и `Taskfile.yml`, чтобы не было двух
переключателей с похожим смыслом.

---

## Часть 3. Пошаговый план

Дисциплина — как в `plan.md`/`e2e-plan.md`: тест-первым, обратимость, гейт на каждом шаге,
никаких правок «заодно». **Порядок обязателен: S1 → S2 → S3 → S4 разблокируют T1 → T2 → T3.**

### S1. Тестовая БД `vitauto_test` (2 ч)

**Goal.** Тесты работают на отдельной базе; ручной стенд не затронут.

**Files.** `tools/test-stand.ps1` (create), `.gitignore` (modify), `Taskfile.yml` (modify).

**Implementation.**
```powershell
# tools/test-stand.ps1
# 1) создаёт БД vitauto_test, если её нет
# 2) накатывает схему (тот же мигратор, что у стенда)
# 3) поднимает API на 18101 против vitauto_test
# 4) НЕ трогает vitauto_app и порт 18180
```

**Tests.** `test-stand.spec.ts` (новый, read-only):
- API тестового стенда отвечает `/api/v1/health` → `database: ok`;
- в тестовой БД **нет** строк ручного стенда: `GET /lines?view=sales` возвращает 0 строк.

**Gate S1.** Тест зелёный; `vitauto_app` не изменилась (проверить число строк до/после);
`task e2e` на **ручном** стенде по-прежнему 111 passed.

**Rollback.** Остановить API 18101, `drop database vitauto_test`.

---

### S2. Детерминированный сид для `happy` и `stock` (5 ч)

**Goal.** Каждый процесс начинается с известного состояния с фиксированными UUID.

**Files.** `seed/test/happy.sql`, `seed/test/stock.sql`, `seed/test/_reset.sql` (create).

**Implementation.** Только два процесса в первой итерации — как и предлагалось.

```sql
-- seed/test/happy.sql
-- happy: один заказ, одна строка в 'new', фиксированные UUID.
delete from arm.line      where id = 'aaaaaaaa-0000-0000-0000-000000000001';
delete from doc.customer_order where id = 'aaaaaaaa-0000-0000-0000-0000000000f1';
insert into doc.customer_order (id, number, customer_id, date, posted) values
  ('aaaaaaaa-0000-0000-0000-0000000000f1', 'TEST-HAPPY-001',
   '66666666-6666-6666-6666-666666666601', current_date, true);
insert into arm.line (id, customer_order_id, status, nomenclature_id, quantity, operation, order_date)
values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-0000000000f1',
        'new', '77777777-7777-7777-7777-777777777702', 1, 'sale', current_date);
```

**Правила сида:**
1. Фиксированные UUID — тест ссылается на конкретную строку, а не ищет «что-нибудь».
2. `delete` перед `insert` — сид **идемпотентен**.
3. Сид не ставит `signed_original` — эту галку ставит **тест** (см. 2.3).
4. Сид не ставит `marked` — отметки ставит тест.

**Tests.** `seed-deterministic.spec.ts` (T1, см. ниже) — пишется **до** сида.

**Gate S2.** T1 зелёный; повторный `resetTo('happy')` даёт то же число строк.

**Rollback.** `drop database vitauto_test` и пересоздать.

---

### S3. Фикстура сброса `resetTo(processId)` (3 ч)

**Goal.** Каждый спек начинается с известного состояния, независимо от предыдущего.

**Files.** `pwa/e2e/fixtures/seed.ts` (create), `pwa/playwright.config.ts` (modify — `TEST_DB`).

**Implementation.**
```ts
// pwa/e2e/fixtures/seed.ts
export const TEST_DB = process.env.VITAUTO_TEST_DB
  ?? 'postgres://postgres:postgres@127.0.0.1:5434/vitauto_test';

/** Привести тестовую БД к состоянию процесса. Идемпотентно. */
export async function resetTo(processId: string): Promise<void> {
  const file = `${REPO_ROOT}/seed/test/${processId}.sql`;
  if (!existsSync(file)) throw new Error(`нет сида процесса ${processId}: ${file}`);
  execFileSync('psql', [TEST_DB, '-v', 'ON_ERROR_STOP=1', '-f', file], { stdio: 'pipe' });
}

/** Защита от запуска мутаций на ручном стенде. */
export function assertTestStand(): void {
  if (!TEST_DB.includes('vitauto_test')) {
    throw new Error(`мутации разрешены только на тестовой БД, а указана ${TEST_DB}. ` +
      `Ручной стенд (vitauto_app) мутировать нельзя — см. add-so-stand.md S1.`);
  }
}
```

**Tests.** `seed-reset.spec.ts`:
- `resetTo('happy')` дважды подряд → одинаковое число строк (идемпотентность);
- `resetTo('stock')` после `resetTo('happy')` → строки `happy` удалены;
- `assertTestStand()` бросает ошибку, если `TEST_DB` указывает на `vitauto_app`.

**Gate S3.** Три теста зелёные; попытка `resetTo('nonexistent')` падает с понятным текстом.

**Rollback.** Удалить фикстуру.

---

### S4. `TEST_STAND=1` вместо `E2E_MUTATIONS=1` (2 ч)

**Goal.** Один переключатель с ясным смыслом: «я на тестовом стенде, мутации разрешены».

**Files.** `pwa/package.json`, `Taskfile.yml`, 4 спека с `@mutation` (modify).

**Implementation.**
- во всех `test.skip(process.env.E2E_MUTATIONS !== '1', …)` → `test.skip(process.env.TEST_STAND !== '1', …)`;
- в каждом мутирующем спеке — `assertTestStand()` в `beforeAll`;
- `task e2e` = всё (read-only + мутации); `task e2e:readonly` — только read-only;
- `E2E_MUTATIONS` удалить из `package.json` и `Taskfile.yml`.

**Tests.** `stand-mode.spec.ts`:
- без `TEST_STAND` мутационные тесты **SKIP** (проверяется через `--list` + json-отчёт);
- с `TEST_STAND=1` и `VITAUTO_TEST_DB`, указывающим на `vitauto_app`, — **падение** с текстом
  «мутации разрешены только на тестовой БД».

**Gate S4.** Оба теста зелёные; `task e2e:readonly` = прежние 111 passed.

**Rollback.** Вернуть `E2E_MUTATIONS`.

---

### S5. T1 — `seed-deterministic.spec.ts` (4 ч)

**Goal.** Сид воспроизводим: тест N+1 видит ровно то, что оставил сид, а не тест N.

**Red (до S2/S3):** падает на `ENOENT: seed/test/happy.sql`.

**Green:**
```ts
test('seed produces exactly the declared lines', async ({ request }) => {
  await resetTo('happy');
  const r = await request.get('/api/v1/lines?view=sales&limit=500', { headers: auth() });
  const items = (await r.json()).items;
  expect(items).toHaveLength(1);
  expect(items[0].id).toBe('aaaaaaaa-0000-0000-0000-000000000001');
  expect(items[0].status).toBe('new');
});

test('seed is idempotent', async ({ request }) => {
  await resetTo('happy');
  const first = (await statusCounts(request, token)).new;
  await resetTo('happy');
  expect((await statusCounts(request, token)).new).toBe(first);   // не 2 и не 0
});
```

**Gate T1.** Оба зелёные; после прогона число строк в `vitauto_app` не изменилось.

---

### S6. T2 — `import-create-order.spec.ts` (6 ч)

**Goal.** «Создать заказ (N)» — первый шаг каждого процесса — реально создаёт заказ.

**Red (сейчас):** `manual.md` §6 честно относит это к ручному; `manual-app.spec.ts` проверяет,
что кнопка **есть**, но не что она **работает**.

**Green (без правок `pwa/src`, без `testMarker`):**
```ts
const CLIENT_NUMBER = 'E2E-IMPORT-001';

test('admin creates an order from manual input', async ({ page, request }) => {
  await resetTo('happy');                       // в базе ровно одна строка-заглушка
  await loginAsAdmin(page);
  await page.goto('/import');

  await page.getByRole('tab', { name: 'Вставить вручную' }).click();
  await page.getByRole('button', { name: /Выбрать/ }).first().click();   // заказчик из справочника
  await page.getByRole('button', { name: 'По умолчанию' }).click();      // договор
  // строки листа
  await fillRow(page, 0, { article: 'A-002', qty: '2', clientNumber: CLIENT_NUMBER });
  await page.getByRole('button', { name: /Создать заказ/ }).click();

  // Заказ находим по НОМЕРУ ЗАКАЗА КЛИЕНТА — существующее поле, не новый testMarker.
  const r = await request.get('/api/v1/lines?view=sales&limit=500', { headers: auth() });
  const created = (await r.json()).items.filter(l => l.clientOrderNumber === CLIENT_NUMBER);
  expect(created, 'заказ из листа не создан').toHaveLength(1);
  expect(created[0].status).toBe('new');
});
```

**Gate T2.** Тест зелёный; в базе после прогона ровно одна строка с `clientOrderNumber = E2E-IMPORT-001`;
`manual.md` §6 — пункт «Создать заказ (N)» переносится из «не покрыто» в «покрыто».

---

### S7. T3 — `happy-full-flow.spec.ts` (10 ч)

**Goal.** `happy` целиком, **четырьмя механизмами** (см. 2.1), от `new` до `closed`.

**Red (сейчас):** `process-scenarios.spec.ts` проверяет модель ↔ HTML (плеер на схеме),
`process-actions.spec.ts` — один переход. Сквозного прогона в АРМ нет.

**Green — структура:**
```ts
test.describe('happy: 17 шагов в приложении', () => {
  test.describe.configure({ mode: 'serial' });
  test.beforeAll(() => { assertTestStand(); return resetTo('happy'); });

  const LINE = 'aaaaaaaa-0000-0000-0000-000000000001';

  test('шаг 1–2: лист → заказ (N1, M1)', …);          // /import
  test('шаг 3: номенклатура (M2)', …);                 // карточка → Сохранить
  test('шаг 4: задание 1С → ordered (M4)', …);         // «В работе» → POST /sales/jobs
  test.skip('шаг 5: P1 — внешняя система', …);         // 🔌 портал поставщика
  test('шаг 6: оплата → paid (M7)', …);                // /lines/supply → «Оплачено»
  test('шаг 7: в пути → in_transit (P2)', …);          // «В пути»
  test('шаг 8: приёмка → acceptance (K1)', …);         // «Принять по УПД»
  test('шаг 9: размещение (K2)', …);                   // «Разместить в ячейку»
  test('шаг 10: уведомление (M8)', …);                 // ⚙️ проверяем следствие
  test('шаг 11: комплектация → assembly (M9)', …);     // «На комплектацию»
  test('шаг 12: сборочный лист (K3)', …);              // печать
  test('шаг 13: готовность → ready_to_ship (M11)', …); // «Собрано»
  test('шаг 14: ведомость (M12)', …);                  // печать
  test('шаг 15: отгрузка → shipped (K5)', …);          // «В работе» → /sales/shipments
  test.skip('шаг 16: N2a — внешнее событие', …);       // 🔌
  test('шаг 17: закрытие → closed (M15∥K7)', …);       // галка + отметка заново + «Закрыть»
});
```

**Ключевые детали, без которых T3 «позеленеет» неправильно:**

| Деталь | Почему |
|---|---|
| Шаг 17: **галку поставить → отметка снимется → отметить заново** | `arm/lines.go:458`: установка `ДокументПодписанОригинал` делает `unmark` |
| Шаг 17: **негативная проверка** — сначала без галки «Закрыть» → отказ, потом с галкой → успех | это и есть проверка C22, а не обход |
| Шаг 4/15 — **задание**, а не переход | `new → ordered` только через `POST /sales/jobs` |
| Шаг 6/7 — **канбан снабжения** | `paid`/`in_transit` меняет `POST /supply/status`, не переход |
| Каждый шаг проверять **по API** (`GET /lines/{lineId}` — эндпоинт есть) | «увидеть на экране» уже проверено в `manual-app.spec.ts` |
| `P1`, `N2a` — **явные `test.skip` с текстом «внешняя система»** | честно, а не «сделаем вид, что прошло» |

**Gate T3.** 15 шагов зелёные, 2 skip с текстом про внешние системы; `GET /lines/{LINE}` в конце
даёт `status: closed`; `manual.md` §6 — пункт «полный сквозной прогон» переносится в «покрыто».

---

### S8. Остальные 10 процессов (по 4–6 ч каждый)

Порядок — от простых к сложным, каждый со своим сидом `seed/test/<id>.sql`:

| Очередь | Процесс | Особенность |
|---|---|---|
| 1 | `stock` | короткий цикл, без закупки — проверяет S2–S7 на другом процессе |
| 2 | `mixed_order` | две ветки в одном заказе (склад + закупка) |
| 3 | `delivery_split` | `N4` — самовывоз, узел без входящих `next` (C14) |
| 4 | `return`, `return_mgr`, `return_internal` | три разных входа в возврат |
| 5 | `defect` | ветка отклонения комплектации (M10) |
| 6 | `cancel_supplier` | отмена у поставщика |
| 7 | `virtual_buy` | права: M13 + A3 (`/access-requests`) |
| 8 | `car_repair_in` | ремонт: G1, G4, G9 + открытые G3/G5 |

### S9. Закрыть `❓` и решить `MOV` (6 ч)

- **G3** «Выдача в ремонтную зону», **G5** «Зарплатный фонд» — найти кнопку в UI или
  зафиксировать как отсутствующую (тогда — в `manual.md` §5 с обоснованием).
- **MOV** (C16) — добавить узел в модель **или** убрать из `process.html`; тест `parity` уже
  фиксирует расхождение, решение за владельцем модели.

### S10. Гейт «Red → Green» (4 ч)

**Goal.** Отличить тест, написанный **до** кода, от написанного **под** код. Сейчас этого
различить нельзя, и предложение справедливо называет это пробелом.

**Implementation.** `pwa/scripts/red-green.mjs` + `task e2e:redgreen`:

```
1. Взять список новых/изменённых спеков: git diff --name-only HEAD~1 -- 'pwa/e2e/*.spec.ts'
2. Для каждого: git stash push -- <production-файлы шага>   (код откладывается)
3. Прогнать спек  → ОЖИДАЕТСЯ КРАСНЫЙ
4. git stash pop
5. Прогнать спек  → ОЖИДАЕТСЯ ЗЕЛЁНЫЙ
6. Если шаг 3 дал зелёный — тест не проверяет новый код: FAIL с текстом
   «тест прошёл без изменения кода — он не про эту функциональность»
```

**Tests.** `red-green.spec.ts`: на подставном «новом» тесте, который проходит и без правки,
скрипт обязан упасть.

**Gate S10.** Гейт входит в `task e2e:redgreen` и в CI; на текущем наборе даёт честный отчёт
(часть тестов — регресс, они и не должны быть «red»).

---

## Часть 4. Риски (с учётом исправлений)

| # | Риск | Проявление | Снижение |
|---|---|---|---|
| R1 | ~~C21 блокирует T3~~ | — | **снят:** C21 про `partially_ordered`; `reserve` из `in_work` работает (2.2) |
| R2 | C22: `closed` из `shipped` требует галки | T3 падает на последнем шаге | галка ставится **в UI** (2.3); учесть, что она снимает отметку (`lines.go:458`) |
| R3 | Цепочка T3 из одних переходов | тест «зелёный», но проверяет несуществующее | цепочка из 2.1 — четыре механизма, сверено с `matrix.go:451-460` |
| R4 | `?status=` не фильтрует (C18) | поиск строки даёт ложный результат | клиентский подсчёт `statusCounts` — уже принято |
| R5 | Пересечение процессов | T2 создаёт заказ, T3 его не видит | `resetTo(processId)` перед каждым спеком; сиды удаляют свои строки |
| R6 | Мутации на ручном стенде | испорченные данные для ручной проверки | `assertTestStand()` в `beforeAll` + `TEST_DB` обязан содержать `vitauto_test` |
| R7 | Задание 1С (`M4`, `K5`) | «на тестовом стенде 1С нет» | **проверено:** `InWork` реализован на Go/SQL (`arm/jobs.go:47`), 1С не вызывает; работает от `new`/`in_work`/`ready_to_ship` |
| R8 | Печатные формы | результат — PDF, не DOM | `page.waitForEvent('popup')` + проверка содержимого; при неудаче — `test.skip` с текстом |
| R9 | Время: 121 шаг × 3 с | 6+ минут | сквозные прогоны — 2–3 процесса; остальные 9 — `process-scenarios` (read-only) |
| R10 | `E2E_MUTATIONS` и `TEST_STAND` одновременно | два переключателя, путаница | `E2E_MUTATIONS` **удаляется** (S4) |
| R11 | Сид расходится со схемой | `seed/test/*.sql` перестанет накатываться | `seed-deterministic.spec.ts` падает на `ON_ERROR_STOP`; сид — часть гейта |
| R12 | Второй PG на 5432 | «свободен», но не запущен | тестовая БД на **5434**, отдельной базой (2.6) |
| R13 | Тест «под код» неотличим от «до кода» | зелёный набор без ценности | гейт S10 (`red-green.mjs`) |
| R14 | `manual.md` расходится с тестами | тестировщик ищет несуществующее | `manual-parity.spec.ts` уже это ловит (5 тестов) |

---

## Часть 5. Оценка и порядок

| Этап | Работы | Часы |
|---|---|---|
| S1–S4 | переквалификация стенда | 12 |
| S5 | T1 `seed-deterministic` | 4 |
| S6 | T2 `import-create-order` | 6 |
| S7 | T3 `happy-full-flow` | 10 |
| S8 | 10 остальных процессов | 45 |
| S9 | `G3`/`G5`/`MOV` | 6 |
| S10 | гейт Red→Green | 4 |
| | **Итого** | **87 ч** |

Предложение оценивало первый блок в 34 ч; с исправлениями — **32 ч** (S1–S7), потому что
`testMarker`, правка сида под C22 и второй PostgreSQL не нужны.

**Критерий готовности TDD-режима:**

1. `task e2e` на тестовом стенде: **read-only + мутации**, exit 0.
2. `task e2e` на **ручном** стенде: мутации **падают** с текстом про `vitauto_test` (R6).
3. Новый тест пишется до кода и на предыдущем коммите **красный** (гейт S10).
4. `manual-parity.spec.ts` зелёный: инструкция, код и модель не разошлись.
5. `npm run e2e:coverage` зелёный: покрытие не сужено.

---

## Часть 6. Что делать прямо сейчас

1. **S1** — тестовая БД `vitauto_test` на 5434 (2 ч). Без неё всё остальное опасно.
2. **S2 + S5** — сид `happy` и тест его воспроизводимости (9 ч). Первый честный «red → green».
3. **S6** — создание заказа из листа (6 ч). Разблокирует все 11 процессов.
4. **S7** — `happy` целиком (10 ч). Цель модели.

Пункты 2.2 и 2.3 (C21/C22) **не блокируют** — это главное расхождение с предложением,
и оно экономит примерно неделю.
