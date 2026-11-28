// A4–A5 · РАЗБОР INSERT в SQL-сидах (SQL НЕ выполняется).
// Токенизация — в `sql-lexer.ts`, классификация — в `sql-status.ts` (реэкспорт ниже).

import { countInsertInto, countInsertKeywords, tokenize } from './sql-lexer.ts';
import type { Token } from './sql-lexer.ts';

export interface Stmt {
  file: string; line: number; table: string; columns: string[]; rows: string[][];
  onConflict: boolean; isSelect: boolean; problems: string[];
}
const isIdent = (t: Token | undefined, word: string): boolean =>
  !!t && t.kind === 'ident' && !t.quoted && t.text.toLowerCase() === word;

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
          // Значение собирается по ТОКЕНАМ до запятой или закрывающей скобки верхнего уровня.
          // Тип значения определяется по видам токенов, а не по тексту: скобка ВНУТРИ строкового
          // литерала не делает строку выражением (дефект I.5).
          let depth = 0;
          let v = '';
          let tokenCount = 0;
          let firstKind = '';
          let firstText = '';
          for (; i < tokens.length; i++) {
            const x = tokens[i]!;
            if (x.text === '(') depth++;
            if (x.text === ')') { if (depth === 0) break; depth--; }
            if (x.text === ',' && depth === 0) break;
            if (x.text === ';' && depth === 0) break;
            if (tokenCount === 0) { firstKind = x.kind; firstText = x.text; }
            tokenCount++;
            v += (v ? ' ' : '') + x.text;
          }
          const isLiteral = tokenCount === 1
            && (firstKind === 'string' || firstKind === 'dollar' || firstKind === 'number'
                || (firstKind === 'ident' && !tokens[i - 1]?.quoted && /^(null|true|false)$/i.test(firstText)));
          // Значение-выражение (now(), coalesce(...), идентификатор) — НЕ литерал:
          // позиционная проверка такого значения невозможна, но и молчание недопустимо.
          if (!isLiteral) {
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
  // Ключевое слово INSERT без следующего INTO — некорректная конструкция:
  // файл не может получить PASS (фикстура 5.6). Контекст определяется ПО ТОКЕНАМ.
  if (countInsertKeywords(tokens) > countInsertInto(tokens)) {
    out.push({
      file, table: '?', columns: [], rows: [], onConflict: false, isSelect: false,
      line: tokens.find((t) => t.kind === 'ident' && !t.quoted && t.text.toLowerCase() === 'insert')?.line ?? 1,
      problems: ['INSERT без INTO — форма не поддерживается'],
    });
  }
  attachLex();
  // Наличие INSERT определяется ТОЛЬКО по токенам лексера (дефект I.5: раньше слово
  // в комментарии давало ложную диагностическую запись).
  if (lexProblems.length === 0 && out.length === 0 && countInsertInto(tokens) > 0) {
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

// Реэкспорт для совместимости прежних запусков (реализаций здесь нет).
export { tokenize, countInsertInto, countInsertKeywords } from './sql-lexer.ts';
export type { Token } from './sql-lexer.ts';
export { kindOf, fileStatus, fileStatusSelfTest } from './sql-status.ts';
export type { PKind } from './sql-status.ts';
