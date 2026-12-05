// §15 единый policy-layer (runtime) + §4.2 «роли» — детерминированная проверка реального
// `proto/src/domain/access.ts` по канону: (1) канон сохраняет 7 ролей (positions-coverage);
// (2) policy-механизм checkAccess/isAllowed НЕ бросает и возвращает string|null для ВСЕХ 7
// канон-ролей × 18 действий (126 сочетаний) — единый механизм прав Bun, без undefined/throw;
// (3) 5 продукт-ролей распознаются checkRole; (4) 4 канон-исторические роли (supplier/client/
// supply/chief_mechanic) в 5-ролевой runtime-модели получают явный «неизвестная роль» deny с
// причиной (не тихий undefined/throw) — задокументированное расхождение 5-vs-7 §90 (§2.5: состав
// ALLOWED для этих 4 ролей НЕ выдумывается — решение владельца; runtime честно отрицает).
// Bun-only (bun test), читает spec/canon/roles.json + src/domain/access.ts, без БД.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { checkAccess, checkRole, isAllowed, type Action } from '../../src/domain/access.ts';

const ROOT = resolve(import.meta.dir, '..', '..');
const canonRoles = (JSON.parse(readFileSync(join(ROOT, 'spec', 'canon', 'roles.json'), 'utf8')) as { roles: any[] }).roles.map((r) => r.id as string);

const ACTIONS: Action[] = [
  'dashboard.view', 'request.create', 'request.view', 'line.transition', 'receipt.create',
  'shipment.create', 'work.execute', 'stock.issue', 'fleet.edit', 'invoice.manage', 'data.delete',
  'purchase.create', 'return.create', 'audit.read', 'job.run', 'report.cost', 'process.assign',
  'work_order.history',
];
const APP_ROLES = ['admin', 'municipality', 'manager', 'mechanic', 'storekeeper'];
const CANON_ONLY_ROLES = canonRoles.filter((r) => !APP_ROLES.includes(r));

describe('§15 единый policy-layer (access.ts) + §4.2 роли — 126 сочетаний детерминировано, без throw/undefined', () => {
  test('канон сохраняет 7 ролей; runtime-модель знает 5 продукт-ролей', () => {
    expect(canonRoles.length).toBe(7); // §4 «все 7 ролей сохранены» (runtime-count отдельно)
    const known = APP_ROLES.filter((r) => checkRole(r) === null);
    expect(known).toEqual(APP_ROLES); // 5 продукт-ролей распознаются (не молчаливо)
  });

  test('policy не бросает и не отдаёт undefined ни для одной канон-роли × действие (7×18=126 сочетаний)', () => {
    let calls = 0;
    for (const role of canonRoles) {
      for (const action of ACTIONS) {
        let result: ReturnType<typeof checkAccess> | undefined;
        expect(() => { result = checkAccess(role, action); }).not.toThrow();
        expect(result !== undefined).toBe(true);
        expect(result === null || typeof result === 'string').toBe(true); // string|null — детерминированный ответ, не undefined
        calls++;
      }
    }
    expect(calls).toBe(canonRoles.length * ACTIONS.length); // 7×18=126 — полный кросс всех канон-ролей
  });

  test('5 продукт-ролей: isAllowed — boolean для всех действий; checkAccess(null-причина только когда не разрешено)', () => {
    for (const role of APP_ROLES) {
      for (const action of ACTIONS) {
        const allowed = isAllowed(role, action);
        expect(typeof allowed).toBe('boolean'); // не undefined/any — типизированный механизм §2.3
        const reason = checkAccess(role, action);
        expect(reason === null || typeof reason === 'string').toBe(true);
        expect(reason === null).toBe(allowed); // причина null ⇔ разрешено — consistency единой policy
      }
    }
  });

  test('4 канон-исторические роли (вне 5-ролевой runtime-модели) — явный deny с причиной, не throw/quiet-undefined (расхождение 5-vs-7 §90)', () => {
    expect(CANON_ONLY_ROLES.length).toBeGreaterThan(0); // канон действительно хранит >5 (pwa история)
    for (const role of CANON_ONLY_ROLES) {
      const roleProblem = checkRole(role);
      expect(roleProblem).not.toBeNull(); // явно «неизвестная роль», не молчаливое принятие
      expect(typeof roleProblem).toBe('string');
      for (const action of ACTIONS) {
        const r = checkAccess(role, action);
        expect(r === null || typeof r === 'string').toBe(true);
        expect(r).not.toBeNull(); // deny-с-причиной для всех 18 действий
        expect(typeof r === 'string' && r.includes(role)).toBe(true);
      }
    }
  });
});