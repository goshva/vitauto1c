# e2e-plan.md — план реализации: Playwright + e2e по процессам и узлам

**Ревизия 3** (исправление ревизии 2): шаг 2 снят — роль узла выводится из дорожки, `process.html` не правится (C12).

**Ревизия 2** от 12.11.2026. Стек: Vue 3 + Pinia PWA · Playwright (chromium) · REST `pwa/src/api.js`.

**Изменения ревизии 2:**

| Что | Было (rev 1) | Стало |
|---|---|---|
| Субъект тестирования | вход под каждой ролью (§11 задания) | **только администратор** — он входит во все 7 `uiTransitions` и имеет `+` по всем записываемым колонкам, то есть исполняет действия каждой роли |
| O1 (логины ролей) | открытый вопрос, блокировал шаги 4 и 11 | **закрыт**: `Администратор` / `admin123` проверен на живом стенде |
| Полнота | узлы (45) + переходы (7) | **+ все 11 процессов от первого узла до последнего** (121 шаг) |
| Управление e2e | руками поддерживаемый список | **скрипты** `e2e-catalog.mjs` / `e2e-coverage.mjs`: каталог генерируется, полнота проверяется гейтом |
| Правки ревью | — | шаблон отчёта (§15), метрика успеха (§8), порядок CI (§14), `try/catch` на модели (§5) |
| **Роль узла (C12)** | добавлялся `data-role` в `process.html` (2 файла) | **шаг 2 снят**: роль уже в классе дорожки `lane.className = 'lane ' + role.id` (process.html:953) — production-правок нет |

Дисциплина — как в [plan.md](plan.md): L1/L2/L3, тест-первым, обратимость, запрет косметики.

---

## 1. Что изучено в «Управлении процессами»

Текст живёт в **двух местах**, и это не дубликат, а две поверхности:

| Поверхность | Файл | Что содержит |
|---|---|---|
| SPA-раздел «Процессы» | [pwa/src/views/ProcessView.vue](pwa/src/views/ProcessView.vue) (56 строк) | четыре правила (`RULES`, строки 5–8), подзаголовок «Интерактивная схема: ТЗ × схема × матрица × код» (строка 22), **iframe на `/process.html`** (строка 26), `aria-label` (строка 14) |
| Интерактивная схема | [process.html](process.html) (102 КБ, v20) | те же правила прозой (277–279), схема узлов по дорожкам, зоны, сценарии, плеер, вкладка «Редактирование процесса» |

**Четыре правила** (ProcessView.vue:5–8) — семантика версионирования процесса:

| Правило | Смысл | Следствие для e2e |
|---|---|---|
| Не влияют на незавершённые | изменённый процесс не меняет уже запущенные экземпляры | правка узла не меняет статистику/плеер запущенного прогона |
| Могут наследоваться | новая версия наследует конфигурацию предыдущей | «Сбросить к исходному» и «Импорт JSON» возвращают базовую конфигурацию |
| Начинаются только с первого узла | новый экземпляр берёт схему с начала | плеер стартует с первого узла |
| Не затрагивают начатое | правки не применяются задним числом | правка узла не переписывает пройденные шаги (`play-active`) |

Правки хранятся **в localStorage** (check.md:65) → e2e этих правил **обратим по построению**.

`/process.html` — **статическая страница без сессии**. Раздел `/processes` (`router.js:19`,
`meta: { admin: true }`) — админ-обёртка с iframe. Поэтому «доступ к узлу по роли» на
`process.html` не существует: роль — это дорожка, а не право доступа (C9).

---

## 2. Проверенные факты

### 2.1 Модель

| Факт | Где проверено |
|---|---|
| Узлов — **45**, ключи `N1…G9` | `node-map.json.nodes` — **объект** из 45 ключей |
| Поля `node-map.json.nodes`: `context, aggregate, command, api, emits, notifies, screen, stage, tests, manual` | там же; **нет** `title` и `role` |
| `domain-model.json.nodes` — **массив** 45, поля `id, role, title, full, cov, statuses, cols, next, tz, code, conflict` | `domain-model.json` |
| Идентификаторы обоих файлов совпадают 1:1 и в том же порядке | проверено: `same order/content: true` |
| `roles[].lanes[]` — карта «роль → узлы» | `manager→M1..M19`, `storekeeper→K1..K9`, `chief_mechanic→G1..G9`, `admin→A0,A1,A2,A3,A5`, `supplier→P1..P3`, `client→N1..N4`, `supply→lanes: []` |
| Серверных переходов FSM — **10** (`{to, onecStatus, from[], roles[]}`) | `domain-model.json.transitions` |
| Кнопок переходов в UI — **7** (`{to, title, node, icon, roles, views, rules[]}`) | `domain-model.json.uiTransitions`; те же 7 в `pwa/src/views/LinesView.vue:528` |
| **Процессов (сценариев) — 11**, `{id, group, title, steps[{nodes[], note, status}]}` | `domain-model.json.scenarios` |
| **Шагов во всех сценариях — 121** | подсчёт: 17+11+18+16+5+9+9+6+4+9+17 |
| Группы сценариев | `main` 4, `purchase` 3, `returns` 3, `mechanic` 1 |
| В сценариях задействовано **36 из 45** узлов | 9 узлов вне сценариев: `M2a, M18, A1, A2, A5, A0, G2, G7, G8` |
| Шагов с несколькими узлами (параллельные) — **10** | подсчёт |
| `domain-model.json` **извлекается из** `process.html` | `tools/migration/extract-domain.mjs:52` |

### 2.2 Администратор (субъект тестирования)

| Факт | Как проверено |
|---|---|
| `Администратор` / `admin123` **работает** на стенде 18180 | `POST /api/v1/session` → 201, `role=admin`, `screen=sales` |
| bcrypt-хэш в БД соответствует `admin123` | прямой bcrypt-сравнение с `auth.credential.password_hash` |
| Токен работает на защищённых маршрутах | `GET /api/v1/matrix` → `role=admin`, 58 колонок |
| Админ входит **во все 7** UI-переходов | `uiTransitions[].roles` содержит `admin` во всех 7 |
| Матрица админа: **0 колонок** с правом, отличным от `+` | `pwa/src/odata/matrix.json.roles.admin` — 58 колонок, все `+` |
| **Но 9 колонок `writable: false`** даже у админа | вычисляемые/служебные поля: их правит не пользователь (см. C10) |
| В БД есть данные для e2e | `arm.line` по статусам: Черновик 46, ВРаботе 43, Выполнено 27, Комплектуется 21, Возврат 17, Заказано 14 |
| Другие роли тоже существуют (`Менеджер`, `Снабженец`, `Кладовщик`, `ГлавныйМеханик`) | `auth.credential` — но **не используются** (D9) |

### 2.3 Рендер `process.html`

| Факт | Где |
|---|---|
| Узел: `<button class="node cov-<cov>" data-id="<id>">` | `process.html:967`, `process.html:975` (`btn.dataset.id = n.id`) |
| **`data-id` появляется в рантайме** (dataset); в исходном HTML его нет | `process.html:975` |
| `data-*` в исходном HTML — только `view, goto, i, act, f` | поиск по файлу |
| Узлы группируются по дорожкам: `roles.forEach(role => nodes.forEach(node))` | `process.html:940-990`, `renderLanes()` |
| **Дорожка помечена ролью**: `lane.className = 'lane ' + role.id` | `process.html:953`; CSS `.lane.client/.manager/.admin/.supplier/.storekeeper/.chief_mechanic` — строки 81-86 |
| Узел лежит внутри дорожки своей роли | `NODES.filter(n => n.role === role.id)` — `process.html:951`; `wrap.appendChild(btn)` — `process.html:983` |
| Фильтр по роли только **затемняет**: `classList.add('dim')` | `process.html:974`; `.node.dim{opacity:var(--dim);pointer-events:none}` — строка 96 |
| Покрытие узла — класс `cov-ok/cov-part/cov-no` и пилюля `.pill.cov` | `process.html:967,972` |
| `data-testid` в `pwa/src` — **ноль** | поиск по `pwa/src/**/*.{vue,js}` |
| Все 45 id модели присутствуют в `process.html` как литералы | проверено скриптом |

### 2.4 Обвязка

| Факт | Где |
|---|---|
| `GET /health` → **SPA-заглушка** `text/html 200`; настоящий health — `/api/v1/health` | `backend/internal/api/server.go:36`; проверено запросом |
| `task e2e` сейчас **падает** (`exit 1`, заглушка «этап 4») | `Taskfile.yml` |
| `npm run e2e` = **vitest** с OData-конфигом | `pwa/package.json`, `pwa/vitest.e2e.config.js` |
| Оба существующих e2e ходят **через OData** | `processes.e2e.js:10`, `main-smoke.e2e.js:6` — `createBackend` из `src/odata/backend` |
| Стенд 18180 = `bin\VITAUTO.exe` (desktop), БД `:5434/vitauto_app` | `logs/stand-20261112.log`; `cmd/vitauto-desktop/main.go:176` |
| Демо-логины: `Администратор/admin123`, `Менеджер/manager123`, `Снабженец/supply123`, `Кладовщик/storekeeper123` | `seed/demo-app.sql:3` |

---

## 3. Поправки к заданию

Десять предпосылок задания расходятся с кодом. Каждая — с доказательством и заменой.

### C1. Селектор узла — `data-id`, а не `data-node-id`

`[data-node-id]` не существует. Узел получает **`data-id` в рантайме**: `btn.dataset.id = n.id`
(process.html:975).
**Замена:** `[data-id="N1"]`. Правка `process.html` для идентификации узлов **не нужна**.

### C2. `node-map.json.nodes` — объект, без `title`/`role`

Задание: `export const allNodes: ProcessNode[] = data.nodes` с полями `id, title, role`.
Фактически — **объект из 45 ключей** без `title` и `role`. Код упал бы на итерации.
**Замена:** узлы с ролью и названием берём из `domain-model.json.nodes`; `node-map.json` —
источник `context / aggregate / command / api / tests`; фикстура склеивает по `id`.

### C3. UI-переходы — `uiTransitions` (7), не `transitions` (10)

