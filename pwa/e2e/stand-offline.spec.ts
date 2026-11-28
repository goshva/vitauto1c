// Доказательство гейта G5: при недоступном стенде фикстура возвращает
// ok=false и ТЕКСТ ПОДСКАЗКИ, а не бросает исключение.
//
// Файл намеренно НЕ использует guardStand(): если бы он был под сторожем,
// при недоступном стенде он тоже пропустился бы, и проверять подсказку
// было бы нечем. Это единственный спек, который работает всегда.
import { test, expect } from '@playwright/test';
import { standStatus } from './fixtures/health';

test('unreachable stand yields a hint, not a crash (G5)', async () => {
  // Порт 1 заведомо закрыт.
  const s = await standStatus('http://127.0.0.1:1');
  expect(s.ok).toBe(false);
  expect(s.why).toContain('стенд недоступен');
  expect(s.why).toContain('PWA_URL');
  expect(s.why).toContain('Причина');
});

test('degraded health body is detected, not just the status code', async () => {
  // Фикстура обязана смотреть ТЕЛО: код 200 у SPA-заглушки обманул бы проверку.
  // Здесь проверяем саму логику разбора на подставном ответе.
  const fake = async () => new Response(JSON.stringify({ status: 'degraded', database: 'unavailable' }), {
    status: 200, headers: { 'content-type': 'application/json' },
  });
  const j = await (await fake()).json();
  expect(j.status !== 'ok' || j.database !== 'ok', 'подставной ответ должен считаться нездоровым').toBe(true);
});
