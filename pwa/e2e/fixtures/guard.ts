import { test, type Page } from '@playwright/test';
import { standStatus } from './health';

// Общий сторож доступности стенда (P6, гейт G5).
//
// Вызывается один раз в начале спека: `guardStand();`
// Если стенд недоступен, КАЖДЫЙ тест файла пропускается с подсказкой,
// а не падает. `test.skip()` внутри beforeEach — документированный способ
// в Playwright; из фикстуры он недоступен.
//
// Проверок ДВЕ, и обе нужны:
//   1) health по HTTP из Node — доступен ли вообще стенд;
//   2) открывается ли ПРИЛОЖЕНИЕ в БРАУЗЕРЕ — потому что Node и браузер ходят
//      разными путями. Встречалось: `/api/v1/health` отвечает, а по адресу нет PWA
//      (например, PWA_URL указывает на API-сервер 18100) — тогда КАЖДЫЙ UI-тест
//      падает на пустой странице, и по ошибке невозможно понять причину.
//
// Результат проверки (2) кешируется на процесс-воркер: одного пробного перехода
// достаточно, дальше это только лишнее время.

let browserProbe: string | null = null; // null = не проверяли; '' = всё хорошо; иначе текст проблемы

/** Открывается ли приложение в браузере по этому адресу. */
async function probeBrowser(page: Page, baseURL: string): Promise<string> {
  if (browserProbe !== null) return browserProbe;
  try {
    const resp = await page.goto(baseURL, { timeout: 10_000, waitUntil: 'domcontentloaded' });
    if (!resp) { browserProbe = `браузер не получил ответ от ${baseURL}`; return browserProbe; }
    if (resp.status() >= 400) {
      browserProbe = `браузер получил ${resp.status()} от ${baseURL} — приложение по этому адресу не отдаётся`;
      return browserProbe;
    }
    // Признаки приложения: точка монтирования Vue или форма входа.
    const markers = await page.locator('#app, [data-v-app], [data-testid="login"]').count();
    if (markers === 0) {
      browserProbe =
        `по адресу ${baseURL} отвечает НЕ приложение (нет разметки АРМ). ` +
        `Частая причина: PWA_URL указывает на API-сервер (18100) вместо PWA. ` +
        `Укажите PWA_URL=http://127.0.0.1:5173 (dev-стек) или http://127.0.0.1:18180 (стенд).`;
      return browserProbe;
    }
    browserProbe = '';
    return browserProbe;
  } catch (e) {
    browserProbe =
      `браузер НЕ может открыть ${baseURL}: ${(e as Error).message.split('\n')[0]}. ` +
      `HTTP-проверка /api/v1/health из Node при этом проходит, значит проблема в сети ` +
      `БРАУЗЕРА: прокси, localhost против 127.0.0.1, или IPv6.`;
    return browserProbe;
  }
}

export function guardStand(): void {
  test.beforeEach(async ({ page, baseURL }) => {
    const s = await standStatus(baseURL!);
    if (!s.ok) {
      // Причина попадает в отчёт (json/html) как annotation, но list-репортер её
      // не печатает. Дублируем в консоль, чтобы подсказка была видна и в терминале.
      console.warn(`[e2e] SKIP: ${s.why}`);
      test.skip(true, s.why);
      return;
    }

    const problem = await probeBrowser(page, baseURL!);
    if (problem) {
      console.warn(`[e2e] SKIP: ${problem}`);
      test.skip(true, problem);
    }
  });
}
