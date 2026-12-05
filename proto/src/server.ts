import { OpenAPIHono } from '@hono/zod-openapi';
import { serveStatic } from 'hono/bun';
import { join } from 'node:path';
import { fleetPage, loadFleet } from './fleet-ui.ts';
import { invoicesPage } from './invoices-ui.ts';
import { unidentifiedPage } from './unidentified-ui.ts';
import { linesPage, wantsHtml } from './lines-ui.ts';
import { filtersOf } from './lines-filters.ts';
import { roleOf } from './auth.ts';
import type { FilterValues } from './views/filters.ts';
import { startScheduler, stopScheduler } from './scheduler.ts';
import { pool } from './db.ts';
import { Problem, problemResponse } from './problem.ts';
import { requestId } from './request-id.ts';
import { idempotency } from './idempotency.ts';
import { requireSession } from './session-guard.ts';
import { csrfGuard } from './csrf-guard.ts';
import { loginRateLimit } from './rate-limit.ts';
import type { AppEnv } from './env.ts';
import { registerRoutes } from './routes.ts';
import { wsHub, type WsSocket } from './ws-hub.ts';

// Сборка приложения: middleware, обработчик ошибок, статика и экраны.
//
// СОСТАВ МАРШРУТОВ живёт в `routes.ts` — там перечень того, что смонтировано и в каком
// порядке. Здесь только СБОРКА: без init(), без глобальных переменных (prototype-spec.md §12).
export const app = new OpenAPIHono<AppEnv>();

app.use('*', requestId);
// ВХОД ОБЯЗАТЕЛЕН: без сессии — на вход (страница) или 401 (данные). Исключения
// перечислены в `session-guard.ts` и обоснованы там же.
app.use('*', requireSession);
// Межсайтовые формы: чужой сайт не должен отправлять запросы от имени вошедшего.
app.use('*', csrfGuard);
// Ограничение частоты входа — только на отправку формы входа.
app.use('/login', loginRateLimit);
app.use('*', idempotency);

// Статика: HTMX и таблица стилей лежат локально. Прототип обязан работать без сети — иначе «1С вне контура» превращается в «CDN вне контура». rewriteRequestPath обязателен: без него `/static/app.css` ищется как `public/static/app.css` и отдаётся 404 (проверено).
app.use(
  '/static/*',
  serveStatic({ root: './public', rewriteRequestPath: (p) => p.replace(/^\/static/, '') }),
);

// PWA-оболочка legacy-контура (pwa/dist — уже СОБРАННЫЙ Vite-артефакт) раздаётся ЭТИМ ЖЕ Bun-сервером
// под /pwa/*. Это не запуск Vite и не второй dev-контур: браузер получает готовые статические файлы
// без vite preview / npm / node в runtime. До полного переноса shell в HTMX (карта 87) pwa/dist —
// желательный промежуточный слой installability (88: manifest/sw/icon в proto/public; здесь —
// собранные Vue-экраны legacy под тем же Bun entrypoint, единый сервер §2.1/§12). Указана «pwa» в
// снимке с существующим слоем п[р]одукта; удалять pwa/ как legacy — §11.2 после §7.4 доказательств.
app.use(
  '/pwa/*',
  serveStatic({
    root: join(import.meta.dir, '..', 'pwa', 'dist'),
    rewriteRequestPath: (p) => p.replace(/^\/pwa/, ''),
  }),
);

// ОДИН обработчик ошибок: любой Problem превращается в problem+json с traceId.
//
// НАРУЖУ — БЕЗ ПОДРОБНОСТЕЙ ВНУТРЕННЕЙ ОШИБКИ. Раньше клиенту уходил `err.message`, а
// это текст драйвера и Postgres: имена таблиц, ограничений, куски SQL. Подробность
// остаётся в логе вместе с `traceId`, и по нему её найдёт тот, кому надо (находка B8).
app.onError((err, c) => {
  if (err instanceof Problem) return problemResponse(c, err);

  const id = c.get('requestId') ?? '-';
  console.error(`[${id}] ${err.stack ?? err.message}`);
  return problemResponse(c, new Problem(500, 'internal',
    'Внутренняя ошибка сервера. Запрос можно повторить; если повторяется — сообщите номер запроса.',
    undefined));
});

