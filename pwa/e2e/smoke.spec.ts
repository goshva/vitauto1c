// Минимальная проверка обвязки входа (Step 1). Не проверяет модель —
// это делают process-nodes.spec.ts, process-scenarios.spec.ts и parity.spec.ts.
import { test, expect } from '@playwright/test';
import { loginAsAdmin, ADMIN_LOGIN } from './fixtures/auth';
import { guardStand } from './fixtures/guard';

guardStand();

test('admin logs in and sees the application shell', async ({ page }) => {
  await loginAsAdmin(page);
  // Меню пользователя показывает имя вошедшего — подтверждает, что сессия принята.
  await expect(page.locator('[data-testid="user-menu"]')).toContainText(ADMIN_LOGIN);
});
