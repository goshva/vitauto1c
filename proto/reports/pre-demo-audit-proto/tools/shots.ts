/**
 * АУДИТ перед демонстрацией · Этап 9: снимки экранов в пяти разрешениях.
 *
 * Запуск: из `proto/` → `bun run reports/pre-demo-audit-proto/tools/shots.ts`
 * Требует поднятого сервера (BASE_URL, по умолчанию 127.0.0.1:18192) и вход администратором.
 */
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:18192';
const OUT = 'reports/pre-demo-audit-proto/screenshots';

const VIEWPORTS: [string, { width: number; height: number }][] = [
  ['1440x1000', { width: 1440, height: 1000 }],
  ['1366x768', { width: 1366, height: 768 }],
  ['1024x768', { width: 1024, height: 768 }],
  ['768x1024', { width: 768, height: 1024 }],
  ['390x844', { width: 390, height: 844 }],
];

const SCREENS: [string, string][] = [
  ['lines', '/lines'],
  ['supply', '/supply'],
  ['documents', '/documents/returns'],
  ['unidentified', '/unidentified'],
  ['processes', '/processes'],
  ['reports', '/reports'],
];

mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', args: ['--no-proxy-server'] });
const cookies = await (async () => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`);
  await page.getByTestId('login-name').fill('admin');
  await page.getByTestId('login-password').fill('admin123');
  await page.getByTestId('login-submit').click();
  await page.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 15000 });
  const state = await ctx.storageState();
  await ctx.close();
  return state.cookies;
})();
console.log(`вход выполнен, кук: ${cookies.length}`);

const problems: string[] = [];
for (const [vpName, viewport] of VIEWPORTS) {
  const ctx = await browser.newContext({ viewport });
  await ctx.addCookies(cookies);
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 120)); });
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 120)));

  for (const [name, path] of SCREENS) {
    const res = await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' });
    await page.screenshot({ path: `${OUT}/${vpName}-${name}.png`, fullPage: false });
    const status = res?.status() ?? 0;
    if (status !== 200 && status !== 302) problems.push(`${vpName} ${path}: HTTP ${status}`);
    // Проверка, что содержимое не «уехало» за пределы экрана по горизонтали.
    const overflow = await page.evaluate(() =>
      document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (overflow > 4) problems.push(`${vpName} ${path}: горизонтальная прокрутка ${overflow}px`);
  }
  if (errors.length) problems.push(`${vpName}: ошибки консоли — ${errors.slice(0, 3).join(' | ')}`);
  console.log(`${vpName}: снято ${SCREENS.length} экранов`);
  await ctx.close();
}

await browser.close();
console.log(problems.length ? `\nЗАМЕЧАНИЯ (${problems.length}):` : '\nЗамечаний нет');
for (const p of problems) console.log(`  · ${p}`);