`transitions` — серверная таблица FSM; кнопок в UI 7, они в `uiTransitions`.
**Замена:** UI-проверки по `uiTransitions`; `transitions` — для API-проверок.

### C4. `data-testid` в `pwa/src` нет

Фикстура `auth.ts` задания опирается на 4 `data-testid`, которых нет.
**Замена (шаг 1):** добавить 3 `data-testid` в `LoginView.vue:45,50,55` и 1 в оболочку —
единственная неизбежная правка `pwa/src`.

### C5. `/health` — SPA-заглушка; health-фикстура даёт **ложный «ок»**

`GET /health` → `text/html 200` всегда, поэтому `standAvailable()` вернул бы `true` на любом
стенде, а P6/G5 стали бы непроверяемыми. Настоящий health — `/api/v1/health`
(`server.go:36`), JSON `{"database":"ok","status":"ok"}`.
**Замена:** проверять `/api/v1/health` **и тело**, а не только HTTP-код.

### C6. `/processes` — admin-обёртка с iframe

`router.js:19`, `meta: { admin: true }`, схема — в `<iframe>`. Тесты только на `/process.html`
не покрывают админ-ограничение.
**Замена:** два пути — `/process.html` (узлы, сценарии, parity) и `/processes` (админ-гейт, iframe через `frameLocator`).

### C7. Оба существующих e2e используют OData

Задание требует «не ломать» их и (P5) запрещает OData в новых. Оба импортируют `createBackend`.
**Замена (D2):** два раннера; новые спеки — Playwright + REST; легаси — `task e2e:odata`, не трогается.

### C8. `task e2e` падает, `npm run e2e` занят vitest'ом

**Замена:** `task e2e` и `npm run e2e` → Playwright; легаси переименовывается в `e2e:odata`.

### C9. `process.html` показывает **все 45 узлов всем**

Самое важное. Задание строит 45–90 тестов вокруг «узел виден для роли» и «недоступен чужой роли».
Фактически узлы рендерятся **все** (раскладка по дорожкам, `process.html:940-990`), а фильтр роли
лишь добавляет `.dim`. Такие тесты были бы **всегда зелёными**.
**Замена:** `process-nodes.spec.ts` проверяет **соответствие модели и DOM** — это и есть метрика §11.

### C10. «Админ может всё» — верно для действий, но не для всех колонок

Админ входит во все 7 `uiTransitions` и имеет `+` во всех 15 статусах матрицы — значит исполняет
действия каждой роли (это и позволяет D9). Но **9 колонок помечены `writable: false`** и у админа:
это вычисляемые и служебные поля (`ОтметкаСтроки`, `СтатусСтроки`, остатки, суммы). Их меняет не
пользователь, а команды и триггеры.
**Замена:** e2e утверждает «админ может выполнить любое *действие* и изменить любое *записываемое*
поле». Для read-only колонок проверяется обратное — что UI их не редактирует. Без этой оговорки
тест «админ правит любое поле» падал бы на 9 колонках.

### C11. Не все узлы входят в сценарии

Задание и метрика говорят о «процессах от начала до конца», но **9 из 45 узлов**
(`M2a, M18, A1, A2, A5, A0, G2, G7, G8`) **не входят ни в один из 11 сценариев**.
Сквозной прогон сценариев их не покроет — это не дефект модели, а разные оси покрытия.
**Замена:** два независимых набора тестов — по узлам (все 45, шаг 7) и по процессам
(11 сценариев, 121 шаг, шаг 12a), плюс гейт, который следит, что новый узел попадает
хотя бы в один из наборов (шаг 13a).

### C17. Подписи статусов в модели и в UI расходятся (3 из 15)

Найдено при выполнении шага 11. Строку в DOM ищут по **тексту чипа**, а он берётся из
`pwa/src/lib/columns.js:67` (`STATUS_TITLES`). Модель подписывает те же статусы иначе:

| Код | Модель | UI |
|---|---|---|
| `assembly` | Комплектация | **Комплектуется** |
| `acceptance` | Приемка | **Приёмка** |
| `ordered` | Заказано у поставщика | **Заказано** |

**Следствие.** Поиск строки по `domain.statuses[].title` не находит эти три статуса —
переход «Собрано» (`from: assembly`) молча пропускался как «нет строки в статусе».
**Замена:** фикстуры читают карту UI из исходника (`readUiStatusTitles` в `fixtures/model.ts`),
а расхождение зафиксировано тестом `transitions-model.spec.ts` — любое НОВОЕ станет красным.

**Почему из исходника, а не `import`.** Playwright грузит спеки своим загрузчиком, и импорт
модуля из `pwa/src` **зависает** (проверено: прогон не завершался даже с `--timeout`).
Карта читается как текст — источник истины тот же, без участия загрузчика.

### C18. `?status=` в API принимает не все коды и молча игнорируется

`GET /lines?view=sales&status=in_work` фильтрует корректно, а `status=reserve` вернул
**весь список** (154 строки вместо 3). Тест, считающий строки через `?status=`, получил бы
ложное «ничего не изменилось».

**Замена:** считать по полю `status` полученных строк (`statusCounts` в `fixtures/lines.ts`).

### C19. Отметки строк живут на сервере и переживают прогон

`arm.line.marked_by` — серверное состояние. Последствия, оба встретились:

1. `canRun` (`LinesView.vue:554`) использует **`.some()` по всем отмеченным строкам**, поэтому
   чужая отметка с другим статусом добавляет лишние переходы в меню.
2. Отметка — **переключатель**: клик по уже отмеченной строке её снимает, и действие
   выполнялось бы без отметок.

**Замена:** `clearMarks()` перед каждым мутирующим тестом (со снятием через меню и проверкой
нуля), `findRow` пропускает отмеченные строки, а тест перехода требует **ровно одну**
отмеченную строку. Порядок фиксирован: сначала `openLines()`, потом `clearMarks()`.

### C20. Windows/PowerShell: `--grep @mutation` без кавычек не работает

PowerShell разбирает `@mutation` как **переменную** `$mutation` и падает с
«Переменная "$mutation" не может быть получена». Команда завершается, тесты не запускаются —
легко принять за «нет тестов».

**Замена:** в PowerShell — `--grep '@mutation'`; в `Taskfile.yml` кавычки не нужны (go-task
передаёт строку напрямую). В README — предупреждение.

### C21. `reserve` из «Частично заказано»: UI показывает кнопку, бэкенд пропускает строку

Найдено при выполнении переходов в приложении (шаг 12). Кнопки процесса строятся по таблице
в `pwa/src/views/LinesView.vue:529-530`, где для `reserve` указано
`from: ['new','in_work','partially_ordered']` — и модель это повторяет
(`domain-model.json.uiTransitions`). А таблица бэкенда `backend/internal/arm/matrix.go:451`
знает только `['new','in_work']`.

Следствие: строка в «Частично заказано» показывает кнопку «Зарезервировать», но
`POST /lines/transition` пропускает её (`arm/lines.go:744-746`, «из «partially_ordered» нельзя»)
и обрабатывает **0 из 1**. Оператор видит успешный тост «Обработано 0 из 1» и неизменённый статус.

**Зафиксировано тестом** в `process-actions.spec.ts`: он проверяет, что кнопка предложена,
но ни одна строка не сменила статус. Если расхождение исправят (кнопку уберут или бэкенд
научат), тест станет красным — тогда его надо переписать на ожидание успеха.

### C22. `closed` из `shipped` требует «Документ подписан оригинал» — иначе строка молча пропускается

`backend/internal/arm/lines.go:748`: `if to == "closed" && st == "shipped" && !l.SignedOrig` —
строка попадает в `skipped`, статус не меняется. Поэтому тест исполнения `closed` берёт
источником `ready_to_ship`/`return`, а `shipped` — только последним кандидатом.
Без этой оговорки тест падал бы «не по делу».

### C23. Стор держит только первую страницу списка

`pwa/src/stores/lines.js:31,47`: `limit: 100`, `this.items = page.items` — остальные строки
не подгружены, пока не нажато «Загрузить ещё». Поэтому `findRow` видит лишь первые 100 строк,
и статус может быть в данных, но не на отрисованной странице → тест молча уходил в SKIP.
**Замена:** `loadAllRows(page)` в фикстурах — догружает все страницы перед поиском
(это вернуло в строй `acceptance` и `return`).

### C14. Граф `next` — НЕ линейная цепочка: сквозной прогон идёт через плеер, а не по `next`

Обнаружено при выполнении шага 12a. План предполагал проверять связность шагов процесса
ссылками `next`. Проверка 120 переходов между шагами показала: **105 связаны, 15 — нет**,
и это законно:

| Пример | Почему |
|---|---|
| `N4` (самовывоз), `K9` | **нет входящих `next` вообще** — эти узлы достигаются переходами `uiTransitions` (`shipped → N4`), а не связями схемы |
| `K7` в параллельном последнем шаге | входящие только `K5`/`K6`; в сценарии он завершающий |
| `G5` после `G3` | входящая — `G4` (ремонтная ветка) |
| `M15` после `M12` | входящие — `N2a`/`P3` |

**Замена.** Сквозной прогон делается **плеером**, который идёт ровно по `steps[]` модели
(`goStep(i)` → `renderLanes()` → узлы шага получают `.play-active`; `#btnNext`, process.html:1342,
1342/1108/969). На каждом шаге проверяются подсветка узлов этого шага и счётчик `шаг i/N`.
Утверждать «шаг i+1 достижим из шага i по `next`» **нельзя** — это дало бы 15 ложных падений.

### C15. `__dirname` недоступен: `pwa/package.json` объявляет `"type": "module"`

План показывал `resolve(__dirname, '../../..')`. Playwright грузит спек-файлы как ESM,
и `__dirname` не определён (`ReferenceError: __dirname is not defined in ES module scope`).

**Замена:** `fixtures/model.ts` считает корень через `import.meta.url`:
`const HERE = dirname(fileURLToPath(import.meta.url))`. Все фикстуры читают модель через него.

### C16. Сторож нашёл реальное расхождение: узел `MOV` есть в UI, но не в модели

Первое, что дал parity-сторож (шаг 8) — **настоящее** расхождение, а не учебное:

