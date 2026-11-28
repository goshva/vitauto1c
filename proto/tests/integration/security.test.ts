import { beforeEach, describe, expect, test } from 'bun:test';
import { createHmac } from 'node:crypto';
import { app } from '../../src/server.ts';
import { request } from '../helpers/request.ts';
import { seedRefs } from '../../db/seed.ts';
import { SESSION_SECRET, decodeSession } from '../../src/session.ts';
import { resetLoginAttempts } from '../../src/rate-limit.ts';

// БЕЗОПАСНОСТЬ ДОСТУПА: то, что закрыто 20.11.2026, и то, что должно остаться открытым.
//
// Это проверки НАЙДЕННЫХ ДЫР (аудит `docs/production-readiness.md`): анонимный доступ,
// тестовые хуки, демонстрационные пароли, межсайтовые формы, перебор входа. Каждая
// проверка смотрит на ПОВЕДЕНИЕ, а не на наличие строки в коде.

beforeEach(async () => {
  await seedRefs();
  resetLoginAttempts();
});

const raw = (url: string, init: RequestInit = {}) => app.request(url, init);

describe('без входа доступа нет', () => {
  test('данные отвечают 401 в формате Problem, с номером запроса', async () => {
    for (const url of ['/lines', '/reports/profitability', '/reports/repair', '/audit', '/jobs']) {
      const r = await raw(url, { headers: { accept: 'application/json' } });
      expect(r.status, `${url} открыт без входа`).toBe(401);
      const body = (await r.json()) as { code: string; traceId?: string };
      expect(body.code, `${url}: отказ не в формате Problem`).toBe('unauthorized');
      expect(body.traceId, `${url}: в отказе нет номера запроса`).toBeTruthy();
    }
  });

  test('БЕЗ ВХОДА НЕ УТЕКАЮТ ЦЕНЫ: в отказе нет ни данных, ни себестоимости', async () => {
    const r = await raw('/lines', { headers: { accept: 'application/json' } });
    const text = await r.text();
    expect(text).not.toContain('costPrice');
    expect(text).not.toContain('costSum');
  });

  test('страница уводит на вход, а не показывает пустоту', async () => {
    const r = await raw('/lines', { headers: { accept: 'text/html' } });
    expect(r.status).toBe(302);
    expect(r.headers.get('location')).toContain('/login');
  });

  test('HTMX получает HX-Redirect, а не форму входа внутри таблицы', async () => {
    const r = await raw('/lines', { headers: { 'hx-request': 'true' } });
    expect(r.status).toBe(200);
    expect(r.headers.get('hx-redirect')).toBe('/login');
  });

  test('мутации без входа тоже отвергаются', async () => {
    const r = await raw('/lines/transition', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ to: 'closed' }),
    });
    expect(r.status).toBe(401);
  });

  test('ЗАГОЛОВОК X-Role БОЛЬШЕ НЕ ДАЁТ РОЛЬ', async () => {
    const r = await raw('/lines', {
      headers: { accept: 'application/json', 'x-role': 'admin' },
    });
    expect(r.status, 'заголовок подменил вход').toBe(401);
  });

  test('вошедший работает как раньше', async () => {
    const r = await request('/lines', { headers: { accept: 'application/json' } });
    expect(r.status).toBe(200);
  });
});

describe('открыто ровно то, что нужно', () => {
  test('/health открыт: по нему решают, жив ли сервер', async () => {
    const r = await raw('/health');
    expect(r.status).toBe(200);
  });

  test('/ready открыт и говорит о готовности принимать трафик', async () => {
    const r = await raw('/ready');
    expect(r.status, 'готовность не отвечает').toBe(200);
    expect(((await r.json()) as { ready: boolean }).ready).toBe(true);
  });

  test('/login открыт: иначе войти некуда', async () => {
    const r = await raw('/login', { headers: { accept: 'text/html' } });
    expect(r.status).toBe(200);
    expect(await r.text()).toContain('data-testid="login-form"');
  });

  test('статика открыта: без неё страница входа не отрисуется', async () => {
    const r = await raw('/static/app.css');
    expect(r.status).toBe(200);
  });

  test('ТЕСТОВЫЕ ХУКИ БЕЗ ФЛАГА НЕДОСТУПНЫ', async () => {
    // Флаг `PROTO_TEST_HOOKS` читается при сборке приложения, поэтому здесь проверяется
    // случай «флага нет» — а он и есть обычный запуск. С флагом хуки проверяются в e2e
    // (playwright поднимает сервер с `PROTO_TEST_HOOKS=1`).
    const r = await raw('/__test__/seed', { headers: { accept: 'application/json' } });
    expect(r.status, 'хук доступен в обычном запуске').not.toBe(200);
  });
});

