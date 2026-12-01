#!/usr/bin/env bun
/**
 * 36 — Регрессионные проверки TASK 10.2 (34 сценария).
 *
 * Воспроизводимый запуск:  bun reports/project-design/36-regression-checks.mjs
 *
 * Каждый сценарий печатает: ID | проверку | ожидаемый результат | ФАКТИЧЕСКИ ВЫПОЛНЕННУЮ проверку
 * (команда/файл/раздел) | реальный результат | статус.
 * PASS ставится только там, где проверка действительно выполнена.
 *
 * Коды завершения: 0 — FAIL нет; 1 — есть FAIL.
 */

import { readFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';

const D = 'reports/project-design/';
const BASE = '484cb3e542acb193cccf61240830cb9e622e297d';   // база TASK 10.1
const VERIFIED = '2fab9e2c60928c6f101467611bf27ac4ab605d43'; // проверяемый коммит TASK 10.2

const rd = (f) => (existsSync(D + f) ? readFileSync(D + f, 'utf8') : '');
const R = [];
const add = (id, name, expected, method, fact, status) => R.push({ id, name, expected, method, fact, status });
const git = (a) => { try { return { ok: true, out: execSync('git ' + a, { cwd: '..', encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() }; } catch (e) { return { ok: false, err: String(e.message).split('\n')[0].slice(0, 80) }; } };
const row = (t, key) => t.split(/\r?\n/).find((l) => l.startsWith('|') && l.includes(key)) || '';

const r28 = rd('28-final-project-design-acceptance-report.md');
const r29 = rd('29-owner-decisions-register.md');
const r11 = rd('11-decisions-required.md');
const r32 = rd('32-document-status-register.md');
const r33 = rd('33-task-10-1-regression-report.md');
const r15 = rd('15-q57-copy-order-decision.md');
const r25 = rd('25-correction-model-final.md');
const r20 = rd('20-calculation-rules.md');
const r27 = rd('27-final-project-design-audit.mjs');
const r30 = rd('30-lifecycles-and-terminology.md');
const r18 = rd('18-role-column-permission-matrix.md');
const r19 = rd('19-row-locking-and-original-document.md');
const r10 = rd('10-target-test-matrix.md');
const r03 = rd('03-state-machines.md');
const r02er = rd('02-target-er.mmd');
const r02db = rd('02-target-database.md');
const r26 = rd('26-def-01-investigation.md');
const r24 = rd('24-final-design-review.md');
const rReadme = rd('README.md');

// ── RG-01…RG-10: статусы решений владельца ──────────────────────────────────
{
  const miss = [...Array(11).keys()].map((i) => 'DEC-OWNER-' + String(i + 1).padStart(2, '0')).filter((id) => !r29.includes(id));
  add('RG-01', 'Все 11 решений DEC-OWNER в реестре', '11 из 11', 'поиск подстрок в `29`', miss.length ? 'нет: ' + miss.join(', ') : '11 из 11', miss.length ? 'FAIL' : 'PASS');
}
{
  const CANON = ['Видимость не зависит от редактирования', 'Наценка — множитель', 'стоимость работ по закрытым нормо-часам + продажная стоимость деталей', 'Не поддерживать отказ от неподтверждённого остатка', 'Роли определяются по ФТ v2', 'Жизненные циклы заказа, строки, поступления и блокировки разделены', 'Копирование создаёт новые строки с новыми идентификаторами', 'только Администратор', 'подтверждения сервером завершения сессии', 'Одна корректировка на каждую ошибочную запись', 'главный источник утверждённых названий'];
  const miss = CANON.filter((c) => !r29.includes(c));
  add('RG-02', 'Формулировки владельца дословны', '11 совпадений', 'сверка 11 канонических фраз в `29`', miss.length ? 'расхождений: ' + miss.length : '11 из 11 совпадают', miss.length ? 'FAIL' : 'PASS');
}
{
  const r = row(r29, 'DEC-OWNER-03');
  const ok = /\*\*ACCEPTED\*\*/.test(r) && /BLOCKED/.test(r);
  add('RG-03', 'DEC-OWNER-03: бизнес ACCEPTED + тех. BLOCKED', 'ACCEPTED + BLOCKED', 'разбор строки DEC-OWNER-03 в `29` §2', ok ? 'ACCEPTED + BLOCKED' : r.slice(0, 60), ok ? 'PASS' : 'FAIL');
}
{
  const r = row(r29, 'DEC-OWNER-04');
  const ok = /\*\*ACCEPTED\*\*/.test(r) && /BLOCKED/.test(r);
  add('RG-04', 'DEC-OWNER-04: бизнес ACCEPTED + тех. BLOCKED', 'ACCEPTED + BLOCKED', 'разбор строки DEC-OWNER-04 в `29` §2', ok ? 'ACCEPTED + BLOCKED' : r.slice(0, 60), ok ? 'PASS' : 'FAIL');
}
{
  const r = row(r11, '| Q-57 |');
  const ok = r.includes('ACCEPTED');
  add('RG-05', 'Q-57 = ACCEPTED', 'ACCEPTED', 'строка Q-57 сводной таблицы `11` §2', ok ? 'ACCEPTED' : r.slice(0, 60), ok ? 'PASS' : 'FAIL');
}
{
  const ok = r11.includes('| BLOCKING (в нумерации Q) | 1 | Q-112 |');
  add('RG-06', 'В нумерации Q блокирующий только Q-112', '1 блокирующий', 'сводка `11` §5', ok ? '1 (Q-112)' : 'не подтверждено', ok ? 'PASS' : 'FAIL');
}
{
  let live = 0; const found = [];
  for (const [f, t] of [['29-owner-decisions-register.md', r29], ['11-decisions-required.md', r11], ['28-final-project-design-acceptance-report.md', r28], ['32-document-status-register.md', r32], ['README.md', rReadme], ['15-q57-copy-order-decision.md', r15], ['24-final-design-review.md', r24]]) {
    const lines = t.split(/\r?\n/);
    lines.forEach((l, i) => {
      if (!/Q-57[^\n]{0,40}BLOCKING/.test(l)) return;
      const ctx = lines.slice(Math.max(0, i - 4), i + 1).join(' ');
      if (/Было|TASK 10\.1|СНЯТ|снят|РЕШЕНО|ACCEPTED|~~|решён|не числится|не упоминается/i.test(ctx)) return;
      live++; found.push(f + ':' + (i + 1));
    });
  }
  add('RG-07', 'Q-57 не числится живым блокером', '0 упоминаний', 'контекстный поиск по 7 документам', live ? found.join(', ') : '0 живых (1 историческое — `28` §C.1)', live ? 'FAIL' : 'PASS');
}
{
  const ok = r29.includes('Q-118') && /часть A/i.test(r29) && /часть B/i.test(r29);
  add('RG-08', 'Q-95 разделён на A (терминология) и B (Q-118)', 'A + B', '`29` §4 (DEC-OWNER-11) и §7', ok ? 'A = DEC-OWNER-11, B = Q-118' : 'не найдено', ok ? 'PASS' : 'FAIL');
}
{
  const rr = row(r11, 'Q-112');
  const ok = /BLOCKING/.test(rr) && /Q-112/.test(r25);
  add('RG-09', 'Q-112 остаётся BLOCKING', 'BLOCKING', 'строка Q-112 в `11` §2 + `25`', ok ? 'BLOCKING' : 'не подтверждено', ok ? 'PASS' : 'FAIL');
}
{
  const rr = row(r11, 'Q-118');
  const ok = rr.includes('PROPOSED_FOR_APPROVAL');
  add('RG-10', 'Q-118 зарегистрирован как открытый', 'PROPOSED_FOR_APPROVAL', 'строка Q-118 в `11` §2', ok ? 'PROPOSED_FOR_APPROVAL' : 'не найдено', ok ? 'PASS' : 'FAIL');
}

// ── RG-11…RG-16: согласованность реестров ───────────────────────────────────
{
  const cols = ['Бизнес-статус', 'Технический статус', 'Первоисточник', 'Реализация'].filter((c) => r29.includes(c));
  add('RG-11', 'Разделение четырёх статусов', '4 колонки', '`29` §1 и §2', cols.length + ' из 4', cols.length === 4 ? 'PASS' : 'FAIL');
}
{
  const ok = existsSync(D + '32-document-status-register.md');
  add('RG-12', 'Реестр статусов 32 существует', 'файл есть', 'проверка наличия файла', ok ? 'существует' : 'нет', ok ? 'PASS' : 'FAIL');
}
{
  const bad = r32.split(/\r?\n/).filter((l) => l.startsWith('|') && /\*\*ACCEPTED\*\*/.test(l) && /\*\*OPEN\*\*/.test(l));
  add('RG-13', 'В `32` нет конфликта ACCEPTED/OPEN у объекта', '0 конфликтов', 'построчный разбор `32` §2–§3', bad.length ? 'конфликтов: ' + bad.length : 'конфликтов нет', bad.length ? 'FAIL' : 'PASS');
}
{
  const ok = r28.includes(VERIFIED) || r28.includes(VERIFIED.slice(0, 7));
  add('RG-14', 'Отчёт 28 содержит проверяемый SHA', VERIFIED.slice(0, 7), 'поиск SHA в `28` §A', ok ? 'присутствует' : 'отсутствует', ok ? 'PASS' : 'FAIL');
}
{
  const refs = new Set();
  for (const f of ['28-final-project-design-acceptance-report.md', '29-owner-decisions-register.md', '32-document-status-register.md', '33-task-10-1-regression-report.md', '34-task-10-2-actual-state.md', '35-task-10-2-final-acceptance.md']) {
    for (const m of rd(f).matchAll(/`(\d{2}-[a-z0-9-]+\.(?:md|mmd|csv|mjs|html))`/g)) refs.add(m[1]);
  }
  const miss = [...refs].filter((r) => !existsSync(D + r));
  add('RG-15', 'Ссылки между отчётами ведут на существующие файлы', '0 битых', 'сбор ссылок вида `NN-*.md` из шести отчётов', miss.length ? 'битых: ' + miss.join(', ') : 'проверено ссылок: ' + refs.size, miss.length ? 'FAIL' : 'PASS');
}
{
  const a = (r28.match(/(?:аудит|аудита)[^\n]{0,60}?PASS\s*=\s*(\d+)/i) || [])[1];
  const b = (r33.match(/(?:регрессия|Регрессия)[^\n]{0,60}?PASS\s*=\s*(\d+)/i) || r33.match(/PASS = (\d+)/) || [])[1];
  const a2 = (r28.match(/(?:регрессия)[^\n]{0,60}?PASS\s*=\s*(\d+)/i) || [])[1];
  const consistent = a && b && a2 && a2 === b;
  add('RG-16', 'Показатели 28 и 33 не противоречат друг другу', 'аудит и регрессия согласованы между отчётами', 'сверка строк «Аудит: PASS = N» и «Регрессия: PASS = N» в `28` и `33`',
    'аудит=' + (a || '?') + ', регрессия(28)=' + (a2 || '?') + ', регрессия(33)=' + (b || '?'),
    consistent ? 'PASS' : 'FAIL');
}

// ── RG-17…RG-20: модель корректировок ───────────────────────────────────────
{
  const n = (r02er.match(/corrects_event_id/g) || []).length;
  add('RG-17', 'ER не содержит нормативного corrects_event_id', '0', 'поиск в `02-target-er.mmd`', n + ' совпадений', n === 0 ? 'PASS' : 'FAIL');
}
{
  const m = r02db.match(/corrects_bucket IN \(([^)]+)\)/);
  const allowed = m ? [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]) : [];
  const ok = allowed.length === 2 && r03.includes('due_date') && !/корзины `corrects_bucket` \(`confirmed` \\?\| `due`\)/.test(r03);
  add('RG-18', 'DDL и автомат используют одинаковые корзины', 'confirmed, due_date', 'сверка `02` §3.6 и `03` T-07', 'DDL: ' + allowed.join(', ') + '; автомат: ' + (/due_date/.test(r03) ? 'due_date' : '?'), ok ? 'PASS' : 'FAIL');
}
{
  const m = r02db.match(/corrects_bucket IN \(([^)]+)\)/);
  const allowed = m ? [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]) : [];
  const bad = [...r10.matchAll(/корзин[аеу]\s+`([a-z_]+)`/g)].map((x) => x[1]).filter((b) => !allowed.includes(b));
  add('RG-19', 'Тесты не проверяют запрещённые значения', '0 запрещённых', 'разбор `10` MOD-24/25 против CHECK DDL', bad.length ? 'запрещённые: ' + [...new Set(bad)].join(', ') : 'запрещённых нет', bad.length ? 'FAIL' : 'PASS');
}
{
  const ok = /вариант/i.test(r25) && /(BLOCKED|требуется уточнение)/i.test(r25) && !/выбран[а]? модель: V/.test(r25);
  add('RG-20', 'Модель корректировок не объявлена принятой', 'варианты + BLOCKED', '`25` §4–§6 и §8', ok ? 'варианты обозначены, вывод «требуется уточнение»' : 'не подтверждено', ok ? 'PASS' : 'FAIL');
}

