// A4–A5 · ЛЕКСЕР SQL: токенизация с учётом строк, dollar-quoting и комментариев.
// Самостоятельный модуль: не зависит от разбора INSERT. SQL не выполняется.

export interface Token { quoted?: boolean; kind: 'string' | 'dollar' | 'ident' | 'number' | 'punct'; text: string; line: number }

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
      tokens[tokens.length - 1]!.quoted = true;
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



/**
 * Число конструкций INSERT INTO, найденных в ТОКЕНАХ.
 * Независимо от parseInserts(): соседняя пара идентификаторов insert + into,
 * без учёта регистра. Строки, dollar-quoted строки и комментарии в токены не попадают,
 * поэтому ложных срабатываний нет.
 */
export function countInsertInto(tokens: Token[]): number {
  let n = 0;
  for (let i = 0; i < tokens.length - 1; i++) {
    const a = tokens[i]!;
    const b = tokens[i + 1]!;
    if (a.kind === 'ident' && !a.quoted && a.text.toLowerCase() === 'insert'
        && b.kind === 'ident' && !b.quoted && b.text.toLowerCase() === 'into') n++;
  }
  return n;
}

/** Число настоящих ключевых слов INSERT (не quoted). Строки, dollar-quoted и комментарии в токены не попадают. */
export function countInsertKeywords(tokens: Token[]): number {
  let n = 0;
  for (const t of tokens) {
    if (t.kind === 'ident' && !t.quoted && t.text.toLowerCase() === 'insert') n++;
  }
  return n;
}