- `process.html:370` объявляет `{id:'MOV', role:'admin', title:'Колонки движения', …}` — это ФТ п.4
  (check.md §3: «меню → Процессы → узел „Колонки движения“»);
- в `domain-model.json` узла `MOV` **нет** (45 узлов), в `node-map.json` — тоже.

То есть **UI опережает модель на один узел**, и до e2e это никем не проверялось.
Тест **не подавляет** расхождение: он фиксирует его точный состав
(`KNOWN_UI_ONLY_NODES = ['MOV']` в `parity.spec.ts`), поэтому любое новое расхождение —
красный. Решение «добавить `MOV` в модель или убрать из UI» — за владельцем модели
(править модель тестом запрещено, P1). Кроме того, `check.md` называет роль этого узла
«Движение», а в `process.html` у него `role:'admin'` — второе расхождение, тоже к решению.

### C13. Стенд отдаёт **встроенную** сборку: правки `pwa/src` не видны без пересборки

Обнаружено при выполнении шага 1. `backend/cmd/vitauto-desktop/main.go:40` содержит
`//go:embed all:webroot`, то есть PWA вшита в `bin\VITAUTO.exe`. Стенд на 18180 — это
`VITAUTO.exe` (`logs/stand-20261112.log`), а `webroot` — копия `pwa/dist`
(`tools/build-seed-app.ps1`: «Собирает PWA (pwa\dist) → копирует в webroot → собирает exe»).

**Следствие.** Добавление `data-testid` в `pwa/src/views/LoginView.vue` **не наблюдаемо** тестом,
пока стенд не пересобран. Тест-первым (P2) на шаге 1 дал красно-зелёный переход только **после**
пересборки, а не после правки исходников.

**Порядок для любой правки `pwa/src` или `pwa/public`** (добавить в «Done when» шагов 1, 3):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools\stand.ps1 -Action restart -Rebuild -NoUpdate
```

Без `-ExecutionPolicy Bypass` скрипт не запускается («файл не имеет цифровой подписи»).
Без `-NoUpdate` стенд может уйти в `git pull` на незакоммиченном дереве.
Сборка занимает ~60–90 с; это цена того, что стенд — единый exe, а не dev-сервер.

**Почему не dev-сервер «из коробки».** `pwa/vite.config.js` проксирует `/api` на
`http://127.0.0.1:18100` жёстко, а этот адрес в стенде не занят (проверено: соединение
отклоняется) — dev-сервер не увидел бы API стенда.

**Рабочий обход, применённый при выполнении (dev-стек).** Стенд на 18180 запущен
**от администратора**, поэтому его нельзя ни остановить, ни пересобрать из этой сессии
(`taskkill /F` → «Access is denied», PID 13308). Вместо пересборки поднимается dev-стек
на том же коде и той же БД:

```powershell
# 1) API на 18100 (тот же бинарь, что в exe) — фоном
cd backend; $env:VITAUTO_ADDR='127.0.0.1:18100'
$env:VITAUTO_DB='postgres://postgres:postgres@127.0.0.1:5434/vitauto_app'; go run ./cmd/api
# 2) Vite на 5173 — отдаёт живой pwa/src и pwa/public, /api проксирует на 18100
cd pwa; npx vite --host 127.0.0.1 --port 5173
# 3) тесты против dev-стека
$env:PWA_URL='http://127.0.0.1:5173'; npx playwright test
```

Это даёт живой `pwa/src` (HMR) и живой `pwa/public/process.html` — пересборка не нужна.
Проверено: `/api/v1/health` через прокси 5173 → `database: ok`; вход администратором
через 5173 → `role=admin`; `process.html` байт-в-байт совпадает с отдаваемым стендом.

**`process.html` продублирован:** корневой и `pwa/public/process.html` идентичны
(SHA-256 совпал). Правка схемы требует обе копии; dev-сервер отдаёт копию из `public/`,
стенд — вшитую.

**Плюс:** базовая конфигурация Playwright (`baseURL`) по умолчанию остаётся 18180 —
в CI и на стенде тесты идут против собранного приложения, а `PWA_URL=5173` — локальный
режим разработки.

**Следствие для плана:** в шагах с правками `pwa/src` (1, 3) пересборка стенда входит в критерий
готовности. Шаги, которые правят только `pwa/e2e/**` и `pwa/scripts/**` (4–12a, 13a), пересборки
**не требуют** — эти файлы не входят в бандл.

---

### C12. Роль узла уже есть в DOM — правка `process.html` не нужна (исправление ревизии 2)

Ревизия 2 добавила шаг 2 (`data-role` в `renderLanes`) и обосновала его тем, что «`.lane` не несёт
признака роли». **Обоснование неверно:**

```js
lane.className = 'lane ' + role.id;     // process.html:953
```

CSS подтверждает шесть модификаторов (process.html:81-86), а узлы раскладываются по своей дорожке
(`NODES.filter(n => n.role === role.id)`, process.html:951; кнопка добавляется в неё на строке 983).

**Замена:** шаг 2 **снят**, `data-role` не добавляется, роль выводится из `closest('.lane')`.
Это уменьшает число production-правок, а не увеличивает, и снимает ложное утверждение из §12.
Ревизия 2 «защитила» правку от верного замечания ревью (§3.1) — замечание было правильным.

---

## 4. Решения, фиксируемые до шага 1

| # | Вопрос | Решение | Обоснование |
|---|---|---|---|
| **D1** | Один раннер или два? | **Два**: Playwright (UI, REST) + vitest (Node, OData) | C7; легаси не ломать, P5 не нарушать |
| **D2** | Кто владеет именем `e2e`? | `task e2e` / `npm run e2e` → Playwright; легаси → `e2e:odata` | C8 |
| **D3** | Источник узлов | `domain-model.json.nodes` (роль/название/покрытие) + `node-map.json` (контекст/агрегат/API) | C2 |
| **D4** | Селектор узла и роль | `[data-id]` (существует). Роль — **из дорожки**: `el.closest('.lane')` + класс роли. `process.html` **не правится** | C1, C12; `lane.className = 'lane ' + role.id` (process.html:953) |
| **D5** | Health | `GET /api/v1/health` + проверка тела | C5 |
| **D6** | Хуки авторизации | 3 `data-testid` в `LoginView.vue` + 1 в оболочке | C4 |
| **D7** | Мутации FSM | отдельный спек, `describe.serial`, изолированный стенд, `E2E_MUTATIONS=1` | P4 |
| **D8** | Приоритет parity | `parity.spec.ts` — обязательный гейт CI | метрика §11 |
| **D9** | **Сколько учётных записей?** | **Одна: `Администратор` / `admin123`.** Роли не логинятся; проверяется, что админ исполняет действия каждой роли | требование заказчика; админ входит во все 7 переходов (2.2). Негативные проверки по ролям остаются на уровне API/unit (`task test`) |
| **D10** | Полнота процессов | **Все 11 сценариев, 121 шаг** — сквозной прогон от первого узла до последнего, read-only (шаг 12a); мутации — только для 2 сценариев на изолированном стенде | требование «все процессы от начала до конца» |
| **D11** | Как поддерживается e2e-часть репозитория | **Скриптами**: `e2e-catalog.mjs` генерирует каталог покрытия из модели, `e2e-coverage.mjs` падает, если узел или сценарий не покрыт | «управляется тестами, записывая скрипты»; иначе список тестов расходится с моделью |

---

## 5. Фазы и шаги

Фазы: **0** подготовка → **A** хуки тестируемости → **B** фикстуры модели →
**C** спеки (узлы, parity, процессы, переходы) → **D** скрипты, обвязка, отчёт.

### Шаг 0.1. Базовый замер и проверка стенда

**Goal.** Зафиксировать состояние e2e и подтвердить вход админа на живом стенде.

**Files.** `logs/e2e-baseline.md` (create), `logs/e2e-baseline-diff.txt` (create).

**Implementation.**

```powershell
$env:PWA_URL = "http://127.0.0.1:18180"
# health — только /api/v1/health (C5)
Invoke-RestMethod "$env:PWA_URL/api/v1/health"      # database=ok, status=ok

# вход админа: ТЕЛО В UTF-8, иначе кириллица бьётся (проверено: ConvertTo-Json даёт 401)
$json  = '{"login":"Администратор","password":"admin123"}'
$bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
$s = Invoke-RestMethod "$env:PWA_URL/api/v1/session" -Method Post -Body $bytes `
       -ContentType 'application/json; charset=utf-8'
Invoke-RestMethod "$env:PWA_URL/api/v1/matrix" -Headers @{ Authorization = "Bearer $($s.token)" }