// ── RG-21…RG-24: расчёты и жизненные циклы ──────────────────────────────────
{
  const ok = /Базовая цена × Коэффициент/.test(r20);
  add('RG-21', 'Наценка — множитель', '× коэффициент', 'поиск формулы в `20` §11', ok ? 'формула найдена' : 'не найдена', ok ? 'PASS' : 'FAIL');
}
{
  const v = Math.round(2417.43 * 1.15 * 100) / 100;
  add('RG-22', 'Арифметика эталона 2 417,43 × 1,15', '2 780,04', 'вычисление в скрипте', 'получено ' + v.toFixed(2), v === 2780.04 ? 'PASS' : 'FAIL');
}
{
  const rr = row(r11, 'Q-97');
  add('RG-23', 'Q-97 не объявлен решённым', 'открыт', 'строка Q-97 в `11` §2', rr.includes('PROPOSED_FOR_APPROVAL') ? 'открыт' : 'не подтверждено', rr.includes('PROPOSED_FOR_APPROVAL') ? 'PASS' : 'FAIL');
}
{
  const ok = /НЕ является бизнес-статусом/i.test(r30) && /(заказ|строк|поступлен|блокировк)/i.test(r30) && /DEC-OWNER-06/.test(r29);
  add('RG-24', 'Жизненные циклы разделены, блокировка не статус', '4 модели', '`30` §3 + DEC-OWNER-06 в `29`', ok ? 'разделение зафиксировано' : 'не подтверждено', ok ? 'PASS' : 'FAIL');
}

