import type { MiddlewareHandler } from 'hono';
import { Problem, problemResponse } from './problem.ts';

// ЗАЩИТА ОТ МЕЖСАЙТОВЫХ ФОРМ (CSRF) БЕЗ ТОКЕНОВ.
//
// ПОЧЕМУ БЕЗ ТОКЕНОВ. Токен требует, чтобы каждая форма его несла и проверяла, а у нас
// есть агент, который ходит в API без браузера: токен ему пришлось бы выдавать отдельно,
// и он стал бы ещё одним «пропуском», который забывают проверить. Здесь проверяется то,
// чего у чужого сайта нет и быть не может:
//
//   • `Sec-Fetch-Site: cross-site` — заголовок ставит сам браузер, подделать его со
//     страницы нельзя;
//   • `Origin` — у формы с чужого сайта он чужой, у своей — свой.
//
// ЧЕГО ЭТО НЕ ДЕЛАЕТ. Запрос без `Origin` (curl, скрипт, агент) пропускается: у
// не-браузерных клиентов межсайтовой отправки не бывает, а требовать от них `Origin`
// значило бы сломать API. Это осознанный компромисс, и он записан.
//
// ЗАЧЕМ ВООБЩЕ: кука сессии уходит с каждым запросом, поэтому чужая страница могла
// отправить форму от имени вошедшего (находка B6 аудита).

const MUTATING = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

export const csrfGuard: MiddlewareHandler = async (c, next) => {
  if (!MUTATING.has(c.req.method)) return next();

  const site = c.req.header('sec-fetch-site');
  if (site === 'cross-site') {
    return problemResponse(c, new Problem(403, 'cross_site',
      'Запрос пришёл с другого сайта. Отправьте его со страницы АРМ.'));
  }

  const origin = c.req.header('origin');
  if (origin) {
    const self = c.req.header('host');
    let host: string | null = null;
    try {
      host = new URL(origin).host;
    } catch {
      host = null;
    }
    if (!host || !self || host !== self) {
      return problemResponse(c, new Problem(403, 'cross_site',
        `Запрос пришёл с другого сайта (${origin}). Отправьте его со страницы АРМ.`));
    }
  }

  return next();
};
