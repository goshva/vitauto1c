// Проверка самих скриптов управления e2e (шаг 13a, решение D11).
//
// Смысл: «все процессы покрыты» и «каталог актуален» должны быть ПРОВЕРЯЕМЫ, а не
// утверждаемы. Гейт бесполезен, если никто не следит, что он вообще работает.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { domain } from './fixtures/domain';
import { REPO_ROOT } from './fixtures/model';

// Строго последовательно: один из тестов ВРЕМЕННО правит файл спека, чтобы проверить,
// что гейт ловит сужение покрытия. При параллельном прогоне другие тесты этого файла
// прочитали бы подменённый файл и упали бы на ровном месте (проверено).
test.describe.configure({ mode: 'serial' });

/** Запуск скрипта и его код возврата (без исключения на ненулевом коде). */
function runScript(script: string): { code: number; out: string } {
  try {
    const out = execFileSync(process.execPath, [`scripts/${script}`], {
      cwd: `${REPO_ROOT}/pwa`, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { code: 0, out };
  } catch (e) {
    const err = e as { status?: number; stdout?: string; stderr?: string };
    return { code: err.status ?? -1, out: `${err.stdout ?? ''}${err.stderr ?? ''}` };
  }
}

test('coverage gate passes on the current model', () => {
  const r = runScript('e2e-coverage.mjs');
  expect(r.code, `гейт полноты упал на текущей модели:\n${r.out}`).toBe(0);
  expect(r.out, 'гейт не сообщил о полноте покрытия').toContain('покрытие полное');
});

test('coverage gate reports the real numbers from the model', () => {
  const r = runScript('e2e-coverage.mjs');
  expect(r.out).toContain(`узлов в модели            : ${domain.nodes.length}`);
  expect(r.out).toContain(`процессов                 : ${domain.scenarios.length}`);
});

test('coverage gate fails when parametrisation is narrowed', () => {
  // Сторож обязан ловить именно сужение покрытия: если заменить параметризацию по модели
  // хардкод-списком, новые узлы/процессы перестанут покрываться молча.
  const specPath = `${REPO_ROOT}/pwa/e2e/process-scenarios.spec.ts`;
  const original = readFileSync(specPath, 'utf8');
  try {
    const broken = original.replace(
      'for (const scenario of allScenarios) {',
      "for (const scenario of allScenarios.filter(s => s.id === 'happy')) {",
    );
    expect(broken, 'не удалось подменить параметризацию — тест перестал быть сторожем')
      .not.toBe(original);
    writeFileSync(specPath, broken);

    const r = runScript('e2e-coverage.mjs');
    expect(r.code, 'гейт НЕ заметил потерю параметризации — он бесполезен').not.toBe(0);
    expect(r.out).toContain('нет параметризации');
  } finally {
    writeFileSync(specPath, original);
  }
});

test('catalog mentions every spec file on disk', () => {
  // Таблица «какие спеки что покрывают» в генераторе каталога задана списком, поэтому
  // новый спек мог бы в неё не попасть и остаться незамеченным. Гейт это ловит.
  const dir = `${REPO_ROOT}/pwa/e2e`;
  const specs = readdirSync(dir).filter(f => f.endsWith('.spec.ts')).sort();
  expect(specs.length, 'в pwa/e2e не найдено ни одного спека').toBeGreaterThan(5);

  const catalog = readFileSync(`${REPO_ROOT}/docs/e2e/catalog.md`, 'utf8');
  const missing = specs.filter(f => !catalog.includes(f));
  expect(missing, `спеки отсутствуют в docs/e2e/catalog.md: ${missing.join(', ')} — ` +
    `добавьте их в e2e-catalog.mjs и перегенерируйте: npm run e2e:catalog`).toEqual([]);
});

test('catalog is deterministic (regeneration changes nothing)', () => {
  const path = `${REPO_ROOT}/docs/e2e/catalog.md`;
  const before = readFileSync(path, 'utf8');
  const r = runScript('e2e-catalog.mjs');
  expect(r.code, `генератор каталога упал:\n${r.out}`).toBe(0);
  // Скрипт пишет в stdout; сравниваем с файлом, который сгенерирован из того же источника.
  expect(r.out.replace(/\r\n/g, '\n'), 'каталог в репозитории устарел — запустите npm run e2e:catalog')
    .toBe(before.replace(/\r\n/g, '\n'));
});
