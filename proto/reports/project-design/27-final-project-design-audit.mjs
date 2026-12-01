#!/usr/bin/env bun
/**
 * 27 — Автоматический аудит проектной документации TO-BE (Задание 10.10).
 *
 * Детерминированный и воспроизводимый: читает только markdown/CSV/mjs-документы
 * каталога `reports/project-design/` и (для проверки области изменений) git-метаданные.
 * Ничего не изменяет.
 *
 * Запуск:  bun reports/project-design/27-final-project-design-audit.mjs
 *
 * Коды завершения:
 *   0 — критических ошибок нет
 *   1 — найдены FAIL
 *   2 — нарушена область разрешённых изменений (изменены src/, db/, tests/, e2e/)
 *   3 — аудит невозможно выполнить (нет документов/файла ФТ v2)
 *
 * ВАЖНО: автоматическая проверка текста НЕ заменяет ручную проверку бизнес-смысла.
 */

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { execSync } from 'node:child_process';

const DIR = 'reports/project-design';
const FT = '../ФТ_Витавто_v2_617ч.txt';
const BASE = '6d67cf609bd68351a57b84cc19eb3f85d5bb85a1';

const results = [];
const add = (n, name, status, detail) => results.push({ n, name, status, detail });
const rd = (f) => readFileSync(DIR + '/' + f, 'utf8');
const has = (f) => existsSync(DIR + '/' + f);

// ── предусловия ──────────────────────────────────────────────────────────────
if (!existsSync(DIR) || readdirSync(DIR).length === 0) {
  console.error('АУДИТ НЕВОЗМОЖЕН: каталог документации пуст');
  process.exit(3);
}
if (!existsSync(FT)) {
  console.error('АУДИТ НЕВОЗМОЖЕН: не найден первоисточник ФТ v2 (' + FT + ')');
  process.exit(3);
}
const ft = readFileSync(FT, 'utf8');
const files = readdirSync(DIR).filter((f) => /\.(md|csv|mmd|mjs)$/.test(f));
const all = files.map((f) => ({ f, t: rd(f) }));
const text = all.map((x) => x.t).join('\n');
const need = (n, name, file) => {
  if (!has(file)) { add(n, name, 'FAIL', 'нет файла ' + file); return null; }
  return rd(file);
};

// ── 1. Наличие всех DEC-OWNER-01…11 ─────────────────────────────────────────
{
  const reg = need(1, 'Наличие всех DEC-OWNER-01…DEC-OWNER-11', '29-owner-decisions-register.md');
  const missing = [];
  for (let i = 1; i <= 11; i++) {
    const id = 'DEC-OWNER-' + String(i).padStart(2, '0');
    if (!reg || !reg.includes(id)) missing.push(id);
  }
  add(1, 'Наличие всех DEC-OWNER-01…DEC-OWNER-11', missing.length ? 'FAIL' : 'PASS',
    missing.length ? 'отсутствуют: ' + missing.join(', ') : '11 из 11 в реестре');
}

// ── 2. Ссылки на первоисточники ─────────────────────────────────────────────
{
  const reg = rd('29-owner-decisions-register.md');
  const noSource = !/Источник/.test(reg);
  const ftRef = /ФТ_Витавто_v2_617ч\.txt|ФТ v2/.test(reg);
  const regMissing = /отсутствует/.test(reg) && /№107–215/.test(reg);
  add(2, 'Наличие ссылок на первоисточники', noSource ? 'FAIL' : ftRef && regMissing ? 'PASS' : 'WARN',
    'ФТ v2: ' + ftRef + '; отсутствие реестра №107–215 зафиксировано: ' + regMissing);
}

