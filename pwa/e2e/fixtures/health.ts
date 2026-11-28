import { type TestType } from '@playwright/test';

// Доступность стенда. ВАЖНО (C5): `/health` НЕ является health-эндпоинтом —
// это catch-all SPA, отдающий index.html с кодом 200 всегда. Проверка вида
// `fetch('/health').ok` возвращала бы «здоров» на любом стенде, и SKIP (P6)
// никогда бы не сработал. Настоящий маршрут — `/api/v1/health`
// (backend/internal/api/server.go:36), и проверять надо ТЕЛО, а не код.
export interface StandStatus {
  ok: boolean;
  why: string;
}

export const HEALTH_PATH = '/api/v1/health';

export async function standStatus(baseURL: string): Promise<StandStatus> {
  const url = `${baseURL}${HEALTH_PATH}`;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!r.ok) return { ok: false, why: `GET ${HEALTH_PATH} → ${r.status}` };
    const j = (await r.json()) as { status?: string; database?: string };
    if (j.status !== 'ok' || j.database !== 'ok') {
      return { ok: false, why: `база/стенд не в норме (${url}): ${JSON.stringify(j)}` };
    }
    return { ok: true, why: '' };
  } catch (e) {
    return {
      ok: false,
      why: `стенд недоступен: ${baseURL} — задайте PWA_URL, поднимите стенд ` +
        `(tools/stand.ps1) или dev-стек (vitauto-api на 18100 + npx vite на 5173). ` +
        `Причина: ${(e as Error).message}`,
    };
  }
}

/** Пропустить тест с подсказкой, если стенд недоступен (P6: skip, а не crash). */
export async function skipUnlessStand(t: TestType<any, any>, baseURL: string): Promise<void> {
  const s = await standStatus(baseURL);
  t.skip(!s.ok, s.why);
}