describe('сессия: срок и подпись', () => {
  const sign = (payload: string): string =>
    createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');

  test('ИСТЁКШАЯ СЕССИЯ НЕ ПРИНИМАЕТСЯ', async () => {
    const past = Math.floor(Date.now() / 1000) - 60;
    const payload = `11111111-aaaa-1111-1111-111111111102:manager:${past}`;
    const cookie = `arm_session=${Buffer.from(payload, 'utf8').toString('base64url')}.${sign(payload)}`;

    expect(decodeSession(cookie.replace('arm_session=', '')), 'истёкшая сессия принята').toBeNull();

    const r = await raw('/lines', { headers: { accept: 'application/json', cookie } });
    expect(r.status, 'истёкшая кука пустила в систему').toBe(401);
  });

  test('подпись обязательна: без неё кука не принимается', async () => {
    // Подпись — латиницей: HTTP-заголовок не принимает кириллицу, и попытка положить
    // её в куку падает ещё до приложения (на этом уже попадались в `roles.test.ts`).
    const payload = `11111111-aaaa-1111-1111-111111111102:admin:${Math.floor(Date.now() / 1000) + 600}`;
    const cookie = `arm_session=${Buffer.from(payload, 'utf8').toString('base64url')}.forged`;
    const r = await raw('/lines', { headers: { accept: 'application/json', cookie } });
    expect(r.status, 'подделанная подпись принята').toBe(401);
  });
});

describe('демонстрационные кнопки входа', () => {
  test('в разработке кнопки есть — иначе показывать нечего', async () => {
    const r = await raw('/login', { headers: { accept: 'text/html' } });
    expect(await r.text()).toContain('data-testid="demo-logins"');
  });

  test('В РАБОЧЕМ КОНТУРЕ КНОПОК НЕТ: пароли не публикуются', async () => {
    const before = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const r = await raw('/login', { headers: { accept: 'text/html' } });
      const body = await r.text();
      expect(body, 'кнопки с паролями остались в рабочем контуре').not.toContain('demo-logins');
      expect(body, 'пароль администратора опубликован').not.toContain('admin123');
    } finally {
      process.env.NODE_ENV = before;
    }
  });
});

describe('межсайтовые формы и перебор входа', () => {
  test('запрос с чужого сайта отвергается', async () => {
    const r = await request('/lines/transition', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        'sec-fetch-site': 'cross-site',
      },
      body: JSON.stringify({ to: 'closed' }),
    });
    expect(r.status).toBe(403);
    expect(((await r.json()) as { code: string }).code).toBe('cross_site');
  });

  test('чужой Origin отвергается, свой — пропускается', async () => {
    const foreign = await request('/lines/transition', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        origin: 'https://evil.example',
        host: '127.0.0.1:18190',
      },
      body: JSON.stringify({ to: 'closed' }),
    });
    expect(foreign.status, 'запрос с чужого Origin прошёл').toBe(403);

    const own = await request('/lines/transition', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        origin: 'http://127.0.0.1:18190',
        host: '127.0.0.1:18190',
      },
      body: JSON.stringify({ to: 'closed' }),
    });
    // Свой Origin пропущен: дальше отвечает бизнес-логика (нет отмеченных строк → 409),
    // а не защита от межсайтовых форм.
    expect(own.status, 'свой Origin отвергнут').not.toBe(403);
  });

  test('ПЕРЕБОР ВХОДА ОГРАНИЧЕН: после серии попыток — 429 с Retry-After', async () => {
    let last = 0;
    let retryAfter: string | null = null;
    for (let i = 0; i < 20; i++) {
      const r = await raw('/login', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ login: 'admin', password: 'неверный' }).toString(),
      });
      last = r.status;
      if (r.status === 429) {
        retryAfter = r.headers.get('retry-after');
        break;
      }
    }
    expect(last, 'перебор не ограничен').toBe(429);
    expect(retryAfter, 'в отказе нет времени ожидания').toBeTruthy();
  });
});
