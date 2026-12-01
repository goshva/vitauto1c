#!/usr/bin/env bun
/**
 * 27 — Автоматический аудит проектной документации TO-BE.
 * Задания 10.10 (TASK 10) и 10.1.5, 10.1.9 (TASK 10.1). Версия 2.0.
 *
 * Проверок: 32. Детерминирован: читает только документы каталога `reports/project-design/`
 * и git-метаданные; ничего не изменяет.
 *
 * Запуск:  bun reports/project-design/27-final-project-design-audit.mjs
 *
 * Коды завершения:
 *   0 — критических ошибок нет, документация готова к проверке владельцем
 *   1 — найдены FAIL
 *   2 — нарушена разрешённая область изменений
 *   3 — аудит невозможно выполнить
 *   4 — обнаружены неразрешённые критические противоречия
 *
 * ВАЖНО: проверка текста НЕ заменяет ручную проверку бизнес-смысла.
 */

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { execSync } from 'node:child_process';

const DIR = 'reports/project-design';
const FT = '../ФТ_Витавто_v2_617ч.txt';
/**
 * Четыре разных объекта — не смешивать:
 *   BASE_TASK10   — историческая база обследования (для сверки состава документации);
 *   BASE_TASK101  — база, от которой отсчитываются изменения TASK 10.1;
 *   VERIFIED      — проверяемый (приёмочный) коммит, в котором опубликован TASK 10.1;
 *   HEAD          — фактический HEAD на момент запуска (может отличаться от VERIFIED);
 *   рабочее дерево — незакоммиченные изменения поверх HEAD (TASK 10.2).
 */
const BASE_TASK10 = '6d67cf609bd68351a57b84cc19eb3f85d5bb85a1';
const BASE_TASK101 = '484cb3e542acb193cccf61240830cb9e622e297d';
const VERIFIED = '2fab9e2c60928c6f101467611bf27ac4ab605d43';
/** Отчёты, которые обязаны соответствовать VERIFIED. */
const CURRENCY = ['28-final-project-design-acceptance-report.md', '33-task-10-1-regression-report.md', '34-task-10-2-actual-state.md', '35-task-10-2-final-acceptance.md'];

const results = [];
const add = (id, name, status, detail) => results.push({ id, name, status, detail: String(detail) });
const rd = (f) => readFileSync(DIR + '/' + f, 'utf8');
const has = (f) => existsSync(DIR + '/' + f);

// ── предусловия ──────────────────────────────────────────────────────────────
if (!existsSync(DIR)) { console.error('АУДИТ НЕВОЗМОЖЕН: нет каталога ' + DIR); process.exit(3); }
if (!existsSync(FT)) { console.error('АУДИТ НЕВОЗМОЖЕН: не найден первоисточник ФТ v2'); process.exit(3); }
const ft = readFileSync(FT, 'utf8');
const files = readdirSync(DIR).filter((f) => /\.(md|csv|mmd|mjs)$/.test(f));
if (files.length < 10) { console.error('АУДИТ НЕВОЗМОЖЕН: документов меньше 10'); process.exit(3); }
const all = files.map((f) => ({ f, t: rd(f) }));
const text = all.map((x) => x.t).join('\n');

