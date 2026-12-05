// §4.2/§15 покрытие всех позиций ACL «Роль×Столбец×Статус» (6090) из канона —
// параметризованная проверка полноты/непустоты/алфавита/provenance, НЕ семантики прав
// (§4.2: одинаковые символы НЕ объявляются одинаковыми правами — семантика '+', 'c', '.'
// задаётся исходным локатором source_locator; здесь проверяется только исчерпанность,
// длина 15 на строку, non-empty и попадание в задокументированный алфавит {'+', '.', 'c', '-'}).
// Bun-only (bun test), читает spec/canon/*.json (единственный source of truth §4.5), без БД.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '..', '..');
const canon = (n: string) => JSON.parse(readFileSync(join(ROOT, 'spec', 'canon', `${n}.json`), 'utf8'));

const acl = canon('acl-matrix') as { rows: any[] };
const roles = canon('roles') as { roles: any[] };
const columns = canon('columns') as { columns: any[] };
// роли/колонки в каноне — объекты {id, title, source, ...}; строка-ключ роли — .id
const roleIds = roles.roles.map((r: any) => r.id as string);
const colIds = columns.columns.map((c: any) => c.id as string);

const ALLOWED_ALPHABET = new Set(['+', '.', 'c', '-']);

describe('§4.2 матрица ACL канона — полная и не содержит молчаливых UNKNOWN/пустот', () => {
  test(`406 комбинаций Роль×Столбец = роли(7)×колонки(58); каждая строка — статус-маска длиной 15`, () => {
    expect(acl.rows.length).toBe(roleIds.length * colIds.length); // 406
    expect(acl.rows.length).toBe(406);
    for (const row of acl.rows) expect(row.rights_mask.length).toBe(15);
  });

  test(`6090 позиций Роль×Столбец×Статус исчерпывающе определены (полный кросс ролей×колонок, без пропусков/дублей)`, () => {
    const combos = new Set(roleIds.flatMap((r) => colIds.map((c) => `${r}::${c}`))); // полный кросс 7×58
    const rows = new Set(acl.rows.map((row) => `${row.role}::${row.column}`));
    expect(combos.size).toBe(406);
    expect(rows.size).toBe(406); // нет дублей Роль×Столбец
    expect(rows).toEqual(combos); // ни одной потерянной/лишней комбинации → 406×15 = 6090 позиций определены
    let positions = 0;
    for (const row of acl.rows) {
      expect(String(row.rights_mask ?? '')).not.toBe('');
      expect(row.rights_mask.length).toBe(15);
      for (const ch of String(row.rights_mask)) {
        expect(ALLOWED_ALPHABET.has(ch)).toBe(true); // алфавит, не семантика (§4.2)
        positions++;
      }
    }
    expect(positions).toBe(6090);
  });

  test('алфавит валиден для всех строк; provenance (источник/локатор/материал) непуст — каждая позиция прослеживаема', () => {
    expect(acl.rows.every((row) => row.alphabet_valid === true)).toBe(true);
    expect(acl.rows.filter((row) => !row.source || !row.source_path || !row.source_locator)).toEqual([]);
    const allConf = new Set(acl.rows.map((r) => r.confidence));
    expect(allConf.has('') || allConf.has(undefined as any)).toBe(false); // нет молчаливого UNKNOWN-пустого
  });

  test('маски не содержат выдуманных символов (алфавит канона {+, ., c, -}); семантику символов не приравниваем', () => {
    const actual = new Set<string>();
    for (const row of acl.rows) for (const ch of String(row.rights_mask)) actual.add(ch);
    // §4.2 «не выдумывать значения»: каждый используемый символ обязан входить в задокументированный
    // алфавит {+, ., c, -}; НЕ утверждаем точный набор (если канон легитимно использует '-' — это
    // задокументированный символ, не дефект). Строгую семантику '+', 'c', '.' к правам НЕ приравниваем.
    for (const ch of actual) expect(ALLOWED_ALPHABET.has(ch)).toBe(true);
    expect(actual.size).toBeGreaterThan(0);
  });
});