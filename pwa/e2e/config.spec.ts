// Проверка самой обвязки (Step 0.2): конфиг запускается, браузер стартует,
// стенд отдаёт статическую схему процесса. Не проверяет модель — это делают
// process-nodes.spec.ts (шаг 7) и parity.spec.ts (шаг 8).
import { test, expect } from '@playwright/test';
import { guardStand } from './fixtures/guard';

guardStand();

test('stand serves process.html (schema is reachable)', async ({ page }) => {
  const resp = await page.goto('/process.html');
  expect(resp?.status(), 'process.html должен отдаваться стендом').toBe(200);
  await expect(page).toHaveTitle(/Интерактивный процесс/);
  // Схема отрисована: есть хотя бы один узел с рантайм-атрибутом data-id.
  await expect(page.locator('[data-id]').first()).toBeVisible();
});
