import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';

// Интеграционные тесты: компоненты в happy-dom ходят в живой стандартный интерфейс OData 1С.
// Страница «открыта» на origin публикации, чтобы запросы были same-origin (без CORS).
const target = new URL(process.env.ODATA_URL || 'http://127.0.0.1:8090/odata215/odata/standard.odata');

export default defineConfig({
  plugins: [vue()],
  test: {
    // TASK 10.15-C: Vitest НЕ трогает e2e-наборы Playwright (`pwa/e2e/*.spec.ts`,
    // `proto/e2e/*.spec.ts`): Playwright сам обнаруживает свои спецификации через
    // `playwright.config.ts` (testDir/testMatch). Явное include/exclude — единственное
    // место разделения: ранее дефолтный include `**/*.{test,spec}.*` подхватывал
    // Playwright-спеки с `test()` из @playwright/test → «Playwright Test did not
    // expect test() to be called here» при `npx vitest run`.
    include: ['src/**/*.{test,spec}.{js,ts,tsx,jsx,mjs,cjs}', 'test/**/*.{test,spec}.{js,ts,tsx,jsx,mjs,cjs}', 'tests/**/*.{test,spec}.{js,ts,tsx,jsx,mjs,cjs}'],
    exclude: ['**/e2e/**', '**/node_modules/**', '**/dist/**', '**/e2e-report/**', '**/*.d.ts'],
    environment: 'happy-dom',
    environmentOptions: { happyDOM: { url: target.origin + '/' } },
    env: { ARM_API_BASE: target.pathname },
    testTimeout: 60000,
    hookTimeout: 60000,
    fileParallelism: false,
    // TASK 10.15-C: в pwa нет unit-тестов (интеграционные — это pwa/playwright e2e).
    // `npx vitest run` обязан PASS, а не «No test files found» (exit 1).
    passWithNoTests: true
  }
});
