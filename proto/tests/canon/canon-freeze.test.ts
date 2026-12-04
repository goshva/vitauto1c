import { test, expect } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dir, "../../..");
const RD = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const JR = (p) => JSON.parse(RD(path.join('proto', 'spec', 'canon', p)));

const census = JR('_census-control.json');
const cColumns = JR('columns.json').columns;
const cRoles = JR('roles.json').roles;
const cStatuses = JR('statuses.json').statuses;
const cAcl = JR('acl-matrix.json').rows;
const cProc = JR('processes.json');
const cDocs = JR('documents.json').documents;
const cUnres = JR('unresolved.json').records;
const cManifest = JR('source-manifest.json');

function idCountBetween(src, start, end) {
  const s = src.indexOf(start), e = src.indexOf(end, s > 0 ? s : 0);
  if (s < 0 || e < 0 || e <= s) return -1;
  const m = src.slice(s + start.length, e).match(/id:'([^']+)'/g);
  return m ? new Set(m.map((x) => x.slice(4, -1))).size : -1;
}

const mx = JSON.parse(RD('pwa/src/odata/matrix.json'));
const mxRoles = Object.keys(mx.roles || {});
const mxStatuses = Array.isArray(mx.statuses) ? mx.statuses.length : -1;
const idxColumns = idCountBetween(RD('index.html'), 'var COLUMNS = [', '];');
const procNodes = idCountBetween(RD('process.html'), 'var NODES = [', '];');

test('канон: 8 JSON-файлов парсятся и структурно не пустые', () => {
  for (const v of [census, cColumns, cRoles, cStatuses, cAcl, cProc, cDocs, cUnres, cManifest]) expect(typeof v).toBe('object');
  expect(cColumns.length).toBeGreaterThan(0);
  expect(cRoles.length).toBeGreaterThan(0);
  expect(cProc.nodes.length).toBeGreaterThan(0);
});

