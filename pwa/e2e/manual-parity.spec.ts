// Соответствие manual.md ↔ код ↔ модель (без стенда).
//
// Ручная инструкция — такой же артефакт, как схема процесса: она расходится с приложением
// молча, и по ней тестировщик ищет кнопки, которых нет. Этот спек — сторож:
//   • каждое название кнопки из manual.md должно существовать в исходниках PWA;
//   • каждый узел модели и каждый процесс должны быть упомянуты в manual.md;
//   • каждый экран, на который ссылается manual.md, должен быть в маршрутах приложения.
//
// Найдено этим же приёмом при первом прогоне: «Недостаточно прав» — диалога с таким текстом
// в приложении нет (M13 — это confirm «Право «…» недоступно роли…»), инструкция была неверна.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { REPO_ROOT, readText } from './fixtures/model';
import { domain } from './fixtures/domain';

const manual = readText('manual.md');

/** Все исходники PWA одним текстом: ищем в них названия кнопок из инструкции. */
function pwaSources(): string {
  const root = join(REPO_ROOT, 'pwa/src');
  const files: string[] = [];
  (function walk(dir: string) {
    for (const e of readdirSync(dir)) {
      const p = join(dir, e);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(vue|js)$/.test(e)) files.push(p);
    }
  })(root);
  return files.map(f => readFileSync(f, 'utf8')).join('\n');
}

/** Названия кнопок из manual.md: выделены как **«…»**. */
const manualButtons = (): string[] =>
  [...new Set([...manual.matchAll(/\*\*«([^»]+)»\*\*/g)].map(m => m[1].trim()))].sort();

test('every button named in manual.md exists in the PWA sources', () => {
  const src = pwaSources();
  const names = manualButtons();
  expect(names.length, 'в manual.md не найдено ни одного названия кнопки').toBeGreaterThan(20);

  const absent = names.filter(n => {
    const probe = n.replace(/\(N\)/, '(');            // «Создать заказ (N)» — шаблон с числом
    if (src.includes(probe)) return false;
    // пробелы вокруг слэша в коде и в инструкции могут отличаться
    return !src.includes(probe.replace(/\s*\/\s*/g, ' / '));
  });

  expect(absent, `кнопки из manual.md отсутствуют в pwa/src: ${absent.join(', ')} — ` +
    `либо опечатка в инструкции, либо кнопку переименовали`).toEqual([]);
});

test('manual.md covers every node of the model', () => {
  const mentioned = new Set([...manual.matchAll(/\b([NMKGAP]\d+[a-z]?)\b/g)].map(m => m[1]));
  const missing = domain.nodes.map(n => n.id).filter(id => !mentioned.has(id));
  expect(missing, `узлы модели не описаны в manual.md: ${missing.join(', ')}`).toEqual([]);
});

test('manual.md covers every process of the model', () => {
  const missing = domain.scenarios.filter(s => !manual.includes(s.id)).map(s => s.id);
  expect(missing, `процессы не описаны в manual.md: ${missing.join(', ')}`).toEqual([]);
});

test('every screen referenced by manual.md exists in the router', () => {
  const router = readText('pwa/src/router.js');
  const routes = [...router.matchAll(/path:\s*'([^']+)'/g)].map(m => m[1]);

  /**
   * Совпадает ли адрес из инструкции с шаблоном маршрута.
   * В роутере вид объявлен параметром: `/lines/:view(sales|purchases|supply)`,
   * поэтому буквальный поиск по `/lines/sales` ничего не находил.
   */
  const matches = (pattern: string, screen: string): boolean => {
    const rx = pattern.split('/').map(seg => {
      if (seg.startsWith(':')) {
        const alt = seg.match(/^:[^(]+\(([^)]+)\)$/);
        return alt ? `(?:${alt[1]})` : '[^/]+';
      }
      return seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }).join('/');
    return new RegExp(`^${rx}$`).test(screen);
  };

  const screens = [...new Set([...manual.matchAll(/`(\/[a-z][a-z0-9/:_-]*)`/g)].map(m => m[1]))];
  expect(screens.length, 'в manual.md не найдено ссылок на экраны').toBeGreaterThan(3);
  expect(routes.length, 'в router.js не найдено маршрутов').toBeGreaterThan(5);

  const absent = screens.filter(s => !routes.some(p => matches(p, s)));
  expect(absent, `экраны из manual.md отсутствуют в маршрутах: ${absent.join(', ')}`).toEqual([]);
});

test('manual.md documents the known divergences found by e2e', () => {
  // Расхождения, найденные автотестами, должны быть в инструкции: иначе ручной тестировщик
  // примет их за дефект приложения.
  expect(manual, 'не описано расхождение reserve из «Частично заказано» (C21)')
    .toContain('Частично заказано');
  expect(manual, 'не описано условие «Документ подписан оригинал» для closed (C22)')
    .toContain('Документ подписан оригинал');
  expect(manual, 'не перечислены внешние узлы, недоступные в приложении')
    .toContain('портал поставщика');
});
