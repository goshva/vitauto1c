/**
 * A5 · Разбор INSERT в SQL-сидах. ЕДИНЫЙ ЛЕКСИЧЕСКИЙ СКАНЕР.
 *
 * Поддерживаемое подмножество SQL: одинарные строки с удвоением кавычки, dollar-quoted
 * строки с тегом, двойные quoted-идентификаторы, `--` и «/* *\/» комментарии, вложенные
 * скобки, числа, идентификаторы, `;` и `,` вне строк и комментариев.
 * Всё остальное → диагностика, а не ложный PASS. SQL НЕ выполняется.
 *
 * Запуск из proto/: bun run reports/admin-full-control/tools/sql-parse.ts
 */

export interface Token { kind: 'string' | 'dollar' | 'ident' | 'number' | 'punct'; text: string; line: number }
export interface Stmt {
  file: string; line: number; table: string; columns: string[]; rows: string[][];
  onConflict: boolean; isSelect: boolean; problems: string[];
}

/** Лексер: строки и комментарии распознаются ДО разбора, комментарии не режут строки. */
export function tokenize(src: string, file = ''): { tokens: Token[]; problems: string[] } {
  const tokens: Token[] = [];
  const problems: string[] = [];
  let i = 0;
  let line = 1;
  const push = (kind: Token['kind'], text: string): void => { tokens.push({ kind, text, line }); };
  while (i < src.length) {
    const c = src[i]!;
    if (c === '\n') { line++; i++; continue; }
    if (/\s/.test(c)) { i++; continue; }

    if (c === '-' && src[i + 1] === '-') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      if (end < 0) { problems.push(`строка ${line}: незакрытый блочный комментарий`); i = src.length; break; }
      line += src.slice(i, end).split('\n').length - 1;
      i = end + 2;
      continue;
    }

    if (c === "'") {
      let v = "'";
      let j = i + 1;
      let closed = false;
      while (j < src.length) {
        if (src[j] === "'" && src[j + 1] === "'") { v += "''"; j += 2; continue; }
        if (src[j] === "'") { v += "'"; j++; closed = true; break; }
        if (src[j] === '\n') line++;
        v += src[j]; j++;
      }
      if (!closed) problems.push(`строка ${line}: незакрытый строковый литерал`);
      push('string', v);
      i = j;
      continue;
    }

    if (c === '"') {
      const end = src.indexOf('"', i + 1);
      if (end < 0) { problems.push(`строка ${line}: незакрытый quoted-идентификатор`); i = src.length; break; }
      push('ident', src.slice(i + 1, end));
      i = end + 1;
      continue;
    }

    if (c === '$') {
      const m = /^\$([A-Za-z_]\w*)?\$/.exec(src.slice(i));
      if (m) {
        const tag = m[0];
        const end = src.indexOf(tag, i + tag.length);
        if (end < 0) { problems.push(`строка ${line}: незакрытая dollar-quoted строка ${tag}`); i = src.length; break; }
        push('dollar', src.slice(i, end + tag.length));
        line += src.slice(i, end).split('\n').length - 1;
        i = end + tag.length;
        continue;
      }
    }

    if (/[0-9]/.test(c)) {
      let j = i;
      while (j < src.length && /[0-9.eE+-]/.test(src[j]!)) j++;
      push('number', src.slice(i, j));
      i = j;
      continue;
    }

    if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_.$]/.test(src[j]!)) j++;
      push('ident', src.slice(i, j));
      i = j;
      continue;
    }

    if ('(),;'.includes(c)) { push('punct', c); i++; continue; }
    if (c === '[' || c === ']' || c === ':' || c === '=' || c === '*' || c === '+' || c === '-' || c === '/' || c === '%' || c === '<' || c === '>' || c === '!') {
      push('punct', c); i++; continue;
    }
    push('punct', c);
    i++;
  }
  return { tokens, problems };
}

const isIdent = (t: Token | undefined, word: string): boolean =>
  !!t && t.kind === 'ident' && t.text.toLowerCase() === word;

