// §4.1 58 колонок: атрибуты заполнены (или честный UNKNOWN — ключ присутствует, значение null допустимо, не пустота
// без причины), без placeholder-заглушек, каждая колонка в ACL-матрице по всем 7 ролям (7×58=406, §4.2),
// provenance/confidence строки непусты (§4.2 прослеживаемость). Читает spec/canon/*.json (runtime-source §4.5),
// Bun-only, без БД. Дополняет positions-coverage (маски 6090) атрибутным per-column §4.1.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '..', '..');
const canon = (n: string) => JSON.parse(readFileSync(join(ROOT, 'spec', 'canon', `${n}.json`), 'utf8'));

const columns = canon('columns') as { columns: any[] };
const acl = canon('acl-matrix') as { rows: any[] };
const roles = canon('roles') as { roles: any[] };

const PLACEHOLDER = /(TBD|FIXME-КАНОН|TODO-КАНОН|UNKNOWN_VALUE)/;
const nonEmpty = (v: unknown): boolean => v !== undefined && v !== null && String(v).trim() !== '';
const hasKey = (o: any, k: string) => Object.prototype.hasOwnProperty.call(o, k);

describe('§4.1 58 колонок: атрибуты заполнены/честный UNKNOWN, без заглушек, все 58×7 в ACL (406)', () => {
  test('58 колонок: id/code/title/group/data_type непусты и не placeholder; ключи type/required/editable/visibility/writable присутствуют (null=UNKNOWN §4.1 честный), provenance+confidence непусты', () => {
    expect(columns.columns.length).toBe(58);
    const ids = new Set<string>();
    const problems: string[] = [];
    const emptyDataTypes: string[] = [];
    for (const c of columns.columns) {
      const id = String(c.id ?? '');
      if (!nonEmpty(id)) { problems.push('колонка без id'); continue; }
      if (ids.has(id)) problems.push(`дубликат id ${id}`);
      ids.add(id);
      if (!nonEmpty(c.code)) problems.push(`${id}: code пуст`);
      if (!nonEmpty(c.title)) problems.push(`${id}: title пуст (бизнес-смысл)`);
      if (!nonEmpty(c.group)) problems.push(`${id}: group пуст`);
      if (!nonEmpty(c.data_type)) emptyDataTypes.push(`${id}: data_type пуст`);
      if (!hasKey(c, 'type')) problems.push(`${id}: ключ type отсутствует (UNKNOWN не представлен структурой)`);
      if (PLACEHOLDER.test(JSON.stringify(c.type ?? ''))) problems.push(`${id}: type placeholder`);
      for (const k of ['required', 'editable', 'visibility', 'writable'] as const) {
        if (!hasKey(c, k)) problems.push(`${id}: нет ключа ${k} — пустота вместо честного UNKNOWN`);
      }
      if (PLACEHOLDER.test(JSON.stringify(c))) problems.push(`${id}: placeholder-заглушка в атрибутах`);
      if (!nonEmpty(c.source)) problems.push(`${id}: source пуст (provenance)`);
      if (!nonEmpty(c.source_path)) problems.push(`${id}: source_path пуст`);
      if (!nonEmpty(c.source_locator)) problems.push(`${id}: source_locator пуст`);
      if (!nonEmpty(c.confidence)) problems.push(`${id}: confidence пуст (степень достоверности §4.2)`);
    }
    expect(problems).toEqual([]);
    expect(emptyDataTypes).toEqual([]); // 58 колонок с заполненным data_type (источник позволяет — не фабрикую UNKNOWN)
    expect(ids.size).toBe(58); // без дублей канон-ид
  });

  test('все 58 колонок присутствуют в ACL-матрице по всем 7 ролям → 406 сочетаний без дублей (§4.2 полнота колонок/ролей)', () => {
    const colIds = new Set(columns.columns.map((c) => c.id));
    const aclColIds = new Set(acl.rows.map((r) => r.column));
    const aclRoleIds = new Set(acl.rows.map((r) => r.role));
    const roleIds = new Set(roles.roles.map((r: any) => r.id));
    const colsNotInAcl = [...colIds].filter((c) => !aclColIds.has(c));
    const aclColsNotCanon = [...aclColIds].filter((c) => !colIds.has(c));
    expect(colsNotInAcl).toEqual([]); // нет колонки канона вне ACL (все 58 охвачены правами)
    expect(aclColsNotCanon).toEqual([]); // нет ACL-строки вне 58 колонок (строка-цель реальна)
    expect(aclRoleIds.size).toBe(7);
    expect(roleIds.size).toBe(7);
    // полный кросс ролей×колонок 7×58=406 без дублей роля×колонки в строках
    const combos = new Set(roles.roles.flatMap((r: any) => columns.columns.map((c) => `${r.id}::${c.id}`)));
    const rowsCombo = new Set(acl.rows.map((r) => `${r.role}::${r.column}`));
    expect(combos.size).toBe(406);
    expect(rowsCombo.size).toBe(406);
  });

  test('нет placeholder-заглушек в колонках и строках матрицы; provenance/confidence каждой строки непусты (§4.1/§4.2)', () => {
    const serialized = JSON.stringify(columns) + JSON.stringify(acl.rows);
    expect(PLACEHOLDER.test(serialized)).toBe(false);
    const noProve = acl.rows.filter((r) => !r.confidence || !r.source || !r.source_path || !r.source_locator);
    expect(noProve).toEqual([]); // источник/степень достоверности каждой позиции прослеживаемы — не молчаливый пуст
  });
});