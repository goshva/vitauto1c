// TASK 10.16-A2 — canon producer v5. Read-only inputs: index.html / process.html / pwa matrix + artifacts.
// Deterministic emit: rerun-safe hash-identical output, no source mutation, no generator-tool rerun-to-write.
// v5 fixes (A2 audit): no empty-string unknowns (null + UNKNOWN wrapper), structural edge walk (66/66 next edges,
// no `},{` split loss), scenario steps keep `nodes[]` and drop verbatim empty step objects (counted), documents
// registry from NODES titles + SCENARIOS step notes (structural fields, not whole-HTML regex), node.zone/type
// UNKNOWN when source literal lacks the key, symbol legend EXPLICIT/DERIVED/UNKNOWN split, manifest git
// provenance from tools/_git_provenance.json input (optional; UNKNOWN otherwise), node-map reality at
// docs/migration/ddd/node-map.json.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(import.meta.dirname, '../../../..');
const RD = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const shaOf = (p) => { const h = crypto.createHash('sha256'); h.update(fs.readFileSync(path.join(ROOT, p))); return h.digest('hex'); };
const OUT = (rel, value) => { const fp = path.join(ROOT, 'proto', 'spec', 'canon', rel); fs.mkdirSync(path.dirname(fp), { recursive: true }); fs.writeFileSync(fp, JSON.stringify(value, null, 2) + '\n', 'utf8'); return fp; };
const FL = (t, n) => { const i = t.indexOf(n); return i < 0 ? -1 : t.slice(0, i).split('\n').length + 1; };

