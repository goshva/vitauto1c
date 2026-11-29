import { readFileSync, readdirSync } from 'node:fs';

const dir = 'reports/project-design';
const files = readdirSync(dir);
const rd = (f) => readFileSync(dir + '/' + f, 'utf8');
const all = files.filter((f) => f.endsWith('.md') || f.endsWith('.csv'));

const out = [];
const say = (s) => out.push(s);
const F = [];

// ---------- A1. Колонки: эталон ↔ реестр ↔ демо-строки ↔ прототип ----------
const html = readFileSync('../index.html', 'utf8');
const refBlock = html.slice(html.indexOf('var COLUMNS'), html.indexOf('var SAMPLE_ROWS'));
const refIds = [...refBlock.matchAll(/\{id:'([a-z_0-9]+)'/g)].map((m) => m[1]);

const regDoc = rd('16-orders-table-column-specification.md');
const regIds = [...regDoc.matchAll(/^\| (\d+) \| `([a-z_0-9]+)` \|/gm)].map((m) => m[2]);
const regNums = [...regDoc.matchAll(/^\| (\d+) \| `([a-z_0-9]+)` \|/gm)].map((m) => Number(m[1]));

const uiDoc = rd('21-orders-table-ui.md');
const uiIds = [...uiDoc.matchAll(/^\| (\d+) \| `([a-z_0-9]+)` \|/gm)].map((m) => m[2]);

const proto = rd('22-admin-orders-table.html');
const protoIds = [...proto.matchAll(/<th scope="col" data-col="(\d+)" data-id="([a-z_0-9]+)"/g)].map((m) => m[2]);

const eq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
say('A1. Колонки: эталон=' + refIds.length + ', реестр 16=' + regIds.length + ', демо 21=' + uiIds.length + ', прототип 22=' + protoIds.length);
say('    порядок и состав совпадают: эталон↔реестр=' + eq(refIds, regIds) + ', эталон↔21=' + eq(refIds, uiIds) + ', эталон↔22=' + eq(refIds, protoIds));
if (!eq(refIds, regIds)) F.push('A1: реестр 16 расходится с эталоном');
if (!eq(refIds, uiIds)) F.push('A1: документ 21 расходится с эталоном');
if (!eq(refIds, protoIds)) F.push('A1: прототип 22 расходится с эталоном');
const numsOk = regNums.every((n, i) => n === i + 3);
say('    нумерация плана 3…60 без пропусков: ' + numsOk);
if (!numsOk) F.push('A1: нарушена нумерация колонок');

// ---------- A2. Источники: 46 есть / 12 нет ----------
const noSource = ['assembly_sent_date', 'payment_form', 'paid_status', 'invoice_number', 'invoice_date', 'receipt_date',
  'upd_date', 'upd_number', 'supplier_ship_territory', 'supplier_order_date', 'delivery_term', 'extra_flag'];
const regNoSrc = [...regDoc.matchAll(/^\| (\d+) \| `([a-z_0-9]+)` \|.*\| (?:да|—|усл\.|\?) \| [^|]*\| [^|]*\| [^|]*\| [^|]*\| [^|]*\| (—) \|/gm)].map((m) => m[2]);
say('A2. Столбцы без источника: объявлено ' + noSource.length + ', найдено разбором реестра ' + regNoSrc.length);
const missNoSrc = noSource.filter((x) => !regNoSrc.includes(x));
if (missNoSrc.length) F.push('A2: расхождение списка без источника: ' + missNoSrc.join(', '));

// ---------- A3. Реестр вопросов ----------
const reg11 = rd('11-decisions-required.md');
const regRows = [...reg11.matchAll(/^\| \*{0,2}(Q-(?:UI-)?\d+)\*{0,2} \|/gm)].map((m) => m[1]);
const regSet = new Set(regRows);
const expand = (txt) => {
  const res = new Set();
  const re = /(Q-(?:UI-)?)(\d+)(?:…(Q-(?:UI-)?)?(\d+))?/g;
  for (const m of txt.matchAll(re)) {
    const p = m[1]; const a = Number(m[2]); const b = m[4] ? Number(m[4]) : a;
    for (let i = a; i <= b; i++) res.add(p + i);
  }
  return res;
};
const referenced = new Set();
for (const f of all) for (const x of expand(rd(f))) referenced.add(x);
const notRegistered = [...referenced].filter((x) => !regSet.has(x));
const notReferenced = [...regSet].filter((x) => ![...referenced].filter((y) => y !== x).length);
say('A3. Реестр вопросов: строк ' + regSet.size + ', упоминается номеров ' + referenced.size);
say('    упомянуты, но не зарегистрированы: ' + (notRegistered.length ? notRegistered.join(', ') : 'нет'));
if (notRegistered.length) F.push('A3: незарегистрированные вопросы: ' + notRegistered.join(', '));
const qNums = [...regSet].filter((x) => !x.includes('UI')).map((x) => Number(x.slice(2))).sort((a, b) => a - b);
const gaps = []; for (let i = 1; i <= Math.max(...qNums); i++) if (!qNums.includes(i)) gaps.push(i);
say('    Q-*: ' + qNums.length + ' (максимум Q-' + Math.max(...qNums) + '), пропуски: ' + (gaps.length ? gaps.join(',') : 'нет'));
if (gaps.length) F.push('A3: пропуски в нумерации Q: ' + gaps.join(','));

// ---------- A4. Счётчики схемы: заявлено против вычисленного ----------
const db = rd('02-target-database.md');
const ddlStart = db.indexOf('CREATE TABLE supplier_order_event');
const ddl = db.slice(ddlStart);
const chunk = ddl.slice(0, ddl.indexOf('```', 10));
const kinds = [...chunk.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).filter((x) => x.length > 3);
const kindList = [...new Set(kinds)];
say('A4. Виды событий в DDL: ' + kindList.length + ' — ' + kindList.join(', '));
if (kindList.length !== 9) F.push('A4: видов событий не 9, а ' + kindList.length);
const declaredKinds = (regDoc.match(/9 видов/g) || []).length + (rd('README.md').match(/9 видов/g) || []).length;
say('    документов с «9 видов»: ' + declaredKinds);

// ---------- A5. Тестовая матрица 23 ----------
const t23 = rd('23-orders-table-test-matrix.md');
const ids23 = [...t23.matchAll(/\*\*((?:V|Z|S|R|T|RE)-\d+)\*\*/g)].map((m) => m[1]);
const uniq23 = new Set(ids23);
const byPrefix = ids23.reduce((a, x) => { const p = x.replace(/-\d+$/, ''); a[p] = (a[p] || 0) + 1; return a; }, {});
say('A5. Тесты в 23: всего ' + ids23.length + ', уникальных ' + uniq23.size + ' — ' + JSON.stringify(byPrefix));
if (ids23.length !== uniq23.size) F.push('A5: дубли ID тестов');
const declaredTotal = Number((t23.match(/Всего тестов \| \*\*(\d+)\*\*/) || [])[1]);
const calcTotal = (byPrefix.V || 0) + (byPrefix.Z || 0) + (byPrefix.S || 0) + (byPrefix.R || 0) + (byPrefix.T || 0);
say('    заявлено всего: ' + declaredTotal + ', вычислено V+Z+S+R+T: ' + calcTotal + ', RE: ' + (byPrefix.RE || 0));
if (declaredTotal !== calcTotal) F.push('A5: заявленный итог тестов (' + declaredTotal + ') ≠ вычисленному (' + calcTotal + ')');

// ---------- A6. CSV ----------
const csv = rd('12-requirements-traceability.csv').replace(/^\uFEFF/, '');
const rows = csv.trim().split(/\r?\n/).slice(1).map((l) => l.split(';'));
const dec = rows.filter((r) => r[0] === 'decision').map((r) => Number(r[1]));
const missDec = []; for (let i = 107; i <= 215; i++) if (!dec.includes(i)) missDec.push(i);
say('A6. CSV: строк ' + rows.length + ', решений ' + dec.length + ', пропущено ' + (missDec.length ? missDec.join(',') : 'нет'));
if (missDec.length) F.push('A6: в CSV нет решений ' + missDec.join(','));
const invMissing = []; for (let i = 1; i <= 17; i++) if (!rows.some((r) => r[1] === 'INV-' + String(i).padStart(2, '0'))) invMissing.push(i);
say('    INV-01…INV-17: ' + (invMissing.length ? 'нет ' + invMissing.join(',') : 'все'));
if (invMissing.length) F.push('A6: в CSV нет INV-' + invMissing.join(',INV-'));

// ---------- A7. «Утверждено» против «предложение» ----------
const GUARD = /не утвержд|НЕ УТВЕРЖД|ОЖИДАЕТ|\[ПРЕДЛ\]|предложени|ожидает решения|ждёт решения/;
const risky = [];
for (const f of all) {
  const lines = rd(f).split(/\r?\n/);
  lines.forEach((l, i) => {
    if (/согласование\s+\*{0,2}проводит|проводит документ/.test(l) && !GUARD.test(l)) risky.push(f + ':' + (i + 1) + ' — «согласование проводит» без пометки');
    if (/corrects_event_id/.test(l) && !/удален|удалён|Было|ЗАКРЫТ|не принимается|Q-42|CONFLICT/.test(l)) risky.push(f + ':' + (i + 1) + ' — corrects_event_id вне истории');
  });
}
say('A7. Непомеченные утверждения (согласование/ссылка): ' + (risky.length ? risky.length : 0));
risky.slice(0, 8).forEach((x) => say('    ' + x));
if (risky.length) F.push('A7: ' + risky.length + ' непомеченных утверждений');

console.log(out.join('\n'));
console.log('\n=== ИТОГ АУДИТА ===');
console.log(F.length ? 'НАЙДЕНО ЗАМЕЧАНИЙ: ' + F.length + '\n  ' + F.join('\n  ') : 'замечаний не найдено');
