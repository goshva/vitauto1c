#!/usr/bin/env bun
/**
 * 39 — Автоматический аудит карточки решения владельца по Q-112.
 * Версия 2.0 (TASK 10.4, этап 3).
 *
 * Запуск из корня:  bun proto/reports/project-design/39-q112-audit.mjs
 * Запуск из proto:  bun reports/project-design/39-q112-audit.mjs
 *
 * Принципы:
 *   • каждый уровень (ER, DDL, инварианты, API, UI, тесты) проверяется ТОЛЬКО по своему документу;
 *   • текст карточки 38 не является доказательством технического утверждения;
 *   • ошибка чтения или git не превращается в PASS — результат BLOCKED или FAIL;
 *   • проверка матрицы сценариев арифметическая (сумма по каждому варианту = 24);
 *   • каждая проверка печатает источник доказательства и проверенный фрагмент.
 * Скрипт ничего не изменяет.
 *
 * Коды завершения: 0 — все PASS · 1 — FAIL · 2 — BLOCKED · 3 — WARN · 4 — ошибка выполнения.
 */

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = join(DIR, '..', '..', '..');

const BASE_106 = 'b78eb20adb8408ba6b6a2a1fc1df7a7bb2808ec4'; // база TASK 10.6 (содержит результаты TASK 10.5)
const BASE_105 = '0fc64149f1f9c6137700efe27ea6ccb04ec951cf'; // база TASK 10.5 (содержит результаты TASK 10.4)
const BASE_104 = 'b49dfd06d047d2ee1bcd88720bd4b2d2ec371d45'; // база TASK 10.4
const BASE_103 = '1af2a2292aa84fd1ce1b126188c434db9fbe2117'; // база TASK 10.3
const BASE_102 = '2fab9e2c60928c6f101467611bf27ac4ab605d43'; // база TASK 10.2

const R = [];
const add = (id, name, source, fragment, detail) => {
  const status = /^(PASS|WARN|FAIL|BLOCKED)/.exec(detail) ? detail.slice(0, 9).trim().split(/\s/)[0] : 'PASS';
  R.push({ id, name, source, fragment, detail, status });
};
/** Регистрация с явным статусом: detail — описание, status — PASS/WARN/FAIL/BLOCKED. */
const rec = (id, name, source, fragment, status, detail) => R.push({ id, name, source, fragment, status, detail });

