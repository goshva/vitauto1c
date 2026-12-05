// §12.1 «Закрепить Bun в точной версии. Не latest для критических генераторов» —
// исполняемый гейт скромности/двуxбедежности версии Bun в контуре /proto и CI:
//  • `bun-version` на repo-root и `proto/.bun-version` существуют, непусты, точная semver (НЕ 'latest'/empty);
//  • значение совпадает с пином `oven-sh/setup-bun bun-version` в `.github/workflows/ci.yml`;
//  • `proto/package.json` скрипты не содержат 'latest' (везде точная версия/без плавающей ссылки).
// Bun-only static read, без БД. Детерминирован. Не ослабляет другие гейты.
import { describe, expect, test } from 'bun:test';
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ARCH = resolve(import.meta.dir, '..', '..'); // proto
const REPO = resolve(ARCH, '..'); // repo root
const CI = join(REPO, '.github', 'workflows', 'ci.yml');

function read(p: string): string { return readFileSync(p, 'utf8').trim(); }

describe('§12.1 Bun закреплён точной версией (не latest) — контур /proto и CI', () => {
  test('.bun-version на repo-root и proto существуют, непусты, точная semver (не latest/empty)', () => {
    const rootPin = join(REPO, '.bun-version');
    const protoPin = join(ARCH, '.bun-version');
    expect(existsSync(rootPin)).toBe(true);
    expect(existsSync(protoPin)).toBe(true);
    const rv = read(rootPin);
    const pv = read(protoPin);
    expect(rv.length).toBeGreaterThan(0);
    expect(pv.length).toBeGreaterThan(0);
    expect(rv.toLowerCase()).not.toBe('latest');
    expect(pv.toLowerCase()).not.toBe('latest');
    expect(/^\d+\.\d+\.\d+/.test(rv)).toBe(true); // точная semver, не range/latest
    expect(rv).toBe(pv); // root и proto — один пин
  });

  test('пин .bun-version совпадает с oven-sh/setup-bun bun-version в ci.yml (CI воспроизводим §12.1)', () => {
    const ci = read(CI);
    const m = ci.match(/bun-version:\s*['"]?(\d+\.\d+\.\d+)['"]?/);
    expect(m).not.toBeNull(); // ci.yml закрепляет точную версию
    const ciPin = m![1];
    const filePin = read(join(REPO, '.bun-version'));
    expect(ciPin).toBe(filePin); // CI и локаль — единый точный пин (воспроизводимость)
  });

  test('скрипты proto/package.json не ссылаются на latest/плавающие версии (единственный bun-контур §11.3/§17)', () => {
    const pkg = JSON.parse(read(join(ARCH, 'package.json'))) as { scripts?: Record<string, string> };
    const latestRefs = Object.entries(pkg.scripts ?? {}).filter(([, v]) => /\blatest\b/i.test(v));
    expect(latestRefs).toEqual([]); // нет плавающих 'latest' в обязательных командах
  });
});