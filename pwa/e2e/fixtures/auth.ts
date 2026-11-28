import { type Page, expect } from '@playwright/test';

// ОДНА учётная запись: администратор (решение D9).
// Он входит во все 7 uiTransitions и имеет право '+' по всем записываемым колонкам,
// то есть исполняет действия каждой роли — отдельные логины не нужны.
// Креденшелы стенда: seed/demo-app.sql:3, check.md:12.
export const ADMIN_LOGIN = process.env.E2E_LOGIN_ADMIN ?? 'Администратор';
export const ADMIN_PASSWORD = process.env.E2E_PASSWORD_ADMIN ?? 'admin123';

/**
 * Вход администратора через UI. Опирается на data-testid (Step 1).
 *
 * Проверяем наличие хука ДО заполнения формы и падаем с понятным текстом.
 * Иначе отсутствие `data-testid` даёт 30-секундный таймаут `page.fill`, по которому
 * невозможно понять причину. Причина реальная и уже встречалась: стенд на 18180 —
 * это `bin\VITAUTO.exe` с ВШИТОЙ сборкой (`//go:embed all:webroot`, main.go:40),
 * поэтому правки `pwa/src` видны только после пересборки стенда.
 */
export async function loginAsAdmin(page: Page, baseURL?: string): Promise<void> {
  const target = baseURL ?? page.context()._options.baseURL ?? '';
  await page.goto('/');

  const loginInput = page.locator('[data-testid="login"]');
  const present = await loginInput.isVisible({ timeout: 2_000 }).catch(() => false);
  if (!present) {
    throw new Error(
      `форма входа не найдена на ${target}: в отдаваемой сборке нет data-testid. ` +
      `Причины и что делать: (1) стенд собран до правок pwa/src — пересоберите его ` +
      `(powershell -ExecutionPolicy Bypass -File tools/stand.ps1 -Action restart -Rebuild -NoUpdate); ` +
      `(2) либо запустите dev-стек против того же API: vitauto-api на 18100 + npx vite на 5173, ` +
      `и укажите PWA_URL=http://127.0.0.1:5173. ` +
      `Модельные спеки (nodes-model, transitions-model, parity) стенда не требуют.`,
    );
  }

  await loginInput.fill(ADMIN_LOGIN);
  await page.fill('[data-testid="password"]', ADMIN_PASSWORD);
  await page.click('[data-testid="login-submit"]');
  await expect(page.locator('[data-testid="user-menu"]'), 'после входа должно быть видно меню пользователя').toBeVisible();
}
