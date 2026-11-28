import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Доступ к файлам модели. pwa/package.json объявляет "type": "module",
// поэтому Playwright грузит спек-файлы как ESM и `__dirname` НЕ определён —
// используем import.meta.url. (В плане был `resolve(__dirname, …)`: для этого
// репозитория это неверно.)
const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(HERE, '../../..');

export function readText(rel: string): string {
  return readFileSync(resolve(REPO_ROOT, rel), 'utf8');
}

/**
 * Карта `STATUS_TITLES` из `pwa/src/lib/columns.js` — ТЕМ ЖЕ текстом, каким UI рисует чип статуса.
 *
 * Почему не `import`: Playwright грузит спеки своим загрузчиком, и импорт модуля из `pwa/src`
 * приводит к зависанию (проверено: прогон не завершался даже с --timeout). Читаем исходник
 * как текст — это по-прежнему единственный источник истины, но без участия загрузчика.
 *
 * Нужна потому, что подписи статусов в модели и в UI расходятся для 3 из 15 кодов (C17):
 * assembly «Комплектация» / «Комплектуется», acceptance «Приемка» / «Приёмка»,
 * ordered «Заказано у поставщика» / «Заказано».
 */
export function readUiStatusTitles(): Record<string, string> {
  const src = readText('pwa/src/lib/columns.js');
  const body = src.match(/STATUS_TITLES\s*=\s*\{([\s\S]*?)\};/);
  if (!body) {
    throw new Error('в pwa/src/lib/columns.js не найден STATUS_TITLES — ' +
      'изменился формат, поправьте разбор в fixtures/model.ts');
  }
  const map: Record<string, string> = {};
  for (const part of body[1].split(',')) {
    const kv = part.match(/(\w+)\s*:\s*'([^']*)'/);
    if (kv) map[kv[1]] = kv[2];
  }
  if (Object.keys(map).length === 0) {
    throw new Error('STATUS_TITLES разобран в 0 записей — проверьте регулярное выражение');
  }
  return map;
}

/** Чтение модели с понятной ошибкой вместо ENOENT (ревью §2.4). */
export function readModel<T>(rel: string): T {
  try {
    return JSON.parse(readFileSync(resolve(REPO_ROOT, rel), 'utf8')) as T;
  } catch (e) {
    throw new Error(
      `модель ${rel} недоступна: ${(e as Error).message}. ` +
      `Проверьте каталог docs/migration/ddd/ — без модели e2e запускать нечем.`,
    );
  }
}