test('канон: id колонок уникальны (дубликаты обнаруживаются)', () => {
  const ids = cColumns.map((c) => c.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(cColumns.map((c) => c.id).filter((i) => i === 'extra_flag').length).toBe(1);
});

test('канон: роли 7 уникальны, supply подтверждён в источнике', () => {
  const ids = cRoles.map((r) => r.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.length).toBe(7);
  expect(ids).toContain('supply');
  expect(mxRoles).toContain('supply');
});

test('канон: 15 статусов, уникальный перечень', () => {
  const ids = cStatuses.map((s) => s.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.length).toBe(15);
});

test('канон: 46 узлов процесса, id уникальны, связи разрешаются или пустые', () => {
  expect(cProc.nodes.length).toBe(46);
  const ids = new Set(cProc.nodes.map((n) => n.id));
  expect(ids.size).toBe(46);
  for (const n of cProc.nodes) for (const edge of (n.edges || [])) expect(ids.has(edge)).toBe(true);
  expect(cProc.zones.length).toBe(13);
});

test('канон: ACL — роли/колонки существуют, маски 15-статусов', () => {
  const roleIds = new Set(cRoles.map((r) => r.id));
  const colIds = new Set(cColumns.map((c) => c.id));
  for (const row of cAcl) {
    expect(roleIds.has(row.role)).toBe(true);
    expect(colIds.has(row.column)).toBe(true);
    expect(typeof row.rights_mask).toBe('string');
    expect(row.rights_mask.length).toBeGreaterThan(0);
    // маски согласованы со счётчиком статусов строки (если источники дают маску ниже 15 — это предмет unresolved, не подгоняем)
    expect(row.status_count).toBe(row.rights_mask.length);
  }
  expect(cAcl.length).toBeGreaterThan(0);
});

test('канон: контрольные числа сверены с НЕЗАВИСИМЫМ пересчётом источников (не подгонка)', () => {
  expect(mxRoles.length).toBe(census.roles);
  expect(mxStatuses).toBe(census.statuses);
  expect(idxColumns).toBe(census.columns);
  expect(procNodes).toBe(census.nodes);
  expect(census.columns).toBe(cColumns.length);
  expect(census.roles).toBe(cRoles.length);
  expect(census.statuses).toBe(cStatuses.length);
  expect(census.nodes).toBe(cProc.nodes.length);
  if (idxColumns !== census.columns) console.log('MISMATCH COLUMNS control=' + census.columns + ' independent=' + idxColumns);
  if (procNodes !== census.nodes) console.log('MISMATCH NODES control=' + census.nodes + ' independent=' + procNodes);
  expect(cManifest.extraction_control.columns).toBe(cColumns.length);
  expect(cManifest.extraction_control.nodes).toBe(cProc.nodes.length);
});

test('канон: extra_flag — полноценная колонка реестра источников, 58-й элемент', () => {
  const ef = cColumns.find((c) => c.id === 'extra_flag');
  expect(ef).toBeDefined();
  if (!ef) return;
  expect(ef.group).toBe('comment');
  expect(ef.type).toBe('bool');
  expect(ef.confidence).toBe('EXPLICIT');
  expect(RD('index.html').includes("id:'extra_flag'")).toBe(true);
  expect(RD('pwa/src/odata/matrix.json').match(/extra_flag/g).length).toBeGreaterThanOrEqual(7);
  expect(census.columns).toBe(58);
});

test('канон: значения — только явного происхождения, никаких INFERRED/UNKNOWN как фактов', () => {
  const allowed = new Set(['EXPLICIT', 'DERIVED']);
  for (const c of cColumns) expect(allowed.has(c.confidence)).toBe(true);
  for (const r of cRoles) expect(allowed.has(r.confidence)).toBe(true);
  for (const s of cStatuses) expect(allowed.has(s.confidence)).toBe(true);
  for (const n of cProc.nodes) expect(allowed.has(n.confidence)).toBe(true);
});

test('канон: реестр документов не пуст, жизненный цикл не выдуман (UNKNOWN, не false/запрет)', () => {
  expect(cDocs.length).toBeGreaterThan(0);
  for (const d of cDocs) {
    expect(d.confidence).toBe('EXPLICIT');
    expect(d.lifecycle).toBe('UNKNOWN');
  }
});

test('канон: противоречия/неопределённости зафиксированы в unresolved (не подменены значениями)', () => {
  const raw = RD(path.join('proto', 'spec', 'canon', 'unresolved.json'));
  const parsed = JSON.parse(raw);
  const recs = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.records) ? parsed.records : []);
  console.log('unresolved records=' + recs.length);
  expect(recs.length).toBeGreaterThanOrEqual(1);
  const allowed = new Set(['RESOLVED', 'UNRESOLVED', 'HISTORICAL', 'NEEDS_OWNER_DECISION', 'GENERATOR_DEFECT', 'SOURCE_DEFECT', 'DERIVED']);
  let bad = 0; const leftover: string[] = [];
  for (const r of recs) { const s = r && typeof r === 'object' ? r.status : String(r); if (!allowed.has(s)) { bad++; leftover.push(s); } }
  if (bad > 0) console.log('unresolved bad-status tokens:', leftover.join(','));
  expect(bad).toBe(0);
  expect(recs.some((r) => r && r.status === 'UNKNOWN')).toBe(true);
});

test('канон: воспроизводимость — повторный прогон инструмента не меняет артефакты', () => {
  const canonDir = path.join(ROOT, 'proto', 'spec', 'canon');
  const files = fs.readdirSync(canonDir).filter((f) => f.endsWith('.json') && f !== '_census-control.json');
  const h = (s: string) => { const c = new Bun.Crypto.Hash('sha256'); c.update(fs.readFileSync(path.join(canonDir, s))); return c.digest('hex'); };
  const before = Object.fromEntries(files.map((f) => [f, h(f)]));
  const proc = Bun.spawnSync(['node', 'spec/canon/tools/produce-canon.mjs'], { cwd: ROOT });
  console.log('produce exit=' + proc.exitCode + ' stderr=' + (proc.stderr || Buffer.from([])).toString().slice(0, 200));
  const after = Object.fromEntries(files.map((f) => [f, h(f)]));
  const changed = files.filter((f) => before[f] !== after[f]);
  if (changed.length) console.log('NON-DETERMINISTIC canon files (diagnostics):', changed.join(', '));
  expect(changed.length).toBe(0);
});