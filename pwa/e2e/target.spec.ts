// Диагностика цели: что именно отвечает по PWA_URL.
//
// Запускать ПЕРВЫМ, когда что-то падает:
//   npx playwright test target.spec.ts --reporter=list
//
// Специально НЕ использует guardStand(): он должен работать даже когда цель
// недоступна — в этом весь смысл. Печатает отчёт и падает, если цель непригодна
// для UI-тестов, с указанием, что именно не так.
import { expect, test } from '@playwright/test';
import { standStatus, HEALTH_PATH } from './fixtures/health';

test('report what the configured target actually serves', async ({ page, request, baseURL }) => {
  const target = baseURL!;
  const lines: string[] = [`PWA_URL (baseURL) = ${target}`];

  // 1. Health — из Node.
  const s = await standStatus(target);
  lines.push(`health ${HEALTH_PATH} (Node)      : ${s.ok ? 'ok' : 'НЕТ — ' + s.why}`);

  // 2. Health — глазами браузера (другой сетевой путь!).
  let browserHealth = 'не проверено';
  try {
    const r = await page.request.get(`${target}${HEALTH_PATH}`, { timeout: 5_000 });
    browserHealth = `HTTP ${r.status()} ${(await r.text()).slice(0, 60)}`;
  } catch (e) {
    browserHealth = `ошибка: ${(e as Error).message.split('\n')[0]}`;
  }
  lines.push(`health ${HEALTH_PATH} (браузер): ${browserHealth}`);

  // 3. Корень приложения.
  let rootStatus = 'ошибка перехода';
  let appMarkers = 0;
  try {
    const resp = await page.goto(target, { timeout: 10_000, waitUntil: 'domcontentloaded' });
    rootStatus = String(resp?.status());
    appMarkers = await page.locator('#app, [data-v-app], [data-testid="login"]').count();
  } catch (e) {
    rootStatus = `ошибка: ${(e as Error).message.split('\n')[0]}`;
  }
  lines.push(`GET / (браузер)                : ${rootStatus}, признаков АРМ: ${appMarkers}`);

  // 4. Схема процессов — статический файл, нужен узлам/parity/редактору.
  const schema = await request.get(`${target}/process.html`, { timeout: 8_000 }).catch(() => null);
  const schemaBody = schema ? await schema.text() : '';
  const isSchema = /var NODES/.test(schemaBody);
  lines.push(`GET /process.html              : ${schema?.status() ?? 'ошибка'}, ` +
    `это схема (var NODES): ${isSchema}, ${schemaBody.length} байт`);

  // 5. Есть ли в отдаваемом бандле хуки, на которых стоят тесты login.
  let bundleHooks = 'бандл не найден (dev-режим или API-сервер)';
  try {
    const idx = await (await request.get(target, { timeout: 8_000 })).text();
    const js = idx.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
    if (js) {
      const b = await (await request.get(target + js, { timeout: 15_000 })).text();
      bundleHooks = `data-testid: ${b.includes('data-testid')}`;
    }
  } catch { /* оставляем как есть */ }
  lines.push(`бандл приложения               : ${bundleHooks}`);

  const report = '\n' + lines.join('\n') + '\n';
  console.log(report);

  // Цель пригодна, если приложение открывается в браузере и отдаётся схема.
  expect(appMarkers, `по адресу ${target} не открывается приложение АРМ — ` +
    `проверьте, что PWA_URL указывает на PWA (5173 или 18180), а не на API-сервер (18100)` +
    report).toBeGreaterThan(0);
  expect(isSchema, `по адресу ${target}/process.html отдаётся не схема процессов — ` +
    `узлы, parity и редактор работать не смогут` + report).toBe(true);
});
