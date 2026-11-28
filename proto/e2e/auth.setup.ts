import { test as setup, expect } from '@playwright/test';

// ВХОД ДЛЯ ВСЕХ СЦЕНАРИЕВ.
//
// С 20.11.2026 вход обязателен (`src/session-guard.ts`), поэтому сценарий, который
// просто открывает экран, попадает на форму входа. Вход делается ОДИН РАЗ здесь, а
// состояние (кука) сохраняется и переиспользуется всеми спек-файлами: иначе вход
// пришлось бы повторять в каждом, и однажды забыть.
//
// Почему отдельным проектом, а не в `globalSetup`: тот выполняется до старта сервера
// (`webServer`), и войти было бы некуда. Проект-установка идёт обычным тестом — сервер
// к этому моменту поднят.

const STATE = 'e2e/.auth/admin.json';

setup('вход администратором для всех сценариев', async ({ page }) => {
  await page.goto('/login');
  await page.getByTestId('login-name').fill('admin');
  await page.getByTestId('login-password').fill('admin123');
  await page.getByTestId('login-submit').click();

  // Ждём, что ушли со страницы входа: иначе состояние сохранится «не вошедшим»,
  // и все сценарии упадут на редиректе — с непонятной причиной.
  await expect(page, 'вход не выполнился').not.toHaveURL(/\/login$/);

  await page.context().storageState({ path: STATE });
});
