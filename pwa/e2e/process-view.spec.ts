// Шаг 9: раздел «Управление процессами» — то, что изучалось в начале работы
// (check.md §1.2, шаги 1–3; pwa/src/views/ProcessView.vue).
//
// Проверяем четыре правила применения изменений, подзаголовок «ТЗ × схема × матрица × код»,
// встроенную в iframe схему и то, что маршрут закрыт без сессии.
//
// Правила — это текст ТЗ, а не данные модели, поэтому ожидания заданы здесь явно;
// источник — ProcessView.vue:4-9 и check.md §1.2.
import { expect, test } from '@playwright/test';
import { loginAsAdmin } from './fixtures/auth';
import { guardStand } from './fixtures/guard';
import { allNodes } from './fixtures/nodes';

guardStand();

/** Четыре правила версионирования процесса (ProcessView.vue:4-9). */
const RULES = [
  ['Не влияют на незавершённые', 'Изменённый процесс не меняет уже запущенные экземпляры — они продолжают идти по своей версии.'],
  ['Могут наследоваться', 'Новая версия процесса наследует конфигурацию предыдущей; правки можно накапливать от версии к версии.'],
  ['Начинаются только с первого узла', 'Новый экземпляр берёт изменённую схему с самого начала — первый узел и далее.'],
  ['Не затрагивают начатое', 'К уже начатым процессам изменения не применяются задним числом.'],
];

const notice = (page: import('@playwright/test').Page) =>
  page.locator('section[aria-label="Как применяются изменения процессов"]');

test('admin opens «Управление процессами» and sees the four change rules', async ({ page, baseURL }) => {
  await loginAsAdmin(page, baseURL);
  await page.goto('/processes');

  await expect(page.getByText('Интерактивная схема: ТЗ × схема × матрица × код'),
    'подзаголовок раздела не найден').toBeVisible();

  const section = notice(page);
  await expect(section, 'блок с правилами применения изменений не найден').toBeVisible();
  await expect(section.locator('h3')).toHaveText('Как применяются изменения процессов');

  // Каждое правило проверяем целиком: заголовок И пояснение. Смена смысла правила
  // должна ломать тест, а не проходить незамеченной.
  for (const [head, text] of RULES) {
    await expect(section, `правило «${head}» отсутствует или изменено`)
      .toContainText(`${head}. ${text}`);
  }
  await expect(section.locator('li'), 'правил должно быть ровно четыре').toHaveCount(RULES.length);
});

test('the schema is embedded in an iframe and renders the model nodes', async ({ page, baseURL }) => {
  await loginAsAdmin(page, baseURL);
  await page.goto('/processes');

  const frame = page.frameLocator('iframe[title="Управление процессами"]');
  await expect(frame.locator('[data-id="M3"]'), 'схема в iframe не отрисовалась').toBeVisible({ timeout: 15_000 });

  // Внутри iframe — та же схема, что и на /process.html: 45 узлов модели + MOV (C16).
  const rendered = await frame.locator('[data-id]').evaluateAll(
    els => els.map(e => e.getAttribute('data-id')!),
  );
  expect(new Set(rendered).size, 'в iframe не все узлы модели')
    .toBe(allNodes.length + 1);

  // Ссылка «Открыть в новой вкладке» ведёт на ту же схему.
  await expect(page.locator('a[href="/process.html"]')).toBeVisible();
});

test('the route is closed without a session', async ({ page, request }) => {
  // Без логина раздел не должен показывать схему: ожидаем форму входа.
  await page.goto('/processes');
  await expect(page.locator('[data-testid="login"]'), 'без сессии показана не форма входа').toBeVisible();
  await expect(notice(page), 'раздел процессов открылся без сессии').toHaveCount(0);

  // И API не отдаёт данные без токена.
  const r = await request.get('/api/v1/matrix');
  expect([401, 403], `GET /matrix без сессии → ${r.status()}`).toContain(r.status());
});
