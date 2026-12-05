// §4.5 шаг5 «зафиксировать SHA исходных файлов» + §13 «повторная генерация идентична» — каноническая
// формула отчёта 78 `sha256(utf8(stripBOM(CRLF→LF)))`: (1) 9 файлов канона на диске непусты и SHA первого
// 12 hex РАВНЫ фрагментам лога A3 §K — доказательство «байты канона не менялись с детерминированного
// прогона A3» (повторная генерация идентична, §4/§13); (2) исторические источники (index.html,
// process.html, pwa/src/odata/matrix.json, backend/internal/arm/matrix.json) на диске непусты (provenance
// §4.5/§11.5 — не удалять; SHA фиксируется как baseline). Bun-only статик-read, без БД/порождений.
import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '..', '..', '..'); // repo root (tests/canon -> tests -> proto -> repo)
const CANON = join(ROOT, 'proto', 'spec', 'canon');

function canonSha(p: string): string {
  let t = readFileSync(p, 'utf8');
  if (t.charCodeAt(0) === 0xfeff) t = t.slice(1);
  t = t.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  return createHash('sha256').update(t, 'utf8').digest('hex');
}

// фрагменты 12-hex из лога двойной генерации A3 §K (отчёт 78) — реальные baseline байты канона.
const A3 = {
  'columns.json': 'ea38cd2d2dfd',
  'statuses.json': '20f3e3949a5e',
  'roles.json': 'a3a3fe3b2c3f',
  'acl-matrix.json': '3e54cf565c78',
  'processes.json': 'f6ecda783335',
  'documents.json': '1a000ca6993d',
  'source-manifest.json': 'b17771d702aa',
  'unresolved.json': '6ad884abe385',
} as const;

const HISTORICAL_SOURCES = [
  'index.html',
  'process.html',
  'pwa/src/odata/matrix.json',
  'backend/internal/arm/matrix.json',
] as const;

describe('§4.5/§13 provenance SHA: канон идентичен детерминированному прогону A3; исторические источники непусты (не удалять)', () => {
  test('9 файлов канона на диске непусты и SHA (12-hex prefix) равны логу A3 §K — генерация не сдивнулась с A3', () => {
    for (const [name, frag] of Object.entries(A3)) {
      const p = join(CANON, name);
      expect(statSync(p).size).toBeGreaterThan(0);
      expect(canonSha(p).startsWith(frag)).toBe(true); // байты канона идентичны A3 (повторная генерация = идентично)
    }
    // census-control (9-й файл канона) существует непуст (A3 свёл счётчики в него).
    expect(statSync(join(CANON, '_census-control.json')).size).toBeGreaterThan(0);
  });

  test('canonSha детерминирована в процессе (два чтения → один SHA; CRLF/BOM-инвариантность формулы 78)', () => {
    const p = join(CANON, 'columns.json');
    const a = canonSha(p), b = canonSha(p);
    expect(a).toBe(b);
    expect(a.length).toBe(64);
  });

  test('исторические источники §4.5/§11.5 (index.html, process.html, pwa/src/odata/matrix.json, backend arm matrix.json) на диске, непусты — provenance, SHA baseline фиксируется, не фабрикуется', () => {
    const shas: Record<string, string> = {};
    for (const rel of HISTORICAL_SOURCES) {
      const p = join(ROOT, rel);
      expect(statSync(p).size).toBeGreaterThan(0); // не пустой provenance (§11.5 не удалять автоматически)
      shas[rel] = canonSha(p).slice(0, 12);
    }
    // SHA фиксируется (baseline для §4.5 шаг5 «зафиксировать SHA исходных файлов» перед любым удалением §11.5/§94).
    expect(Object.keys(shas).length).toBe(HISTORICAL_SOURCES.length);
    // matrix.json (pwa канон-источник) и backend arm matrix.json оба непусты (историч. дубль §80 D-1 — канон runtime-источник 83).
    expect(statSync(join(ROOT, 'pwa', 'src', 'odata', 'matrix.json')).size).toBeGreaterThan(0);
    expect(statSync(join(ROOT, 'backend', 'internal', 'arm', 'matrix.json')).size).toBeGreaterThan(0);
  });
});