# baseline diff: гейт G4 в этом репозитории не пуст по независящим причинам (plan.md §0.3a)
git diff --name-only | Set-Content logs/e2e-baseline-diff.txt
cd pwa; npx vitest run -c vitest.e2e.config.js
```

**Tests.** Нет — измерение. Зафиксировать: версия Node, результат легаси-набора, `task e2e` падает,
health ok, вход админа ok, baseline-диф.

**Commands.** L3: `task test`.

**Done when.**
- В `logs/e2e-baseline.md` записаны: health, `role=admin`, число тестов легаси, «`task e2e` красный».
- `logs/e2e-baseline-diff.txt` сохранён — на него ссылается G4 (шаг 15).
- No new SKIPs в `task test`.

**Rollback.** Не требуется (чтение + логи).

---

### Шаг 0.2. Установка Playwright и конфиг

**Goal.** Playwright установлен, конфиг нацелен на стенд, тестов пока нет.

**Files.** `pwa/playwright.config.ts` (create), `pwa/package.json` (modify).

**Implementation.**

```ts
// pwa/playwright.config.ts
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  testMatch: /.*\.spec\.ts$/,
  timeout: 30_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'e2e-report' }]],
  use: { baseURL: process.env.PWA_URL ?? 'http://127.0.0.1:18180', trace: 'on-first-retry' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
```

Один проект (chromium): `.frame` рассчитан на `100dvh`, мобильные раскладки — вне scope (O4).

**Tests.** Нет. `npx playwright test --list` выполняется (0 тестов).

**Commands.**
```powershell
cd pwa; npm install --save-dev @playwright/test@1.49.1
npx playwright install chromium
npx playwright --version; npx playwright test --list
```

**Done when.**
- `--version` и `--list` работают; версия в `package.json` зафиксирована **точно** (без `^`).
- `package-lock.json` изменён только этой установкой.

**Rollback.** Удалить конфиг; `npm uninstall @playwright/test`; откатить `package.json`.

---

### Шаг 0.3. Разделение раннеров

**Goal.** `task e2e` — Playwright; легаси-vitest сохранён под своим именем.

**Files.** `Taskfile.yml` (modify), `pwa/package.json` (modify).

**Implementation.**

```yaml
  e2e:
    desc: e2e UI через Playwright (REST, вход админом); нужен стенд PWA_URL
    dir: pwa
    cmds:
      - npx playwright test --grep-invert "@mutation"
  e2e:mutation:
    desc: Мутации FSM — только изолированный стенд (E2E_MUTATIONS=1)
    dir: pwa
    cmds:
      - npx playwright test --grep "@mutation"
  e2e:odata:
    desc: Легаси e2e через OData (vitest, Node); выводится из эксплуатации
    dir: pwa
    cmds:
      - npx vitest run -c vitest.e2e.config.js
```

Теги вместо имён файлов: мутационные тесты помечаются `test.describe('… @mutation', …)`.

**Tests.** Сторожевой тест на текущее поведение: `task e2e:odata` даёт тот же результат, что
`npx vitest run -c vitest.e2e.config.js` до правки.

**Commands.** L3: `task lint && task test && task e2e:odata`.

**Done when.**
- `task e2e` запускает Playwright (0 тестов — зелёный, **не** `exit 1`).
- `task e2e:odata` воспроизводит прежний результат 1:1.
- `git diff --name-only` не содержит `pwa/e2e/*.e2e.js`.

**Rollback.** Вернуть заглушку и прежние скрипты.

---

### Шаг 1. Хуки авторизации (`pwa/src`)

**Goal.** Вход администратора доступен тестам устойчиво, без селекторов по тексту.

**Files.** `pwa/src/views/LoginView.vue` (+3 `data-testid`), `pwa/src/App.vue` (+1).

**Implementation.** Четыре атрибута на существующие элементы; разметка и стили не меняются.

```vue
<input v-model="login"    data-testid="login"        ... />   <!-- :45 -->
<input v-model="password" data-testid="password"     ... />   <!-- :50 -->
<button class="primary block" data-testid="login-submit" ...> <!-- :55 -->
```

**Tests.** Тест-первым (P2): сначала `fixtures/auth.ts` + `smoke.spec.ts` (красный), затем атрибуты.

| File | Test | Verifies |
|---|---|---|
| `e2e/fixtures/auth.ts` | `loginAsAdmin(page)` | вход `Администратор`/`admin123` |
| `e2e/smoke.spec.ts` | `stand is healthy` | `/api/v1/health` → тело `status/database = ok` |
| | `admin logs in` | после входа видно меню пользователя |
| | `admin sees all 7 transition actions` | админ получает действия каждой роли (D9, C10) |

**Data / reversibility.** Логин не меняет данные. Сессия — в `localStorage`; каждый тест стартует
с чистого контекста Playwright.

**Commands.**
```powershell
# L1
cd pwa; npx playwright test smoke.spec.ts
# L2
npx playwright test
# L3
cd ..; task lint; task test; task e2e; git diff --exit-code
```

**Done when.**
- `admin logs in` зелёный; удаление `data-testid` ломает тест (проверено откатом).
- Правки `pwa/src` — **ровно 4 атрибута**; логика и стили не тронуты.
- `task test` (unit) зелёный.

**Rollback.** Убрать 4 `data-testid`; удалить `smoke.spec.ts`, `fixtures/auth.ts`.

---

### Шаг 2. СНЯТ: роль узла выводится из дорожки, правки `process.html` не нужны

**Goal.** (был) добавить `data-role`, чтобы тест знал дорожку узла.

**Почему снят.** Ревизия 2 утверждала, что `.lane` не несёт признака роли и поэтому нужен
`data-role`. **Это неверно.** Проверено:

```js
// process.html:953 — дорожка уже помечена ролью
lane.className = 'lane ' + role.id;
```

и CSS подтверждает (process.html:81-86): `.lane.client`, `.lane.manager`, `.lane.admin`,
`.lane.supplier`, `.lane.storekeeper`, `.lane.chief_mechanic`. Кроме того, узлы раскладываются
именно по своей дорожке: `NODES.filter(n => n.role === role.id)` (process.html:951), и кнопка
узла добавляется внутрь неё (process.html:983).

Значит роль узла **структурно выводима** и не зависит ни от текста label, ни от порядка дорожек:

```ts
const roleOf = (el: Locator) => el.evaluate(e =>
  e.closest('.lane')!.className.split(/\s+/).find(c => c !== 'lane' && c !== 'dim')!);
```

**Files.** Нет — `process.html` и `pwa/public/process.html` **не изменяются**.

**Tests.** Проверка роли переезжает в шаг 7 (один тест на узел) и шаг 8 (parity):

| File | Test | Verifies |
|---|---|---|
| `e2e/process-nodes.spec.ts` | `node <id> sits in the lane of its model role` | `closest('.lane')` даёт роль = `domain-model.nodes[].role` |
| `e2e/parity.spec.ts` | `lane sets match roles[].lanes` | множество `[data-id]` в каждой дорожке = `roles[].lanes` |

**Выигрыш.** На одну production-правку меньше (в двух файлах сразу, потому что `process.html`
дублируется). Это ровно тот случай, о котором задание §7 говорит: «правки `pwa/src/**` сверх
необходимого — косметика».

**Done when.**
- Тест роли зелёный **без** правок `process.html`.
- `git diff --name-only` не содержит `process.html` и `pwa/public/process.html`.

**Rollback.** Не применим — правок нет.

---

### Шаг 3. Хуки списка строк и кнопок переходов

**Goal.** Тесты находят строку нужного статуса и кнопку перехода без хрупких селекторов.

**Files.** `pwa/src/views/LinesView.vue` (modify), `pwa/src/components/LineSheet.vue` (modify, если кнопки там).

**Implementation.** Точечно, ≤10 атрибутов:

| Что | Атрибуты | Сколько |
|---|---|---|
| строка списка | `data-testid="line-row"`, `data-status="<значение 1С>"` | 1 строка шаблона `<tr>` |
| кнопка перехода | `data-testid="transition"`, `data-to="<to>"` | 1 строка внутри цикла по `TRANSITIONS` (`LinesView.vue:528`) |

Итого **две** изменённые строки шаблона, а не «+атрибуты по всему файлу» (ревью §3.2).

**Tests.** Тест-первым: шаг 11 начнётся красным на отсутствии атрибутов; затем атрибуты.

**Data / reversibility.** Read-only проверки — без клика.

**Commands.** L1: `npx playwright test process-transitions.spec.ts`; L3: `task e2e && task test`.

**Done when.**
- Ни одна read-only проверка не кликает мутирующую кнопку.
- Изменены ровно 2 строки шаблона; логика не тронута; `task test` зелёный.

**Rollback.** Убрать атрибуты; удалить спеку шага 11.

---

### Шаг 4. `fixtures/health.ts` и `fixtures/auth.ts`

**Goal.** Набор корректно пропускается без стенда и входит администратором.

**Files.** `pwa/e2e/fixtures/health.ts` (create), `pwa/e2e/fixtures/auth.ts` (create).

**Implementation.**

```ts
// fixtures/health.ts — /health это SPA-заглушка (text/html 200); настоящий — /api/v1/health
export async function standStatus(baseURL: string): Promise<{ ok: boolean; why: string }> {
  try {
    const r = await fetch(`${baseURL}/api/v1/health`, { signal: AbortSignal.timeout(3000) });
    if (!r.ok) return { ok: false, why: `GET /api/v1/health → ${r.status}` };
    const j = await r.json();
    if (j.status !== 'ok' || j.database !== 'ok') return { ok: false, why: `health degraded: ${JSON.stringify(j)}` };
    return { ok: true, why: '' };
  } catch {
    return { ok: false, why: `stand unreachable: ${baseURL} — задайте PWA_URL или запустите стенд (tools/stand.ps1)` };
  }
}

export async function skipUnlessStand(test: TestType, baseURL: string): Promise<void> {
  const s = await standStatus(baseURL);
  test.skip(!s.ok, s.why);
}
```

```ts
// fixtures/auth.ts — ОДНА учётная запись: администратор (D9)
export const ADMIN_LOGIN = process.env.E2E_LOGIN_ADMIN ?? 'Администратор';
export const ADMIN_PASSWORD = process.env.E2E_PASSWORD_ADMIN ?? 'admin123';

export async function loginAsAdmin(page: Page): Promise<void> {
  await page.goto('/');
  await page.fill('[data-testid="login"]', ADMIN_LOGIN);
  await page.fill('[data-testid="password"]', ADMIN_PASSWORD);
  await page.click('[data-testid="login-submit"]');
  await expect(page.locator('[data-testid="user-menu"]')).toBeVisible();
}
```

Логин и пароль — UTF-8; в самом тесте это не проблема (браузер шлёт корректный JSON), но в
PowerShell-скриптах шага 0.1 тело обязательно кодируется в UTF-8 (иначе 401 — проверено).

**Tests.**

| File | Test | Verifies |
|---|---|---|
| `e2e/health.spec.ts` | `stand is reachable` | `standStatus` = ok на живом стенде |
| | `skips with hint when unreachable` | baseURL `http://127.0.0.1:1` → `ok:false` + текст подсказки |

**Commands.** L1: `npx playwright test health.spec.ts`; L3: `task e2e`.

**Done when.**
- Живой стенд — зелёный; `PWA_URL=http://127.0.0.1:1` — **SKIP с подсказкой**, не crash (G5).
- Health не проходит по SPA-заглушке (C5 закрыт).

**Rollback.** Удалить фикстуры и `health.spec.ts`.

---

### Шаг 5. `fixtures/nodes.ts` — модель узлов

**Goal.** Типизированный список 45 узлов, склеенный из двух файлов модели, с явной ошибкой при отсутствии модели.

**Files.** `pwa/e2e/fixtures/nodes.ts` (create).

**Implementation.** Чтение обёрнуто в `try/catch` с подсказкой (ревью §2.4) — отсутствие модели
даёт понятное сообщение, а не `ENOENT`:

```ts
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(__dirname, '../../..');

function readModel<T>(rel: string): T {
  try {
    return JSON.parse(readFileSync(resolve(ROOT, rel), 'utf8')) as T;
  } catch (e) {
    throw new Error(
      `модель ${rel} недоступна (${(e as Error).message}). ` +
      `Проверьте, что каталог docs/migration/ddd/ на месте; при отсутствии модели e2e не запускается.`);
  }
}

const nodeMap = readModel<any>('docs/migration/ddd/node-map.json');
const domain = readModel<any>('docs/migration/ddd/domain-model.json');

export interface ProcessNode {
  id: string; role: string; title: string; cov: 'ok' | 'part' | 'no';
  statuses: string[]; cols: string[]; next: { to: string; label: string }[];
  context?: string; aggregate?: string; command?: string; api?: string; stage?: number; tests?: string[];
}

// node-map.nodes — ОБЪЕКТ (45 ключей); domain.nodes — МАССИВ (45). Склейка по id.
const meta = nodeMap.nodes as Record<string, Partial<ProcessNode>>;

export const allNodes: ProcessNode[] = domain.nodes.map((n: any) => ({
  ...n, ...(meta[n.id] ?? {}), id: n.id, role: n.role, title: n.title, cov: n.cov,
}));

const orphanMeta = allNodes.filter(n => !meta[n.id]).map(n => n.id);
if (orphanMeta.length) throw new Error(`узлы без записи в node-map.json: ${orphanMeta.join(', ')}`);

export const nodesByRole = (role: string) => allNodes.filter(n => n.role === role);
export const rolesWithLanes = domain.roles as { id: string; title: string; lanes: string[]; inProcess: boolean }[];
export const nodeById = (id: string) => allNodes.find(n => n.id === id);
```

**Tests.**

| File | Test | Verifies |
|---|---|---|
| `e2e/fixtures/nodes.spec.ts` | `model has 45 nodes` | длина = 45 |
| | `node ids match between models` | ключи `node-map` ≡ `domain.nodes[].id` |
| | `every node has role and title` | нет пустых `role`/`title` |
| | `roles[].lanes cover all in-process nodes` | объединение `lanes` = множество id процесса |
| | `missing model produces a hint` | подмена пути → ошибка с подсказкой, не `ENOENT` |

**Done when.**
- Пять тестов зелёные; `allNodes.length === 45`; нет хардкода узлов в спеках (P1).

**Rollback.** Удалить файлы.

---

### Шаг 6. `fixtures/transitions.ts` — UI-переходы, серверный FSM и сценарии

**Goal.** Развести 7 UI-переходов, 10 серверных и 11 процессов, ничего не перепутав.

**Files.** `pwa/e2e/fixtures/transitions.ts` (create), `pwa/e2e/fixtures/scenarios.ts` (create).

**Implementation.**

```ts
// transitions.ts
const domain = readModel<any>('docs/migration/ddd/domain-model.json');

// uiTransitions (7) — кнопки LinesView; transitions (10) — таблица FSM сервера.
export const uiTransitions = domain.uiTransitions as {
  to: string; title: string; node: string; icon: string; roles: string[];
  views: string[]; rules: { roles: string[]; from: string[] }[];
}[];
export const serverTransitions = domain.transitions as {
  to: string; onecStatus: string; from: string[]; roles: string[];
}[];

export const adminTransitions = uiTransitions.filter(t => t.roles.includes('admin'));   // = все 7 (2.2)
```

```ts
// scenarios.ts — 11 процессов, 121 шаг
export interface ScenarioStep { nodes: string[]; note: string; status?: string }
export interface Scenario { id: string; group: string; title: string; steps: ScenarioStep[] }

export const allScenarios: Scenario[] = domain.scenarios;
export const stepsTotal = allScenarios.reduce((a, s) => a + s.steps.length, 0);        // 121
export const nodesInScenarios = new Set(allScenarios.flatMap(s => s.steps.flatMap(st => st.nodes)));
export const orphanNodes = domain.nodes.map((n: any) => n.id).filter((id: string) => !nodesInScenarios.has(id));
```

**Tests.**

| File | Test | Verifies |
|---|---|---|
| `e2e/fixtures/transitions.spec.ts` | `ui transitions = 7` / `server transitions = 10` | числа модели |
| | `admin is in all ui transitions` | D9: админ исполняет действия каждой роли |
| | `every ui transition has a title and node` | нет пустых полей |
| `e2e/fixtures/scenarios.spec.ts` | `scenarios = 11, steps = 121` | числа модели |
| | `every scenario starts and ends with a node` | нет пустых шагов |
| | `orphan nodes are exactly the 9 known` | `M2a, M18, A1, A2, A5, A0, G2, G7, G8` (C11) |

**Done when.**
- Тесты зелёные; в спеках нет хардкода переходов и сценариев (P1).

**Rollback.** Удалить файлы.

---

### Шаг 7. `process-nodes.spec.ts` — 45 узлов

**Goal.** Каждый узел модели проверен в DOM; расхождение модели и UI ломает сборку.

**Files.** `pwa/e2e/process-nodes.spec.ts` (create).

**Implementation.**

```ts
// Роль узла берётся из дорожки: lane.className = 'lane ' + role.id (process.html:953).
// Правка process.html не требуется (C12, шаг 2 снят).
const laneRole = (el: Locator) => el.evaluate(e =>
  e.closest('.lane')!.className.split(/\s+/).find(c => c !== 'lane' && c !== 'dim')!);

for (const node of allNodes) {
  test(`node ${node.id} renders with model role, title and coverage`, async ({ page, baseURL }) => {
    await skipUnlessStand(test, baseURL!);
    await page.goto('/process.html');
    const el = page.locator(`[data-id="${node.id}"]`);
    await expect(el, `узел ${node.id} из модели не отрисован в process.html`).toBeVisible();
    await expect(el.locator('.ntitle')).toHaveText(node.title);
    await expect(el).toHaveClass(new RegExp(`\\bcov-${node.cov}\\b`));
    await expect(await laneRole(el), `узел ${node.id} лежит не в своей дорожке`).toBe(node.role);
  });
}

test('every lane holds exactly the nodes of its role', async ({ page }) => {
  await page.goto('/process.html');
  for (const role of rolesWithLanes.filter(r => r.inProcess)) {
    const inLane = await page.locator(`.lane.${role.id} [data-id]`)
      .evaluateAll(els => els.map(e => e.getAttribute('data-id')!));
    expect(inLane.sort(), `дорожка ${role.id} не совпадает с roles[].lanes модели`).toEqual([...role.lanes].sort());
  }
});
```

**Ожидаемое число тестов: 45 + 1 = 46** (G2: ≥45).

**Data / reversibility.** Статическая страница, read-only.

**Commands.**
```powershell
cd pwa
npx playwright test process-nodes.spec.ts
npx playwright test process-nodes.spec.ts --list | Measure-Object -Line   # G2
npx playwright test
```

**Done when.**
- `--list` ≥45 тестов в файле; все зелёные; без стенда — SKIP с подсказкой.
- Добавление узла в модель **без** правки `process.html` делает тест красным (проверяется в шаге 8).

**Rollback.** Удалить спеку.

---

### Шаг 8. `parity.spec.ts` — сторож модели (главный артефакт)

**Goal.** Расхождение модели и UI ломает сборку в **оба** направления.

**Files.** `pwa/e2e/parity.spec.ts` (create).

**Implementation.** Три направления: `node-map ↔ domain-model`, `model → UI`, `UI → model`.

```ts
test('model ↔ model: node-map.json and domain-model.json agree', async () => {
  const a = Object.keys(nodeMap.nodes), b = allNodes.map(n => n.id);
  expect(a, 'множества id разошлись между node-map.json и domain-model.json').toEqual(b);
});

test('model → UI: every model node is rendered', async ({ page }) => {
  await page.goto('/process.html');
  const missing = [];
  for (const id of allNodes.map(n => n.id))
    if (await page.locator(`[data-id="${id}"]`).count() === 0) missing.push(id);
  expect(missing, `узлы модели не отрисованы: ${missing.join(', ')}. ` +
    `Добавьте узел в process.html или удалите из модели.`).toEqual([]);
});

test('UI → model: every rendered node is declared in the model', async ({ page }) => {
  await page.goto('/process.html');
  const rendered = await page.locator('[data-id]').evaluateAll(els => els.map(e => e.getAttribute('data-id')!));
  const declared = new Set(allNodes.map(n => n.id));
  const extra = [...new Set(rendered)].filter(id => !declared.has(id));
  expect(extra, `узлы отрисованы, но отсутствуют в модели: ${extra.join(', ')}. ` +
    `Добавьте в node-map.json/domain-model.json или удалите из process.html.`).toEqual([]);
});
```

**Тест-сторож (G3, обязателен по заданию §4/P7).** Временно добавить фиктивный узел в
`domain-model.json` → `parity.spec.ts` красный → `git checkout` → зелёный. Логи — в отчёт.
Модель в коммит **не** попадает.

**Data / reversibility.** Чтение; временная правка модели — только локально, с обязательным откатом.

**Commands.**
```powershell
cd pwa; npx playwright test parity.spec.ts
Copy-Item ../../docs/migration/ddd/domain-model.json $env:TEMP/dm.bak
#   временно добавить узел XX1 → ожидать красный → вернуть файл
npx playwright test parity.spec.ts
```

**Done when.**
- Зелёный на неизменной модели; красный при фиктивном узле; зелёный после отката (G3).
- `git diff --name-only` не содержит `docs/migration/ddd/*`.

**Rollback.** Удалить спеку.

---

### Шаг 9. `process-view.spec.ts` — раздел «Процессы»

**Goal.** Четыре правила применения изменений и админ-гейт раздела проверены в UI.

**Files.** `pwa/e2e/process-view.spec.ts` (create).

**Implementation.** Покрывает check.md §1.2, шаги 1–3:

```ts
test('admin sees the four process-change rules', async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto('/processes');
  const notice = page.locator('section[aria-label="Как применяются изменения процессов"]');
  await expect(notice).toBeVisible();
  for (const head of ['Не влияют на незавершённые', 'Могут наследоваться',
                      'Начинаются только с первого узла', 'Не затрагивают начатое'])
    await expect(notice).toContainText(head);
  await expect(page.getByText('Интерактивная схема: ТЗ × схема × матрица × код')).toBeVisible();
});

test('embedded schema renders nodes inside the iframe', async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto('/processes');
  const frame = page.frameLocator('iframe[title="Управление процессами"]');
  await expect(frame.locator('[data-id="M3"]')).toBeVisible();
});
```

**Админ-гейт.** Поскольку логинится только администратор (D9), «не-админ не видит раздел»
проверяется **без второго пользователя**: запросом к API без токена и с невалидным токеном.

```ts
test('route is guarded: no session means no access', async ({ request }) => {
  const r = await request.get('/api/v1/matrix');           // без Authorization
  expect([401, 403]).toContain(r.status());
});
```

Полноценная проверка «чужая роль» остаётся на уровне API/unit (`task test`): там уже есть тесты
матрицы по ролям. Это следствие D9 и фиксируется в §11.

**Tests.** 3 теста; опираются на `RULES` и `aria-label` (ProcessView.vue:5–8, 14) — существующие якоря.

**Data / reversibility.** Read-only.

**Commands.** L1: `npx playwright test process-view.spec.ts`; L3: `task e2e`.

**Done when.**
- Все 4 правила найдены (check.md §1.2 шаг 2); iframe-путь работает через `frameLocator`.
- Гейт маршрута проверен; отсутствие сессии даёт 401/403.

**Rollback.** Удалить спеку.

---

### Шаг 10.1. Аудит DOM вкладки редактирования

**Goal.** Зафиксировать селекторы вкладки «Редактирование процесса» до написания тестов.

**Files.** `logs/process-edit-dom.md` (create).

**Implementation.** Найти и записать id/классы: переключатель `[data-view="edit"]`
(process.html:214 подтверждён), таблица узлов, кнопки «Сохранить», «+ Узел», «Сбросить к исходному»,
«Экспорт JSON», «Импорт JSON». Зафиксировать состояние по умолчанию (`gapsOnly`, `roleFilter`).

**Tests.** Нет — аудит. Оценка шага 10 уточняется по результатам (задание §10: без аудита оценка
занижается в 2–3 раза).

**Done when.**
- Таблица «элемент → селектор → проверено» заполнена; для каждого элемента указано, найден ли он поиском.
- Оценка шага 10 подтверждена или скорректирована.

**Rollback.** Не требуется.

---

### Шаг 10. `process-edit.spec.ts` — вкладка редактирования (check.md §1.2, шаги 4–8)

**Goal.** Правка узлов, «+ Узел», «Сбросить к исходному», экспорт/импорт проверены и обратимы.

**Files.** `pwa/e2e/process-edit.spec.ts` (create).

**Implementation.** Работа внутри `/process.html`; правки — в `localStorage` (check.md:65),
поэтому reversibility тривиальна: `afterEach` очищает хранилище.

```ts
test.afterEach(async ({ page }) => { await page.evaluate(() => localStorage.clear()); });

test('edit tab lists all model nodes', async ({ page }) => { /* счётчик строк = 45 + заголовок */ });
test('saving a title survives reload', async ({ page }) => { /* F5 → значение на месте */ });
test('add node increases the counter', async ({ page }) => { /* «+ Узел» */ });
test('reset restores the baseline configuration', async ({ page }) => { /* счётчик = исходный */ });
test('export/import round-trip loses nothing', async ({ page }) => { /* скачать → импорт → равенство */ });
```

Селекторы — из шага 10.1, не по догадкам.

**Tests.** 5 тестов.

**Data / reversibility.** Только `localStorage`; `afterEach` очищает; сервер не involved;
`fullyParallel` безопасен.

**Commands.** L1: `npx playwright test process-edit.spec.ts`; L2: `npx playwright test`.

**Done when.**
- Все тесты зелёные **дважды подряд** (нет «залипания»).
- Порядок тестов не влияет на результат; ни одной правки на сервере/в БД.

**Rollback.** Удалить спеку.

---

### Шаг 11. `process-transitions.spec.ts` — FSM в UI (read-only, админ)

**Goal.** Админ видит все 7 переходов модели; кнопки соответствуют `uiTransitions`.

**Files.** `pwa/e2e/process-transitions.spec.ts` (create).

**Implementation.**

```ts
for (const t of adminTransitions) {                    // все 7 (2.2)
  test(`admin is offered transition "${t.title}" (${t.to})`, async ({ page }) => {
    await loginAsAdmin(page);
    await page.goto('/lines');
    await expect(page.locator(`[data-testid="transition"][data-to="${t.to}"]`)).toBeEnabled();
  });
  test(`transition "${t.to}" is not offered for a status it forbids`, async ({ page }) => {
    // allowedFrom(t, 'admin') — из uiTransitions[].rules; берём статус ВНЕ этого списка
  });
}
```

**Ожидаемое число тестов: 7 × 2 = 14.** Число вычисляется из модели, а не хардкодится.

**Role-негативы убраны из UI (D9).** Раньше шаг 11 логинился под кладовщиком, чтобы проверить
«перехода нет у чужой роли». Теперь логин один — администратор, у которого есть все переходы;
проверка ролей живёт в API/unit (`task test`), где она уже есть. В UI вместо этого проверяется
**негатив по статусу** (`allowedFrom`), что для админа осмысленно.

**Data / reversibility.** Read-only: клик по мутирующей кнопке не выполняется.

**Commands.** L1: `npx playwright test process-transitions.spec.ts`; L3: `task e2e`.

**Done when.**
- Число тестов = 2 × число `adminTransitions` из модели; выводится в отчёт.
- Ни одного клика по мутации; повторный прогон не меняет данные.

**Rollback.** Удалить спеку.

---

### Шаг 12a. `process-scenarios.spec.ts` — все процессы от начала до конца

**Goal.** Каждый из **11 процессов** проверен сквозным прогоном от первого узла до последнего.

**Files.** `pwa/e2e/process-scenarios.spec.ts` (create).

**Implementation.** Один тест на процесс + три инварианта.

```ts
for (const s of allScenarios) {
  test(`scenario ${s.id} (${s.title}) walks ${s.steps.length} steps end-to-end`, async ({ page }) => {
    await skipUnlessStand(test, baseURL!);
    await page.goto('/process.html');
    // 1. каждый узел каждого шага присутствует в схеме
    for (const step of s.steps)
      for (const id of step.nodes)
        await expect(page.locator(`[data-id="${id}"]`), `шаг "${step.note}": узел ${id} не найден`).toBeVisible();
    // 2. первые узлы шага i+1 достижимы из шага i по связям next модели
    // 3. цепочка сходится: первый шаг — стартовый узел, последний — конечный
  });
}