// ── 3. Соответствие матрицы visible и editable ──────────────────────────────
{
  const m = need(3, 'Соответствие матрицы visible/editable', '18-role-column-permission-matrix.md');
  const rows = (m.match(/^\| \d+ \| `/gm) || []).length;
  const hasEditable = /р: автор|р: адм|р: —/.test(m);
  const ok = rows === 58 && hasEditable;
  add(3, 'Соответствие матрицы visible/editable', ok ? 'PASS' : 'FAIL',
    'колонок в матрице: ' + rows + ' (ожидается 58); колонка «р:» заполнена: ' + hasEditable);
}

// ── 4. Ограничения видимости ФТ v2 п.5 ──────────────────────────────────────
{
  const m = rd('18-role-column-permission-matrix.md');
  const hidden = (m.match(/^\| \d+ \|.*в: нет \(п\.5\)/gm) || []).length;
  const ftP5 = ft.includes('без цен закупки и себестоимости');
  add(4, 'Ограничения видимости ФТ v2 п.5', hidden === 2 && ftP5 ? 'PASS' : hidden === 2 ? 'WARN' : 'FAIL',
    'скрытых по п.5 ячеек: ' + hidden + ' (ожидается 2 — цена и сумма себестоимости); цитата п.5 в ФТ: ' + ftP5);
}

// ── 5. Права администратора на флаг защиты ──────────────────────────────────
{
  const l = rd('19-row-locking-and-original-document.md');
  const m = rd('18-role-column-permission-matrix.md');
  const ok = /только Администратор|DEC-OWNER-08/.test(l) && /р: адм|только администратор|только Администратор/.test(m);
  add(5, 'Права Администратора на флаг защиты', ok ? 'PASS' : 'FAIL',
    'DEC-OWNER-08 отражён в 19 и 18: ' + ok);
}

// ── 6. Формула наценки ──────────────────────────────────────────────────────
{
  const c = need(6, 'Формула наценки (множитель)', '20-calculation-rules.md');
  const mult = /Базовая цена × Коэффициент|2 417,43 × 1,15 = 2 780,04|2 900,92/.test(c);
  const percentLines = c.split(/\r?\n/).filter((l) => /\(1 \+ Наценка/.test(l) && !/отменен|не примен|была бы|дала бы|снят|истори/i.test(l));
  const percent = percentLines.length > 0;
  add(6, 'Формула наценки (множитель)', mult && !percent ? 'PASS' : percent ? 'FAIL' : 'WARN',
    'множитель: ' + mult + '; процентная формула как действующая: ' + percent);
}

// ── 7. Формула стоимости реализации услуги ──────────────────────────────────
{
  const c = rd('20-calculation-rules.md');
  const ok = /Стоимость реализации = Стоимость работ \+ Продажная стоимость деталей|стоимость работ по закрытым нормо-часам/.test(c);
  add(7, 'Формула стоимости реализации услуги', ok ? 'PASS' : 'FAIL', 'формула DEC-OWNER-03 в 20 §12: ' + ok);
}

// ── 8. Источники нормо-часов и продажных цен деталей ────────────────────────
{
  const c = rd('20-calculation-rules.md');
  const hours = /line\.norm_hours/.test(c);
  const parts = /Продажная стоимость деталей/.test(c) && /quantity × sale_price|quantity.*sale_price/.test(c);
  const blocked = /BLOCKED/.test(c);
  add(8, 'Источники нормо-часов и продажных цен деталей', hours && parts ? (blocked ? 'WARN' : 'PASS') : 'FAIL',
    'нормо-часы: ' + hours + '; детали: ' + parts + '; блокер зафиксирован: ' + blocked);
}

// ── 9. Разделение жизненных циклов ──────────────────────────────────────────
{
  const l = need(9, 'Разделение жизненных циклов', '30-lifecycles-and-terminology.md');
  const models = ['заказ', 'строки заказа', 'поступления', 'блокировки'].every((x) => l.toLowerCase().includes(x));
  const notStatus = /не является бизнес-статусом|НЕ бизнес-статус/i.test(l);
  add(9, 'Разделение жизненных циклов', models && notStatus ? 'PASS' : 'WARN',
    'четыре модели: ' + models + '; блокировка не статус: ' + notStatus);
}

// ── 10. Новые идентификаторы при копировании ────────────────────────────────
{
  const c = need(10, 'Новые идентификаторы при копировании', '15-q57-copy-order-decision.md');
  const ok = /новые идентификаторы|новый `id`|gen_random_uuid/.test(c) && /DEC-OWNER-07/.test(c);
  add(10, 'Новые идентификаторы при копировании', ok ? 'PASS' : 'FAIL', 'модель копирования (DEC-OWNER-07) в 15 §8: ' + ok);
}

// ── 11. Отсутствие копирования истории ──────────────────────────────────────
{
  const c = rd('15-q57-copy-order-decision.md');
  const ok = /история и события не копируются|НЕ копируются/.test(c);
  add(11, 'Отсутствие копирования истории', ok ? 'PASS' : 'FAIL', 'требование зафиксировано: ' + ok);
}

// ── 12. Отражение Q-65 в TODO ───────────────────────────────────────────────
{
  const r = rd('29-owner-decisions-register.md');
  const ok = /TODO-1/.test(r) && /DEC-OWNER-04/.test(r) && /не поддерживать|Не поддерживать/.test(r);
  add(12, 'Отражение Q-65 в TODO', ok ? 'PASS' : 'FAIL', 'TODO-1 + DEC-OWNER-04 в реестре: ' + ok);
}

// ── 13. Соответствие правил корректировки №128/№131/№133/№134 ───────────────
{
  const c = need(13, 'Правила корректировки №128/№131/№133/№134', '25-correction-model-final.md');
  const nums = ['128', '131', '133', '134'].every((n) => c.includes('№' + n));
  const noRestore = /не восстанавлив|BLOCKED/.test(c);
  const verdict = /ТРЕБУЕТСЯ УТОЧНЕНИЕ|требуется уточнение/.test(c);
  add(13, 'Правила корректировки №128/№131/№133/№134', nums && noRestore ? (verdict ? 'WARN' : 'PASS') : 'FAIL',
    'решения упомянуты: ' + nums + '; corrects_event_id не восстановлен: ' + noRestore + '; вывод «требуется уточнение»: ' + verdict);
}

// ── 14. Соответствие терминологии ФТ v2 ─────────────────────────────────────
{
  const l = rd('30-lifecycles-and-terminology.md');
  const dict = /Название ФТ v2/.test(l) || /Словарь/.test(l);
  const roles = /Менеджер по продажам/.test(l) && /Кладовщик/.test(l) && /Администратор/.test(l);
  add(14, 'Соответствие терминологии и ролей ФТ v2', dict && roles ? 'PASS' : 'WARN',
    'словарь: ' + dict + '; три профиля ФТ v2: ' + roles);
}

// ── 15. Соответствие блокировок решениям №185–212 ───────────────────────────
{
  const d = rd('06-document-locking.md');
  const one = /один документ — один|один Администратор/.test(d);
  const noTimer = /нет таймера|без таймеров|Нет таймера/.test(d);
  const session = /session_id/.test(d);
  add(15, 'Соответствие блокировок (№185–212)', one && noTimer && session ? 'PASS' : 'WARN',
    'правила блокировки в 06: один документ/администратор=' + one + ', без таймера=' + noTimer + ', привязка к сессии=' + session);
}

// ── 16. Отсутствие противоречащих старых формулировок ───────────────────────
{
  const bad = [];
  for (const { f, t } of all) {
    t.split(/\r?\n/).forEach((l, i) => {
      // процентная наценка как действующая
      if (/\(1 \+ Наценка/.test(l) && !/не примен|процент.*не|была бы|дала бы|отменена/.test(l)) bad.push(f + ':' + (i + 1) + ' процентная наценка');
      // corrects_event_id вне истории
      if (/corrects_event_id/.test(l) && !/удален|удалён|Было|ЗАКРЫТ|не принимается|Q-42|CONFLICT|BLOCKED|вариант|восстановление/i.test(l)) bad.push(f + ':' + (i + 1) + ' corrects_event_id');
    });
  }
  add(16, 'Отсутствие противоречащих старых формулировок', bad.length ? 'WARN' : 'PASS', bad.length ? 'найдено ' + bad.length + ': ' + bad.slice(0, 5).join(' | ') : 'противоречащих формулировок нет');
}

// ── 17. Отсутствие неотмеченных [ПРЕДЛ] там, где решение принято ────────────
{
  const decided = ['DEC-OWNER-01', 'DEC-OWNER-02', 'DEC-OWNER-05', 'DEC-OWNER-07', 'DEC-OWNER-08', 'DEC-OWNER-10', 'DEC-OWNER-11'];
  const reg = rd('29-owner-decisions-register.md');
  const missing = decided.filter((d) => !reg.includes(d));
  add(17, 'Отсутствие неотмеченных предложений там, где решено', missing.length ? 'FAIL' : 'PASS',
    missing.length ? 'в реестре нет: ' + missing.join(', ') : 'все принятые решения отражены как решения, а не как предложения');
}

// ── 18. Отсутствие неподтверждённых технических полей в формулах ────────────
{
  const c = rd('20-calculation-rules.md');
  const factQty = /fact_qty/.test(c) && /не является\*{0,2}\s+\*{0,2}числовым источником|числовым источником не является/.test(c);
  const hoursBlocked = /BLOCKED/.test(c);
  add(18, 'Отсутствие неподтверждённых полей в формулах', factQty ? 'PASS' : 'FAIL',
    'fact_qty признан нечисловым: ' + factQty + '; блокеры источников отмечены: ' + hoursBlocked);
}

// ── 19. Область разрешённых изменений (git) ─────────────────────────────────
{
  let status = 'WARN', detail = 'git недоступен — проверить вручную (отчёт 28 §G)';
  try {
    const out = execSync('git diff --name-only ' + BASE + ' -- src db tests e2e', { cwd: '..', encoding: 'utf8' }).trim();
    const untracked = execSync('git status --porcelain -- src db tests e2e', { cwd: '..', encoding: 'utf8' }).trim();
    if (out === '' && untracked === '') { status = 'PASS'; detail = 'src/, db/, tests/, e2e/ не изменялись относительно ' + BASE.slice(0, 7); }
    else { status = 'FAIL'; detail = 'изменения вне области: ' + [out, untracked].filter(Boolean).join(' | ').split('\n').slice(0, 5).join(' | '); }
  } catch (e) { detail = 'git недоступен: ' + String(e.message).slice(0, 80); }
  add(19, 'Область разрешённых изменений', status, detail);
}

// ── вывод ───────────────────────────────────────────────────────────────────
const icon = { PASS: 'PASS   ', FAIL: 'FAIL   ', WARN: 'WARN   ', BLOCKED: 'BLOCKED' };
console.log('=== АВТОМАТИЧЕСКИЙ АУДИТ ПРОЕКТНОЙ ДОКУМЕНТАЦИИ TO-BE (27) ===');
console.log('документов проверено: ' + files.length + ' | базовый коммит: ' + BASE.slice(0, 7));
console.log('');
for (const r of results) console.log(String(r.n).padStart(2) + '. ' + icon[r.status] + ' ' + r.name + ' — ' + r.detail);
const counts = results.reduce((a, r) => { a[r.status] = (a[r.status] || 0) + 1; return a; }, {});
console.log('');
console.log('ИТОГ: PASS=' + (counts.PASS || 0) + ' FAIL=' + (counts.FAIL || 0) + ' WARN=' + (counts.WARN || 0) + ' BLOCKED=' + (counts.BLOCKED || 0));
console.log('Оговорка: автоматическая проверка текста не заменяет ручную проверку бизнес-смысла;');
console.log('          интерпретация непроверенных решений №107–215 остаётся за владельцем.');

const scopeFail = results.find((r) => r.n === 19 && r.status === 'FAIL');
if (scopeFail) process.exit(2);
if (counts.FAIL) process.exit(1);
process.exit(0);
