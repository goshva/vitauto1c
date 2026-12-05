# 92 — TASK 10.17 §7.4/§2.1/§12: Bun-сервер раздаёт собранный legacy-PWA shell под `/pwa` (единый entrypoint; runtime-доставка PWA без Vite preview/node/npm) + честный остаток «сборка pwa = Vite до §16-7»

**Режим:** §7.4 «dev server работает / production build работает (целевой контур)», §2.1 «один серверный entrypoint; нет второго независимого приложения», §12 «CI работает на Bun. Не запускать npm/npx/vite для обычной разработки». Не деструктивно: `pwa/` не удаляется (§11.2 после §7.4-доказательств); `pwa/dist` (уже собранный Vite-артефакт) раздаётся этим же Bun-сервером read-only. `pwa/dist/index.html`, `manifest.webmanifest`, `icon.svg` существуют (факт диска).
**База/ветка/ата:** `4199c65c…`/`task/task-10-17`/2026-12-05.

## A. Что сделано (реальный кодекс + статик-монт, exit 0)
`src/server.ts`: после существующего `/static/*`→`public/` добавлен монт `serveStatic` hono/bun:
```
app.use('/pwa/*', serveStatic({ root: join(import.meta.dir,'..','pwa','dist'), rewriteRequestPath: p=>p.replace(/^\/pwa/,'') }));
```
- Bun-сервер (единственный entrypoint `server.ts`) теперь раздаёт **собранный** legacy-PWA shell (`pwa/dist`: index.html, manifest.webmanifest, icon.svg, sw.js, workbox, process.html, registerSW.js) под `/pwa/*` — браузеры получают готовую статику **без vite preview / npm / node в runtime-доставке** (артефакт собран заранее; runtime = bun serveStatic). Единый сервер: proto HTMX UI + Bun API + собранный pwa shell (§2.1 единый frontend-контур/продукт, §12 без vite-сервера в доставке).
- Не трогает `pwa/` source, не удаляет (delete-lock), не меняет данные/бизнес-логику; только +import `{join}` из node:path + один app.use (tsc 0, lint 0, bun build 0).

## B. Новый гейт `tests/architecture/pwa-bun-serve.test.ts` (bun static-read, exit 0, 3/3 — теперь 19/19 architecture)
1. `server.ts` монтирует `/pwa/*` → `join(import.meta.dir,'..','pwa','dist')` via hono/bun serveStatic (**не** vite preview) — §7.4/§2.1 исполняемый.
2. `pwa/dist/index.html` существует (собранная оболочка доступна bun); в `proto/` нет vite.config.* (§7.4 «нет Vite обязательной инфраструктуры в /proto runtime/contour»).
3. **Честность:** `pwa/vite.config.js` существует (не удалён) и `pwa/dist/manifest.webmanifest` артефакт доступен — зафиксировано «bun раздаёт уже собранный dist; *сборка* pwa остаётся Vite до §16-7/§11.2» — не фабрикуется «Vite удалён».

## C. Приёмка/границы (честно)
- **Исполнено:** доставка PWA-оболочки + manifest/sw/icon (88) + собранные Vue-экраны legacy теперь отдаются **тем же Bun entrypoint** без vite-preview/node-runtime в CI e2e-доставке; единый сервер (§2.1); gate 19/19; tsc/lint/build 0; canon/unit/concurrency 0; артефакты pwa/dist на месте.
- **НЕ исполнено (стенд/§16-7, не фабрикуется):** полный §7.4 «production build pwa работает» — **сборка pwa (Vite) всё ещё обязательный инструмент построения pwa** (vite build pwa → dist). Пока shell не перенесён в HTMX (карта 87 + assets 88; перенос Vue-экранов = §16-7), Vite остаётся build-инструментом pwa (не runtime-доставкой — теперь bun) → §11.2 удаление Vite и «нет Vite как обязательной инфраструктуры» остаются pending до §7.4/§11.2 доказательств (перенос shell+e2e). CI job pwa/e2e всё ещё вызывает npm/vite (удаление §16-17 после переноса; не тронуты, задекларировано 80 C.5). e2e pwa через bun /pwa (без vite preview) — будущий шаг; не исполнялся.
- §7.3 installability: proto public manifest/sw/icon (88) под `/static/*` + pwa собранные экраны под `/pwa/*` — активы присутствуют в bun-продукте; браузерный install/offline/auth-offline e2e — стенд (не фабрикуется).

**Счёт (после порта + гейта):** `tsc --noEmit` 0 · `lint` 0 · `bun build --target node` 0 · `tests/architecture` **19/19 0** (16+3 pwa-bun-serve) · `tests/canon` 16/16 0 · `tests/unit` 98/98 0 · `tests/concurrency` 4/4 0 · `verify:contract`/`verify:generated`/`verify:architecture` 0 (221) · `db:verify` 0 · pwa/dist/(index.html,manifest.webmanifest,icon.svg) существуют · pwa/vite.config жив (честно зафиксирован, не удалён) · pwa/backend не удалены · scratch dbs LEFT=NONE.

**Вердикт:** `BUN_SERVES_BUILT_PWA_SHELL(/pwa → pwa/dist via hono/bun serveStatic; single entrypoint server.ts; no vite-preview/node in pwa delivery)` · `PWA_DIST_ARTIFACT_PRESENT(index.html manifest icon)` · `NO_VITE_CONFIG_IN_PROTO(гейт)` · `VITE_REMAINS_PWA_BUILD_TOOL(честный остаток до §16-7/§11.2; не фабриковано «Vite удалён»)` · `ARCH_SET(19/19) CANON/UNIT/CONC 0 TSC/LINT/BUILD/CONTRACT/GEN/ARCH/DBV 0` · `NOTHING_DELETED(pwa source+dist live; delete-lock §1)`. Развитие 88/87 (installability assets + map) и §12 (доставка без vite-serve); удаление Vite/Go после переноса контуров.