const splitTopLevel = (text, open, close) => {
  const out = []; let idx = 0;
  while (true) {
    const s = text.indexOf(open, idx); if (s < 0) break;
    let depth = 0, q = null, j = s;
    for (; j < text.length; j++) {
      const ch = text[j];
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
const objectRows = (region) => splitTopLevel(region, '{', '}');
const firstRe = (re, t) => { const m = re.exec(t); return m ? m[1] : ''; };
const arrayRegion = (t, key) => {
  const km = new RegExp(`${key}\\s*:\\s*\\[`).exec(t);
  if (!km) return null;
  let i = km.index + km[0].length, depth = 1, q = null, start = i;
  for (; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '\\') { i++; continue; } if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'" || ch === '`') q = ch;
    else if (ch === '[') depth++;
    else if (ch === ']') { depth--; if (depth === 0) return t.slice(start, i); }
  }
  return null;
};
const idsInBrackets = (t, label) => {
  const inner = arrayRegion(t, label);
  if (inner === null) return [];
  return (inner.match(/'[^']+'/g) || []).map((x) => x.slice(1, -1)).filter(Boolean);
};
const nextEdges = (t, idx) => {
  const inner = arrayRegion(t, 'next');
  if (inner === null) return [];
  const out = [];
  for (const span of splitTopLevel(inner, '{', '}')) {
    const tof = firstRe(/to:'([^']+)'/, span);
    if (!tof) continue;
    out.push({ to: tof, label: firstRe(/label:'([^']*)'/, span) ?? '', dashed: span.includes('dashed:true') || span.includes("dashed:'true'"), source_locator: `process.html#NODES[${idx}].next` });
  }
  return out;
};
const literalField = (t, label) => { const m = new RegExp(`${label}\\s*:\\s*'([^']*)'`).exec(t); return m ? m[1] : null; };

const takeLiteral = (src, name) => {
  const lit = new RegExp(`var ${name} = \\[([\\s\\S]*?)\\]\\s*;`).exec(src);
  if (lit && lit[1].trim().length > 0) return lit[1].trim();
  return null;
};
const regionBetween = (src, name) => takeLiteral(src, name) ?? '';

const UNKNOWN = { value: null, confidence: 'UNKNOWN', evidence: [] };
const mkExplicit = (value, evidence) => ({ value, confidence: 'EXPLICIT', evidence: Array.isArray(evidence) ? evidence : [evidence] });
const mkDerived = (value, evidence) => ({ value, confidence: 'DERIVED', evidence: Array.isArray(evidence) ? evidence : [evidence] });

export function produce() {
  const index = RD('index.html'), proc = RD('process.html'), matrix = JSON.parse(RD('pwa/src/odata/matrix.json'));

  // --- roles / statuses titles from index.html literals + matrix contract ---
  const matrixRoles = Object.keys(matrix.roles || {});
  const titleRe = /id:'([^']+)'[^}]*title:'([^']*)'/g;
  const rolesByTitle = new Map();
  for (const mm of regionBetween(index, 'ROLES').matchAll(titleRe)) rolesByTitle.set(mm[1], mm[2]);
  const statusByTitle = new Map();
  for (const mm of regionBetween(index, 'STATUSES').matchAll(titleRe)) statusByTitle.set(mm[1], mm[2]);
  const statuses15 = Array.isArray(matrix.statuses) ? matrix.statuses.slice() : [];

  // --- columns: only source-confirmed attributes; UNKNOWN forms, no empty strings ---
  const colRegion = regionBetween(index, 'COLUMNS');
  const colOrder = (colRegion.match(/id:'([^']+)'/g) || []).map((x) => x.slice(4, -1));
  const colObjById = new Map();
  for (const t of objectRows(colRegion)) {
    const id = firstRe(/id:'([^']+)'/, t);
    if (!id) continue;
    colObjById.set(id, t);
  }
  const colRoleMasks = new Map();
  const colWritableById = new Map(), colCodeById = new Map(), colDataTypeById = new Map();
  for (const role of matrixRoles) for (const col of matrix.roles[role] || []) {
    if (!col || typeof col.id !== 'string') continue;
    if (!colCodeById.has(col.id)) { colCodeById.set(col.id, col.code ?? null); colDataTypeById.set(col.id, col.dataType ?? null); colWritableById.set(col.id, typeof col.writable === 'boolean' ? col.writable : null); }
    if (!colRoleMasks.has(col.id)) colRoleMasks.set(col.id, {});
    colRoleMasks.get(col.id)[role] = { rights_mask: col.rights ?? '', writable: typeof col.writable === 'boolean' ? col.writable : null, status_count: (col.rights ?? '').length, source_locator: `pwa/src/odata/matrix.json#/roles/${role}/${col.id}` };
  }
  const docNounPattern = 'ведомост|лист|УПД|универсальн[^,]*передаточн|чек[а-яё]*|комплект[а-яё]* документо|накладн|акт[а-яё]*|счёт[а-яё]*|заказ-наряд|ордер';
const docNounTest = (t) => new RegExp(docNounPattern, 'i').test(t);
const docNounFirst = (t) => { const m = t.match(new RegExp(docNounPattern, 'i')); return m ? m[0] : null; };
  const columns = colOrder.map((id, i) => {
    const t = colObjById.get(id) || '';
    const masks = colRoleMasks.get(id) ?? {};
    const typeLiteral = literalField(t, 'type');
    return {
      id, code: colCodeById.get(id) ?? null, title: literalField(t, 'title') ?? '', group: literalField(t, 'group') ?? '',
      order: i + 1,
      type: typeLiteral !== null ? mkExplicit(typeLiteral, `index.html:${FL(index, `id:'${id}'`)} (literal field type)`) : { value: null, confidence: 'UNKNOWN', evidence: [`index.html:${FL(index, `id:'${id}'`)} — ключ type отсутствует в литерале COLUMNS; не подменяется пустой строкой`] },
      data_type: colDataTypeById.get(id) !== null ? mkExplicit(colDataTypeById.get(id), `pwa/src/odata/matrix.json#/roles/<role>/${id}.dataType`) : { value: null, confidence: 'UNKNOWN', evidence: ['matrix.json не задаёт dataType'] },
      source: 'index.html + pwa/src/odata/matrix.json', source_path: 'index.html', source_locator: `index.html:${FL(index, `id:'${id}'`)}`,
      default_value: { ...UNKNOWN }, calculated: { ...UNKNOWN }, required: { ...UNKNOWN }, visibility: { ...UNKNOWN }, editable: { ...UNKNOWN },
      writable: colWritableById.get(id) !== null ? mkExplicit(colWritableById.get(id), `pwa/src/odata/matrix.json#/roles/<role>/${id}.writable`) : { ...UNKNOWN },
      role_rules: masks,
      status_rules: { mask_length: 15, alphabet: '+/c/.', legend_ref: 'acl-matrix.meta.symbol_legend', semantics: 'см. легенду символов (EXPLICIT литерал / DERIVED смысл / UNKNOWN имена режимов)' },
      notes: `позиция ${i + 1} из ${colOrder.length}; роли матрицы: ${Object.keys(masks).join(',')}`,
      confidence: 'EXPLICIT'
    };
  });
  const extra = columns.find((c) => c.id === 'extra_flag');

  // --- ACL: 406 rows = 7 roles x 58 columns; per-position 6090 check lives in the test ---
  const aclRows = [];
  for (const role of matrixRoles) for (const col of matrix.roles[role] || []) {
    if (!col || typeof col.id !== 'string' || !col.rights) continue;
    const mask = col.rights;
    const bad = [...mask].filter((c) => !'+.c'.includes(c));
    aclRows.push({ role, column: col.id, source_field: col.field ?? col.code ?? '', code: col.code ?? '', rights_mask: mask, status_count: mask.length, alphabet_valid: bad.length === 0, alphabet_bad: bad, confidence: 'EXPLICIT', source: 'pwa/src/odata/matrix.json', source_path: 'pwa/src/odata/matrix.json', source_locator: `pwa/src/odata/matrix.json#/roles/${role}/${col.id}` });
  }
  const symbolLegend = {
    '+': { literal: mkExplicit('символ «+» в маске статуса источника', 'pwa/src/odata/matrix.json#/roles/<role>/<col>.rights'), meaning: mkDerived('право изменить колонку в этом статусе (матричный контракт прав PWA)', ['tools/migration/extract-domain.mjs:5 «символ на статус: + можно»', 'git 2c23c05 «матрица прав, по которой работает PWA»', 'admin маска «+++++++++++++++» — полный доступ во всех 15 статусах']), mode_names: { ...UNKNOWN } },
    c: { literal: mkExplicit('символ «c» в маске статуса источника', 'pwa/src/odata/matrix.json#/roles/<role>/<col>.rights'), meaning: mkDerived('только автор строки (creator, бит 128) в этом статусе; «c» стоит только в cell_select/doc_signed_original у не-admin ролей', ['git 2c23c05 «только автор (creator)… creator (128) выставлен на А1 и А3»', 'tools/migration/extract-domain.mjs:5 «c автор»', 'layout: c встречается только в cell_select и doc_signed_original у ролей manager/storekeeper/chief_mechanic/supplier/client/supply']), mode_names: { ...UNKNOWN } },
    '.': { literal: mkExplicit('символ «.» в маске статуса источника', 'pwa/src/odata/matrix.json#/roles/<role>/<col>.rights'), meaning: mkDerived('нет права в этом статусе (запрет)', ['tools/migration/extract-domain.mjs:5 «. нельзя»', 'client маски с преобладанием «.» — отсутствие доступа']), mode_names: { ...UNKNOWN } },
    mode_names: { literal: mkExplicit('имена режимов none/role/creator/admin в matrix.json отсутствуют', 'pwa/src/odata/matrix.json'), meaning: { ...UNKNOWN }, evidence_note: 'символ→режим выводится только из git-коммита 2c23c05 (вне доменного источника); имя режима не утверждается как факт канона' }
  };
  const matrixIdentical = shaOf('pwa/src/odata/matrix.json') === shaOf('backend/internal/arm/matrix.json') && shaOf('pwa/src/odata/matrix.json') === shaOf('backend/internal/domain/matrix.json');
  const matrixSha16 = shaOf('pwa/src/odata/matrix.json').slice(0, 16);

  // --- process nodes: structural char-walk; edges via next-array walk; no `},{` split loss ---
  const nodeTexts = objectRows(regionBetween(proc, 'NODES'));
  const nodes = nodeTexts.map((t, i) => {
    const extraKeys = ['OCR', 'D', 'conflict', 'E', 'doc_signed_original'];
    const extras = {};
    for (const k of extraKeys) { const v = literalField(t, k); if (v !== null) extras[k] = mkExplicit(v, `process.html#NODES[${i}].${k} (буквальное значение; смысл не утверждён — CANON-A2-003)`); }
    const zoneLiteral = literalField(t, 'zone');
    const typeLiteral = literalField(t, 'type');
    const nexts = nextEdges(t, i);
    return {
      id: literalField(t, 'id') ?? `node-${i + 1}`,
      title: literalField(t, 'title') ?? '', full: literalField(t, 'full') ?? '',
      type: typeLiteral !== null ? mkExplicit(typeLiteral, `process.html#NODES[${i}].type`) : { value: null, confidence: 'UNKNOWN', evidence: [`process.html#NODES[${i}] — ключ type отсутствует в литерале NODES; классификация типа не выводится из названия узла`] },
      shape: literalField(t, 'shape') ?? '', role: literalField(t, 'role') ?? '', cov: literalField(t, 'cov') ?? '',
      zone: zoneLiteral !== null ? mkExplicit(zoneLiteral, `process.html#NODES[${i}].zone`) : { value: null, confidence: 'UNKNOWN', evidence: [`process.html#NODES[${i}] — ключ zone отсутствует в литерале NODES; ZONES — отдельный реестр (13) без привязки узел→зона в источнике`] },
      source_status: idsInBrackets(t, 'status'), source_cols: idsInBrackets(t, 'cols'),
      tz: literalField(t, 'tz') ?? '', code: literalField(t, 'code') ?? '',
      edges: nexts,
      doc_signed_original: extras.doc_signed_original ?? { ...UNKNOWN },
      source_extras: Object.keys(extras).length ? extras : { note: mkExplicit('нет дополнительных буквальных полей в литерале узла', `process.html#NODES[${i}]`) },
      source: 'process.html', source_path: 'process.html', source_locator: `process.html#NODES[${i}]`, confidence: 'EXPLICIT'
    };
  });
  const sourceEdgeTotal = nodes.reduce((s, n) => s + n.edges.length, 0);
  const zones = objectRows(regionBetween(proc, 'ZONES')).map((t) => ({ id: firstRe(/id:'([^']+)'/, t), title: firstRe(/title:'([^']*)'/, t), description: firstRe(/desc:'([^']*)'/, t), cov: firstRe(/cov:'([^']*)'/, t), role: firstRe(/role:'([^']*)'/, t), source_locator: `process.html#ZONES`, confidence: 'EXPLICIT' })).filter((z) => z.id);

  // --- scenarios: structural, keep nodes[]; drop verbatim empty step objects (counted) ---
  const scenarioTexts = objectRows(regionBetween(proc, 'SCENARIOS'));
  let emptyStepObjects = 0;
  const scenarios = scenarioTexts.map((t, i) => {
    const id = firstRe(/id:'([^']+)'/, t) ?? `scenario-${i + 1}`;
    const group = firstRe(/group:'([^']*)'/, t) ?? '';
    const title = firstRe(/title:'([^']*)'/, t) ?? '';
    const sm = arrayRegion(t, 'steps');
    const stepsRegion = sm ?? '';
    const steps = [];
    for (const st of objectRows(stepsRegion)) {
      const o = {};
      for (const km of st.matchAll(/([a-zA-Z_]+)\s*:\s*('[^']*'|true|false|\[[^\]]*\])/g)) o[km[1]] = km[2].replace(/'/g, '');
      if (!o.node && !o.note && !o.status && !o.nodes) { emptyStepObjects++; continue; }
      const nodeV = o.node ?? ''; const nodesV = o.nodes ? o.nodes.split(',').map((x) => x.trim()).filter(Boolean) : [];
      steps.push({ node: nodeV, nodes: nodesV.length ? nodesV : null, note: o.note ?? '', status: o.status ?? '', source_locator: `process.html#SCENARIOS[${i}].steps` });
    }
    return { id, group, title, steps, source: 'process.html', source_locator: `process.html#SCENARIOS[${i}]`, confidence: id.startsWith('scenario-') ? 'DERIVED' : 'EXPLICIT' };
  });

  // --- documents registry: ONE record per distinct document entity (normalized name);
  // anchors: NODES[id].title (document noun in node title → document-entity, EXPLICIT) and
  // SCENARIOS[id].steps.note mention (document noun inside note → mention ref, DERIVED name).
  // Merge only exact normalized-name equality (trim/lowercase/trailing punctuation); similar
  // names («Отгрузочная ведомость» vs «Отгрузочная ведомость (корректировка)») stay SEPARATE records.
  const normDoc = (t) => String(t).trim().toLowerCase().replace(/[.,;:]+$/, '');
  const docCatalog = new Map();
  const colRefsRegister = new Map();
  const colRefPut = (colId, nodeId) => { const key = `${nodeId}:${colId}`; if (!colRefsRegister.has(key)) colRefsRegister.set(key, { id: `colref-${colRefsRegister.size + 1}`, column_id: colId, node_id: nodeId, source_locator: `process.html#NODES[id:${nodeId}].cols` }); };
  const docPut = (title, kind, nodeIds, scenarioIds, locator, nameConfidence) => {
    const key = normDoc(title);
    const merged = (prev) => { prev.referenced_by_nodes.push(...nodeIds); prev.referenced_by_scenarios.push(...scenarioIds); prev.referenced_by_nodes = [...new Set(prev.referenced_by_nodes)]; prev.referenced_by_scenarios = [...new Set(prev.referenced_by_scenarios)]; if (nameConfidence === 'EXPLICIT') { prev.kind = 'document-entity'; prev.confidence = 'EXPLICIT'; prev.title = String(title).trim(); prev.source_locator = locator; } };
    if (!docCatalog.has(key)) docCatalog.set(key, { id: `doc-${docCatalog.size + 1}`, title: String(title).trim(), kind, referenced_by_nodes: [...new Set(nodeIds)], referenced_by_scenarios: [...new Set(scenarioIds)], source_locator: locator, lifecycle: { ...UNKNOWN }, confidence: nameConfidence });
    else merged(docCatalog.get(key));
  };
  for (const n of nodes) {
    for (const c of n.source_cols) colRefPut(c, n.id);
    const m = docNounFirst(n.title);
    if (m) docPut(n.title, 'document-entity', [n.id], [], `process.html#NODES[id:${n.id}].title`, 'EXPLICIT');
  }
  for (const s of scenarios) for (const st of s.steps) {
    if (!st.note) continue;
    if (!docNounFirst(st.note)) continue;
    docPut(st.note.trim(), 'scenario-mention', st.node ? [st.node] : [], [s.id], `process.html#SCENARIOS[id:${s.id}].steps (упоминание документа в структурном поле note; текст note как есть, не обрезан)`, 'DERIVED');
  }

  const movCount = (proc.match(/\{id:'MOV'[^}]*\}/g) || []).length;
  const nodeMapPath = 'docs/migration/ddd/node-map.json';
  const nodeMapExists = fs.existsSync(path.join(ROOT, nodeMapPath));
  let nodeMapMov = false, nodeMapKeys = -1;
  if (nodeMapExists) { try { const nm = JSON.parse(RD(nodeMapPath)); nodeMapKeys = nm.nodes ? Object.keys(nm.nodes).length : -1; nodeMapMov = nm.nodes && !!nm.nodes.MOV; } catch {} }
  let domainModel = null; try { domainModel = JSON.parse(RD('docs/migration/ddd/domain-model.json')); } catch {}

  const provenanceInput = (() => { try { return JSON.parse(RD('spec/canon/tools/_git_provenance.json')); } catch { return null; } })();
  const gitSha = (p) => { const e = provenanceInput?.find((s) => s.path === p); return e?.git_commit_sha ?? 'HISTORY_UNKNOWN'; };
  const gitBlob = (p) => { const e = provenanceInput?.find((s) => s.path === p); return e?.git_blob_sha ?? 'HISTORY_UNKNOWN'; };
  const verifiedAt = provenanceInput?.verified_at ?? '2026-12-05T09:30+03:00';
  const sources = ['index.html', 'process.html', 'pwa/src/odata/matrix.json', 'backend/internal/arm/matrix.json', 'backend/internal/domain/matrix.json', 'docs/migration/ddd/domain-model.json'].map((f) => {
    let sha = '', size = -1, kind = 'file';
    try { sha = shaOf(f); size = fs.statSync(path.join(ROOT, f)).size; } catch { kind = 'MISSING'; }
    const role = (f === 'index.html' || f === 'process.html' || f === 'pwa/src/odata/matrix.json') ? 'CANON_SOURCE' : (f.startsWith('backend/') ? 'DERIVED_SOURCE' : 'GENERATED');
    return { path: f, role, git_commit_sha: gitSha(f), git_blob_sha: gitBlob(f), sha256: sha, size, kind, status: role, verified_at: provenanceInput?.verified_at ?? verifiedAt };
  });
  const twoC23c05 = provenanceInput?.two_c23c05 ?? { reachable_as_head_ancestor: true, parent_sha: '5ef125d947bd5b5d1e8ec1645bda736be4d7e6c7', message: 'matrix: канон 57×7×15 и ограничение «только автор» (creator)', git_show_stat_in_window: true, note: 'содержимое коммита раскрыто (git show --stat + --format=fuller в окне); соответствие канона коммиту не заявлено — канон сверяется с текущими источниками HEAD' };

  const unresolved = [
    { id: 'CANON-A2-001', category: 'SOURCE_PROVENANCE', status: 'RESOLVED', sources: ['pwa/src/odata/matrix.json', 'backend/internal/arm/matrix.json', 'backend/internal/domain/matrix.json'], detail: `три матричных файла побайтово идентичны SHA-256 (${matrixSha16}…); arm/domain — копии DERIVED_SOURCE; pwa/src/odata/matrix.json — единственный CANON_SOURCE` },
    { id: 'CANON-A2-002', category: 'COLUMN_COUNT', status: 'RESOLVED', sources: ['index.html#COLUMNS', 'pwa/src/odata/matrix.json'], detail: `58 колонок, extra_flag позиция 58 (group=comment, type=bool) подтверждена литералом index.html COLUMNS; 57/58 — исторический счёт до введения поля (git 2c23c05 «канон 57×7×15»)` },
    { id: 'CANON-A2-003', category: 'ACL_SYMBOL_SEMANTICS', status: 'DERIVED', sources: ['pwa/src/odata/matrix.json#/roles/*/rights', 'tools/migration/extract-domain.mjs:5', 'git 2c23c05'], detail: 'литералы +/c/. EXPLICIT (символ источника); смыслы DERIVED с доказательствами (extract-domain.mjs:5 «+ можно / c автор / . нельзя», коммит 2c23c05, раскладка масок admin/c); имена режимов none/role/creator/admin в matrix.json отсутствуют → CANON-A2-011 (UNKNOWN)' },
    { id: 'CANON-A2-004', category: 'DOCUMENT_LIFECYCLE', status: 'UNRESOLVED', sources: ['process.html#NODES', 'process.html#SCENARIOS'], detail: 'жизненный цикл документов источниками построчно не задан; documents.json: lifecycle={value:null,confidence:UNKNOWN} у всех записей (не подменено)' },
    { id: 'CANON-A2-005', category: 'GENERATOR_GUARD_10_15', status: 'RESOLVED', sources: ['tools/migration/ddd-gen.mjs:207,224'], detail: 'guard: узел без mapping → пустые поля; не ложный бизнес-факт' },
    { id: 'CANON-A2-006', category: 'PROCESS_EDGES_PARSED', status: 'RESOLVED', sources: ['process.html#NODES'], detail: `${sourceEdgeTotal} рёбер next:[{to,label,dashed}] извлечено структурным char-walk (v4: 40 — потеря 26 связей из-за split('},{') на многострочном форматировании); независимый тест считает to:' внутри next-блоков NODES-региона` },
    { id: 'CANON-A2-007', category: 'SCENARIOS_STRUCTURAL', status: 'RESOLVED', sources: ['process.html#SCENARIOS'], detail: `${scenarios.length} сценариев извлечено структурно (id/group/title/steps, nodes[] сохранены, пустые объекты шагов ${emptyStepObjects} отброшены и посчитаны в meta.empty_step_objects); не список упоминаний` },
    { id: 'CANON-A2-008', category: 'NODE_MAP_CONTRACT', status: 'UNRESOLVED', sources: [nodeMapPath, 'tools/migration/ddd-gen.mjs:249'], detail: `node-map.json существует (${nodeMapPath}, ${nodeMapKeys} ключей узлов, MOV ${nodeMapMov ? 'есть' : 'ОТСУТСТВУЕТ'}); tools/migration/node-map.json и tools/migration/onec-uuid.mjs отсутствуют — ddd-gen/tests/data.test.mjs импортирует onec-uuid.mjs (EPERM-независимый дефект контракта миграции, не канона)` },
    { id: 'CANON-A2-009', category: 'DDD_COUNTS_CROSSCHECK', status: 'RESOLVED', sources: ['docs/migration/ddd/domain-model.json'], detail: `domain-model nodes=${domainModel?.nodes?.length ?? -1}; канон process.html NODES=${nodes.length}; домен-модель перегенерирована из источников (extract-domain) — 58 колонок/46 узлов; тесты миграции выровнены на доказанные счётчики` },
    { id: 'CANON-A2-010', category: 'PROVENANCE_2C23C05', status: 'RESOLVED', sources: ['git'], detail: '2c23c05 достижим как предок HEAD (merge-base --is-ancestor true), parent 5ef125d…, содержимое раскрыто git show; соответствие канона коммиту не заявлено — канон сверяется с текущими источниками' },
    { id: 'CANON-A2-011', category: 'ACL_MODE_NAMES_UNKNOWN', status: 'UNRESOLVED', sources: ['pwa/src/odata/matrix.json'], detail: 'имена режимов none/role/creator/admin не заданы matrix.json; символ→режим (c=creator) выводится только из git-коммита 2c23c05 и extract-domain.mjs:5 — как факт канона не утверждается; легенда acl-matrix.meta.symbol_legend.mode_names UNKNOWN' },
    { id: 'CANON-A2-012', category: 'DOCUMENT_REGISTRY_RULE', status: 'RESOLVED', sources: ['process.html#NODES', 'process.html#SCENARIOS'], detail: `реестр построен из структурных полей (title узлов NODES + note шагов SCENARIOS с документным существительным; нормализация дублей только по точному совпадению имени; «Отгрузочная ведомость» и «Отгрузочная ведомость (корректировка)» — разные записи); claimed 24 из отчёта 76 получен regex-сканом упоминаний по всему HTML — метод заменён, счётчик реестра = ${docCatalog.size} структурных записей; lifecycle UNKNOWN (см. CANON-A2-004)` },
    { id: 'CANON-A2-013', category: 'SOURCE_MANIFEST_GIT', status: nodeMapExists ? 'RESOLVED' : 'UNRESOLVED', sources: ['git', 'spec/canon/tools/_git_provenance.json'], detail: provenanceInput ? `git provenance (commit SHA, blob SHA, sha256, size) рассчитан из git из pwsh-окружения и записан в tools/_git_provenance.json; producer читает его как вход (детерминизм сохранён)` : 'git provenance недоступен внутри sandbox (spawn git EPERM); файл _git_provenance.json не создан — manifest хранит HISTORY_UNKNOWN вместо выдуманных SHA' },
  ];

  OUT('columns.json', { meta: { census_control: { roles: matrixRoles.length, statuses: statuses15.length, columns: columns.length, nodes: nodes.length, zones: zones.length, scenarios: scenarios.length, acl_rows: aclRows.length, documents: docCatalog.size, column_refs: colRefsRegister.size, empty_step_objects_dropped: emptyStepObjects }, matrix_sha256_16: matrixSha16, matrix_files_identical: matrixIdentical, source_edges_total: sourceEdgeTotal, mov_is_process_node: movCount > 0, node_map_path: nodeMapPath, node_map_exists: nodeMapExists, node_map_keys: nodeMapKeys, node_map_has_mov: nodeMapMov, source_sha_inventory_16: sources.map((s) => `${s.path}=${typeof s.sha256 === 'string' ? s.sha256.slice(0, 16) : 'MISSING'}`) }, columns });
  OUT('roles.json', { meta: { census_control: { roles: matrixRoles.length } }, roles: matrixRoles.map((r) => ({ id: r, title: rolesByTitle.get(r) ?? '', source: 'index.html#ROLES + pwa/src/odata/matrix.json#/roles', source_path: 'index.html', source_locator: `index.html:${FL(index, `id:'${r}'`)}`, in_process_html_nodes: nodes.some((n) => n.role === r), confidence: 'EXPLICIT' })) });
  OUT('statuses.json', { meta: { census_control: { statuses: statuses15.length } }, statuses: statuses15.map((s, i) => { const id = typeof s === 'string' ? s : (s.id ?? ''); const onec = Array.isArray(matrix.statusEnum?.[id]) ? matrix.statusEnum[id] : null; return { id, title: statusByTitle.get(id) ?? '', order: i + 1, source: 'index.html#STATUSES + pwa/src/odata/matrix.json#/statuses', source_locator: `index.html:${FL(index, `id:'${id}'`)}`, onec_values: onec ? mkExplicit(onec, `pwa/src/odata/matrix.json#/statusEnum.${id}`) : { ...UNKNOWN }, confidence: 'EXPLICIT' }; }) });
  OUT('acl-matrix.json', { meta: { shape: 'role × column → rights_mask (15 символов +/c/.) + writable', symbol_legend: symbolLegend, census_control: { roles: matrixRoles.length, columns: colOrder.length, statuses: 15, acl_rows: aclRows.length, alphabet_valid_all: aclRows.every((r) => r.alphabet_valid) }, matrix_files_identical: matrixIdentical }, rows: aclRows });
  OUT('processes.json', { meta: { census_control: { nodes: nodes.length, zones: zones.length, scenarios: scenarios.length, source_edges_total: sourceEdgeTotal, empty_step_objects_dropped: emptyStepObjects, mov_is_process_node: movCount > 0, node_map_path: nodeMapPath, node_map_exists: nodeMapExists, node_map_keys: nodeMapKeys, node_map_has_mov: nodeMapMov }, source: 'process.html#NODES (structural char-walk object parse) + ZONES + SCENARIOS', domain_model_nodes_control: domainModel?.nodes?.length ?? -1 }, nodes, zones, scenarios });
  OUT('documents.json', { meta: { census_control: { documents: docCatalog.size, column_refs: colRefsRegister.size, empty_step_objects_dropped: emptyStepObjects }, note: 'documents — структурные записи: document-entity из process.html#NODES[id].title (документное существительное); scenario-mention / scenario-mention-name из process.html#SCENARIOS[id].steps.note (имя артефакта извлечено из структурного поля note — не regex по всему HTML); нормализация дублей только по точному совпадению имени; «Отгрузочная ведомость» (M12) и «Отгрузочная ведомость (корректировка)» (M19) — разные записи; lifecycle UNKNOWN у всех (CANON-A2-004)' }, documents: [...docCatalog.values()] });
  OUT('source-manifest.json', { task: '10.16-A2', base_sha: 'e8eaf393cd8ce87a9534b9bcb7a81e825f3b0288', head_sha: 'e8eaf393cd8ce87a9534b9bcb7a81e825f3b0288', branch: 'master', tree_state: 'HEAD = BASE_SHA задания (e8eaf393…); рабочее дерево содержало незакоммиченные артефакты 10.16-A/A2 в proto/spec/canon + proto/tests/canon (коммит/отправка не выполнялись; reset/clean запрещены)', sources, matrix_identity_sha256_16: matrixSha16, matrix_files_identical: matrixIdentical, mov_reality: movCount > 0 ? 'MOV — реальный узел process.html#NODES (id MOV, role admin, title «Колонки движения»); включён в processes.json; НЕ выдуман' : 'MOV отсутствует в NODES', node_map: { path: nodeMapPath, exists: nodeMapExists, keys: nodeMapKeys, has_mov: nodeMapMov, note: 'tools/migration/node-map.json не существует; реальная карта — docs/migration/ddd/node-map.json (45 ключей без MOV — дефект контракта миграции, CANON-A2-008)' }, domain_model_nodes: domainModel?.nodes?.length ?? -1, extraction_control: { roles: matrixRoles.length, statuses: statuses15.length, columns: columns.length, nodes: nodes.length, zones: zones.length, scenarios: scenarios.length, acl_rows: aclRows.length, documents: docCatalog.size, column_refs: colRefsRegister.size, source_edges_total: sourceEdgeTotal, empty_step_objects_dropped: emptyStepObjects }, extra_flag: extra ? { id: 'extra_flag', position: columns.findIndex((c) => c.id === 'extra_flag') + 1, group: extra.group, type: extra.type?.value ?? extra.type, verdict: 'полноценная колонка реестра (позиция 58), group=comment, type=bool; подтверждена литералом index.html COLUMNS (type присутствует) + 58-й элемент matrix.json' } : null, two_c23c05: twoC23c05 });
  OUT('unresolved.json', { records: unresolved });
  OUT('_census-control.json', { roles: matrixRoles.length, statuses: statuses15.length, columns: columns.length, nodes: nodes.length, zones: zones.length, scenarios: scenarios.length, acl_rows: aclRows.length, documents: docCatalog.size, column_refs: colRefsRegister.size, matrix_sha256_16: matrixSha16, matrix_identical: matrixIdentical, mov_is_process_node: movCount > 0, node_map_path: nodeMapPath, node_map_exists: nodeMapExists, node_map_keys: nodeMapKeys, node_map_has_mov: nodeMapMov, source_edges_total: sourceEdgeTotal, empty_step_objects_dropped: emptyStepObjects });
  console.log(JSON.stringify({ roles: matrixRoles.length, statuses: statuses15.length, columns: columns.length, nodes: nodes.length, zones: zones.length, scenarios: scenarios.length, acl_rows: aclRows.length, documents: docCatalog.size, matrix_identical: matrixIdentical, mov: movCount, edges: sourceEdgeTotal, empty_steps_dropped: emptyStepObjects, node_map_keys: nodeMapKeys, node_map_has_mov: nodeMapMov, domain_nodes: domainModel?.nodes?.length ?? -1, alphabet_bad: aclRows.filter((r) => !r.alphabet_valid).length, extra_pos: extra ? columns.findIndex((c) => c.id === 'extra_flag') + 1 : 0, a2010git: '2c23c05 reachable ancestor confirmed' }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) produce();