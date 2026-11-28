/**
 * Безопасный читатель литералов JavaScript: объекты, массивы, строки, числа, boolean, null.
 *
 * НЕ исполняет код: рекурсивный спуск по тексту. Нужен потому, что `index.html` и
 * `process.html` объявляют данные литералами (`var COLUMNS = [...]`), а пакета `typescript`
 * в зависимостях proto/ нет — Compiler API недоступен.
 *
 * Неподдерживаемые конструкции (функции, spread, вычисляемые ключи) регистрируются
 * в `problems`, а не подменяются пустым значением: пустой результат должен быть ошибкой.
 */

export interface ReadResult<T> {
  value: T | null;
  problems: string[];
}

class Reader {
  private i = 0;

  readonly problems: string[] = [];

  constructor(private readonly src: string) {}

  private skip(): void {
    for (;;) {
      const c = this.src[this.i];
      if (c === ' ' || c === '\n' || c === '\r' || c === '\t') { this.i++; continue; }
      if (c === '/' && this.src[this.i + 1] === '/') {
        while (this.i < this.src.length && this.src[this.i] !== '\n') this.i++;
        continue;
      }
      return;
    }
  }

  private fail(what: string): never {
    this.problems.push(`${what} на позиции ${this.i}`);
    throw new Error(what);
  }

  /** Значение в текущей позиции. */
  value(): unknown {
    this.skip();
    const c = this.src[this.i];
    if (c === '{') return this.object();
    if (c === '[') return this.array();
    if (c === "'" || c === '"') return this.string();
    if (c === '-' || (c >= '0' && c <= '9')) return this.number();
    if (this.src.startsWith('true', this.i)) { this.i += 4; return true; }
    if (this.src.startsWith('false', this.i)) { this.i += 5; return false; }
    if (this.src.startsWith('null', this.i)) { this.i += 4; return null; }
    return this.fail(`неподдерживаемая конструкция «${c}»`);
  }

  private string(): string {
    const quote = this.src[this.i++]!;
    let out = '';
    while (this.i < this.src.length) {
      const c = this.src[this.i++]!;
      if (c === '\\') {
        const e = this.src[this.i++]!;
        out += e === 'n' ? '\n' : e === 't' ? '\t' : e;
        continue;
      }
      if (c === quote) return out;
      out += c;
    }
    return this.fail('незакрытая строка');
  }

  private number(): number {
    const start = this.i;
    if (this.src[this.i] === '-') this.i++;
    while (this.i < this.src.length && /[0-9.eE+-]/.test(this.src[this.i]!)) this.i++;
    const raw = this.src.slice(start, this.i);
    const n = Number(raw);
    if (Number.isNaN(n)) return this.fail(`не число «${raw}»`);
    return n;
  }

  private array(): unknown[] {
    this.i++; // [
    const out: unknown[] = [];
    for (;;) {
      this.skip();
      if (this.src[this.i] === ']') { this.i++; return out; }
      out.push(this.value());
      this.skip();
      if (this.src[this.i] === ',') { this.i++; continue; }
      if (this.src[this.i] === ']') { this.i++; return out; }
      return this.fail('ожидалась , или ]');
    }
  }

  private key(): string {
    this.skip();
    const c = this.src[this.i]!;
    if (c === "'" || c === '"') return this.string();
    const start = this.i;
    while (this.i < this.src.length && /[A-Za-z0-9_$]/.test(this.src[this.i]!)) this.i++;
    if (start === this.i) return this.fail('пустой ключ');
    return this.src.slice(start, this.i);
  }

  private object(): Record<string, unknown> {
    this.i++; // {
    const out: Record<string, unknown> = {};
    for (;;) {
      this.skip();
      if (this.src[this.i] === '}') { this.i++; return out; }
      if (this.src[this.i] === '.') return this.fail('spread в объекте не поддерживается');
      const k = this.key();
      this.skip();
      if (this.src[this.i] !== ':') return this.fail(`ожидалось : после ключа «${k}»`);
      this.i++;
      out[k] = this.value();
      this.skip();
      if (this.src[this.i] === ',') { this.i++; continue; }
      if (this.src[this.i] === '}') { this.i++; return out; }
      return this.fail('ожидалась , или }');
    }
  }

  at(): number { return this.i; }
  set(pos: number): void { this.i = pos; }
}

/** Находит `var|const|let NAME =` и читает литерал. */
export function readLiteral<T>(src: string, name: string): ReadResult<T> {
  const re = new RegExp(`(?:var|const|let)\\s+${name}\\s*=`, 'g');
  const m = re.exec(src);
  if (!m) return { value: null, problems: [`объявление ${name} не найдено`] };
  const r = new Reader(src);
  r.set(m.index + m[0].length);
  try {
    return { value: r.value() as T, problems: r.problems };
  } catch {
    return { value: null, problems: r.problems };
  }
}

/** Самотесты читателя: ошибочный вход должен давать problems, а не пустое значение. */
export function selfTest(): { passed: number; failed: string[] } {
  const cases: [string, unknown | 'FAIL'][] = [
    [`var X = ['a'];`, ['a']],
    [`var X = ["b"];`, ['b']],
    [`var X = ['a',];`, ['a']],
    [`var X = {a:{b:1}};`, { a: { b: 1 } }],
    [`var X = [[1,2]];`, [[1, 2]]],
    [`var X = ['a\\'b'];`, ["a'b"]],
    [`var X = ['{[]}'];`, ['{[]}']],
    [`var X = [true,false,null];`, [true, false, null]],
    [`var X = [-5];`, [-5]],
    [`var X = [[{id:'N1',next:[{to:'N2'}]}]];`, [[{ id: 'N1', next: [{ to: 'N2' }] }]]],
    [`var X = [1,2;`, 'FAIL'],
    [`var X = [()=>1];`, 'FAIL'],
    [`var X = [1];`, 'FAIL'],
  ];
  const failed: string[] = [];
  for (const [code, want] of cases) {
    const r = readLiteral(code, 'X');
    const ok = want === 'FAIL'
      ? r.value === null && r.problems.length > 0
      : JSON.stringify(r.value) === JSON.stringify(want);
    if (!ok) failed.push(`${code} → ${JSON.stringify(r.value)} (problems: ${r.problems.join('; ')})`);
  }
  return { passed: cases.length - failed.length, failed };
}
