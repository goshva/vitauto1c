import type { MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import { decodeSession, SESSION_COOKIE } from './session.ts';
import { Problem, problemResponse } from './problem.ts';
import { wantsHtml } from './negotiate.ts';

// ВХОД ОБЯЗАТЕЛЕН: без сессии — на вход (страница) или 401 (данные).
//
// ПОЧЕМУ ПРОСЛОЙКОЙ, А НЕ ПРОВЕРКОЙ В КАЖДОМ ОБРАБОТЧИКЕ. Маршрутов десятки, и проверка
// в каждом — это десятки поводов забыть. Прослойка закрывает всё по умолчанию, а
// исключения перечислены списком, который видно.
//
// ЧТО БЫЛО ДО ЭТОГО (находка B1 аудита): роль по умолчанию была `admin`, поэтому
// анонимный запрос получал полный доступ — включая закупочные цены, себестоимость,
// прибыль и журнал. Проверено живьём: `GET /lines` без куки отдавал 200 и 104 КБ данных.
//
// ИСКЛЮЧЕНИЯ ОБОСНОВАНЫ, А НЕ УДОБНЫ:
//   • `/health` и `/ready` — по ним балансировщик решает, жив ли сервер и можно ли слать
//     трафик; закрыть их значит сломать проверку живости;
//   • `/login`, `/logout` — иначе войти и выйти некуда;
//   • `/static/*` — таблица стилей и HTMX; без них страница входа не отрисуется;
//   • `/pwa/*` — собранная legacy-PWA оболочка (manifest/sw/экраны), раздаётся тем же
//     Bun-сервером (server.ts `serveStatic … pwa/dist`); публична как /static, чтобы
//     installability-оболочка и e2e-доставка не требовали vite preview / отдельной API-службы;
//   • `/__test__/*` — сид для проверок, и только когда сервер поднят с
//     `PROTO_TEST_HOOKS=1` (в обычном запуске этих адресов нет вовсе).

const OPEN_PATHS = ['/health', '/ready', '/login', '/logout'];

const isOpen = (path: string): boolean =>
  OPEN_PATHS.includes(path)
  || path.startsWith('/static/')
  || path.startsWith('/pwa/')
  || (Bun.env.PROTO_TEST_HOOKS === '1' && path.startsWith('/__test__/'));

export const requireSession: MiddlewareHandler = async (c, next) => {
  if (decodeSession(getCookie(c, SESSION_COOKIE))) return next();
  if (isOpen(c.req.path)) return next();

  // HTMX-запрос: обычный редирект он вставит ФРАГМЕНТОМ в страницу, и получится
  // «форма входа внутри таблицы». Правильный ответ для него — заголовок HX-Redirect:
  // браузер уйдёт на вход целиком.
  if (c.req.header('hx-request')) {
    c.header('HX-Redirect', '/login');
    return c.body(null, 200);
  }

  // Браузеру — на вход. Агенту — отказ с тем же типом ошибки, что и всё API.
  if (wantsHtml(c)) return c.redirect('/login', 302);

  return problemResponse(c, new Problem(401, 'unauthorized',
    'Нужен вход: сессия не найдена или истекла. Войдите и повторите запрос.'));
};