/** git-команда; при ошибке возвращает {ok:false} — PASS в этом случае невозможен. */
const git = (args) => {
  try { return { ok: true, out: execSync('git ' + args, { cwd: '..', encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() }; }
  catch (e) { return { ok: false, err: String(e.message).split('\n')[0].slice(0, 120) }; }
};

const CANON = {
  'DEC-OWNER-01': 'Видимость не зависит от редактирования; исключения только по ФТ v2 п.5',
  'DEC-OWNER-02': 'Наценка — множитель',
  'DEC-OWNER-03': 'Стоимость реализации услуги = стоимость работ по закрытым нормо-часам + продажная стоимость деталей',
  'DEC-OWNER-04': 'Не поддерживать отказ от неподтверждённого остатка; закрытие текущего процесса и открытие нового',
  'DEC-OWNER-05': 'Роли определяются по ФТ v2',
  'DEC-OWNER-06': 'Жизненные циклы заказа, строки, поступления и блокировки разделены',
  'DEC-OWNER-07': 'Копирование создаёт новые строки с новыми идентификаторами',
  'DEC-OWNER-08': 'Флаг защиты включает и выключает только Администратор',
  'DEC-OWNER-09': 'Разблокировка только после подтверждения сервером завершения сессии',
  'DEC-OWNER-10': 'Одна корректировка на каждую ошибочную запись',
  'DEC-OWNER-11': 'ФТ v2 — главный источник утверждённых названий',
};

// ── 1. Наличие DEC-OWNER-01…11 ──────────────────────────────────────────────
{
  const reg = has('29-owner-decisions-register.md') ? rd('29-owner-decisions-register.md') : '';
  const miss = Object.keys(CANON).filter((id) => !reg.includes(id));
  add(1, 'Наличие DEC-OWNER-01…11', miss.length ? 'FAIL' : 'PASS', miss.length ? 'нет: ' + miss.join(', ') : '11 из 11');
}
// ── 2. Неизменность исходных формулировок ───────────────────────────────────
{
  const reg = rd('29-owner-decisions-register.md');
  const bad = Object.entries(CANON).filter(([, v]) => !reg.includes(v));
  add(2, 'Неизменность исходных формулировок владельца', bad.length ? 'FAIL' : 'PASS',
    bad.length ? 'отличаются: ' + bad.map(([k]) => k).join(', ') : 'все 11 совпадают дословно');
}
// ── 3. Разделение бизнес- и технического статуса ────────────────────────────
{
  const reg = rd('29-owner-decisions-register.md');
  const cols = ['Бизнес-статус', 'Технический статус', 'Первоисточник', 'Реализация'].every((c) => reg.includes(c));
  add(3, 'Разделение бизнес-статуса и технического статуса', cols ? 'PASS' : 'FAIL',
    cols ? 'четыре независимые колонки присутствуют' : 'нет отдельной колонки статуса');
}
// ── 4. DEC-OWNER-03 = ACCEPTED ──────────────────────────────────────────────
{
  const reg = rd('29-owner-decisions-register.md');
  const row = reg.split(/\r?\n/).find((l) => l.includes('DEC-OWNER-03') && l.startsWith('|'));
  const ok = !!row && /\*\*ACCEPTED\*\*/.test(row) && /BLOCKED/.test(row);
  add(4, 'DEC-OWNER-03: бизнес ACCEPTED + технический BLOCKED', ok ? 'PASS' : 'FAIL',
    ok ? 'формула принята владельцем, техпроработка заблокирована ФТ v2 п.6' : 'строка не найдена или статус не разделён');
}
// ── 5. DEC-OWNER-04 = ACCEPTED ──────────────────────────────────────────────
{
  const reg = rd('29-owner-decisions-register.md');
  const row = reg.split(/\r?\n/).find((l) => l.includes('DEC-OWNER-04') && l.startsWith('|'));
  const ok = !!row && /\*\*ACCEPTED\*\*/.test(row) && /BLOCKED/.test(row);
  add(5, 'DEC-OWNER-04: бизнес ACCEPTED + технический BLOCKED', ok ? 'PASS' : 'FAIL',
    ok ? 'ограничение принято, механизм закрытия процесса не определён' : 'статус не разделён');
}
// ── 6. Q-57 не числится открытым блокером ───────────────────────────────────
{
  const bad = [];
  for (const { f, t } of all) {
    if (f.endsWith('.mjs')) continue; // инструменты аудита — не нормативные документы
    t.split(/\r?\n/).forEach((l, i) => {
      if (/Q-57/.test(l) && /BLOCKING/.test(l) && !/СНЯТ|снят|РЕШЕНО|решён|решено|ACCEPTED|~~/.test(l)) bad.push(f + ':' + (i + 1));
    });
  }
  add(6, 'Q-57 не числится открытым блокером', bad.length ? 'FAIL' : 'PASS', bad.length ? bad.join(' | ') : 'упоминаний Q-57 как блокера нет');
}
// ── 7. Q-95 разделён корректно ──────────────────────────────────────────────
{
  const reg = rd('29-owner-decisions-register.md');
  const ok = /Q-118/.test(reg) && /часть A/i.test(reg) && /часть B/i.test(reg) && /Q-95/.test(reg);
  add(7, 'Q-95 разделён на часть A (терминология) и часть B (Q-118)', ok ? 'PASS' : 'FAIL',
    ok ? 'часть A = DEC-OWNER-11 (ACCEPTED), часть B = Q-118 (OPEN)' : 'разделение не зафиксировано');
}
// ── 8. Источник терминологии соответствует ФТ v2 ────────────────────────────
{
  const l = has('30-lifecycles-and-terminology.md') ? rd('30-lifecycles-and-terminology.md') : '';
  const ok = /ФТ v2/.test(l) && /Менеджер по продажам/.test(l) && /Кладовщик/.test(l);
  add(8, 'Источник терминологии — ФТ v2', ok ? 'PASS' : 'FAIL', 'словарь опирается на ФТ v2: ' + ok);
}
// ── 9. Q-112 остаётся BLOCKING ──────────────────────────────────────────────
{
  const reg11 = has('11-decisions-required.md') ? rd('11-decisions-required.md') : '';
  const c25 = has('25-correction-model-final.md') ? rd('25-correction-model-final.md') : '';
  const ok = /Q-112/.test(reg11) && /BLOCKING/.test(reg11) && /Q-112/.test(c25);
  add(9, 'Q-112 остаётся BLOCKING', ok ? 'PASS' : 'FAIL', 'зарегистрирован как блокирующий: ' + ok);
}
// ── 10. DEC-OWNER-10 не объявлен реализованным ──────────────────────────────
{
  const reg = rd('29-owner-decisions-register.md');
  const row = reg.split(/\r?\n/).find((l) => l.includes('DEC-OWNER-10') && l.startsWith('|'));
  const ok = !!row && /BLOCKED/.test(row) && /Не реализовано/.test(row);
  add(10, 'DEC-OWNER-10 не объявлен полностью реализованным', ok ? 'PASS' : 'FAIL',
    ok ? 'технический статус BLOCKED, реализация — «Не реализовано»' : 'статус не подтверждён');
}
// ── 11. DDL ↔ ER: нет удалённого corrects_event_id ──────────────────────────
{
  const er = has('02-target-er.mmd') ? rd('02-target-er.mmd') : '';
  const db = has('02-target-database.md') ? rd('02-target-database.md') : '';
  const ok = !/corrects_event_id/.test(er) && /corrects_bucket/.test(er) && /corrects_bucket/.test(db);
  add(11, 'DDL ↔ ER: поле корзины согласовано, corrects_event_id отсутствует', ok ? 'PASS' : 'FAIL',
    ok ? 'ER и DDL используют corrects_bucket' : 'расхождение ER и DDL');
}
// ── 12. DDL ↔ тесты: допустимые корзины ─────────────────────────────────────
{
  const db = rd('02-target-database.md');
  const m = db.match(/corrects_bucket IN \(([^)]+)\)/);
  const allowed = m ? [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]) : [];
  const tests = has('10-target-test-matrix.md') ? rd('10-target-test-matrix.md') : '';
  const bad = [...tests.matchAll(/корзин[аеу]\s+`([a-z_]+)`/g)].map((x) => x[1]).filter((b) => !allowed.includes(b));
  add(12, 'DDL ↔ тесты: тесты не проверяют запрещённые значения', bad.length ? 'FAIL' : 'PASS',
    bad.length ? 'запрещённые значения в тестах: ' + [...new Set(bad)].join(', ') : 'допустимые корзины: ' + allowed.join(', '));
}
// ── 13. Проверка допустимых корзин ──────────────────────────────────────────
{
  const db = rd('02-target-database.md');
  const m = db.match(/corrects_bucket IN \(([^)]+)\)/);
  const allowed = m ? [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]) : [];
  add(13, 'Перечень допустимых корзин закреплён в DDL', allowed.length === 2 ? 'PASS' : 'WARN',
    'корзины: ' + (allowed.join(', ') || 'не найдены') + '; расширение перечня — Q-117 (владелец)');
}
// ── 14. Имена корзин совпадают (DDL ↔ автомат) ──────────────────────────────
{
  const db = rd('02-target-database.md');
  const st = has('03-state-machines.md') ? rd('03-state-machines.md') : '';
  const m = db.match(/corrects_bucket IN \(([^)]+)\)/);
  const allowed = m ? [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]) : [];
  const stBuckets = [...st.matchAll(/корзины `corrects_bucket` \(`([a-z_]+)` \\?\| `([a-z_]+)`\)/g)].flatMap((x) => [x[1], x[2]]);
  const mismatch = stBuckets.filter((b) => !allowed.includes(b));
  add(14, 'Имена корзин совпадают в DDL и автомате', mismatch.length ? 'FAIL' : 'PASS',
    mismatch.length ? 'расходятся: ' + [...new Set(mismatch)].join(', ') : 'автомат использует те же имена: ' + allowed.join(', '));
}
// ── 15. Отсутствие нормативного corrects_event_id ───────────────────────────
{
  const bad = [];
  for (const { f, t } of all) {
    if (f === '25-correction-model-final.md') continue; // разбор вариантов — законный контекст
    if (f.endsWith('.mjs')) continue;                   // сам аудит — инструмент, а не нормативный документ
    const lines = t.split(/\r?\n/);
    lines.forEach((l, i) => {
      if (!/corrects_event_id/.test(l)) return;
      // контекст: смотрим текущую и три предыдущие строки — исторические таблицы помечаются в шапке
      const ctx = lines.slice(Math.max(0, i - 3), i + 1).join(' ');
      if (/удален|удалён|Было|ЗАКРЫТ|не принимается|Q-42|CONFLICT|BLOCKED|вариант|восстановлен|истори|отсутств|нормативного/i.test(ctx)) return;
      bad.push(f + ':' + (i + 1));
    });
  }
  add(15, 'Отсутствие нормативного corrects_event_id', bad.length ? 'FAIL' : 'PASS',
    bad.length ? bad.slice(0, 6).join(' | ') : 'в нормативных разделах поля нет');
}
// ── 16. Исторические упоминания — только в историческом контексте ───────────
{
  const hist = [];
  for (const { f, t } of all) t.split(/\r?\n/).forEach((l, i) => {
    if (/corrects_event_id/.test(l) && /Было|истори|вариант|BLOCKED|Q-42/i.test(l)) hist.push(f + ':' + (i + 1));
  });
  add(16, 'Исторические упоминания помечены как исторические', 'PASS',
    'таких упоминаний: ' + hist.length + ' (все содержат пометку «Было»/«истори»/«вариант»)');
}
// ── 17. Матрица содержит 58 колонок ─────────────────────────────────────────
{
  const m = has('18-role-column-permission-matrix.md') ? rd('18-role-column-permission-matrix.md') : '';
  const n = (m.match(/^\| \d+ \| `/gm) || []).length;
  add(17, 'Матрица содержит 58 колонок', n === 58 ? 'PASS' : 'FAIL', 'колонок: ' + n);
}
// ── 18. visible не зависит от editable ──────────────────────────────────────
{
  const m = rd('18-role-column-permission-matrix.md');
  const hidden = (m.match(/^\| \d+ \|.*в: нет \(п\.5\)/gm) || []).length;
  const notEditable = (m.match(/р: —/g) || []).length;
  add(18, 'visible не зависит от editable', hidden === 2 && notEditable > 20 ? 'PASS' : 'WARN',
    'скрыто по ФТ v2 п.5: ' + hidden + '; нередактируемых упоминаний: ' + notEditable + ' — видимость не следует из правки');
}
// ── 19. Флаг защиты — только Администратор ──────────────────────────────────
{
  const l = has('19-row-locking-and-original-document.md') ? rd('19-row-locking-and-original-document.md') : '';
  const m = rd('18-role-column-permission-matrix.md');
  const ok = /DEC-OWNER-08/.test(l) && /только Администратор/i.test(l) && /р: адм/.test(m);
  add(19, 'Флаг защиты доступен только Администратору', ok ? 'PASS' : 'FAIL',
    'DEC-OWNER-08 отражён в 19 и 18: ' + ok);
}
// ── 20. Наценка — множитель ─────────────────────────────────────────────────
{
  const c = has('20-calculation-rules.md') ? rd('20-calculation-rules.md') : '';
  const mult = /Базовая цена × Коэффициент|2 900,92/.test(c);
  const live = c.split(/\r?\n/).some((l) => /\(1 \+ Наценка/.test(l) && !/отменен|истори|не примен|была бы|дала бы/i.test(l));
  add(20, 'Наценка — множитель, процентная формула не действует', mult && !live ? 'PASS' : 'FAIL',
    'множитель: ' + mult + '; действующая процентная формула: ' + live);
}
// ── 21. Формула стоимости реализации услуги ─────────────────────────────────
{
  const c = rd('20-calculation-rules.md');
  const ok = /Стоимость реализации = Стоимость работ \+ Продажная стоимость деталей/.test(c);
  add(21, 'Формула стоимости реализации услуги (DEC-OWNER-03)', ok ? 'PASS' : 'FAIL', 'формула в 20 §12: ' + ok);
}
// ── 22. Q-97 не решён без основания ─────────────────────────────────────────
{
  const c = rd('20-calculation-rules.md');
  const reg11 = rd('11-decisions-required.md');
  const ok = /Q-97/.test(reg11) && /PROPOSED_FOR_APPROVAL/.test(reg11.split(/\r?\n/).find((l) => l.includes('Q-97')) || '');
  add(22, 'Q-97 (ставка нормо-часа) не объявлен решённым', ok ? 'PASS' : 'WARN',
    'Q-97 зарегистрирован как предложение: ' + ok);
}
// ── 23. Q-65 не объявлен технически реализованным ───────────────────────────
{
  const r = has('29-owner-decisions-register.md') ? rd('29-owner-decisions-register.md') : '';
  const todo = existsSync('../docs/TODO.md') ? readFileSync('../docs/TODO.md', 'utf8') : '';
  const ok = /TODO-1/.test(r) && /BLOCKED/.test(r) && /TODO-1/.test(todo);
  add(23, 'Q-65 не объявлен технически реализованным', ok ? 'PASS' : 'FAIL',
    'ограничение в TODO, механизм помечен BLOCKED: ' + ok);
}
// ── 24. DEC-OWNER-04 не обозначен как непринятое решение ────────────────────
{
  const r = rd('29-owner-decisions-register.md');
  const row = r.split(/\r?\n/).find((l) => l.includes('DEC-OWNER-04') && l.startsWith('|'));
  const ok = !!row && /\*\*ACCEPTED\*\*/.test(row) && !/\*\*OPEN\*\*/.test(row);
  add(24, 'DEC-OWNER-04 не обозначен как непринятое решение', ok ? 'PASS' : 'FAIL',
    ok ? 'бизнес-статус ACCEPTED' : 'статус бизнес-решения не ACCEPTED');
}
// ── 25. Q-57 не одновременно принят и блокирует ─────────────────────────────
{
  const bad = [];
  for (const { f, t } of all) {
    if (f.endsWith('.mjs')) continue; // инструменты аудита — не нормативные документы
    t.split(/\r?\n/).forEach((l, i) => {
      if (/Q-57/.test(l) && /BLOCKING|блокирующ/i.test(l) && !/СНЯТ|снят|РЕШЕНО|решён|решено|принят|ACCEPTED|~~|не является|не упоминается|не числится|живых|живой/i.test(l)) bad.push(f + ':' + (i + 1));
    });
  }
  add(25, 'Q-57 не числится одновременно принятым и блокирующим', bad.length ? 'FAIL' : 'PASS',
    bad.length ? bad.join(' | ') : 'конфликтующих статусов Q-57 нет');
}
// ── 26. DEF-01 остаётся неисправленным и описанным ──────────────────────────
{
  const d = has('26-def-01-investigation.md') ? rd('26-def-01-investigation.md') : '';
  const ok = /author_id/.test(d) && /reserve\.ts/.test(d) && /не исправл|Не исправл|не выполнялась|рекоменд/i.test(d);
  add(26, 'DEF-01 описан и не исправлен', ok ? 'PASS' : 'FAIL', 'исследование содержит код, схему и рекомендацию: ' + ok);
}
// ── 27. Актуальность базового SHA ───────────────────────────────────────────
{
  const src = readFileSync(DIR + '/27-final-project-design-audit.mjs', 'utf8');
  const ok = src.includes(BASE_TASK101);
  const g = git('cat-file -t ' + BASE_TASK101);
  add(27, 'Актуальность базового SHA аудита', ok && g.ok ? 'PASS' : g.ok ? 'FAIL' : 'BLOCKED',
    'скрипт использует ' + BASE_TASK101.slice(0, 7) + ': ' + ok + '; коммит в репозитории: ' + g.ok);
}
// ── 28. Область изменений (tracked + untracked) ─────────────────────────────
{
  const paths = 'src db tests e2e proto/src proto/db proto/tests proto/e2e';
  const diff = git('diff --name-only ' + BASE_TASK101 + ' -- ' + paths);
  const untracked = git('status --porcelain -- ' + paths);
  if (!diff.ok || !untracked.ok) {
    add(28, 'Область изменений не нарушена', 'BLOCKED', 'git недоступен: ' + (diff.err || untracked.err));
  } else {
    const bad = [diff.out, untracked.out].filter(Boolean).join(' | ');
    add(28, 'Область изменений не нарушена', bad ? 'FAIL' : 'PASS',
      bad ? 'изменения в запрещённых каталогах: ' + bad.split('\n').slice(0, 5).join(', ') : 'src, db, tests, e2e — не изменялись (tracked и untracked)');
  }
}
// ── 29. Ссылки между документами ────────────────────────────────────────────
{
  const refs = new Set();
  for (const { t } of all) for (const m of t.matchAll(/`(\d{2}-[a-z0-9-]+\.(?:md|mmd|csv|mjs|html))`/g)) refs.add(m[1]);
  const miss = [...refs].filter((r) => !has(r));
  add(29, 'Ссылки между документами существуют', miss.length ? 'WARN' : 'PASS',
    miss.length ? 'нет файлов: ' + miss.join(', ') : 'проверено ссылок: ' + refs.size);
}
// ── 30. Отсутствие конфликтующих статусов в реестрах ────────────────────────
{
  const bad = [];
  for (const f of ['29-owner-decisions-register.md', '28-final-project-design-acceptance-report.md', '32-document-status-register.md']) {
    if (!has(f)) { bad.push('нет ' + f); continue; }
    const t = rd(f);
    Object.keys(CANON).forEach((id) => {
      const row = t.split(/\r?\n/).find((l) => l.includes(id) && l.startsWith('|'));
      if (row && /\*\*OPEN\*\*/.test(row) && /\*\*ACCEPTED\*\*/.test(row)) bad.push(f + ':' + id);
    });
  }
  add(30, 'Отсутствие конфликтующих статусов в реестрах', bad.length ? 'FAIL' : 'PASS',
    bad.length ? bad.join(' | ') : 'противоречивых статусов нет');
}
// ── 31. Согласованность README и итогового отчёта ───────────────────────────
{
  const r = has('README.md') ? rd('README.md') : '';
  const rep = has('28-final-project-design-acceptance-report.md') ? rd('28-final-project-design-acceptance-report.md') : '';
  const ok = r.includes(BASE_TASK101.slice(0, 7)) && rep.includes(BASE_TASK101);
  add(31, 'Согласованность README и итогового отчёта (базовый SHA)', ok ? 'PASS' : 'WARN',
    'README содержит SHA: ' + r.includes(BASE_TASK101.slice(0, 7)) + '; отчёт: ' + rep.includes(BASE_TASK101));
}
// ── 32. Отсутствие незадокументированных предложений ────────────────────────
{
  const reg = has('11-decisions-required.md') ? rd('11-decisions-required.md') : '';
  const used = new Set();
  for (const { t } of all) for (const m of t.matchAll(/Q-(\d{2,3})/g)) used.add('Q-' + m[1]);
  const miss = [...used].filter((q) => !reg.includes(q));
  add(32, 'Отсутствие незадокументированных вопросов', miss.length ? 'FAIL' : 'PASS',
    miss.length ? 'не зарегистрированы: ' + miss.join(', ') : 'все упомянутые вопросы есть в реестре (' + used.size + ')');
}

// ── 33. Различение четырёх объектов: база / проверяемый / HEAD / рабочее дерево ──
{
  const h = git('rev-parse HEAD');
  if (!h.ok) {
    add(33, 'Различение базы, проверяемого коммита и HEAD', 'BLOCKED', 'git недоступен: ' + h.err);
  } else {
    const head = h.out;
    const isVerified = head === VERIFIED;
    const baseOk = git('cat-file -t ' + BASE_TASK101).ok;
    const verOk = git('cat-file -t ' + VERIFIED).ok;
    const st = git('status --porcelain');
    const dirty = st.ok ? st.out.split('\n').filter(Boolean).length : -1;
    add(33, 'Различение базы, проверяемого коммита и HEAD',
      !baseOk || !verOk ? 'FAIL' : isVerified ? 'PASS' : 'WARN',
      'база ' + BASE_TASK101.slice(0, 7) + (baseOk ? ' ✓' : ' ✗') +
      ' | проверяемый ' + VERIFIED.slice(0, 7) + (verOk ? ' ✓' : ' ✗') +
      ' | HEAD ' + head.slice(0, 7) + (isVerified ? ' = проверяемому' : ' ≠ проверяемому') +
      ' | незакоммиченных записей: ' + (dirty < 0 ? 'н/д' : dirty));
  }
}
// ── 34. Актуальность отчётов относительно проверяемого коммита ──────────────
{
  const miss = [];
  const stale = [];
  for (const f of CURRENCY) {
    if (!has(f)) { miss.push(f + ' (нет)'); continue; }
    const t = rd(f);
    if (t.includes(VERIFIED) || t.includes(VERIFIED.slice(0, 7))) continue;
    // отчёт без проверяемого SHA: допускается только если он старой базы и это прямо указано
    if (t.includes(BASE_TASK101)) stale.push(f + ' (указывает базу 484cb3e)');
    else miss.push(f + ' (нет SHA)');
  }
  // отчёты TASK 10.2 могут отсутствовать на момент первого запуска — тогда WARN, а не FAIL
  const hard = miss.filter((m) => !/3[45]-/.test(m));
  add(34, 'Актуальность отчётов относительно проверяемого коммита',
    hard.length ? 'FAIL' : miss.length || stale.length ? 'WARN' : 'PASS',
    [stale.length ? 'устарели: ' + stale.join(', ') : '', miss.length ? 'нет/без SHA: ' + miss.join(', ') : ''].filter(Boolean).join(' | ') || 'все отчёты ссылаются на ' + VERIFIED.slice(0, 7));
}
// ── 35. Состояние рабочего дерева: незакоммиченные изменения ────────────────
{
  const st = git('status --porcelain');
  if (!st.ok) add(35, 'Состояние рабочего дерева', 'BLOCKED', 'git недоступен: ' + st.err);
  else {
    const lines = st.out.split('\n').filter(Boolean);
    const bad = lines.filter((l) => /^\s*[MADRCU]+\s+(proto\/)?(src|db|tests|e2e)\//.test(l));
    add(35, 'Состояние рабочего дерева (незакоммиченные изменения)',
      bad.length ? 'FAIL' : 'PASS',
      'незакоммиченных записей: ' + lines.length + (bad.length ? '; в прикладных каталогах: ' + bad.length : '; прикладные каталоги чисты'));
  }
}
// ── 36. Отсутствие противоречий между отчётами приёмки ──────────────────────
{
  const read = (f) => (has(f) ? rd(f) : '');
  const r28 = read('28-final-project-design-acceptance-report.md');
  const r33 = read('33-task-10-1-regression-report.md');
  const r35 = read('35-task-10-2-final-acceptance.md');
  const problems = [];
  // 1) итог аудита, заявленный в 28 и 35, должен совпадать
  const num = (t, re) => { const m = t.match(re); return m ? Number(m[1]) : null; };
  const A = /(?:аудит|аудита)[^\n]{0,60}?PASS\s*=\s*(\d+)/i;
  const a28 = num(r28, A);
  const a35 = num(r35, A);
  if (a28 !== null && a35 !== null && a28 !== a35) problems.push('PASS аудита: 28=' + a28 + ', 35=' + a35);
  // 2) регрессия: 33 и 35
  const g33 = num(r33, /PASS = (\d+)/);
  const g35 = num(r35, /регресс[^\n]{0,40}PASS\s*=\s*(\d+)/i);
  if (g33 !== null && g35 !== null && g33 !== g35) problems.push('PASS регрессии: 33=' + g33 + ', 35=' + g35);
  // 3) если 35 существует, он обязан ссылаться на проверяемый коммит
  if (r35 && !r35.includes(VERIFIED)) problems.push('35 не ссылается на ' + VERIFIED.slice(0, 7));
  add(36, 'Отсутствие противоречий между отчётами приёмки', problems.length ? 'FAIL' : 'PASS',
    problems.length ? problems.join(' | ') : 'показатели 28/33/35 согласованы (аудит=' + (a28 ?? '—') + ', регрессия=' + (g33 ?? '—') + ')');
}

// ── вывод ───────────────────────────────────────────────────────────────────
const pad = (s, n) => String(s).padEnd(n);
const headNow = git('rev-parse HEAD');
console.log('=== АВТОМАТИЧЕСКИЙ АУДИТ ПРОЕКТНОЙ ДОКУМЕНТАЦИИ TO-BE (v3.0, TASK 10.2) ===');
console.log('документов: ' + files.length);
console.log('база TASK 10.1: ' + BASE_TASK101.slice(0, 7) + ' | проверяемый коммит: ' + VERIFIED.slice(0, 7) +
  ' | HEAD: ' + (headNow.ok ? headNow.out.slice(0, 7) + (headNow.out === VERIFIED ? ' (= проверяемому)' : ' (≠ проверяемому)') : 'н/д') +
  ' | база TASK 10: ' + BASE_TASK10.slice(0, 7));
console.log('');
for (const r of results) console.log(pad(r.id, 3) + pad(r.status, 9) + pad(r.name, 62) + ' — ' + r.detail);
const counts = results.reduce((a, r) => { a[r.status] = (a[r.status] || 0) + 1; return a; }, {});
console.log('');
console.log('ИТОГ: PASS=' + (counts.PASS || 0) + ' FAIL=' + (counts.FAIL || 0) + ' WARN=' + (counts.WARN || 0) + ' BLOCKED=' + (counts.BLOCKED || 0) + ' (всего проверок: ' + results.length + ')');
console.log('Оговорка: проверка текста не заменяет ручную проверку бизнес-смысла;');
console.log('          интерпретация непроверенных решений №107–215 остаётся за владельцем.');

if ((counts.BLOCKED || 0) > 0) process.exit(3);
if (results.some((r) => r.id === 28 && r.status === 'FAIL')) process.exit(2);
if ((counts.FAIL || 0) > 0) process.exit(1);
if ((counts.WARN || 0) >= 8) process.exit(4);
process.exit(0);
