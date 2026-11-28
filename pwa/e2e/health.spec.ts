// Проверка фикстуры доступности (Step 4). Все тесты под общим сторожем:
// при недоступном стенде они пропускаются с подсказкой (P6).
// Доказательство самого гейта G5 — в stand-offline.spec.ts (он идёт без сторожа,
// иначе проверять подсказку было бы нечем).
import { test, expect } from '@playwright/test';
import { standStatus, HEALTH_PATH } from './fixtures/health';
import { guardStand } from './fixtures/guard';

guardStand();

test('stand is reachable and healthy', async ({ baseURL }) => {
  const s = await standStatus(baseURL!);
  expect(s.ok, s.why).toBe(true);
});

test('health is NOT taken from the SPA fallback (C5)', async ({ baseURL, request }) => {
  // `/health` отдаёт index.html с кодом 200: проверка «r.ok» считала бы стенд
  // здоровым всегда. Убеждаемся, что настоящий маршрут — JSON и отличим от заглушки.
  const real = await request.get(`${baseURL}${HEALTH_PATH}`);
  expect(real.status()).toBe(200);
  expect(real.headers()['content-type']).toContain('application/json');

  const fallback = await request.get(`${baseURL}/health`);
  expect(fallback.headers()['content-type'], 'заглушка /health должна быть HTML — иначе C5 неверен')
    .toContain('text/html');
});
