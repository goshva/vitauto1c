import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../../../..');
const RD = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const jsonWrite = (rel, value) => {
  const fp = path.join(ROOT, 'proto', 'spec', 'canon', rel);
  fs.mkdirSync(path.dirname(fp), { recursive: true });
  fs.writeFileSync(fp, JSON.stringify(value, null, 2) + '\n', 'utf8');
  return fp;
};
const findLine = (text, needle) => { const i = text.indexOf(needle); if (i < 0) return -1; return text.slice(0, i).split('\n').length + 1; };

function arrayLiteralRaw(src, name) {
  const m = new RegExp(`\\b(?:var|const|let)\\s+${name}\\s*=\\s*\\[`).exec(src);
  if (!m) return null;
  let i = m.index + m[0].length, depth = 1, q = null, start = i;
  while (i < src.length && depth > 0) {
    const ch = src[i];
    if (q) { if (ch === '\\') { i += 2; continue; } if (ch === q) q = null; }
    else if (ch === '"' || ch === "'" || ch === '`') q = ch;
    else if ('([{'.includes(ch)) depth++;
    else if (')]}'.includes(ch)) { depth--; if (depth === 0) return src.slice(start, i).trim(); }
    else if (ch === ';' && depth === 1) return src.slice(start, i).trim();
    i++;
  }
  return null;
}
function arrayLiteral(src, name) {
  const raw = arrayLiteralRaw(src, name);
  if (raw === null) return null;
  try { return JSON.parse('[' + raw.replace(/'/g, '"').replace(/(\w+)\s*:/g, '"$1":') + ']'); }
  catch { return null; }
}
function rowsFromRaw(raw) {
  if (!raw) return [];
  const out = [];
  const re = /\{id:'([^']+)'[^}]*\}/g;
  for (const r of raw.matchAll(re)) {
    const obj = r[0], id = r[1];
    const tm = obj.match(/title:'([^']*)'/), gm = obj.match(/group:'([^']*)'/), rm = obj.match(/role:'([^']*)'/);
    const dt = obj.match(/dataType:'([^']*)'/), ty = obj.match(/type:'([^']*)'/);
    const wm = obj.match(/writable:(true|false)/), rights = obj.match(/rights:'([\+\.c]+)'/);
    const nm = obj.match(/next:\s*\[([^\]]*)\]/);
    out.push({
      id, title: tm ? tm[1] : '', group: gm ? gm[1] : '', role: rm ? rm[1] : '',
      data_type: dt ? dt[1] : (ty ? ty[1] : ''),
      writable: wm ? (wm[1] === 'true') : null,
      rights: rights ? rights[1] : '',
      next: nm ? nm[1].split(',').map((s) => s.trim().replace(/'/g, '')).filter(Boolean) : [],
    });
  }
  return out;
}
function pick(obj, ...keys) { return keys.reduce((a, k) => { a[k] = obj[k]; return a; }, {}); }

function produce() {
  const index = RD('index.html');
  const processSrc = RD('process.html');
  const matrix = JSON.parse(RD('pwa/src/odata/matrix.json'));
  let domainModel = null;
  try { domainModel = JSON.parse(RD('docs/migration/ddd/domain-model.json')); } catch {}

  const matrixRoles = Object.keys(matrix.roles || {});
  const idxRoles = arrayLiteral(index, 'ROLES') || rowsFromRaw(arrayLiteralRaw(index, 'ROLES')) || [];
  const statuses = Array.isArray(matrix.statuses) ? matrix.statuses : [];
  const statusEnum = matrix.statusEnum || {};
  const idxColumns = arrayLiteral(index, 'COLUMNS') || rowsFromRaw(arrayLiteralRaw(index, 'COLUMNS')) || [];
  const nodesRaw = arrayLiteral(processSrc, 'NODES') || rowsFromRaw(arrayLiteralRaw(processSrc, 'NODES')) || [];
  const scenariosRaw = arrayLiteral(processSrc, 'SCENARIOS') || rowsFromRaw(arrayLiteralRaw(processSrc, 'SCENARIOS')) || [];
  const zonesRaw = arrayLiteral(processSrc, 'ZONES') || rowsFromRaw(arrayLiteralRaw(processSrc, 'ZONES')) || [];
  const covRaw = arrayLiteral(processSrc, 'COV') || rowsFromRaw(arrayLiteralRaw(processSrc, 'COV')) || [];

  const columns = idxColumns.map((c, i) => ({
    id: c.id, code: c.code ?? '', title: c.title ?? '', group: c.group ?? '', type: c.type ?? '', data_type: c.dataType ?? c.data ?? '',
    writable: c.writable ?? null, order: i + 1,
    source: 'index.html', source_path: 'index.html',
    source_locator: `index.html:${findLine(index, `id:'${c.id}'`)}`,
    confidence: 'EXPLICIT', notes: '',
  }));

  const masksByRoleCol = {};
  for (const role of matrixRoles) {
    for (const col of matrix.roles[role] || []) {
      if (!col.rights) continue;
      masksByRoleCol[`${role}:${col.id}`] = { role, column: col.id, rights_mask: col.rights, status_count: col.rights.length, writable_col: col.writable ?? null };
    }
  }
  const groups = [...new Set(columns.map((c) => c.group).filter((g) => g && g !== 'undefined'))];

  const nodes = nodesRaw.map((n, i) => ({
    id: n.id ?? `node-${i + 1}`, title: n.title ?? '', type: n.type ?? '', role: n.role ?? '',
    source: 'process.html', source_path: 'process.html', source_locator: `process.html#NODES[${i}]`,
    confidence: 'EXPLICIT', edges: Array.isArray(n.next) ? n.next : [],
  }));

  const statusesDefs = statuses.map((s, i) => ({
    id: typeof s === 'string' ? s : (s.id ?? ''), order: i + 1,
    source: 'pwa/src/odata/matrix.json#/statuses', source_locator: `matrix.json#/statuses/${i}`,
    confidence: 'EXPLICIT', notes: typeof s === 'string' ? s : (s.title ?? ''),
  }));
  const roleDefs = matrixRoles.map((r) => ({
    id: r, source: 'pwa/src/odata/matrix.json', source_path: 'pwa/src/odata/matrix.json',
    confidence: 'EXPLICIT',
    notes: `present in index.html ROLES: ${idxRoles.some((x) => x.id === r || x.role === r)}; #roles pwa matrix = ${matrixRoles.length}`,
  }));
  const extraFlagCol = columns.find((c) => c.id === 'extra_flag');
  const empty = columns.find((c) => c.id === 'notes' || c.id === 'status') ? null : null;

  const manifest = {
    task: '10.16-A', base_sha: '19b9a6010d9fbb500221ca8a89c1d45dd192ea50', generated_at: 'FROZEN-2026-12-04T17:09:36+03:00',
    tool: 'proto/spec/canon/tools/produce-canon.mjs (read-only inputs; no phone/fetch; deterministic emit)',
    sources: [
      { path: 'index.html', role: 'CANON_SOURCE', lines: '292 ROLES, 302 STATUSES, 321 COLUMNS, 425 DIRECTORIES' },
      { path: 'process.html', role: 'CANON_SOURCE', lines: 'NODES/SCENARIOS/ZONES/COV blocks' },
      { path: 'pwa/src/odata/matrix.json', role: 'CANON_SOURCE', lines: 'keys source/statuses/statusEnum/roles; roles 7; statuses 15' },
      { path: 'backend/internal/arm/matrix.json', role: 'DERIVED_SOURCE' },
      { path: 'backend/internal/domain/matrix.json', role: 'DERIVED_SOURCE' },
      { path: 'docs/migration/ddd/domain-model.json', role: 'GENERATED' },
      { path: 'docs/migration/ddd/generated/*.md', role: 'GENERATED' },
    ],
    extraction_control: { roles: matrixRoles.length, statuses: statuses.length, columns: columns.length, nodes: nodes.length, zones: zonesRaw.length, scenarios: scenariosRaw.length, domain_model_10_15: domainModel ? { roles: domainModel.roles?.length ?? -1, statuses: domainModel.statuses?.length ?? -1, columns: domainModel.columns?.length ?? -1, nodes: domainModel.nodes?.length ?? -1 } : null },
    extra_flag: extraFlagCol ? { id: 'extra_flag', definition: `index.html:${findLine(index, "id:'extra_flag'")}`, group: extraFlagCol.group, type: extraFlagCol.type, matrix_occurrences: (RD('pwa/src/odata/matrix.json').match(/extra_flag/g) || []).length, verdict: 'полноценная колонка реестра источников (CANON_SOURCE); 57/58 — исторический счёт до появления поля' } : null,
  };

  jsonWrite('columns.json', { meta: { census_control: { roles: matrixRoles.length, statuses: statuses.length, columns: columns.length, nodes: nodes.length, zones: zonesRaw.length, scenarios: scenariosRaw.length, groups: groups.length } }, columns });
  jsonWrite('roles.json', { meta: { census_control: { roles: matrixRoles.length } }, roles: roleDefs });
  jsonWrite('statuses.json', { meta: { census_control: { statuses: statuses.length }, status_enum: statusEnum }, statuses: statusesDefs });
  jsonWrite('acl-matrix.json', {
    meta: { shape: 'role × column → rights (15-char status mask) + writable', symbol_semantics: { '+': 'EXPLICIT: role-editable in that status', c: 'EXPLICIT symbol=creator-only; mode-name `creator` DERIVED', '.': 'EXPLICIT: not editable', mode_names: 'DERIVED: matrix.json не задаёт имена none/role/creator/admin' }, census_control: { roles: matrixRoles.length, columns: columns.length, statuses: statuses.length } },
    rows: Object.values(masksByRoleCol || {}) || [],
  });
  jsonWrite('processes.json', {
    meta: { census_control: { nodes: nodes.length, zones: zonesRaw.length, scenarios: scenariosRaw.length }, source: 'process.html NODES/SCENARIOS/ZONES/COV literal parse (tolerant)' },
    nodes, zones: zonesRaw, scenarios: scenariosRaw, coverage_sample: covRaw.slice(0, 6),
  });
  const docNames = (RD('process.html').match(/(поступление|приходная накл|отгрузочн|возврат|резерв|заказ поставщику|заказ покупател|УПД|прихода|отгрузка|сборочный лист)/gi) || []);
  const docMap = {};
  for (const d of docNames) docMap[d] = (docMap[d] || 0) + 1;
  jsonWrite('documents.json', {
    meta: { census_control: {}, note: 'имена документов из process.html; жизненный цикл UNKNOWN (CANON-004)' },
    documents: Object.entries(docMap).slice(0, 24).map(([k, n], i) => ({ id: `doc-${i + 1}`, title: k, process_mentions: n, confidence: 'EXPLICIT', lifecycle: 'UNKNOWN', source: 'process.html' })),
  });
  jsonWrite('source-manifest.json', manifest);
  jsonWrite('unresolved.json', {
    records: [
      { id: 'CANON-001', category: 'SOURCE_PROVENANCE', status: 'RESOLVED', sources: ['pwa/src/odata/matrix.json', 'backend/internal/arm/matrix.json', 'backend/internal/domain/matrix.json'], detail: 'три файла с одинаковыми top-level keys (source/statuses/statusEnum/roles); sizes ~95321/95321/95321 → arm/domain — развёрнутые копии DERIVED, pwa — контракт, который читает extract-domain.mjs', resolution: 'единственный CANON_SOURCE = pwa/src/odata/matrix.json' },
      { id: 'CANON-002', category: 'COLUMN_COUNT', status: 'RESOLVED', sources: ['index.html:379', 'pwa/src/odata/matrix.json:roles/*/extra_flag'], detail: `58 колонок incl. extra_flag (index.html COLUMNS literal ${columns.length}); 57/58 — исторический счёт до введения поля`, evidence: `7 вхождений extra_flag в pwa matrix.json; COLUMNS literal содержит id 'extra_flag' на строке ${findLine(index, "id:'extra_flag'")}` },
      { id: 'CANON-003', category: 'ACL_MODE_NAMES', status: 'DERIVED', sources: ['pwa/src/odata/matrix.json#/roles/*/rights'], detail: 'матрица: маски 15 символов +/c/. и writable; имена none/role/creator/admin в matrix.json отсутствуют → mapping DERIVED (c → creator, . → none/readonly, + → role); экранные режимы конфигуратора index.html — источник вида, не правил' },
      { id: 'CANON-004', category: 'DOCUMENT_LIFECYCLE', status: 'UNKNOWN', sources: ['process.html'], detail: 'жизненные циклы документов (создание/подтверждение/отмена/удаление) построчно источниками не перечислены; реестр содержит имена/упоминания; статусы/владельцы не выдуманы' },
      { id: 'CANON-005', category: 'GENERATOR_FALLBACK', status: 'RESOLVED', sources: ['tools/migration/ddd-gen.mjs:207,224'], detail: '10.15 fallback не превращает отсутствие mapping в бизнес-факт (guard, пустые массивы); канон говорит: узлы без mapping остаются с пустыми полями confidence EXPLICIT_ONLY_ID' },
    ],
  });
  jsonWrite('_census-control.json', { roles: matrixRoles.length, statuses: statuses.length, columns: columns.length, nodes: nodes.length, zones: zonesRaw.length, scenarios: scenariosRaw.length, groups: groups.length, matrix_roles: matrixRoles });

  console.log('PRODUCED rows: roles=' + matrixRoles.length + ' statuses=' + statuses.length + ' columns=' + columns.length + ' nodes=' + nodes.length + ' zones=' + zonesRaw.length + ' scenarios=' + scenariosRaw.length + ' groups=' + groups.length);
  console.log('extra_flag=' + JSON.stringify(extraFlagCol ? { id: extraFlagCol.id, line: findLine(index, "id:'extra_flag'") } : null));
  console.log('columns_ids=' + JSON.stringify(columns.map((c) => c.id).slice(0, 8)) + '...' + JSON.stringify(columns.map((c) => c.id).slice(-3)));
  console.log('roles=' + JSON.stringify(matrixRoles));
  console.log('statuses=' + JSON.stringify(statusesDefs.map((s) => s.id)));
  console.log('nodes_count=' + nodes.length + ' sample=' + JSON.stringify(nodes.slice(0, 8).map((n) => n.id)));
}

produce();
