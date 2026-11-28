import { defineConfig, devices } from '@playwright/test';

// e2e UI через REST (pwa/src/api.js). OData-набор остаётся в vitest: см. vitest.e2e.config.js
// и задачу `task e2e:odata`. Транспорт здесь — только REST (задание, P5).

// Локально используется СИСТЕМНЫЙ Chrome (channel: 'chrome') — он не требует
// `npx playwright install chromium` (≈150 МБ загрузки). В CI ставится штатный chromium.
const useSystemChrome = !process.env.CI;

export default defineConfig({
  testDir: './e2e',
  testMatch: /.*\.spec\.ts$/,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'e2e-report' }]],
  use: {
    baseURL: process.env.PWA_URL ?? 'http://127.0.0.1:18180',
    trace: 'on-first-retry',
    ignoreHTTPSErrors: true,
    // Прокси в тестах не нужен: цель всегда локальная (18180/5173/4173).
    // Если в системе заданы HTTP_PROXY/HTTPS_PROXY (корпоративная среда), headless
    // Chromium может пойти через прокси и не исключить loopback, тогда как Node-запросы
    // (health, request.get) его обходят — получится «health ok, а page.goto висит».
    // Флаг Chromium `--no-proxy-server` это исключает.
    //
    // ВАЖНО: `proxy: { server: 'direct://' }` здесь НЕ работает — Playwright принимает
    // это как имя хоста и браузер падает с getaddrinfo ENOTFOUND direct /
    // ERR_PROXY_CONNECTION_FAILED. `direct://` — соглашение командной строки Chromium,
    // а не значение конфига Playwright.
    launchOptions: { args: ['--no-proxy-server'] },
    // Service worker отключён: check.md:10-11 прямо предупреждает, что он кеширует
    // старый бандл («обновите страницу Ctrl+F5»). В e2e это дало бы тесты против
    // устаревшей сборки — молчаливо и невоспроизводимо.
    serviceWorkers: 'block',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        ...(useSystemChrome ? { channel: 'chrome' as const } : {}),
      },
    },
  ],
});