test('scenario chains are connected via model next-links', async () => {
  for (const s of allScenarios) {
    const chain = s.steps.flatMap(st => st.nodes);
    for (let i = 1; i < chain.length; i++) {
      const from = nodeById(chain[i - 1]), to = chain[i];
      if (!from || from.next.some(n => n.to === to)) continue;   // прямая связь
      // иначе — допустимо только для параллельных шагов (nodes.length > 1)
    }
  }
});

test('player runs every scenario from the first node', async ({ page }) => {
  // btnPlay: проверяем, что плеер активирует первый узел цепочки (правило «начинаются с первого узла»)
});

test('orphan nodes are covered by the node suite, not by scenarios', async () => {
  expect(orphanNodes.sort()).toEqual(['A0','A1','A2','A5','G2','G7','G8','M18','M2a']);   // C11
});
```

**Ожидаемое число тестов: 11 + 3 = 14.** Полнота процессов проверяется гейтом шага 13a.

**Data / reversibility.** Read-only: проверяется **соответствие схемы и порядка шагов**, а не
исполнение переходов. Исполнение — в шаге 12 (мутации), потому что оно меняет статусы.

**Commands.** L1: `npx playwright test process-scenarios.spec.ts`; L3: `task e2e`.

**Done when.**
- 11 процессов проходят сквозную проверку; 121 шаг покрыт.
- Число шагов в отчёте равно `stepsTotal` из модели.
- Правило «начинаются только с первого узла» проверено на плеере.

**Rollback.** Удалить спеку.

---

### Шаг 12. `process-transitions-mutation.spec.ts` — мутации (`@mutation`)

**Goal.** Сквозное исполнение переходов работает и **не оставляет ghost-данных**.

**Files.** `pwa/e2e/process-transitions-mutation.spec.ts` (create).

**Implementation.**

```ts
test.describe('transitions @mutation', () => {
  test.describe.configure({ mode: 'serial' });           // порядок = порядок в файле (ревью §3.3)
  test.skip(process.env.E2E_MUTATIONS !== '1',
    'мутации — только на изолированном стенде: E2E_MUTATIONS=1 (см. pwa/e2e/README.md)');
  // 2 сценария: happy, stock — реальные переходы цепочкой, затем откат
});
```

Исполняются **2 из 11** процессов (не все): полный прогон 121 шага мутациями занял бы часы и
требовал бы пересоздания стенда. Остальные 9 покрыты read-only в шаге 12a. Это расхождение
фиксируется в отчёте §5.

**Tests.**

| File | Test | Verifies |
|---|---|---|
| `...mutation.spec.ts` | `happy chain executes` | цепочка переходов проходит |
| | `state restored after chain` | статус вернулся к исходному |
| | `second run is idempotent` | два прогона без «залипания» (G6) |

**Data / reversibility.** Обязательный откат; при невозможности отката тест не входит в CI-гейт
(открытый вопрос O2 — эндпоинт отката). Изолированный стенд `VITAUTO_DB` — не рабочий.

**Commands.** L1: `$env:E2E_MUTATIONS=1; npx playwright test --grep @mutation`; L2: повторить дважды.

**Done when.**
- Цепочка проходит, состояние восстанавливается, второй прогон — тот же результат (G6).
- В `task e2e` эти тесты **SKIP** (не мутируют рабочий стенд).
- Нет `describe.parallel` для мутаций.

**Rollback.** Удалить спеку; при необходимости пересоздать стенд.

---

### Шаг 13a. Скрипты: каталог и гейт полноты

**Goal.** E2e-часть репозитория **управляется скриптами**: каталог генерируется из модели,
полнота проверяется машинно, а не глазами.

**Files.** `pwa/scripts/e2e-catalog.mjs` (create), `pwa/scripts/e2e-coverage.mjs` (create),
`pwa/package.json` (+2 скрипта), `Taskfile.yml` (+2 задачи).

**Implementation.**

```js
// pwa/scripts/e2e-coverage.mjs — падает, если узел или процесс не покрыт
// Покрытие = узел есть в process-nodes (все 45) ИЛИ в сценариях; процесс — в process-scenarios.
import { readFileSync } from 'node:fs';
const dm = JSON.parse(readFileSync('../../docs/migration/ddd/domain-model.json', 'utf8'));
const spec = readFileSync('e2e/process-scenarios.spec.ts', 'utf8');
const missing = dm.scenarios.filter(s => !spec.includes(s.id)).map(s => s.id);
const orphan  = dm.nodes.map(n => n.id).filter(id => !dm.scenarios.some(s => s.steps.some(st => st.nodes.includes(id))));
if (missing.length) { console.error(`процессы без теста: ${missing.join(', ')}`); process.exit(1); }
console.log(`процессов покрыто: ${dm.scenarios.length}; узлов вне сценариев (покрыты process-nodes): ${orphan.length}`);
```

```js
// pwa/scripts/e2e-catalog.mjs — генерирует docs/e2e/catalog.md из модели
// Таблицы: узлы × роли × покрытие; процессы × шаги × узлы; переходы × роли × виды.
```

```json
"e2e:catalog": "node scripts/e2e-catalog.mjs > ../../docs/e2e/catalog.md",
"e2e:coverage": "node scripts/e2e-coverage.mjs"
```

**Почему гейт обязателен.** Без него «все процессы покрыты» — утверждение из отчёта, которое
развалится при добавлении 12-го сценария. С ним новый процесс **ломает сборку**, пока не появится тест.

**Tests.**

| File | Test | Verifies |
|---|---|---|
| `e2e/scripts.spec.ts` | `coverage script passes on current model` | `node scripts/e2e-coverage.mjs` → exit 0 |
| | `coverage script fails on a model with an extra scenario` | подмена модели → exit 1 |
| | `catalog is up to date` | `e2e:catalog` не меняет `docs/e2e/catalog.md` (`git diff --exit-code`) |

**Done when.**
- `npm run e2e:coverage` = 0 на текущей модели и ≠0 при добавленном сценарии (проверено).
- `npm run e2e:catalog` детерминирован (повторный запуск не меняет файл).
- Гейт входит в CI (шаг 14).

**Rollback.** Удалить скрипты, задачи и каталог.

---

### Шаг 13. Покрытие check.md и README

**Goal.** Явно видно, какие ручные кейсы стали e2e, какие нет и почему.

**Files.** `pwa/e2e/README.md` (create), `docs/e2e/check-coverage.md` (create).

**Implementation.**

| Кейс check.md | Покрыт e2e | Где |
|---|---|---|
| §1.1 матрица прав (админ) | частично | `process-view.spec.ts` (гейт маршрута); правка ячеек — unit `task test` |
| §1.2 управление процессами (шаги 1–3) | **да** | `process-view.spec.ts` |
| §1.2 шаги 4–8 (вкладка редактирования) | **да** | `process-edit.spec.ts` |
| §1.2 экспорт/импорт JSON | **да** | `process-edit.spec.ts` |
| Все 11 процессов | **да** | `process-scenarios.spec.ts` |
| §1.3 запрет удаления | частично | `process-transitions.spec.ts` (негатив по статусу); роли — unit |
| §1.4–1.8, §3, §3.1, §3.2, §4 | нет | уже покрыты unit/API-тестами `task test`; e2e дублировал бы |
| §7 (check.md:355-373) | нет | **дефект документа**: секция повреждена двойной кодировкой — O3 |

`README.md` отвечает на 4 вопроса: как запускать (`PWA_URL`, `task e2e`, `E2E_MUTATIONS`,
`e2e:coverage`), что покрыто, что нет (OData, мутации, внешние интеграции, 9 узлов вне сценариев),
как добавить новый узел или процесс (правка `process.html` → `extract-domain.mjs` → тест появляется
автоматически, гейт полноты подтверждает).

**Done when.**
- README отвечает на 4 вопроса; таблица покрытия ссылается на конкретные спеки.
- Указано, что мутации — в одном `describe`, порядок = порядок в файле (ревью §3.3).

**Rollback.** Удалить оба файла.

---

### Шаг 14. CI: job e2e, порядок read-only → мутации

**Goal.** e2e идут в CI, не пропускаются молча, и порядок соответствует заданию §5.2.

**Files.** `.github/workflows/ci.yml` (modify).

**Implementation.**

```yaml
  e2e:
    runs-on: ubuntu-latest
    services:
      postgres: { image: postgres:18, env: { POSTGRES_PASSWORD: postgres }, ports: ["5434:5432"],
                  options: --health-cmd pg_isready --health-interval 5s --health-retries 10 }
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: cd pwa && npm ci
      - run: cd pwa && npx playwright install --with-deps chromium
      # 1) модель: каталог и полнота — до тестов
      - run: cd pwa && npm run e2e:coverage
      # 2) read-only (мутации исключены тегом)
      - run: cd pwa && npx playwright test --grep-invert @mutation
      # 3) мутации — последними и только на изолированном стенде
      - name: e2e mutations
        if: env.E2E_MUTATIONS == '1'
        run: cd pwa && npx playwright test --grep @mutation
      # 4) SKIP в CI = провал job
      - name: no silent skips
        run: |
          cd pwa
          npx playwright test --grep-invert @mutation --reporter=json > e2e.json || true
          node -e "const s=require('./e2e.json').stats; if(!s.expected){console.error('все тесты пропущены');process.exit(1)}"
      - uses: actions/upload-artifact@v4
        if: failure()
        with: { name: playwright-report, path: pwa/e2e-report }
