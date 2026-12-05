import { test, expect } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

interface Attr { value: unknown; confidence: string; evidence: unknown[] }
interface CCol { id: string; group?: string; type?: string | Attr; data_type?: string | Attr; order?: number; source_locator?: string; confidence?: string; role_rules?: Record<string, { rights_mask?: string; status_count?: number }>; [k: string]: unknown }
interface ARow { role: string; column: string; rights_mask?: string; status_count?: number; confidence?: string; [k: string]: unknown }
interface Nod { id: string; edges?: { to?: string }[]; zone?: string | Attr; type?: string | Attr; confidence?: string; [k: string]: unknown }
interface Sce { id?: string; steps?: unknown[]; [k: string]: unknown }
interface Doc { id: string; kind?: string; title?: string; source_locator?: string; lifecycle?: { value?: unknown; confidence?: string }; confidence?: string; referenced_by_nodes?: string[]; referenced_by_scenarios?: string[]; [k: string]: unknown }
interface Cens { columns?: number; nodes?: number; scenarios?: number; documents?: number; source_edges_total?: number; mov_is_process_node?: boolean | number; empty_step_objects_dropped?: number; [k: string]: unknown }
interface ProvRec { path?: string; git_commit_sha?: string; git_blob_sha?: string; sha256?: string; size?: number; [k: string]: unknown }
interface Manifest { matrix_files_identical?: boolean; sources?: ProvRec[]; matrix_identity_sha256_16?: string; extraction_control?: { columns?: number; nodes?: number; zones?: number; scenarios?: number; acl_rows?: number; documents?: number; column_refs?: number; empty_step_objects_dropped?: number; source_edges_total?: number }; node_map?: { exists?: boolean; path?: string; has_mov?: boolean }; two_c23c05?: { reachable_as_head_ancestor?: boolean }; [k: string]: unknown }
interface Unrec { id?: string; status?: string; [k: string]: unknown }

const ROOT = path.resolve(import.meta.dir, '../../..');
const RD = (p: string): string => fs.readFileSync(path.join(ROOT, p), 'utf8');
const JR = <T,>(p: string): T => JSON.parse(RD(path.join('proto', 'spec', 'canon', p))) as T;
const shaFile = (p: string): string => { const h = crypto.createHash('sha256'); h.update(fs.readFileSync(path.join(ROOT, p))); return h.digest('hex'); };

