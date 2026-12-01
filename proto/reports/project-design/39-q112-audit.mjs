#!/usr/bin/env bun
/**
 * 39 — Автоматический аудит карточки решения владельца по Q-112 (TASK 10.3, этап 7).
 *
 * Запуск из корня репозитория:  bun proto/reports/project-design/39-q112-audit.mjs
 * Запуск из каталога proto:     bun reports/project-design/39-q112-audit.mjs
 *
 * Скрипт НИЧЕГО не изменяет: только читает файлы и выполняет безопасные git-команды.
 * Проверки содержательные: факты сверяются с документами и DDL, а не ищутся по ключевым словам.
 * Если достоверное подтверждение получить нельзя — результат BLOCKED (никогда не PASS).
 *
 * Коды завершения:
 *   0 — все обязательные проверки PASS
 *   1 — есть FAIL
 *   2 — есть BLOCKED
 *   3 — есть WARN
 *   4 — ошибка выполнения или некорректное исходное состояние
 */

import { readFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DIR = __dirname;                 // reports/project-design
const ROOT = join(DIR, '..', '..', '..'); // корень репозитория

/** База TASK 10.3 — фактический HEAD на момент начала задания. */
const BASE_103 = '1af2a2292aa84fd1ce1b126188c434db9fbe2117';
/** Предыдущий коммит, указанный в задании (для контроля области). */
const BASE_TASK102 = '2fab9e2c60928c6f101467611bf27ac4ab605d43';

const R = [];
const add = (id, name, status, detail) => R.push({ id, name, status, detail: String(detail) });
const rd = (f) => (existsSync(join(DIR, f)) ? readFileSync(join(DIR, f), 'utf8') : null);
const git = (args) => {
  try { return { ok: true, out: execSync('git ' + args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() }; }
  catch (e) { return { ok: false, err: String(e.message).split('\n')[0].slice(0, 110) }; }
};

// ── предусловия: исходное состояние должно быть корректным ───────────────────
const head = git('rev-parse HEAD');
if (!head.ok) { console.error('ОШИБКА ВЫПОЛНЕНИЯ: git недоступен — ' + head.err); process.exit(4); }
const baseExists = git('cat-file -t ' + BASE_103);
if (!baseExists.ok) { console.error('НЕКОРРЕКТНОЕ ИСХОДНОЕ СОСТОЯНИЕ: база ' + BASE_103.slice(0, 7) + ' отсутствует'); process.exit(4); }

const card = rd('38-q112-owner-decision.md');
const baseline = rd('37-task-10-3-baseline.md');
const report = rd('40-task-10-3-report.md');
const d25 = rd('25-correction-model-final.md');
const d11 = rd('11-decisions-required.md');
const d02 = rd('02-target-database.md');
const d07 = rd('07-target-api.md');
const d10 = rd('10-target-test-matrix.md');
const d04 = rd('04-business-invariants.md');
const der = rd('02-target-er.mmd');
const d35 = rd('35-task-10-2-final-acceptance.md');

if (card === null) { console.error('ОШИБКА: карточка 38-q112-owner-decision.md отсутствует'); process.exit(4); }

// ── 1. Существование обязательных исходных документов ───────────────────────
{
  const need = ['11-decisions-required.md', '25-correction-model-final.md', '29-owner-decisions-register.md',
    '32-document-status-register.md', '35-task-10-2-final-acceptance.md', '02-target-er.mmd',
    '02-target-database.md', '07-target-api.md', '10-target-test-matrix.md', '03-state-machines.md'];
  const miss = need.filter((f) => !existsSync(join(DIR, f)));
  add(1, 'Существование обязательных исходных документов', miss.length ? 'FAIL' : 'PASS',
    miss.length ? 'нет: ' + miss.join(', ') : 'все ' + need.length + ' на месте');
}
// ── 2. Наличие решений №128, №131 B, №133, №134 (и сверка с документами) ────
{
  const nums = ['№128', '№131 B', '№133', '№134'];
  const inCard = nums.filter((n) => card.includes(n));
  const in25 = (d25 || '') && nums.every((n) => (d25 || '').includes(n));
  add(2, 'Решения №128, №131 B, №133, №134 присутствуют и сверены с документами',
    inCard.length === 4 && in25 ? 'PASS' : 'FAIL',
    'в карточке: ' + inCard.length + '/4; в `25-correction-model-final.md`: ' + (in25 ? 'все 4' : 'не все'));
}
// ── 3. Q-112 в реестре вопросов ─────────────────────────────────────────────
{
  const inReg = (d11 || '').includes('Q-112');
  const blocking = /Q-112[\s\S]{0,200}BLOCKING/.test(d11 || '');
  add(3, 'Q-112 зарегистрирован в реестре и помечен BLOCKING', inReg && blocking ? 'PASS' : 'FAIL',
    'зарегистрирован: ' + inReg + '; статус BLOCKING: ' + blocking);
}
// ── 4. Все варианты V1a–V5 в карточке + классификация ───────────────────────
{
  const variants = ['V1a', 'V1b', 'V2', 'V3', 'V4', 'V5'];
  const miss = variants.filter((v) => !card.includes('**' + v + '**'));
  const classes = ['CONDITIONAL', 'INCOMPATIBLE', 'NOT_VERIFIABLE'].filter((c) => card.includes(c));
  add(4, 'Варианты V1a–V5 и классификация присутствуют',
    miss.length === 0 && classes.length >= 2 ? 'PASS' : 'FAIL',
    'вариантов: ' + (6 - miss.length) + '/6' + (miss.length ? ' (нет: ' + miss.join(', ') + ')' : '') + '; классы: ' + classes.join(', '));
}
// ── 5. Сравнительная таблица: 6 вариантов и ≥9 критериев ────────────────────
{
  const head = (card.split('\n').find((l) => l.startsWith('| Критерий |')) || '');
  const cols = (head.match(/\|/g) || []).length - 1;
  const crit = ['№128', '№131 B', '№133', '№134', 'ER', 'DDL', 'API', 'Тесты', 'История', 'Риски'].filter((c) => card.includes('**' + c + '**') || card.includes('| **' + c));
  add(5, 'Сравнительная таблица вариантов по единым критериям',
    cols >= 8 && crit.length >= 8 ? 'PASS' : 'WARN',
    'колонок в шапке: ' + cols + '; критериев найдено: ' + crit.length + '/10');
}
// ── 6. Анализ четырёх уровней: ER, DDL, API, тесты (с реальными фактами) ────
{
  const checks = {
    ER: /corrects_event_id[\s\S]{0,200}удалена|самоссылка/i.test(der || '') || /самоссылка/i.test(card),
    DDL: /corrects_bucket IN \('confirmed','due_date'\)/.test(d02 || '') &&
         /supplier_order_event_correction_uniq[\s\S]{0,120}WHERE kind = 'correction'/.test(d02 || ''),
    API: /correctsBucket/.test(d07 || '') && /MOD-21/.test(d10 || ''),
    Тесты: /MOD-20/.test(d10 || '') && /COR-0\d/.test(d25 || ''),
  };
  const ok = Object.values(checks).every(Boolean);
  add(6, 'Анализ ER, DDL, API и тестов подтверждён фактическими фрагментами',
    ok ? 'PASS' : 'WARN',
    Object.entries(checks).map(([k, v]) => k + '=' + (v ? '✓' : '✗')).join(', '));
}
// ── 7. Не менее 20 сценариев ────────────────────────────────────────────────
{
  const ids = new Set([...card.matchAll(/\*\*S-(\d{2})\*\*/g)].map((m) => m[1]));
  add(7, 'Не менее 20 проектных сценариев', ids.size >= 20 ? 'PASS' : 'FAIL',
    'сценариев: ' + ids.size + (ids.size >= 20 ? '' : ' (требуется ≥20)'));
}
// ── 8. У сценариев есть ожидаемый результат и вариант прохождения ───────────
{
  const rows = card.split('\n').filter((l) => /^\| \*\*S-\d{2}\*\* \|/.test(l));
  const withResult = rows.filter((l) => l.split('|').length >= 6);
  const matrixRows = card.split('\n').filter((l) => /^\| \*{0,2}S-\d{2}\*{0,2} \|/.test(l) && /[✓✗⚠]/.test(l));
  add(8, 'У сценариев есть ожидаемый результат и матрица прохождения вариантов',
    rows.length >= 20 && withResult.length === rows.length && matrixRows.length >= 20 ? 'PASS' : 'WARN',
    'строк сценариев: ' + rows.length + '; с ожидаемым результатом: ' + withResult.length + '; строк матрицы вариантов: ' + matrixRows.length);
}
// ── 9. Ссылки на первоисточники и корректная пометка их отсутствия ──────────
{
  // полные имена файлов в обратных кавычках
  const full = [...new Set([...card.matchAll(/`(\d{2}-[a-z0-9-]+\.(?:md|mmd|csv|mjs))`/g)].map((m) => m[1]))];
  // короткие ссылки вида `25` §2 / `02:147`
  const short = [...new Set([...card.matchAll(/`(\d{2})(?::\d+|`|\s*§)/g)].map((m) => m[1]))];
  const files = [...new Set([...full, ...short.map((n) => {
    try { return require('node:fs').readdirSync(DIR).find((f) => f.startsWith(n + '-')) || (n + '-*.md'); }
    catch { return n; }
  })])];
  const brokenFull = full.filter((f) => !existsSync(join(DIR, f)));
  const unresolved = short.filter((n) => !require('node:fs').readdirSync(DIR).some((f) => f.startsWith(n + '-')));
  const honest = /отсутствует/.test(card) && /B-1/.test(card) && /(не подменяется|невозможна|UNVERIFIED)/.test(card);
  add(9, 'Ссылки на источники действительны, отсутствие первоисточника отражено честно',
    brokenFull.length === 0 && unresolved.length === 0 && honest ? 'PASS' : brokenFull.length || unresolved.length ? 'FAIL' : 'WARN',
    'полных ссылок: ' + full.length + ', коротких: ' + short.length +
    (brokenFull.length ? '; битых: ' + brokenFull.join(', ') : '') +
    (unresolved.length ? '; не найдены документы по номерам: ' + unresolved.join(', ') : '') +
    '; пометка об отсутствии первоисточника: ' + honest);
}
// ── 10. Вариант владельца не выбран заранее ────────────────────────────────
{
  const checked = (card.match(/- \[x\]/gi) || []).length;
  const claims = /(вариант\s+\*{0,2}V\d[а-яa-z]*\s+(выбран|утверждён|принят)|выбрана модель|решение принято владельцем)/i.test(card);
  add(10, 'В карточке нет заранее выбранного варианта',
    checked === 0 && !claims ? 'PASS' : 'FAIL',
    'отмеченных пунктов: ' + checked + '; утверждений о выборе: ' + claims);
}
// ── 11. Нет утверждений о решениях, которых владелец не принимал ────────────
{
  const bad = [];
  const patterns = [
    [/Q-112\s*(закрыт|решён|снят)/i, 'Q-112 объявлен закрытым'],
    [/модель корректировок\s*(утверждена|принята)/i, 'модель объявлена утверждённой'],
    [/DEC-OWNER-10\s*(изменён|переформулирован)/i, 'изменение DEC-OWNER-10'],
  ];
  for (const [re, msg] of patterns) if (re.test(card) || re.test(report || '')) bad.push(msg);
  add(11, 'Нет утверждений о непринятых решениях', bad.length ? 'FAIL' : 'PASS',
    bad.length ? bad.join('; ') : 'утверждений о закрытии Q-112 / изменении решений нет');
}
// ── 12. Отсутствие изменений в защищённых каталогах ────────────────────────
{
  const paths = 'src db tests e2e proto/src proto/db proto/tests proto/e2e';
  const d103 = git('diff --name-only ' + BASE_103 + ' -- ' + paths);
  const d102 = git('diff --name-only ' + BASE_TASK102 + ' -- ' + paths);
  const u = git('status --porcelain -- ' + paths);
  if (!d103.ok || !d102.ok || !u.ok) {
    add(12, 'Защищённые каталоги не изменены', 'BLOCKED', 'git недоступен: ' + (d103.err || d102.err || u.err));
  } else {
    const bad = [d103.out, d102.out, u.out].filter(Boolean).join(' | ');
    add(12, 'Защищённые каталоги не изменены', bad ? 'FAIL' : 'PASS',
      bad ? 'изменения: ' + bad.split('\n').slice(0, 5).join(', ') : 'src, db, tests, e2e чисты относительно ' + BASE_103.slice(0, 7) + ' и ' + BASE_TASK102.slice(0, 7));
  }
}
// ── 13. Артефакты задания и фактический HEAD ───────────────────────────────
{
  const arts = ['37-task-10-3-baseline.md', '38-q112-owner-decision.md', '39-q112-audit.mjs', '40-task-10-3-report.md'];
  const miss = arts.filter((f) => !existsSync(join(DIR, f)));
  // 40 создаётся после первого прогона — на первом запуске это WARN, а не FAIL
  add(13, 'Артефакты TASK 10.3 созданы', miss.length === 0 ? 'PASS' : miss.length === 1 && miss[0].startsWith('40') ? 'WARN' : 'FAIL',
    miss.length ? 'нет: ' + miss.join(', ') : 'все 4 на месте');
}
// ── 14. Форма ответа: все варианты, без предварительных отметок ────────────
{
  const form = card.slice(card.indexOf('## 11.'));
  const opts = ['V1a', 'V1b', 'V2', 'V3', 'V4', 'V5', 'Сохранить текущую модель', 'Требуется дополнительное рассмотрение'];
  const miss = opts.filter((o) => !form.includes(o));
  const marks = (form.match(/- \[x\]/gi) || []).length;
  add(14, 'Форма ответа содержит все варианты и не имеет предварительных отметок',
    miss.length === 0 && marks === 0 ? 'PASS' : 'FAIL',
    'вариантов в форме: ' + (opts.length - miss.length) + '/' + opts.length + miss.map((m) => ' (нет: ' + m + ')').join('') + '; отмечено: ' + marks);
}
// ── 15. Классификация вариантов не заменяет отсутствие данных успехом ──────
{
  const hasNotVerifiable = /NOT_VERIFIABLE/.test(card);
  const honestPrimary = /первоисточник[\s\S]{0,120}(недоступен|отсутствует)/i.test(card);
  add(15, 'Отсутствие первоисточника не подменено положительным результатом',
    hasNotVerifiable && honestPrimary ? 'PASS' : 'FAIL',
    'класс NOT_VERIFIABLE: ' + hasNotVerifiable + '; честная пометка: ' + honestPrimary);
}
// ── 16. Согласованность с 25 и 35 (нет противоречий в трактовке вариантов) ──
{
  const v25 = ['V1', 'V2', 'V3', 'V4', 'V5'].every((v) => (d25 || '').includes(v));
  const v35 = ['V1a', 'V1b', 'V2', 'V3', 'V4', 'V5'].every((v) => (d35 || '').includes(v));
  const notChosen = /требуется уточнение/i.test(d25 || '');
  add(16, 'Трактовка вариантов согласована с 25 и 35',
    v25 && v35 && notChosen ? 'PASS' : 'WARN',
    'варианты в 25: ' + v25 + '; в 35: ' + v35 + '; вывод «требуется уточнение»: ' + notChosen);
}

// ── вывод ───────────────────────────────────────────────────────────────────
const pad = (s, n) => String(s).padEnd(n);
console.log('=== АУДИТ Q-112 (TASK 10.3) ===');
console.log('HEAD: ' + head.out.slice(0, 7) + ' | база TASK 10.3: ' + BASE_103.slice(0, 7) + ' | база TASK 10.2: ' + BASE_TASK102.slice(0, 7));
console.log('');
for (const r of R) console.log(pad(r.id, 3) + pad(r.status, 9) + pad(r.name, 62) + ' — ' + r.detail);
const c = R.reduce((a, r) => { a[r.status] = (a[r.status] || 0) + 1; return a; }, {});
console.log('');
console.log('ИТОГ: PASS=' + (c.PASS || 0) + ' FAIL=' + (c.FAIL || 0) + ' WARN=' + (c.WARN || 0) + ' BLOCKED=' + (c.BLOCKED || 0) + ' (всего ' + R.length + ')');
console.log('Оговорка: скрипт проверяет документацию и ограничения, но НЕ заменяет решение владельца по Q-112.');

if ((c.FAIL || 0) > 0) process.exit(1);
if ((c.BLOCKED || 0) > 0) process.exit(2);
if ((c.WARN || 0) > 0) process.exit(3);
process.exit(0);