```

Пункты задания «mutations last» (шаг 3) и «SKIP в CI = провал» (шаг 4) закрыты явно.
Если изолированного стенда в CI нет, `E2E_MUTATIONS` не выставляется, и это **написано в README**
как «мутации в CI всегда SKIP до появления изолированного стенда» (ревью §2.3).

**Done when.**
- Job красный при отсутствии стенда (не «зелёный с 46 skip»).
- Порядок: coverage → read-only → mutations → no-skip-check.
- `e2e:odata` в CI не добавлен (нужна публикация 1С) — указано в README.

**Rollback.** Удалить job.

---

### Шаг 15. Отчёт по §9 задания

**Goal.** Отдать отчёт в формате задания, с честными «не покрыто» и проверяемыми числами.

**Files.** `docs/e2e/report.md` (create).

**Implementation.** Шаблон задания §9 дословно, с пометкой «заполнять фактическими числами»:

```markdown
# Отчёт: Playwright + e2e по процессам и узлам
## 1. Что установлено          — @playwright/test <версия>, chromium (Firefox не ставился: O4)
## 2. Покрытие                 — таблица: узлов 45, тестов в process-nodes N,
##                                процессов 11, шагов 121, тестов в process-scenarios K,
##                                переходов 7, тестов в process-transitions L, мутаций M
## 3. Parity guard              — три направления; мета-тест G3 (лог фиктивного узла)
## 4. Покрытие check.md         — таблица «кейс → покрыт → где»
## 5. Что НЕ покрыто и почему   — OData, 9 узлов вне сценариев, 9 из 11 процессов без мутаций,
##                                роли (D9), внешние интеграции, мобильные раскладки
## 6. Гейты                     — G1…G6 со статусом; G4 с оговоркой о baseline-diff
## 7. Что изменено в pwa/src    — 4 data-testid, 2 строки шаблона LinesView, 1 строка process.html
## 8. Как запускать             — PWA_URL, task e2e, E2E_MUTATIONS, e2e:coverage
## 9. Риски и открытые вопросы  — O2, O3, O4
```

Числа берутся командами, а не оценкой:

```powershell
cd pwa
npx playwright test process-nodes.spec.ts --list | Measure-Object -Line
npx playwright test process-scenarios.spec.ts --list | Measure-Object -Line
node -e "const d=require('../../docs/migration/ddd/domain-model.json');console.log(d.scenarios.length, d.scenarios.reduce((a,s)=>a+s.steps.length,0))"
```

**Метрика успеха (задание §11) — указывается в отчёте явно:**

> **Число узлов и процессов, для которых расхождение модели и UI ломает сборку.**
> Реализуется: `parity.spec.ts` (шаг 8, три направления) + `process-nodes.spec.ts` (шаг 7, 45+1)
> + `process-scenarios.spec.ts` (шаг 12a, 11 процессов / 121 шаг) + гейт полноты
> `e2e-coverage.mjs` (шаг 13a). Косметические e2e (загрузка страницы, скриншоты) не добавляются —
> они не увеличивают метрику.

**Оговорка по G4 (ревью §3.4).** `git diff --exit-code` в этом репозитории не пуст по независящим
причинам ([plan.md](plan.md) §0.3a). Поэтому G4 закрывается **условно**: `git diff --name-only`
должен совпадать с `logs/e2e-baseline-diff.txt` из шага 0.1. Формулировка «G4 ✅» без этой оговорки
запрещена.

**Done when.**
- Каждое число воспроизводится указанной рядом командой.
- Мета-тест G3 подтверждён логом; G4 — с оговоркой о baseline.
- Перечислены O2–O4 и 9 узлов вне сценариев.

**Rollback.** Не требуется.

---

## 6. Сводная таблица

| Шаг | Название | Фаза | Оценка | Ключевой тест |
|---|---|---|---|---|
| 0.1 | Базовый замер, стенд, вход админа | 0 | 1,5 ч | вход админа ok + baseline-diff |
| 0.2 | Установка Playwright и конфиг | 0 | 2 ч | `npx playwright --version` |
| 0.3 | Разделение раннеров | 0 | 2 ч | `task e2e:odata` = прежний результат |
| 1 | Хуки авторизации (`pwa/src`) | A | 2 ч | `admin logs in` |
| 2 | **СНЯТ** — роль уже в классе дорожки | A | 0 ч | `node <id> sits in the lane of its model role` (шаг 7) |
| 3 | Хуки строк и кнопок (2 строки) | A | 3 ч | `transition` находится по `data-to` |
| 4 | `fixtures/health.ts`, `auth.ts` | B | 2,5 ч | SKIP with hint (G5) |
| 5 | `fixtures/nodes.ts` (+ `try/catch`) | B | 4 ч | `node ids match between models` |
| 6 | `fixtures/transitions.ts`, `scenarios.ts` | B | 4 ч | `admin is in all ui transitions` |
| 7 | `process-nodes.spec.ts` (45+1) | C | 6 ч | `node N1 renders …` (G2) |
| 8 | `parity.spec.ts` (3 направления) | C | 5 ч | мета-тест G3 |
| 9 | `process-view.spec.ts` (4 правила) | C | 3 ч | `admin sees the four rules` |
| 10.1 | Аудит DOM вкладки редактирования | C | 2 ч | `logs/process-edit-dom.md` |
| 10 | `process-edit.spec.ts` | C | 8 ч | `reset restores baseline` |
| 11 | `process-transitions.spec.ts` (админ) | C | 5 ч | `admin is offered transition` |
| 12a | `process-scenarios.spec.ts` (11 процессов) | C | 7 ч | `scenario happy walks 17 steps` **(D10)** |
| 12 | `...mutation.spec.ts` (`@mutation`) | C | 8 ч | `second run is idempotent` (G6) |
| 13a | Скрипты каталога и полноты | D | 5 ч | `coverage script fails on extra scenario` **(D11)** |
| 13 | check.md-покрытие + README | D | 4 ч | таблица покрытия |
| 14 | CI job e2e (порядок + no-skip) | D | 3 ч | job красный без стенда |
| 15 | Отчёт §9 + метрика | D | 2,5 ч | числа воспроизводимы |

**Итого ≈ 78 ч.** Оценка шага 10 уточняется после шага 10.1. Шаг 2 снят (C12) — правок `process.html` нет.

---

## 7. Гейты задания → шаги

| Гейт | Как закрывается | Шаг |
|---|---|---|
| **G1** Playwright установлен | `--version`, `--list` | 0.2 |
| **G2** 100 % узлов (≥45) | `process-nodes.spec.ts --list` → 46 | 7 |
| **G3** parity-сторож | фиктивный узел → красный → откат → зелёный | 8 |
| **G4** L3 зелёный | `task lint && task test && task e2e` + diff = baseline | 15 |
| **G5** skip with hint | `PWA_URL=http://127.0.0.1:1` → SKIP, не crash | 4 |
| **G6** reversibility | мутационный спек дважды подряд | 12 |
| **+ полнота процессов** | `npm run e2e:coverage` = 0; 11 процессов, 121 шаг | 13a |