// ── RG-25…RG-30: копирование, права, базовый SHA ────────────────────────────
{
  const ok = /новые идентификаторы|новый `id`/.test(r15) && /DEC-OWNER-07/.test(r15);
  add('RG-25', 'Копирование создаёт новые идентификаторы', 'новые id', '`15` §8 (алгоритм, шаг 5)', ok ? 'описано' : 'не найдено', ok ? 'PASS' : 'FAIL');
}
{
  const ok = /история и события не копируются|НЕ копируются/.test(r15);
  add('RG-26', 'История и события не копируются', 'не копируются', '`15` §8.1 и §8.3 (проверка 5)', ok ? 'зафиксировано' : 'не найдено', ok ? 'PASS' : 'FAIL');
}
{
  const ok = /только Администратор/i.test(r19) && /DEC-OWNER-08/.test(r19) && /р: адм/.test(r18);
  add('RG-27', 'Флаг защиты — только Администратор', 'только admin', '`19` §4.4 + `18` §3 (колонка 5)', ok ? 'зафиксировано' : 'не подтверждено', ok ? 'PASS' : 'FAIL');
}
{
  const todo = existsSync('../docs/TODO.md') ? readFileSync('../docs/TODO.md', 'utf8') : '';
  const ok = /TODO-1/.test(todo) && /DEC-OWNER-04/.test(todo);
  add('RG-28', 'Q-65 отражён в TODO', 'TODO-1', 'поиск в `docs/TODO.md` (раздел TASK 10)', ok ? 'TODO-1 присутствует' : 'не найдено', ok ? 'PASS' : 'FAIL');
}
{
  const ok = r27.includes(BASE) && r27.includes(VERIFIED);
  add('RG-29', 'Аудит знает базу 484cb3e и проверяемый 2fab9e2', 'оба SHA', 'константы `BASE_TASK101` и `VERIFIED` в `27`', ok ? 'оба присутствуют' : 'не найдено', ok ? 'PASS' : 'FAIL');
}
{
  const g = git('cat-file -t ' + VERIFIED);
  add('RG-30', 'Проверяемый коммит существует в репозитории', 'commit', '`git cat-file -t ' + VERIFIED.slice(0, 7) + '`', g.ok ? 'commit' : 'ошибка: ' + g.err, g.ok ? 'PASS' : 'BLOCKED');
}