/** Разбор всех INSERT из текста файла. */
export function parseInserts(file: string, src: string): Stmt[] {
  const { tokens, problems: lexProblems } = tokenize(src, file);
  const out: Stmt[] = [];
  // Ошибки лексера (незакрытая строка/комментарий) НЕ теряются: они попадают в проблемы
  // каждого разобранного оператора, а при отсутствии операторов — отдельной записью.
  const attachLex = (): void => {
    if (!lexProblems.length) return;
    if (out.length === 0) {
      out.push({ file, line: 1, table: '?', columns: [], rows: [], onConflict: false, isSelect: false, problems: [...lexProblems] });
      return;
    }
    for (const st of out) st.problems.push(...lexProblems);
  };
  for (let p = 0; p < tokens.length; p++) {
    if (!isIdent(tokens[p], 'insert')) continue;
    if (!isIdent(tokens[p + 1], 'into')) continue;
    // INSERT внутри комментария/строки невозможен: они уже вырезаны лексером.
    const problems: string[] = [];
    const tableTok = tokens[p + 2];
    if (!tableTok || tableTok.kind !== 'ident') { problems.push('после INSERT INTO нет имени таблицы'); continue; }
    const st: Stmt = { file, line: tableTok.line, table: tableTok.text, columns: [], rows: [], onConflict: false, isSelect: false, problems };
    let i = p + 3;

    if (tokens[i]?.text === '(') {
      let depth = 0;
      const cols: string[] = [];
      for (; i < tokens.length; i++) {
        const t = tokens[i]!;
        if (t.text === '(') { depth++; continue; }
        if (t.text === ')') { depth--; if (depth === 0) { i++; break; } continue; }
        if (depth === 1 && (t.kind === 'ident' || t.kind === 'string')) cols.push(t.text);
      }
      if (depth !== 0) problems.push('не закрыт список колонок');
      st.columns = cols;
    } else {
      problems.push('нет списка колонок — сопоставление значений колонкам невозможно');
    }

    if (isIdent(tokens[i], 'default')) { problems.push('DEFAULT VALUES — разбор не поддерживается'); out.push(st); continue; }
    if (isIdent(tokens[i], 'values')) {
      i++;
      for (;;) {
        if (tokens[i]?.text !== '(') break;
        i++;
        const row: string[] = [];
        for (;;) {
          const t = tokens[i];
          if (!t) { problems.push('незакрытая строка VALUES'); break; }
          if (t.text === ')') { i++; break; }
          if (t.text === ',') { i++; continue; }
          // Значение может быть выражением: собираем до запятой/закрывающей скобки верхнего уровня.
          let depth = 0;
          let v = '';
          for (; i < tokens.length; i++) {
            const x = tokens[i]!;
            if (x.text === '(') depth++;
            if (x.text === ')') { if (depth === 0) break; depth--; }
            if (x.text === ',' && depth === 0) break;
            if (x.text === ';' && depth === 0) break;
            v += (v ? ' ' : '') + x.text;
          }
          // Значение-выражение (now(), coalesce(...), идентификатор) — НЕ литерал:
          // позиционная проверка такого значения невозможна, но и молчание недопустимо.
          if (/\(/.test(v) || (/^[A-Za-z_][\\w.]*$/.test(v) && !/^(null|true|false)$/i.test(v))) {
            problems.push(`предупреждение: значение «${v}» — выражение, а не литерал (позиция не проверяема)`);
          }
          row.push(v);
        }
        if (st.columns.length && row.length !== st.columns.length) {
          problems.push(`колонок ${st.columns.length}, значений ${row.length} (строка ${st.line})`);
        }
        st.rows.push(row);
        if (tokens[i]?.text === ',') { i++; continue; }
        break;
      }
      if (st.rows.length === 0) problems.push('VALUES без строк');
    } else if (isIdent(tokens[i], 'select')) {
      st.isSelect = true;
      problems.push('INSERT … SELECT: значения формируются запросом, позиционный разбор не выполняется');
    } else {
      problems.push('не найдено VALUES — форма не поддерживается');
    }

    // ON CONFLICT и конец оператора ищутся до `;` — без фиксированного окна.
    for (let j = i; j < tokens.length; j++) {
      const t = tokens[j]!;
      if (isIdent(t, 'on') && isIdent(tokens[j + 1], 'conflict')) { st.onConflict = true; }
      if (t.text === ';') { i = j; break; }
      if (isIdent(t, 'insert') && isIdent(tokens[j + 1], 'into')) break;
    }
    out.push(st);
    p = i;
  }
  attachLex();
  if (lexProblems.length === 0 && out.length === 0 && /insert/i.test(src)) {
    out.push({ file, line: 1, table: '?', columns: [], rows: [], onConflict: false, isSelect: false,
      problems: ['INSERT найден текстом, но не разобран лексером — форма не поддерживается'] });
  }
  return out;
}

/** Значение колонки по её позиции в списке колонок. */
export function valueOf(st: Stmt, row: string[], column: string): string | null {
  const idx = st.columns.findIndex((c) => c.toLowerCase() === column.toLowerCase());
  return idx < 0 ? null : (row[idx] ?? null);
}

/** Самотесты (искусственные фикстуры; исходные сиды не затрагиваются). */
export function selfTest(): { passed: number; failed: string[] } {
  const cases: [string, string, (s: Stmt[]) => boolean][] = [
    // Проверяем СМЫСЛ: число значений и каждое значение, а не склейку строки.
    ['одна строка VALUES', `insert into line (id, status) values ('u','new');`, (s) =>
      s[0]!.columns.length === 2 && s[0]!.rows[0]!.length === 2
      && s[0]!.rows[0]![0] === "'u'" && s[0]!.rows[0]![1] === "'new'"],
    ['несколько строк', `insert into t (a,b) values (1,2),(3,4);`, (s) => s.length === 1 && s[0]!.rows.length === 2],
    ['-- внутри строки', `insert into t (a) values ('-- не комментарий');`, (s) => s[0]!.rows[0]![0]!.includes('--')],
    ['/* */ внутри строки', `insert into t (a) values ('/* x */');`, (s) => s[0]!.rows[0]![0]!.includes('/*')],
    ['запятая внутри строки', `insert into t (a,b) values ('x,y', 2);`, (s) => s[0]!.rows[0]!.length === 2],
    ['; внутри строки', `insert into t (a) values ('x;y');`, (s) => s[0]!.rows[0]![0]!.includes(';')],
    ['dollar-quoting с тегом', `insert into t (a) values ($tag$ x,y $tag$);`, (s) => s[0]!.rows[0]![0]!.includes('$tag$')],
    ['незакрытая строка', `insert into t (a) values ('x);`, () => { const r = tokenize(`values ('x);`); return r.problems.some((p) => p.includes('незакрытый строковый')); }],
    ['незакрытый блочный комментарий', `insert into t (a) values (1); /* x`, () => tokenize('/* x').problems.length > 0],
    ['вложенные скобки в колонках', `insert into t (a) values (coalesce(x,'y'));`, (s) => s[0]!.problems.length === 1 && s[0]!.problems[0]!.includes('предупреждение')],
    ['длинный промежуток до ON CONFLICT', `insert into t (a) values (1) on conflict (a) do update set a = 1;`, (s) => s[0]!.onConflict],
    ['несколько INSERT', `insert into a (x) values (1); insert into b (y) values (2);`, (s) => s.length === 2],
    ['INSERT в комментарии', `-- insert into fake (a) values (1);\ninsert into real (a) values (2);`, (s) => s.length === 1 && s[0]!.table === 'real'],
    ['INSERT в строке', `insert into t (a) values ('insert into fake (b) values (1)');`, (s) => s.length === 1],
    ['неверное количество значений', `insert into t (a,b) values (1);`, (s) => s[0]!.problems.some((p) => p.includes('колонок'))],
    ['неизвестная конструкция', `insert into t default values;`, (s) => s[0]!.problems.some((p) => p.includes('DEFAULT'))],
    ['INSERT … SELECT', `insert into t (a) select x from y;`, (s) => s[0]!.isSelect && s[0]!.problems.length > 0],
    ['некорректное окончание', `insert into t (a) values (1`, (s) => s[0]!.problems.length > 0],
  ];
  const failed: string[] = [];
  for (const [name, sql, ok] of cases) {
    let got: Stmt[] = [];
    try { got = parseInserts('fixture.sql', sql); } catch (e) { failed.push(`${name}: исключение ${String(e)}`); continue; }
    try { if (!ok(got)) failed.push(`${name}: ${JSON.stringify(got[0] ?? null)}`); }
    catch (e) { failed.push(`${name}: проверка упала (${String(e)})`); }
  }
  return { passed: cases.length - failed.length, failed };
}

/**
 * Итоговый статус файла. Нулевое число проблем отдельных INSERT — НЕ критерий PASS:
 * учитываются ошибки лексера и неполнота разбора.
 * `lexProblems` — файловые (незакрытая строка/комментарий), `stmtProblems` — по операторам.
 */
export function fileStatus(
  lexProblems: string[], stmtProblems: string[], inserts: number,
): 'PASS' | 'PASS_WITH_WARNINGS' | 'NOT_VERIFIABLE' {
  if (lexProblems.length) return 'NOT_VERIFIABLE';          // разбор файла недостоверен
  if (inserts === 0) return stmtProblems.some((p) => p.includes('не разобран')) ? 'NOT_VERIFIABLE' : 'PASS';
  const unsupported = stmtProblems.filter((p) => /не поддерживается|INSERT … SELECT|DEFAULT/.test(p));
  if (unsupported.length) return 'NOT_VERIFIABLE';
  const blocking = stmtProblems.filter((p) => /колонок \d+, значений|не закрыт|незакрыт/.test(p));
  if (blocking.length) return 'NOT_VERIFIABLE';
  return stmtProblems.length ? 'PASS_WITH_WARNINGS' : 'PASS';
}
// ── Классификация диагностик (A5.3) ──────────────────────────────────────────────────
// Тип проблемы определяется ТОЧНЫМ совпадением начала сообщения (таблица, а не широкие
// регулярные выражения): каждое сообщение parseInserts() и tokenize() перечислено явно.
// Неизвестное сообщение → NOT_VERIFIABLE: «неизвестная ошибка» не может дать PASS.
type PKind = 'UNSUPPORTED' | 'BLOCKING' | 'WARNING';

const ПРОБЛЕМА_КЛАССЫ: [string, PKind][] = [
  ['после INSERT INTO нет имени таблицы', 'BLOCKING'],
  ['нет списка колонок', 'BLOCKING'],
  ['не закрыт список колонок', 'BLOCKING'],
  ['DEFAULT VALUES', 'UNSUPPORTED'],
  ['незакрытая строка VALUES', 'BLOCKING'],
  ['колонок ', 'BLOCKING'],
  ['VALUES без строк', 'BLOCKING'],
  ['INSERT … SELECT', 'UNSUPPORTED'],
  ['не найдено VALUES', 'UNSUPPORTED'],
  ['предупреждение: значение', 'WARNING'],
  ['INSERT найден текстом, но не разобран', 'UNSUPPORTED'],
  ['незакрытый строковый литерал', 'BLOCKING'],
  ['незакрытый блочный комментарий', 'BLOCKING'],
  ['незакрытая dollar-quoted', 'BLOCKING'],
  ['незакрытый quoted-идентификатор', 'BLOCKING'],
];

export function kindOf(problem: string): PKind | 'UNKNOWN' {
  for (const [prefix, kind] of ПРОБЛЕМА_КЛАССЫ) if (problem.includes(prefix)) return kind;
  return 'UNKNOWN';
}

/** Итоговый статус файла с учётом полноты разбора. */
export function fileStatus(
  lexProblems: string[], stmtProblems: string[], inserts: number, insertsInText = inserts,
): 'PASS' | 'PASS_WITH_WARNINGS' | 'NOT_VERIFIABLE' {
  if (lexProblems.length) return 'NOT_VERIFIABLE';
  if (insertsInText > inserts) return 'NOT_VERIFIABLE'; // часть INSERT не разобрана
  const kinds = stmtProblems.map(kindOf);
  if (kinds.some((k) => k === 'UNKNOWN' || k === 'BLOCKING' || k === 'UNSUPPORTED')) return 'NOT_VERIFIABLE';
  if (kinds.some((k) => k === 'WARNING')) return 'PASS_WITH_WARNINGS';
  return 'PASS';
}

/** Самотесты классификации (искусственные данные, исходные файлы не затрагиваются). */
export function fileStatusSelfTest(): { passed: number; failed: string[] } {
  const cases: [string, string[], string[], number, number, string][] = [
    ['чистый файл с INSERT', [], [], 1, 1, 'PASS'],
    ['нет списка колонок', [], ['нет списка колонок — сопоставление значений колонкам невозможно'], 1, 1, 'NOT_VERIFIABLE'],
    ['несовпадение колонок и значений', [], ['колонок 2, значений 1 (строка 3)'], 1, 1, 'NOT_VERIFIABLE'],
    ['DEFAULT VALUES', [], ['DEFAULT VALUES — разбор не поддерживается'], 1, 1, 'NOT_VERIFIABLE'],
    ['INSERT SELECT', [], ['INSERT … SELECT: значения формируются запросом, позиционный разбор не выполняется'], 1, 1, 'NOT_VERIFIABLE'],
    ['незакрытая строка', ['строка 2: незакрытый строковый литерал'], [], 1, 1, 'NOT_VERIFIABLE'],
    ['незакрытый комментарий', ['строка 5: незакрытый блочный комментарий'], [], 1, 1, 'NOT_VERIFIABLE'],
    ['неподдерживаемая форма', [], ['не найдено VALUES — форма не поддерживается'], 1, 1, 'NOT_VERIFIABLE'],
    ['некритичное предупреждение', [], ['предупреждение: значение «now()» — выражение, а не литерал (позиция не проверяема)'], 1, 1, 'PASS_WITH_WARNINGS'],
    ['пустой файл без INSERT', [], [], 0, 0, 'PASS'],
    ['INSERT не удалось разобрать', [], ['INSERT найден текстом, но не разобран лексером — форма не поддерживается'], 0, 1, 'NOT_VERIFIABLE'],
    ['неизвестная ошибка', [], ['что-то новое и непонятное'], 1, 1, 'NOT_VERIFIABLE'],
  ];
  const failed: string[] = [];
  for (const [name, lex, stmt, ins, inText, want] of cases) {
    const got = fileStatus(lex, stmt, ins, inText);
    if (got !== want) failed.push(`${name}: получено ${got}, ожидалось ${want}`);
  }
  return { passed: cases.length - failed.length, failed };
}