**G4 — условный** (ревью §3.4): baseline-diff зафиксирован в `logs/e2e-baseline-diff.txt`;
проверка — совпадение `git diff --name-only` с baseline, а не пустой diff.

---

## 8. Приёмка (задание §8) → как проверяется

| # | Критерий | Проверка |
|---|---|---|
| 1 | ≥45 тестов в `process-nodes.spec.ts` | `--list` |
| 2 | Прогон зелёный или SKIP с hint | `task e2e`; `PWA_URL=…:1 task e2e` → SKIP |
| 3 | parity падает на фиктивном узле и проходит после отката | лог мета-теста (шаг 8) |
| 4 | `task lint && task test && task e2e` зелёные | последовательный прогон |
| 5 | Существующие `*.e2e.js` не сломаны | `task e2e:odata` = прежний результат |
| 6 | `task e2e` в Taskfile, job в CI | diff `Taskfile.yml`, `ci.yml` |
| 7 | README объясняет запуск/покрытие/добавление узла | ревью README |
| 8 | Отчёт: какие кейсы check.md покрыты | `docs/e2e/check-coverage.md` + §4 отчёта |
| 9 | Нет правок `pwa/src` сверх необходимого | diff: 4 `data-testid` + 2 строки шаблона `LinesView.vue`; `process.html` не тронут |
| 10 | Нет `waitForTimeout`, нет правок `odata/backend.js` | `grep -r waitForTimeout pwa/e2e` = 0 |
| **11** | **Все 11 процессов покрыты от начала до конца** | `process-scenarios.spec.ts` (11 тестов) + `e2e:coverage` = 0 |
| **12** | **Только администратор как учётная запись** | `fixtures/auth.ts` содержит один логин; `E2E_LOGIN_*` для других ролей не читается |
| **13** | **E2e-часть управляется скриптами** | `npm run e2e:catalog` детерминирован; `e2e:coverage` ломается на новом процессе |