// `GET /lines` — адрес ЭКРАНА: браузер получает HTML, агент — JSON. Регистрируется ДО
// JSON-маршрута: иначе JSON перехватил бы браузер.
app.get('/lines', async (c, next) => {
  if (!wantsHtml(c)) return next();
  const view = c.req.query('view');
  // Отбор передаётся и на СТРАНИЦУ: панель отбора живёт внутри области списка и
  // перерисовывается вместе с ней, поэтому её значения приходят с сервера, а не хранятся
  // в полях браузера. Ссылку с отбором можно переслать — она откроется тем же списком.
  return c.html(await linesPage(
    view === 'purchases' ? 'purchase' : 'sale',
    filtersOf(c.req.query()) as FilterValues,
    // Роль передаётся на страницу: по ней таблица решает, какие колонки показывать.
    // Без неё страница показала бы всё, а фрагмент после отметки — скрыл: таблица
    // менялась бы на глазах.
    roleOf(c),
  ));
});

// То же для `/fleet` и `/invoices`: адреса ЭКРАНОВ, а не только API.
app.get('/fleet', async (c, next) => {
  if (!wantsHtml(c)) return next();
  const q = c.req.query();
  return c.html(fleetPage(await loadFleet(q), { status: q.status }));
});

app.get('/unidentified', async (c, next) => {
  if (!wantsHtml(c)) return next();
  return c.html(await unidentifiedPage());
});

app.get('/invoices', async (c, next) => {
  if (!wantsHtml(c)) return next();
  return c.html(await invoicesPage());
});

// Дашборд — домашний экран администратора: GET /. Монтируется ПЕРЕД остальными, иначе / перехватил бы кто-то другой.
registerRoutes(app);

export type App = typeof app;

// Сервер поднимается только при прямом запуске — в тестах app импортируется и вызывается через app.request(), без открытия порта.
if (import.meta.main) {
  const port = Number(Bun.env.PORT ?? 18190);
  console.log(`vitauto-proto слушает http://127.0.0.1:${port}`);

  // WebSocket реального времени /ws — тот же Bun entrypoint (§2.1/§12): Bun.serve upgrade на /ws,
  // без отдельной Go-службы (hub.go → src/ws-hub.ts 95). Не открывает второго сервера/порта.
  const server = Bun.serve({
    port,
    hostname: '127.0.0.1',
    fetch(req, server) {
      const url = new URL(req.url);
      if (url.pathname === '/ws' && server.upgrade(req)) return undefined; // upgrade → websocket
      return app.fetch(req, server);
    },
    websocket: {
      open(ws) { wsHub.subscribe('events', ws as unknown as WsSocket); },
      message(_ws) { /* хаб принимает подписку из клиента при необходимости; сейчас events-канал */ },
      close(ws) { wsHub.unsubscribe('events', ws as unknown as WsSocket); },
    },
  });
  // Планировщик — ВМЕСТЕ С ПРИЛОЖЕНИЕМ, а не отдельной службой: настройка внешнего планировщика в чужой системе — это то, что забывают при развёртывании.
  startScheduler();

  // ПЛАВНАЯ ОСТАНОВКА. Без неё обрыв на середине операции оставляет незакрытые
  // транзакции и залипшие записи заданий, а пул соединений не закрывается вовсе
  // (находка E4 аудита). Порядок: перестать принимать запросы → остановить задания →
  // закрыть пул → выйти.
  const shutdown = async (signal: string): Promise<void> => {
    console.log(`получен ${signal}: останавливаюсь`);
    stopScheduler();
    await server.stop();
    await pool.end();
    process.exit(0);
  };

  process.on('SIGTERM', () => { void shutdown('SIGTERM'); });
  process.on('SIGINT', () => { void shutdown('SIGINT'); });
}
