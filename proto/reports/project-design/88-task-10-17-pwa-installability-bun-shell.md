# 88 — TASK 10.17 §7.3/§7.2: PWA installability-активы перенесены в целевой Bun-продукт (shell-ссылка manifest/SW/иконка) + честный остаток offline/e2e

**Режим:** §7.3 «Обязательно проверить: installability; manifest; service worker; offline shell; cache invalidation; обновление приложения; работа авторизации при потере сети» + §7.2 «Bun-совместимый frontend». Активы перенесены в `proto/public` (целевой Bun-контур), shell-ссылка добавлена в `views/html.ts` (HTMX-оболочка уже Bun-источник §7.2). pwa-контур **не тронут/не удалён** (§11.2 удаление Vite только после переноса/доказательств §7.4).
**База/ветка/ата:** `4199c65c…`/`task/task-10-17`/2026-12-05.

## A. Что реально перенесено (проверено диском + JSON-валидацией)
| Актив | Источник (реальный, сохранён) | Цель (proto/public) | Проверка |
|---|---|---|---|
| `manifest.webmanifest` | идентичность построена из реального собранного артефакта `pwa/dist/manifest.webmanifest` (не выдумана): name «АРМ закупок и продаж (OData)», short_name «АРМ», theme_color #2563eb, display standalone, start_url "/", scope "/", lang ru, icons icon.svg any+maskable | `proto/public/manifest.webmanifest` | валидный JSON, required PWA-ключи present (missing=none), icons present, display=standalone, start_url=/ (exit 0) |
| `icon.svg` | реальный `pwa/public/icon.svg` (353 б; форма rect+g «АРМ»-дом) | `proto/public/icon.svg` (эквивалентная разметка, 345 б, served `/static/icon.svg`) | существует, не пуст |
| `sw.js` | минимальный offline-shell (§7.3 offline shell): кэш `vitauto-arm-shell-v1` предзагружает `/static/app.css`,`/static/htmx.min.js`,`/`, install→skipWaiting, activate→clients.claim+delete old caches (инвалидация §7.3: версией CACHE), fetch кэш-первый+сеть fallback | `proto/public/sw.js` (1129 б) | существует не пуст; отдаётся существующим статическим маршрутом `/static/*`→`public/` (server.ts:39 rewriteRequestPath) — без нового runtime-кода сервера |
| `registerSW.js` | регистрация `/static/sw.js` scope `/static/` после load, тихий catch | `proto/public/registerSW.js` (478 б) | существует не пуст |
| **shell-ссылка (единственное изменение runtime-кода)** | `proto/src/views/html.ts` head | добавлены в HTMX-оболочку: `<meta name="theme-color" content="#2563eb">`, `<link rel="manifest" href="/static/manifest.webmanifest">`, `<link rel="icon" href="/static/icon.svg">`, `<script src="/static/registerSW.js" defer>` (+ существующий htmx) | edit применён; `tsc --noEmit` **0**, `lint` **0**, `bun build --target node` **0**, `verify:contract`/`verify:generated` **0** |

Serving достигается существующим статическим маршрутом (без новых API-роутов и без изменения данных/бизнес-логики), поэтому риск сервера минимален; manifest/SW/иконка достижимы по `/static/*` в целевом Bun-продукте, оболочка теперь ссылается на manifest и регистрирует SW → installability-активы и оболочка PWA присутствуют в едином продукте (шаг к §7.3; полное offline-cache обновление/«авторизация при потере сети»/install-e2e — стенд).

## B. §7.2 Bun-frontend (факт исполнения)
- `bun build src/server.ts --target node --outdir dist` exit 0 — единственный продукт (server-render HTMX shell + Bun API, единый entrypoint server.ts без второго frontend) собирается Bun. New assets отдаются существующим static-маршрутом (не Vite).
- raw `.vue` по-прежнему не Bun-собираемы без vue-компилятора (Bun 1.4.4 без vue-плагина; proto без .vue/vite/vue dep — gates 13/13, dup 0, dangling 0) → решение §7.2 «простой Bun-совместимый вариант = proto HTMX shell» фондируется картой 87 B; pwa/Vite остаётся изолированным legacy-контуром (не удалён).

## C. Честный остаток §7.3 (не фабрикуется, не «PWA PASS»)
- **Выполнено (активы+link+регистрация существуют в Bun-продукте, статика отдаётся существующим маршрутом).**
- **НЕ исполнено/стендовое:** фактическая installability e2e (Playwright на `/` proto: manifest link реагирует, SW регистрируется scope /static/, иконка отдаётся), offline-shell после потери сети (cache-first sw на `/static` + навигация; scope /static/ не покрывает все API-пути — автономность авторизации/API при offline требует scope/маршрут-решения §16-7), cache-invalidation на смену CACHE (код есть, e2e нет), «обновление приложения» (sw activate clients.claim — код есть, браузерный e2e нет). Полный §7.3 «PWA работает» подтверждается **только браузером на стенде** (отчёт 78 §D: e2e-логи CI недоступны; правило «не объявлять E2E успешным без браузерного прогона»). Здесь честно не заявляется PWA PASS.
- `pwa/dist`, `pwa/dev-dist` (Vite-build артефакты), `pwa/public/manifest` исходник — сохранены до §11.2 удаления контура (не тронуты).

## D. Счёт (после порта)
`bun run lint` 0 (vite-конфигов в /proto нет, entrypoint один, домен изолирован, канон 0 заглушек) · `bun run typecheck` 0 (html.ts редактирование строгое) · `bun build --target node` 0 · `verify:contract` 0 / `verify:generated` 0 / `verify:architecture` 0(221) / `db:verify` 0 · manifest JSON валиден, ключи PWA present, display standalone, icons present · sw.js/reg в exist non-empty · scratch-БД очищены (LEFT=NONE) · unit 98/98 · canon 12/12 · gates 13/13 · concurrency 4/4 · `pwa/**` НЕ удалён (delete-lock §1).

## E. Границы/приёмка
- §7.3 installability-активы и SW-оболочка в Bun-продукте — выполнены на уровне артефактов+shell-ссылки+статик-маршрута (исполняемый код sw/register существует). Браузерная installability/offline/auth-offline/e2e — стенд (§10.4/§16-7), не фабрикуется.
- §11.2 удаление Vite по-прежнему после переноса shell+доказательств (карта 87 + активы 88 — база; полный комплект e2e proto PWA — стенд).
- D «сборка через Bun» исполняется (bun build продукта exit 0; нет Vite внутри /proto; pwa-Vite изолирован); «нет Vite как обязательной инфраструктуры» — pending фактическое удаление pwa/Vite §11.2 после §7.3 e2e.

**Вердикт раунда:** `PWA_INSTALLABILITY_ASSETS_PORTED_TO_BUN(manifest.webmanifest+icon.svg+sw.js+registerSW.js в proto/public, manifest валиден PWA-key/standalone/icons, sw/offline-shell код реален, shell html.ts ссылается manifest+theme-color+icon+registerSW, статик-маршрут уже есть)` · `TSC/LINT/BUILD/CONTRACT/GEN/ARCH/DBV/UNIT/CANON/GATES/CONCURRENCY ALL 0` · `PWA_E2E_OFFLINE_AUTHOFFLINE_INSTALL_STAND_ALONE(честный остаток, не заявлен)` · `PWA_SOURCE_UNTOUCHED_NOT_DELETED(§11.2 после переноса)`.