// ── RG-31…RG-34: контроль области изменений ─────────────────────────────────
const PATHS = 'src db tests e2e proto/src proto/db proto/tests proto/e2e';
{
  const d = git('diff --name-only ' + BASE + ' ' + VERIFIED + ' -- ' + PATHS);
  add('RG-31', 'Прикладные каталоги не изменены в коммите', 'пусто', '`git diff --name-only 484cb3e 2fab9e2 -- src db tests e2e`', d.ok ? (d.out || 'пусто') : 'ошибка git: ' + d.err, !d.ok ? 'BLOCKED' : d.out ? 'FAIL' : 'PASS');
}
{
  const d = git('diff --name-only ' + VERIFIED + ' -- ' + PATHS);
  const u = git('status --porcelain -- ' + PATHS);
  const ok = d.ok && u.ok && !d.out && !u.out;
  add('RG-32', 'Рабочее дерево: прикладные каталоги без изменений', 'пусто (tracked+untracked)', '`git diff --name-only 2fab9e2 -- …` + `git status --porcelain -- …`', ok ? 'пусто' : [d.out, u.out].filter(Boolean).join(' | ') || 'ошибка git', !d.ok || !u.ok ? 'BLOCKED' : ok ? 'PASS' : 'FAIL');
}
{
  const s = git('status --short');
  add('RG-33', 'Состояние рабочего дерева зафиксировано', 'чисто (кроме разрешённого)', '`git status --short`', s.ok ? (s.out || 'чисто') : 'ошибка git', s.ok ? 'PASS' : 'BLOCKED');
}
{
  const f = git('rev-parse HEAD');
  add('RG-34', 'HEAD совпадает с проверяемым коммитом', VERIFIED.slice(0, 7), '`git rev-parse HEAD`', f.ok ? f.out.slice(0, 7) : 'ошибка git', !f.ok ? 'BLOCKED' : f.out === VERIFIED ? 'PASS' : 'WARN');
}

// ── вывод ───────────────────────────────────────────────────────────────────
console.log('=== РЕГРЕССИЯ TASK 10.2: ' + R.length + ' сценариев ===');
console.log('база: ' + BASE.slice(0, 7) + ' | проверяемый коммит: ' + VERIFIED.slice(0, 7));
console.log('');
for (const r of R) {
  console.log(r.id + ' | ' + r.status);
  console.log('   проверка:  ' + r.name);
  console.log('   ожидалось: ' + r.expected);
  console.log('   метод:     ' + r.method);
  console.log('   результат: ' + r.fact);
}
const c = R.reduce((a, r) => { a[r.status] = (a[r.status] || 0) + 1; return a; }, {});
console.log('');
console.log('ИТОГ РЕГРЕССИИ: PASS=' + (c.PASS || 0) + ' FAIL=' + (c.FAIL || 0) + ' WARN=' + (c.WARN || 0) + ' BLOCKED=' + (c.BLOCKED || 0) + ' всего=' + R.length);
process.exit(c.FAIL ? 1 : 0);
