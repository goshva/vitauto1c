import type { MiddlewareHandler } from 'hono';
import { Problem, problemResponse } from './problem.ts';

// ОГРАНИЧЕНИЕ ЧАСТОТЫ ВХОДА.
//
// ЗАЧЕМ: без него пароль перебирается скриптом без ограничений — на прототипе стояли
// опубликованные пароли, и подбор не требовался вовсе (находка B6 аудита).
//
// ГРАНИЦЫ ЧЕСТНО: счётчик живёт В ПАМЯТИ ПРОЦЕССА. При нескольких экземплярах у каждого
// будет свой счётчик, а перезапуск его обнулит. Для одного процесса и одной базы этого
// достаточно; при переходе на несколько экземпляров счётчик переезжает в базу или в
// общий кэш — иначе ограничение превратится в украшение.
//
// СЧИТАЮТСЯ ВСЕ ПОПЫТКИ, а не только неудачные: так проще и надёжнее — иначе подбор
// идёт «девять промахов и один успех», и счётчик неудач обнуляется удачным входом.

const WINDOW_MS = 5 * 60_000;
/** Попыток с одного адреса за окно. Пятнадцать: живому человеку хватает с запасом. */
const MAX_ATTEMPTS = 15;

const attempts = new Map<string, number[]>();

/** Откуда пришёл запрос. За прокси — по заголовку, иначе по соединению. */
const clientOf = (c: { req: { header: (n: string) => string | undefined } }): string =>
  c.req.header('x-forwarded-for')?.split(',')[0]?.trim()
  || c.req.header('x-real-ip')
  || 'local';

export const loginRateLimit: MiddlewareHandler = async (c, next) => {
  // Считаем только отправку формы: открытие страницы входа — не попытка.
  if (c.req.method !== 'POST') return next();

  const key = clientOf(c);
  const now = Date.now();
  const recent = (attempts.get(key) ?? []).filter((t) => now - t < WINDOW_MS);

  if (recent.length >= MAX_ATTEMPTS) {
    const retryAfter = Math.max(1, Math.ceil((WINDOW_MS - (now - recent[0]!)) / 1000));
    c.header('Retry-After', String(retryAfter));
    return problemResponse(c, new Problem(429, 'too_many_requests',
      `Слишком много попыток входа. Повторите через ${retryAfter} с.`));
  }

  recent.push(now);
  attempts.set(key, recent);
  return next();
};

/** Сброс счётчика — после успешного входа и в тестах (счётчик живёт между файлами). */
export function resetLoginAttempts(): void {
  attempts.clear();
}
