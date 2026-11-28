import { createRoute, z } from '@hono/zod-openapi';
import { createApi } from './api.ts';
import { dbPing } from './db.ts';

// Схема ответа = тип = валидация = OpenAPI (prototype-spec.md §3: один источник).
export const HealthSchema = z.object({
  status: z.literal('ok'),
  service: z.literal('vitauto-proto'),
  version: z.string().min(1),
  db: z.enum(['up', 'down']),
});

export const VERSION = '0.1.0';

const route = createRoute({
  method: 'get',
  path: '/health',
  tags: ['service'],
  summary: 'Живость сервиса и БД',
  responses: {
    200: {
      description: 'Сервис отвечает; db сообщает доступность базы отдельно',
      content: { 'application/json': { schema: HealthSchema } },
    },
  },
});

export const health = createApi();

health.openapi(route, async (c) => {
  return c.json(
    {
      status: 'ok' as const,
      service: 'vitauto-proto' as const,
      version: VERSION,
      db: await dbPing(),
    },
    200,
  );
});

// --- GET /ready — готовность принимать трафик ------------------------------------------
//
// ЧЕМ ЭТО ОТЛИЧАЕТСЯ ОТ `/health`. `/health` — живость: процесс отвечает, и он обязан
// отвечать ВСЕГДА, даже когда база лежит (`src/db.ts:17-29`). Готовность — другой вопрос:
// можно ли слать сюда запросы. Пока база недоступна, ответ 503: балансировщик уберёт узел
// из выдачи, а не будет лить трафик в неработающий сервис (находка E5 аудита).
//
// Адрес открыт без входа — как и `/health`: по нему решает инфраструктура, а не человек.
health.get('/ready', async (c) => {
  const db = await dbPing();
  return c.json({ ready: db === 'up', db, version: VERSION }, db === 'up' ? 200 : 503);
});