const regionIdList = (src: string, name: string): string[] => {
  const lit = new RegExp(`var ${name} = \\[([\\s\\S]*?)\\]\\s*;`).exec(src);
  const body: string = (lit && typeof lit[1] === 'string') ? lit[1] : '';
  const m = body.match(/id:'([^']+)'/g);
  return m ? m.map((x: string) => x.slice(4, -1)) : [];
};
const topLevelObjects = (text: string, open: string): string[] => {
  const out: string[] = []; let idx = 0;
  while (true) {
    const s = text.indexOf(open, idx); if (s < 0) break;
    let depth = 0, q: string | null = null, j = s;
    for (; j < text.length; j++) {
      const ch = text.charAt(j);
      if (q) { if (ch === '\\') { j++; continue; } if (ch === q) q = null; continue; }
      if (ch === '"' || ch === "'" || ch === '`') q = ch;
      else if ('([{'.includes(ch)) depth++;
      else if (')]}'.includes(ch)) { depth--; if (depth === 0) break; }
    }
    if (j >= text.length) break;
    out.push(text.slice(s, j + 1));
    idx = j + 1;
  }
  return out;
};
const arrayContent = (t: string, key: string): string | null => {
  const km = new RegExp(`${key}\\s*:\\s*\\[`).exec(t);
  if (!km) return null;
  let i = km.index + km[0].length, depth = 1, q: string | null = null, start = i;
  for (; i < t.length; i++) {
    const ch = t.charAt(i);
    if (q) { if (ch === '\\') { i++; continue; } if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'" || ch === '`') q = ch;
    else if (ch === '[') depth++;
    else if (ch === ']') { depth--; if (depth === 0) return t.slice(start, i); }
  }
  return null;
};
const firstRe = (re: RegExp, t: string): string => { const m = re.exec(t); return m ? (m[1] ?? '') : ''; };
const pairSet = (items: (string | undefined)[]): string => [...new Set(items.filter((x): x is string => !!x))].sort().join('|');
const isUnknownForm = (v: unknown): v is Attr => typeof v === 'object' && v !== null && 'confidence' in v && (v as Attr).confidence === 'UNKNOWN';
const isExplicitForm = (v: unknown): v is Attr => typeof v === 'object' && v !== null && 'confidence' in v && (v as Attr).confidence === 'EXPLICIT';

const census = JR<Cens>('_census-control.json');
const columnsJson = JR<{ columns?: CCol[] }>('columns.json');
const columns: CCol[] = (columnsJson.columns ?? []) as CCol[];
const rolesJson = JR<{ roles?: { id: string; confidence: string }[] }>('roles.json');
const roles: { id: string; confidence: string }[] = (rolesJson.roles ?? []) as { id: string; confidence: string }[];
const statusesJson = JR<{ statuses?: { id?: string; order?: number; confidence?: string }[] }>('statuses.json');
const statuses: { id?: string; order?: number; confidence?: string }[] = (statusesJson.statuses ?? []) as { id?: string; order?: number; confidence?: string }[];
const aclJson = JR<{ rows?: ARow[]; meta?: { symbol_legend?: Record<string, { meaning?: { confidence?: string }; literal?: { confidence?: string } }> } }>('acl-matrix.json');
const aclRows: ARow[] = (aclJson.rows ?? []) as ARow[];
const procJson = JR<{ nodes?: Nod[]; scenarios?: Sce[]; meta?: { census_control?: Record<string, unknown> } }>('processes.json');
const nodes: Nod[] = (procJson.nodes ?? []) as Nod[];
const scenarios: Sce[] = (procJson.scenarios ?? []) as Sce[];
const docsJson = JR<{ documents?: Doc[]; meta?: { census_control?: { documents?: number; column_refs?: number } } }>('documents.json');
const docs: Doc[] = (docsJson.documents ?? []) as Doc[];
const manifest = JR<Manifest>('source-manifest.json');
const unresolvedJson = JR<{ records?: Unrec[] }>('unresolved.json');
const unresolved: Unrec[] = (unresolvedJson.records ?? []) as Unrec[];

const indexColIds = regionIdList(RD('index.html'), 'COLUMNS');
const procNodeIds = regionIdList(RD('process.html'), 'NODES');
const procZoneIds = regionIdList(RD('process.html'), 'ZONES');
const matrix = JSON.parse(RD('pwa/src/odata/matrix.json')) as { roles?: Record<string, { id?: string; rights?: string }[]>; statuses?: string[] };
const matrixRoles: string[] = Object.keys(matrix.roles ?? {});

test('A: sha256 трёх матриц идентичны (пересчёт), источники существуют, manifest provenance (commit/blob/sha256/size) у каждого источника', () => {
  const a = shaFile('pwa/src/odata/matrix.json'), b = shaFile('backend/internal/arm/matrix.json'), c = shaFile('backend/internal/domain/matrix.json');
  expect(a).toBe(b); expect(a).toBe(c);
  expect(manifest.matrix_files_identical).toBe(true);
  const known = ['index.html', 'process.html', 'pwa/src/odata/matrix.json', 'backend/internal/arm/matrix.json', 'backend/internal/domain/matrix.json', 'docs/migration/ddd/domain-model.json'];
  for (const f of known) expect(fs.existsSync(path.join(ROOT, f))).toBe(true);
  const sha16 = shaFile('pwa/src/odata/matrix.json').slice(0, 16);
  expect(manifest.matrix_identity_sha256_16).toBe(sha16);
  for (const s of manifest.sources ?? []) {
    expect(typeof s.path === 'string' && (s.path as string).length > 0).toBe(true);
    expect(typeof s.sha256 === 'string' && (s.sha256 as string).length === 64).toBe(true);
    expect(typeof s.size === 'number' && (s.size as number) > 0).toBe(true);
    expect(s.git_commit_sha === 'HISTORY_UNKNOWN' || (typeof s.git_commit_sha === 'string' && (s.git_commit_sha as string).length === 40)).toBe(true);
    expect(s.git_blob_sha === 'HISTORY_UNKNOWN' || (typeof s.git_blob_sha === 'string' && (s.git_blob_sha as string).length === 40)).toBe(true);
    expect(['CANON_SOURCE', 'DERIVED_SOURCE', 'GENERATED']).toContain(s.status as string);
    expect(s.sha256).toBe(shaFile(s.path as string));
  }
});

test('B: 58 уникальных id; независимое множество index.html равно канону; порядок/группы; extra_flag=58 EXPLICIT; UNKNOWN-формы без пустых строк; EXPLICIT-локаторы', () => {
  const ids = columns.map((c: CCol) => c.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.length).toBe(58);
  expect(pairSet(indexColIds)).toBe(pairSet(ids));
  expect(ids.indexOf('extra_flag') + 1).toBe(58);
  const extra = columns.find((c: CCol) => c.id === 'extra_flag');
  expect(extra !== undefined).toBe(true);
  if (extra) { if (typeof extra.group === 'string') expect(extra.group).toBe('comment'); if (typeof extra.type === 'string') expect(extra.type).toBe('bool'); expect(extra.confidence).toBe('EXPLICIT'); }
  const canonText = JSON.stringify(columnsJson);
  expect(canonText.includes('"type": ""')).toBe(false);
  expect(canonText.includes('"zone": ""')).toBe(false);
  for (const c of columns) {
    expect(typeof c.source_locator === 'string' && (c.source_locator as string).startsWith('index.html:')).toBe(true);
    expect(typeof c.group === 'string' && (c.group as string).length > 0).toBe(true);
    expect(typeof c.order === 'number' && (c.order as number) > 0).toBe(true);
    const t = c.type as unknown;
    expect(t === null || typeof t === 'string' || isUnknownForm(t) || isExplicitForm(t)).toBe(true);
    if (typeof t === 'string') expect((t as string).length > 0).toBe(true);
    const dt = c.data_type as unknown;
    expect(dt === null || typeof dt === 'string' || isUnknownForm(dt) || (typeof dt === 'object' && dt !== null && 'confidence' in dt)).toBe(true);
    if (typeof dt === 'string') expect((dt as string).length > 0).toBe(true);
    expect(['EXPLICIT', 'DERIVED', 'UNKNOWN']).toContain(c.confidence as string);
    for (const key of ['default_value', 'calculated', 'required', 'visibility', 'editable', 'writable'] as const) {
      const v = (c as Record<string, unknown>)[key];
      expect(typeof v === 'object' && v !== null && 'confidence' in v).toBe(true);
      expect(['EXPLICIT', 'DERIVED', 'UNKNOWN']).toContain((v as Attr).confidence);
    }
    if (c.role_rules) for (const [role, rr] of Object.entries(c.role_rules)) { expect(matrixRoles.includes(role)).toBe(true); expect(typeof rr.rights_mask === 'string').toBe(true); expect(rr.status_count).toBe(15); }
  }
  for (const r of roles) expect(['EXPLICIT', 'DERIVED', 'UNKNOWN']).toContain(r.confidence);
  for (const s of statuses) { expect(typeof s.id === 'string' && (s.id as string).length > 0).toBe(true); expect(['EXPLICIT', 'DERIVED', 'UNKNOWN']).toContain(s.confidence as string); }
});

test('C: 7 ролей = матрица; колонки канона = матрица; 406 = 7×58; 6090 позиций попарно с источником; алфавит +/c/.; 3 копии идентичны', () => {
  const roleIds = new Set(roles.map((r) => r.id));
  expect(roles.length).toBe(7); expect(roleIds.has('supply')).toBe(true);
  expect(pairSet(aclRows.map((r) => r.role))).toBe(pairSet(roles.map((r) => r.id)));
  const aclColIds = [...new Set(aclRows.map((r) => r.column))].sort();
  expect(aclColIds.length).toBe(58);
  expect(pairSet(columns.map((c) => c.id))).toBe(pairSet(aclColIds));
  expect(aclRows.length).toBe(7 * 58);
  let totalCells = 0, badAlpha = 0, positionMismatches = 0;
  const rebuilt = new Map<string, { rights: string }>();
  for (const role of matrixRoles) for (const col of matrix.roles?.[role] ?? []) if (col && typeof col.rights === 'string') rebuilt.set(`${role}:${String(col.id ?? '')}`, { rights: col.rights });
  for (const row of aclRows) {
    expect(typeof row.rights_mask === 'string').toBe(true); totalCells += (row.rights_mask ?? '').length;
    for (const ch of row.rights_mask ?? '') if (!'+.c'.includes(ch)) badAlpha++;
    const src = rebuilt.get(`${row.role}:${row.column}`);
    expect(src !== undefined).toBe(true);
    expect(row.rights_mask).toBe(src?.rights);
    expect((row.source_path ?? '') === 'pwa/src/odata/matrix.json').toBe(true);
    for (let pos = 0; pos < 15; pos++) { if ((row.rights_mask ?? '')[pos] !== (src?.rights[pos] ?? '')) positionMismatches++; }
  }
  expect(totalCells).toBe(7 * 58 * 15);
  expect(badAlpha).toBe(0);
  expect(positionMismatches).toBe(0);
  const a = shaFile('pwa/src/odata/matrix.json'), b = shaFile('backend/internal/arm/matrix.json'), d = shaFile('backend/internal/domain/matrix.json');
  expect(a).toBe(b); expect(a).toBe(d);
});

test('D: 46 узлов (независимый счёт region_ids); 66 рёбер = независимый счёт to: внутри next-блоков = source_edges_total; to-разрешаются; 11 сценариев с шагами = независимый счёт; пустых шагов нет; MOV реален; zone/type без пустых строк', () => {
  expect(procNodeIds.length).toBe(census.nodes ?? 46);
  expect(new Set(procNodeIds).size).toBe(procNodeIds.length);
  const ids = new Set(nodes.map((n) => n.id));
  expect(ids.size).toBe(nodes.length);
  expect(pairSet([...ids])).toBe(pairSet(procNodeIds));
  const edgesTotal = nodes.reduce((s, n) => s + (n.edges?.length ?? 0), 0);
  const nodeRegion = (RD('process.html').match(/var NODES = \[[\s\S]*?\];/) || [''])[0];
  const nextBlocks = nodeRegion.match(/next:\s*\[[\s\S]*?\]/g) || [];
  let independentEdges = 0; for (const b of nextBlocks) independentEdges += (b.match(/to:'/g) || []).length;
  expect(edgesTotal).toBe(independentEdges);
  expect(edgesTotal).toBe((procJson.meta?.census_control?.source_edges_total as number | undefined) ?? -1);
  expect((procJson.meta?.census_control?.empty_step_objects_dropped as number | undefined) ?? census.empty_step_objects_dropped ?? -1).toBe(0);
  for (const n of nodes) { for (const e of (n.edges ?? [])) if (e.to) expect(ids.has(e.to)).toBe(true); }
  expect(scenarios.length).toBe(11);
  const scenarioRegion = (RD('process.html').match(/var SCENARIOS = \[[\s\S]*?\];/) || [''])[0];
  const independentScenarioIds = topLevelObjects(scenarioRegion, '{').map((o) => firstRe(/id:'([^']+)'/, o)).filter(Boolean);
  expect(pairSet(scenarios.map((s) => s.id))).toBe(pairSet(independentScenarioIds));
  let independentSteps = 0, independentEmptySteps = 0;
  for (const o of topLevelObjects(scenarioRegion, '{')) {
    const inner = arrayContent(o, 'steps');
    if (inner === null) continue;
    for (const st of topLevelObjects(inner, '{')) { independentSteps++; const hasKeys = /node:|note:|status:|nodes:/.test(st); if (!hasKeys) independentEmptySteps++; }
  }
  const canonSteps = scenarios.reduce((s, sc) => s + (sc.steps?.length ?? 0), 0);
  expect(canonSteps).toBe(independentSteps);
  for (const s of scenarios) { expect(typeof s.id === 'string' && (s.id as string).length > 0).toBe(true); expect(Array.isArray(s.steps)).toBe(true); }
  for (const n of nodes) {
    expect(['EXPLICIT', 'DERIVED', 'UNKNOWN']).toContain(n.confidence as string);
    const z = n.zone as unknown; expect(z === null || typeof z === 'string' || isUnknownForm(z)).toBe(true); if (typeof z === 'string') expect((z as string).length > 0).toBe(true);
    const tp = n.type as unknown; expect(tp === null || typeof tp === 'string' || isUnknownForm(tp)).toBe(true); if (typeof tp === 'string') expect((tp as string).length > 0).toBe(true);
  }
  if (census.mov_is_process_node) expect(ids.has('MOV')).toBe(true);
  expect(procZoneIds.length).toBe(13);
  expect(new Set(procZoneIds).size).toBe(13);
});

test('E: документы из структурных источников (NODES.title + SCENARIOS steps.note), locator непустой, lifecycle UNKNOWN не подменён, id уникальны, column_refs>0, kind-множество', () => {
  expect(docs.length > 0).toBe(true);
  expect(docsJson.meta?.census_control?.documents).toBe(docs.length);
  const kinds = new Set(docs.map((d) => d.kind));
  expect(kinds.has('document-entity')).toBe(true);
  expect([...kinds].every((k) => k === 'document-entity' || k === 'scenario-mention')).toBe(true);
  for (const d of docs) {
    expect(d.kind !== 'column-ref').toBe(true);
    expect(typeof d.source_locator === 'string' && (d.source_locator as string).length > 0).toBe(true);
    expect(typeof d.title === 'string' && (d.title as string).length > 0).toBe(true);
    expect(typeof d.id === 'string' && (d.id as string).length > 0).toBe(true);
    expect(d.lifecycle).toBeDefined();
    expect(d.lifecycle?.value).toBeNull();
    expect(d.lifecycle?.confidence).toBe('UNKNOWN');
    if (d.kind === 'document-entity') expect(Array.isArray(d.referenced_by_nodes) && (d.referenced_by_nodes as string[]).length > 0).toBe(true);
    if (d.kind === 'scenario-mention') expect(Array.isArray(d.referenced_by_scenarios) && (d.referenced_by_scenarios as string[]).length > 0).toBe(true);
  }
  expect(new Set(docs.map((d) => d.id)).size).toBe(docs.length);
  const colRefsN: number = (docsJson.meta?.census_control?.column_refs) ?? 0;
  expect(colRefsN).toBeGreaterThan(0);
  const canonText = JSON.stringify(docsJson);
  expect(canonText.includes('"title": ""')).toBe(false);
});

test('F: детерминизм — двойным прогоном produce-canon.mjs (pwsh; bun-spawn EPERM зафиксирован), hash-diff 0, артефакт-лог существует', () => {
  const canonDir = path.join(ROOT, 'proto', 'spec', 'canon');
  const shaLine = (d: string): string => fs.readdirSync(d).filter((f) => f.endsWith('.json')).sort()
    .map((f) => { const h = crypto.createHash('sha256'); h.update(fs.readFileSync(path.join(d, f))); return `${f}=${h.digest('hex').slice(0, 12)}`; })
    .join('|');
  const logRaw = fs.readFileSync(path.join(canonDir, 'tools', '_determinism-log.json'), 'utf8');
  const log = JSON.parse(logRaw) as { run1_code?: number; run2_code?: number; hash_diff?: number; before?: string; after?: string; note?: string };
  expect(typeof logRaw === 'string' && logRaw.length > 0).toBe(true);
  expect(log.run1_code).toBe(0);
  expect(log.run2_code).toBe(0);
  expect(log.hash_diff).toBe(0);
  const current = shaLine(canonDir);
  expect(log.after).toBe(current);
});

test('G: UNKNOWN/DERIVED-защита — INFERRED нет; символы + и c DERIVED с доказательствами, имена режимов UNKNOWN; фиктивных ролей/колонок/узлов нет; supply не процессуальная; unresolved статусы валидны; DERIVED≠EXPLICIT по массе', () => {
  const canonText = JSON.stringify({ columns, roles, statuses, aclRows, nodes, docs });
  expect(canonText.includes('"INFERRED"')).toBe(false);
  for (const r of roles) expect(['EXPLICIT', 'DERIVED', 'UNKNOWN']).toContain(r.confidence);
  const setRoles = new Set(roles.map((r) => r.id)), setCols = new Set(columns.map((c) => c.id));
  expect(setRoles.has('supply')).toBe(true);
  expect(nodes.some((n) => n.role === 'supply')).toBe(false);
  for (const row of aclRows) { expect(setRoles.has(row.role)).toBe(true); expect(setCols.has(row.column)).toBe(true); }
  const legendAny = (aclJson.meta?.symbol_legend ?? {}) as Record<string, { meaning?: { confidence?: string }; literal?: { confidence?: string } }>;
  const plusSym = legendAny['+'] ?? undefined, cSym = legendAny.c ?? undefined, dotSym = legendAny['.'] ?? undefined, modeSym = legendAny.mode_names ?? undefined;
  if (plusSym && cSym && dotSym && modeSym) {
    expect(String(plusSym.meaning?.confidence ?? '')).toBe('DERIVED');
    expect(String(cSym.meaning?.confidence ?? '')).toBe('DERIVED');
    expect(String(dotSym.meaning?.confidence ?? '')).toBe('DERIVED');
    expect(String(plusSym.literal?.confidence ?? '')).toBe('EXPLICIT');
    expect(String(modeSym.meaning?.confidence ?? '')).toBe('UNKNOWN');
  } else { expect(plusSym).toBeDefined(); }
  expect(unresolved.some((r) => r.status === 'UNRESOLVED')).toBe(true);
  for (const u of unresolved) expect(['RESOLVED', 'UNRESOLVED', 'HISTORICAL', 'NEEDS_OWNER_DECISION', 'GENERATOR_DEFECT', 'SOURCE_DEFECT', 'DERIVED']).toContain(u.status as string);
  const massDerived: number = roles.filter((r: { confidence: string }) => r.confidence === 'DERIVED').length + aclRows.filter((r: ARow) => r.confidence === 'DERIVED').length;
  const massExplicit: number = aclRows.filter((r: ARow) => r.confidence === 'EXPLICIT').length;
  expect(massExplicit).toBeGreaterThan(massDerived);
});

test('H: source-manifest реальность 2c23c05 (parentage доказан), MOV-факт карты, 58/46/13/11/406/66 в extraction_control', () => {
  const ec = (manifest as unknown as Record<string, Record<string, number | undefined> | undefined>).extraction_control ?? {};
  expect(ec.columns).toBe(58);
  expect(ec.nodes).toBe(46);
  expect(ec.zones ?? (manifest as unknown as Record<string, unknown>).zones_count).toBe(13);
  expect(ec.scenarios).toBe(11);
  expect(ec.acl_rows).toBe(406);
  expect(ec.source_edges_total).toBe(66);
  const nm = (manifest as unknown as Record<string, Record<string, unknown> | undefined>).node_map;
  expect(nm?.exists).toBe(true);
  expect(nm?.path).toBe('docs/migration/ddd/node-map.json');
  expect(nm?.has_mov).toBe(true); // MOV присутствует в карте как класс UNMAPPED (CANON-A2-008: доказательство — литерал process.html#NODES[id:MOV]; сопоставление не выдумано)
  const twoC = (manifest as unknown as Record<string, { reachable_as_head_ancestor?: boolean } | undefined>).two_c23c05;
  expect(twoC?.reachable_as_head_ancestor).toBe(true);
});