**Метрика успеха (задание §11).** Число узлов и процессов, для которых расхождение модели и UI
**ломает сборку**: `parity.spec.ts` (3 направления) + `process-nodes.spec.ts` (45+1) +
`process-scenarios.spec.ts` (11/121) + гейт полноты `e2e-coverage.mjs`. «Косметические» e2e
(загрузка страницы, скриншоты) не добавляются — они метрику не увеличивают.

---

## 9. Риски

| Риск | Контроль |
|---|---|
| Кириллица в логине бьётся при ручных запросах | Шаг 0.1: тело в UTF-8 (`[Text.Encoding]::UTF8.GetBytes`); в браузере проблемы нет. Проверено: `ConvertTo-Json` даёт 401, UTF-8-байты — 201 |
| Роли не тестируются в UI (D9) | Осознанное сужение: негативы по ролям — в API/unit (`task test`), где уже есть; зафиксировано в §11 |
| Мутации оставляют ghost-данные | Шаг 12: `@mutation` + `describe.serial` + откат + `E2E_MUTATIONS=1`; вне гейта CI |
| Селекторы вкладки редактирования неизвестны | Шаг 10.1 — аудит **до** тестов |
| `process.html` дублируется в 4 местах | Шаг 2 правит корневой и `pwa/public/`; идентичность проверяется в Done when |
| Полнота процессов «на словах» | Шаг 13a: `e2e-coverage.mjs` ломает сборку при новом процессе без теста |
| 9 узлов вне сценариев забудут | Шаг 12a: тест `orphan nodes are exactly the 9 known`; шаг 7 покрывает их поузлово |
| G4 формально «зелёный» при известном diff | Шаг 15: G4 условный, сверка с `logs/e2e-baseline-diff.txt` |
| Долгий e2e в CI | read-only `fullyParallel`; мутации serial вне гейта; timeout 30 с |
| Модель правится под тест | P1: любая правка `docs/migration/ddd/*` в коммите — нарушение (проверяется `git diff --name-only`) |

---

## 10. Открытые вопросы

| # | Вопрос | Кто | Влияние |
|---|---|---|---|
| **O1** | ~~Логины ролей стенда~~ | — | **Закрыт**: используется только `Администратор`/`admin123`, проверен на стенде (2.2) |
| **O2** | Есть ли эндпоинт отката статуса строки, или откат только обратным переходом FSM | бэкенд | шаг 12: reversibility мутаций; при отсутствии — мутации вне CI |
| **O3** | `check.md:355-373` повреждён двойной кодировкой — восстановить? | владелец документа | шаг 13: часть кейсов нечитаема, маппинг покрытия неполон |
| **O4** | Нужен ли мобильный проект Playwright | заказчик | шаг 0.2: только chromium; `.frame` рассчитан на `100dvh` |

---

## 11. Что не покрыто и почему

- **OData-режим** (`pwa/src/odata/backend.js`, 794 строки) — выводится из эксплуатации
  ([plan.md](plan.md) §7.6); легаси-набор `e2e:odata` не расширяется.
- **Роли как отдельные учётные записи** (D9) — UI-проверки идут от администратора, который
  исполняет действия каждой роли. Негативы «чужая роль» остаются в API/unit (`task test`):
  матрица по 7 ролям, `TestDenyReason`, `TestGuards_*`, тесты `arm`/`api`.
- **9 узлов вне сценариев** (`M2a, M18, A1, A2, A5, A0, G2, G7, G8`) — покрыты поузлово (шаг 7),
  сквозным прогоном принципиально не покрываются: их нет ни в одном из 11 процессов.
- **9 из 11 процессов без мутаций** — полный прогон 121 шага мутациями занял бы часы и требовал
  пересоздания стенда; мутируют 2 процесса (`happy`, `stock`), остальные 9 — read-only (шаг 12a).
- **Кейсы check.md §1.4–1.8, §3, §3.1, §3.2, §4** — уже покрыты unit/API-тестами `task test`.
- **Внешние интеграции** (1С, `integration.outbox`) — вне scope UI-e2e.
- **Мобильные раскладки** — O4.

---

## 12. Что не делать

| Не делать | Почему |
|---|---|
| Хардкод узлов/переходов/сценариев в спеках | новый узел в модели не сломает тест → молчаливое расхождение (P1) |
| `[data-node-id]` | атрибута нет; правильный — `[data-id]` (C1) |
| `data.nodes` как массив | это объект, без `title`/`role` (C2) |
| UI-переходы по `transitions` | это серверная таблица из 10, кнопок 7 (C3) |
| Health по `/health` с `r.ok` | SPA-заглушка всегда 200 → ложный «ок» (C5) |
| «Узел виден для роли» на `process.html` | все узлы рендерятся всем (C9) |
| «Админ правит любое поле» | 9 колонок `writable:false` даже у админа (C10) |
| Логин под каждой ролью | D9: одна учётная запись; роли проверяются в API/unit |
| Считать сценарии полным покрытием узлов | 9 узлов вне сценариев (C11) |
| `waitForTimeout` | флаки; только `expect(locator)…` |
| Правка модели под тест | модель — источник истины (P1) |
| `describe.parallel` для мутаций | нарушает reversibility (P4) |
| Правки `pwa/src/**` сверх 4+2 строк | косметика — вне задания |
| Объявлять G4 «зелёным» без оговорки | baseline-diff известен (plan.md §0.3a) |
| Добавлять `data-role` в `process.html` | роль уже в классе дорожки (C12) — лишняя production-правка |