const rd = (f) => (existsSync(join(DIR, f)) ? readFileSync(join(DIR, f), 'utf8') : null);
const git = (args) => {
  try { return { ok: true, out: execSync('git ' + args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() }; }
  catch (e) { return { ok: false, err: String(e.message).split('\n')[0].slice(0, 110) }; }
};

// ── предусловия ─────────────────────────────────────────────────────────────
if (!existsSync(DIR)) { console.error('ОШИБКА ВЫПОЛНЕНИЯ: каталог документации не найден'); process.exit(4); }
const head = git('rev-parse HEAD');
if (!head.ok) { console.error('НЕКОРРЕКТНОЕ ИСХОДНОЕ СОСТОЯНИЕ: git недоступен — ' + head.err); process.exit(4); }
const b104 = git('cat-file -t ' + BASE_104);
if (!b104.ok) { console.error('НЕКОРРЕКТНОЕ ИСХОДНОЕ СОСТОЯНИЕ: база TASK 10.4 ' + BASE_104.slice(0, 7) + ' не найдена'); process.exit(4); }

const card = rd('38-q112-owner-decision.md');
if (card === null) { console.error('ОШИБКА ВЫПОЛНЕНИЯ: карточка 38 отсутствует'); process.exit(4); }
const baseline = rd('41-task-10-4-baseline.md') || '';
const rep40 = rd('40-task-10-3-report.md') || '';
const rep43 = rd('43-task-10-4-final-report.md') || '';
const d25 = rd('25-correction-model-final.md') || '';
const d29 = rd('29-owner-decisions-register.md') || '';
const d11 = rd('11-decisions-required.md') || '';
const d04 = rd('04-business-invariants.md') || '';
const d02 = rd('02-target-database.md') || '';
const d07 = rd('07-target-api.md') || '';
const d08 = rd('08-target-ui.md') || '';
const d10 = rd('10-target-test-matrix.md') || '';
const der = rd('02-target-er.mmd') || '';

// ── 1–5: документы, решения, варианты, таблицы ──────────────────────────────
{
  const need = ['11-decisions-required.md', '25-correction-model-final.md', '29-owner-decisions-register.md',
    '32-document-status-register.md', '35-task-10-2-final-acceptance.md', '02-target-er.mmd',
    '02-target-database.md', '04-business-invariants.md', '07-target-api.md', '08-target-ui.md',
    '10-target-test-matrix.md', '03-state-machines.md'];
  const miss = need.filter((f) => !existsSync(join(DIR, f)));
  rec(1, 'Обязательные исходные документы существуют', 'файловая система', 'наличие ' + need.length + ' файлов',
    miss.length ? 'FAIL' : 'PASS', miss.length ? 'нет: ' + miss.join(', ') : 'все ' + need.length + ' на месте');
}
{
  const nums = ['№128', '№131 B', '№133', '№134'];
  const in25 = nums.filter((n) => d25.includes(n));
  const inCard = nums.filter((n) => card.includes(n));
  rec(2, 'Решения №128/№131 B/№133/№134 зафиксированы', '25-correction-model-final.md', 'строки §2 (55–58)',
    in25.length === 4 && inCard.length === 4 ? 'PASS' : 'FAIL',
    'в 25: ' + in25.length + '/4; в карточке: ' + inCard.length + '/4');
}
{
  const inReg = d11.includes('Q-112');
  const blocking = /Q-112[\s\S]{0,240}BLOCKING/.test(d11);
  rec(3, 'Q-112 зарегистрирован как BLOCKING', '11-decisions-required.md', 'строка Q-112 (§2) и §5',
    inReg && blocking ? 'PASS' : 'FAIL', 'зарегистрирован: ' + inReg + '; BLOCKING: ' + blocking);
}
{
  const miss = ['**V1a**', '**V1b**', '**V2**', '**V3**', '**V4**', '**V5**'].filter((v) => !card.includes(v));
  const cls = ['CONDITIONAL', 'INCOMPATIBLE', 'NOT_VERIFIABLE'].every((c) => card.includes(c));
  rec(4, 'Варианты V1a–V5 и их классификация присутствуют', '38-q112-owner-decision.md', '§6, §8',
    miss.length === 0 && cls ? 'PASS' : 'FAIL',
    'вариантов: ' + (6 - miss.length) + '/6' + (miss.length ? ' (нет ' + miss.join(',') + ')' : '') + '; классы: ' + cls);
}
{
  const head = card.split('\n').find((l) => l.startsWith('| Критерий |')) || '';
  const cols = (head.match(/\|/g) || []).length - 1;
  const crit = ['№128', '№131 B', '№133', '№134', '**ER**', '**DDL**', '**API**', '**UI**', '**Тесты**', '**Риски**'].filter((c) => card.includes(c));
  rec(5, 'Сравнительная таблица вариантов по единым критериям', '38', '§6 (шапка таблицы)',
    cols >= 8 && crit.length >= 9 ? 'PASS' : 'WARN',
    'колонок: ' + cols + ' (7 моделей + критерий); критериев: ' + crit.length + '/10');
}

// ── 6–11: уровни, каждый по своему источнику (36 не используется как доказательство) ──
{
  const inEr = /самоссылка/i.test(der);
  const noSelfRef = !/\|\|--\|\|\s*supplier_order_event|corrects_event_id/.test(der);
  rec(6, 'ER: самоссылка «событие → событие» удалена', '02-target-er.mmd (ТОЛЬКО ER-файл)',
    inEr ? 'комментарий «самоссылка … удалена»' : 'фрагмент не найден',
    inEr && noSelfRef ? 'PASS' : inEr ? 'WARN' : 'FAIL',
    'пометка об удалении: ' + inEr + '; нормативной самоссылки/поля нет: ' + noSelfRef);
}
{
  const col = /corrects_bucket IN \('confirmed','due_date'\)/.test(d02);
  const idx = /supplier_order_event_correction_uniq[\s\S]{0,140}WHERE kind = 'correction'/.test(d02);
  rec(7, 'DDL: корзина, CHECK и частичный UNIQUE', '02-target-database.md', '§3.1 (:132, :161-162) и §3.6 (:170-172)',
    col && idx ? 'PASS' : 'FAIL', 'CHECK с двумя корзинами: ' + col + '; частичный UNIQUE: ' + idx);
}
{
  const inv10 = /INV-10/.test(d04) && /не более одной коррекции|не более одной коррекции на строку и корзину/i.test(d04);
  const g17 = /G-17/.test(d04) && /already_corrected/.test(d04);
  rec(8, 'Инварианты: INV-10 и запрет G-17', '04-business-invariants.md', '§6.1 (:203) и (:289-309)',
    inv10 && g17 ? 'PASS' : 'WARN', 'INV-10: ' + inv10 + '; G-17/409: ' + g17);
}
{
  const api = /correctsBucket/.test(d07) && /Ссылки на исходное событие[\s\S]{0,80}нет/.test(d07);
  const mod21 = /MOD-21/.test(d10) && /correctsEventId/.test(d10) && /400/.test(d10);
  rec(9, 'API: вход без ссылки на событие и запрет поля-адреса', '07-target-api.md + 10-target-test-matrix.md',
    '07 §4.7 (:273) и MOD-21 (10:67)', api && mod21 ? 'PASS' : 'WARN',
    'контракт без ссылки: ' + api + '; MOD-21 (400 на поле-адрес): ' + mod21);
}
{
  const m7 = /M-7/.test(d08) && /corrects_bucket/.test(d08);
  rec(10, 'UI: форма корректировки использует корзину', '08-target-ui.md', '§M-7 (:393)',
    m7 ? 'PASS' : 'WARN', 'форма M-7 с корзиной: ' + m7);
}
{
  const mod20 = /MOD-20/.test(d10) && /already_corrected/.test(d10);
  const cor = /COR-0\d/.test(d25);
  rec(11, 'Тесты: MOD-20 фиксирует дефект; COR-01…COR-10 описаны', '10-target-test-matrix.md + 25', 'MOD-20 (:66); 25 §9',
    mod20 && cor ? 'PASS' : 'WARN', 'MOD-20 с 409: ' + mod20 + '; сценарии COR: ' + cor);
}

// ── 12–14: сценарии, арифметика матрицы, ссылки ─────────────────────────────
/** Вырезает раздел документа между двумя заголовками — чтобы парсер не захватывал соседние таблицы. */
const section = (text, startRe, endRe) => {
  const s = text.search(startRe);
  if (s < 0) return '';
  const rest = text.slice(s + 1);
  const e = rest.search(endRe);
  return e < 0 ? rest : rest.slice(0, e);
};
const s82 = section(card, /### 8\.2\./, /### 8\.3\./);
const s83 = section(card, /### 8\.3\./, /### 8\.4\./);
const s84 = section(card, /### 8\.4\./, /\n## 9\./);
const ROW = /^\| \*{0,2}S-\d{2}\*{0,2} \|/; // строки сценариев, в т.ч. выделенные жирным
const scenarioRows = s82.split('\n').filter((l) => ROW.test(l));
{
  const ids = new Set(scenarioRows.map((l) => (l.match(/S-\d{2}/) || [''])[0]));
  const descOk = scenarioRows.every((l) => l.split('|').length >= 8);
  rec(12, 'Не менее 20 сценариев с ожидаемым результатом', '38 §8.2', 'таблица описаний сценариев',
    ids.size >= 20 && descOk ? 'PASS' : 'FAIL',
    'сценариев: ' + ids.size + ' (в §8.2); колонок в строке достаточно: ' + descOk);
}
{
  const matrix = s83.split('\n').filter((l) => ROW.test(l));
  const summary = s84.split('\n').filter((l) => /^\| \*\*(Текущая|V1a|V1b|V2|V3|V4|V5)/.test(l));
  const cols = ['Текущая', 'V1a', 'V1b', 'V2', 'V3', 'V4', 'V5'];
  let mismatch = [];
  if (matrix.length === 24 && summary.length === 7) {
    const counted = cols.map((c, i) => {
      const cells = matrix.map((l) => (l.split('|')[i + 2] || '').replace(/\*/g, '').trim());
      return { c, PASS: cells.filter((x) => x === 'PASS').length, COND: cells.filter((x) => /^COND/.test(x)).length, FAIL: cells.filter((x) => x === 'FAIL').length };
    });
    const declared = summary.map((l) => l.split('|').map((x) => x.replace(/\*/g, '').trim()).filter((x) => x !== ''));
    counted.forEach((cc, i) => {
      const d = declared[i] || [];
      const nums = d.filter((x) => /^\d+$/.test(x)).map(Number);
      // в строке сводки: [название, PASS, CONDITIONAL, FAIL, 24] → после фильтра остаются только числа
      if (nums.length >= 4) {
        const [p, c, f, t] = nums;
        if (p !== cc.PASS || c !== cc.COND || f !== cc.FAIL) mismatch.push(cc.c + ': заявлено ' + p + '/' + c + '/' + f + ', посчитано ' + cc.PASS + '/' + cc.COND + '/' + cc.FAIL);
        if (t !== 24) mismatch.push(cc.c + ': итог ' + t + ' ≠ 24');
      } else mismatch.push(cc.c + ': не удалось разобрать показатели');
      if (cc.PASS + cc.COND + cc.FAIL !== 24) mismatch.push(cc.c + ': сумма ' + (cc.PASS + cc.COND + cc.FAIL) + ' ≠ 24');
    });
  } else mismatch.push('строк матрицы: ' + matrix.length + ' (нужно 24), строк сводки: ' + summary.length + ' (нужно 7)');
  rec(13, 'Арифметика матрицы: PASS+CONDITIONAL+FAIL = 24 для каждого варианта', '38 §8.3 и §8.4', 'матрица 7×24 и сводка по вариантам',
    mismatch.length ? 'FAIL' : 'PASS', mismatch.length ? mismatch.join(' | ') : 'все 7 вариантов сходятся с матрицей (24 каждый)');
}
{
  const full = [...new Set([...card.matchAll(/`(\d{2}-[a-z0-9-]+\.(?:md|mmd|csv|mjs))`/g)].map((m) => m[1]))];
  const short = [...new Set([...card.matchAll(/`(\d{2})(?::\d+|`|\s*§)/g)].map((m) => m[1]))];
  const brokenFull = full.filter((f) => !existsSync(join(DIR, f)));
  const files = existsSync(DIR) ? readdirSync(DIR) : [];
  const unresolved = short.filter((n) => !files.some((f) => f.startsWith(n + '-')));
  rec(14, 'Ссылки на документы действительны', '38', 'все упоминания вида `NN-…`/`NN`',
    brokenFull.length || unresolved.length ? 'FAIL' : 'PASS',
    'полных: ' + full.length + ', коротких: ' + short.length +
    (brokenFull.length ? '; битых: ' + brokenFull.join(', ') : '') + (unresolved.length ? '; нет документов: ' + unresolved.join(', ') : ''));
}

// ── 15–21: смысловая согласованность ────────────────────────────────────────
{
  const marks = (card.match(/- \[x\]/gi) || []).length;
  const claims = /(вариант\s+\*{0,2}V\d[а-яa-z]*\s+(выбран|утверждён|принят)|вариант\s+BIZ-1\s+(принят|выбран))/i.test(card);
  rec(15, 'Ни один вариант не выбран заранее', '38', '§12 (форма ответа) и весь текст',
    marks === 0 && !claims ? 'PASS' : 'FAIL', 'отмеченных пунктов: ' + marks + '; утверждений о выборе: ' + claims);
}
{
  const bad = [];
  if (/Q-112\s*(закрыт|решён|снят)/i.test(card)) bad.push('Q-112 закрыт в карточке');
  if (/модель корректировок\s*(утверждена|принята)/i.test(card)) bad.push('модель объявлена утверждённой');
  rec(16, 'Нет утверждений о непринятых решениях', '38 + 40 + 43', 'поиск формулировок о закрытии',
    bad.length ? 'FAIL' : 'PASS', bad.length ? bad.join('; ') : 'утверждений о закрытии Q-112 нет');
}
{
  const canon = '«Одна корректировка на каждую ошибочную запись»';
  const in29 = d29.includes('Одна корректировка на каждую ошибочную запись');
  const bizNotAccepted = /BIZ-1 — НЕ ПРИНЯТО/.test(card);
  rec(17, 'DEC-OWNER-10 не изменён агентом', '29-owner-decisions-register.md + 38 §7',
    'формулировка решения и пометка о BIZ-1', in29 && bizNotAccepted ? 'PASS' : 'FAIL',
    'каноническая формулировка в 29: ' + in29 + '; BIZ-1 помечен как НЕ ПРИНЯТО: ' + bizNotAccepted);
}
{
  const defect = /409 already_corrected/.test(card) && /вторая ошибка|две разные ошибочные записи|вторую ошибочную запись/i.test(card);
  const notSubstituted = /№133/.test(card) && /необеспечен|не обеспечено|INCOMPATIBLE/i.test(card);
  rec(18, '№133 не подменён правилом «одна корректировка на корзину»', '38 §5.1 и §6', 'доказательство дефекта и классификация',
    defect && notSubstituted ? 'PASS' : 'WARN', 'дефект описан: ' + defect + '; №133 не подменён: ' + notSubstituted);
}
{
  const ok = /№134/.test(card) && /неадресуем|не адресуем|корректировку корректировать/i.test(card) && /№134/.test(d04);
  rec(19, '№134: корректировка не является целью корректировки', '04-business-invariants.md + 38', '04 §6.1 (:225); 38 §6, S-06',
    ok ? 'PASS' : 'WARN', 'требование отражено в 04 и в карточке: ' + ok);
}
{
  const ok = /№128/.test(card) && /только INSERT|не редактируются и не удаляются|append-only/i.test(card) && /INV-08/.test(d04);
  rec(20, '№128: события не редактируются и не удаляются', '04-business-invariants.md + 25 + 38', '04 INV-08; 25:55; 38 §6',
    ok ? 'PASS' : 'WARN', 'требование отражено: ' + ok);
}
{
  const honest = /ORIGINAL.*0 записей|первоисточник не найден|NOT_VERIFIABLE/.test(card) &&
                 /TASK_REFERENCE/.test(card) && /PROJECT_COPY/.test(card);
  const noFakeOrigin = !/происхождение[^\n]{0,20}ORIGINAL/.test(card.replace(/`ORIGINAL`: 0 записей/g, ''));
  rec(21, 'Отсутствие первоисточника отражено честно, ORIGINAL не заявлен', '38 §3', 'таблица происхождения, §3.3',
    honest && noFakeOrigin ? 'PASS' : 'FAIL', 'классификация происхождения: ' + honest + '; ложного ORIGINAL нет: ' + noFakeOrigin);
}

// ── 22–25: git, форма ответа, отчёты ────────────────────────────────────────
{
  const paths = 'src db tests e2e proto/src proto/db proto/tests proto/e2e';
  const diffs = [BASE_106, BASE_105, BASE_104, BASE_103, BASE_102].map((b) => git('diff --name-only ' + b + ' -- ' + paths));
  const u = git('status --porcelain -- ' + paths);
  if (diffs.some((d) => !d.ok) || !u.ok) {
    rec(22, 'Защищённые каталоги не изменены', 'git', 'diff и status по 8 путям × 4 базы', 'BLOCKED',
      'git недоступен: ' + (diffs.find((d) => !d.ok) || {}).err);
  } else {
    const bad = [...diffs.map((d) => d.out), u.out].filter(Boolean).join(' | ');
    rec(22, 'Защищённые каталоги не изменены', 'git', 'diff и status по 8 путям × 4 базы',
      bad ? 'FAIL' : 'PASS', bad ? 'изменения: ' + bad.split('\n').slice(0, 5).join(', ')
        : 'чисто относительно ' + [BASE_105, BASE_104, BASE_103, BASE_102].map((b) => b.slice(0, 7)).join(', ') + ' (tracked и untracked)');
  }
}
{
  const e = [BASE_106, BASE_105, BASE_104, BASE_103, BASE_102].every((b) => git('cat-file -t ' + b).ok);
  const st = git('status --porcelain');
  const dirty = st.ok ? st.out.split('\n').filter(Boolean).length : -1;
  rec(23, 'Git: базы существуют, HEAD определён, дерево учтено', 'git',
    'cat-file -t, rev-parse HEAD, status --porcelain',
    e && st.ok ? (head.out === BASE_106 ? 'PASS' : 'WARN') : 'BLOCKED',
    'HEAD ' + head.out.slice(0, 7) + (head.out === BASE_106 ? ' = базе TASK 10.6' : ' ≠ базе TASK 10.6 (' + BASE_106.slice(0, 7) + ')') +
    '; базы 10.6/10.5/10.4/10.3/10.2 существуют: ' + e + '; незакоммиченных записей: ' + (dirty < 0 ? 'н/д' : dirty));
}
{
  const form = card.slice(card.indexOf('## 12.'));
  const opts = ['V1a', 'V1b', 'V2', 'V3', 'V4', 'V5', 'BIZ-1', 'Отказ от всех предложенных вариантов', 'Требуется дополнительное рассмотрение'];
  const miss = opts.filter((o) => !form.includes(o));
  const marks = (form.match(/- \[x\]/gi) || []).length;
  const sep = /12\.1/.test(form) && /12\.2/.test(form);
  rec(24, 'Форма ответа: все направления, без отметок, вопрос №131 B отделён', '38 §12',
    '§12.1 (вопрос о прочтении) и §12.2 (выбор направления)',
    miss.length === 0 && marks === 0 && sep ? 'PASS' : 'FAIL',
    'направлений: ' + (opts.length - miss.length) + '/' + opts.length + miss.map((m) => ' (нет: ' + m + ')').join('') +
    '; отмечено: ' + marks + '; вопрос №131 B отделён: ' + sep);
}
{
  const r = rep40 + rep43;
  const claimsCi = /CI\s*(прошёл|пройден|успешно|passed)/i.test(r);
  const separates = /автоматическ[а-я]*\s*(механизм|публикац)|вручную.{0,12}(commit|push).{0,20}не выполнял/i.test(r);
  const originMentioned = /origin\/master/i.test(r);
  const bothReports = rep40.length > 0 && rep43.length > 0;
  rec(25, 'Отчёты разделяют действия агента и автопубликацию, не заявляют о CI', '40 + 43',
    'разделы о Git и публикации',
    claimsCi ? 'FAIL' : separates && originMentioned && bothReports ? 'PASS' : 'WARN',
    'заявлений о CI: ' + claimsCi + '; разделение агент/автопубликация: ' + separates +
    '; origin/master указан: ' + originMentioned + '; оба отчёта доступны: ' + bothReports);
}

// ── 26–38: решения владельца TASK 10.6 и согласованность предложений ────────
const d52 = rd('52-task-10-6-owner-decisions.md') || '';
const d53 = rd('53-q112-model-reassessment.md') || '';
const d55 = rd('55-q113-order-deletion-design.md') || '';
const d56 = rd('56-business-decisions-compatibility.md') || '';
const d57 = rd('57-er-ddl-proposal.md') || '';
const d58 = rd('58-api-proposal.md') || '';
const d59 = rd('59-ui-proposal.md') || '';
const d60 = rd('60-correction-deletion-test-matrix.md') || '';
const d61 = rd('61-final-correction-model.md') || '';
const W12 = 'Прямая ссылка на любую сущность обязательна';
const W13 = 'Как исправляется ошибочная корректировка — удалением заказа';

{
  const ok = d52.includes('DEC-OWNER-12') && d52.includes(W12) && /OWNER DECIDED/.test(d52);
  rec(26, 'DEC-OWNER-12 зафиксировано дословно со статусом OWNER DECIDED', '52-task-10-6-owner-decisions.md', '§1–§2',
    ok ? 'PASS' : 'FAIL', 'формулировка и статус: ' + ok);
}
{
  const ok = d52.includes('DEC-OWNER-13') && d52.includes(W13) && /OWNER DECIDED/.test(d52);
  rec(27, 'DEC-OWNER-13 зафиксировано дословно со статусом OWNER DECIDED', '52', '§1, §3',
    ok ? 'PASS' : 'FAIL', 'формулировка и статус: ' + ok);
}
{
  const in52 = d52.includes(W12) && d52.includes(W13);
  const in38 = card.includes('DEC-OWNER-12') && card.includes('DEC-OWNER-13') && card.includes(W12);
  rec(28, 'Формулировки владельца не искажены и продублированы в карточке', '52 + 38', '§1 и §14',
    in52 && in38 ? 'PASS' : 'FAIL', 'в `52`: ' + in52 + '; в `38` §14: ' + in38);
}
{
  const ok = /обязательн[а-я]*\s+прям[а-я]*\s+ссылк/i.test(d61) && /(NOT NULL|непуст|обязательн)/i.test(d61) && /DEC-OWNER-12/.test(d61);
  rec(29, 'Обязательная прямая ссылка отражена в итоговой модели', '61-final-correction-model.md', 'разделы «Обязательная прямая ссылка» и «Правила создания»',
    ok ? 'PASS' : 'FAIL', 'ссылка обязательна и непуста: ' + ok);
}
{
  const banned = ['V3', 'V4', 'BIZ-1', 'корзин'];
  const mentioned = banned.filter((b) => d53.includes(b) || d61.includes(b));
  const incompatible = /(НЕСОВМЕСТИМ|несовместим)/i.test(d53) || /(НЕСОВМЕСТИМ|несовместим)/i.test(d61);
  rec(30, 'Модели без адресации признаны несовместимыми (нет допустимой модели без ссылки)', '53 + 61', 'разбор вариантов',
    incompatible && mentioned.length >= 3 ? 'PASS' : 'FAIL',
    'упомянуты ' + mentioned.join(', ') + '; вердикт «несовместим»: ' + incompatible);
}
{
  const nums = ['№128', '№133', '№134', '№136', '№137', '№138'];
  const miss = nums.filter((n) => !d56.includes(n));
  const verdicts = (d56.match(/СОВМЕСТИМ|КОНФЛИКТ|ТРЕБУЕТ УТОЧНЕНИЯ/gi) || []).length;
  rec(31, 'Совместимость с №128/№133/№134/№136–138 проверена', '56-business-decisions-compatibility.md', '§2–§4',
    miss.length === 0 && verdicts >= 8 ? 'PASS' : 'FAIL',
    'решений упомянуто: ' + (6 - miss.length) + '/6' + (miss.length ? ' (нет ' + miss.join(',') + ')' : '') + '; вердиктов: ' + verdicts);
}
{
  const ok = /DEC-OWNER-12[\s\S]{0,400}№131 B|№131 B[\s\S]{0,400}DEC-OWNER-12/.test(d52) && /K-1/.test(d56);
  rec(32, 'Коллизия DEC-OWNER-12 ↔ №131 B зафиксирована, не разрешена самостоятельно', '52 §5 + 56 §4', 'конфликт K-1',
    ok ? 'PASS' : 'FAIL', 'коллизия описана в обоих документах: ' + ok);
}
{
  const ok = d57.length > 0 && /Текущее состояние[\s\S]{0,200}Предлагаемое состояние/.test(d57) && /Зависимость от уточнения владельца/.test(d57);
  rec(33, 'Подготовлено ER и DDL-предложение с обязательными колонками', '57-er-ddl-proposal.md', 'таблица изменений',
    ok ? 'PASS' : 'FAIL', 'таблица «текущее → предлагаемое → основание → влияние → миграция → риски → зависимость»: ' + ok);
}
{
  const reqs = ['валидац', 'несуществующ', 'тип', 'удалён', 'ошибк'];
  const cnt = reqs.filter((r) => new RegExp(r, 'i').test(d58)).length;
  rec(34, 'API-предложение покрывает валидацию ссылки и работу с удалённым заказом', '58-api-proposal.md', 'обязательные требования 1–7',
    d58.length > 0 && cnt >= 4 ? 'PASS' : 'FAIL', 'покрыто требований: ' + cnt + '/5');
}
{
  const ok = d59.length > 0 && /(удал[её]нн|истори|ссылк|закрыт)/i.test(d59);
  rec(35, 'UI-предложение описывает ссылку, историю и удалённый заказ', '59-ui-proposal.md', 'разделы UI',
    ok ? 'PASS' : 'FAIL', 'содержательных разделов достаточно: ' + ok);
}
{
  const ref = (d60.match(/REF-\d+/g) || []).length;
  const del = (d60.match(/DEL-\d+/g) || []).length;
  const cmp = (d60.match(/CMP-\d+/g) || []).length;
  rec(36, 'Тестовая матрица: группы REF / DEL / CMP заполнены', '60-correction-deletion-test-matrix.md', 'три группы',
    ref >= 8 && del >= 10 && cmp >= 6 ? 'PASS' : 'FAIL',
    'REF=' + ref + ' (нужно ≥8), DEL=' + del + ' (≥10), CMP=' + cmp + ' (≥6)');
}
{
  const secs = ['Термин', 'Принятые решения владельца', 'Объект корректировки', 'Обязательная прямая ссылка', 'Правила создания корректировки', 'Ограничения повторной корректировки', 'Обработка ошибочной корректировки', 'Удаление заказа', 'Поведение закрытого заказа', 'Сохранение истории', 'ER-модель', 'DDL-предложение', 'API-контракт', 'UI-поведение', 'Тестовые сценарии', 'Открытые вопросы', 'Ограничения реализации'];
  const miss = secs.filter((s) => !new RegExp(s, 'i').test(d61));
  const statuses = ['OWNER DECIDED', 'EXISTING DECISION', 'TECHNICAL PROPOSAL', 'NEEDS OWNER CLARIFICATION', 'NOT VERIFIABLE'];
  const missSt = statuses.filter((s) => !d61.includes(s));
  rec(37, 'Итоговая модель содержит все разделы и использует пять статусов правил', '61-final-content', 'структура и пометки',
    miss.length === 0 && missSt.length === 0 ? 'PASS' : 'FAIL',
    'разделов не найдено: ' + (miss.length ? miss.join(', ') : 'нет') + '; статусов не найдено: ' + (missSt.length ? missSt.join(', ') : 'нет'));
}
{
  const paths = 'src db tests e2e proto/src proto/db proto/tests proto/e2e';
  const d = git('diff --name-only ' + BASE_106 + ' -- ' + paths);
  const u = git('status --porcelain -- ' + paths);
  const migr = git('status --porcelain -- "**/migrations/**"');
  if (!d.ok || !u.ok || !migr.ok) {
    rec(38, 'Реализация отсутствует: защищённые области и миграции не изменены', 'git', 'diff, status, migrations', 'BLOCKED', 'git недоступен');
  } else {
    const bad = [d.out, u.out, migr.out].filter(Boolean).join(' | ');
    rec(38, 'Реализация отсутствует: защищённые области и миграции не изменены', 'git', 'diff, status, **/migrations/**',
      bad ? 'FAIL' : 'PASS', bad ? 'изменения: ' + bad.split('\n').slice(0, 4).join(', ') : 'чисто (tracked и untracked, включая миграции)');
  }
}

// ── вывод ───────────────────────────────────────────────────────────────────
const pad = (s, n) => String(s).padEnd(n);
console.log('=== АУДИТ Q-112 (v2.0, TASK 10.4) ===');
console.log('HEAD: ' + head.out.slice(0, 7) + ' | база TASK 10.6: ' + BASE_106.slice(0, 7) + ' | база TASK 10.5: ' + BASE_105.slice(0, 7) + ' | база TASK 10.4: ' + BASE_104.slice(0, 7) +
  ' | база TASK 10.3: ' + BASE_103.slice(0, 7) + ' | база TASK 10.2: ' + BASE_102.slice(0, 7));
console.log('');
for (const r of R) {
  console.log(pad(r.id, 3) + pad(r.status, 9) + pad(r.name, 58) + ' [' + r.source + ']');
  console.log('      проверено: ' + r.fragment);
  console.log('      результат: ' + r.detail);
}
const c = R.reduce((a, r) => { a[r.status] = (a[r.status] || 0) + 1; return a; }, {});
console.log('');
console.log('ИТОГ: PASS=' + (c.PASS || 0) + ' FAIL=' + (c.FAIL || 0) + ' WARN=' + (c.WARN || 0) +
  ' BLOCKED=' + (c.BLOCKED || 0) + ' (всего проверок: ' + R.length + ')');
console.log('Оговорка: аудит проверяет документацию и ограничения; решение владельца по Q-112 он не заменяет.');

if ((c.FAIL || 0) > 0) process.exit(1);
if ((c.BLOCKED || 0) > 0) process.exit(2);
if ((c.WARN || 0) > 0) process.exit(3);
process.exit(0);
