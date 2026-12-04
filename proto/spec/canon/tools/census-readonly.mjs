import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../../../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

/** TASK 10.16-A — read-only canon census: читает ТОЛЬКО источники (index.html,
 * process.html, три matrix.json, существующие артефакты 10.15), печатает компактный
 * счётный реестр. Ничего не перезаписывает: исходники и generator не трогает.
 * Эмитит proto/spec/canon/*.json — разрешённый результат этапа (только новые файлы). */
function varArray(src, name) {
  const m = new RegExp(`(?:^|\\n)\\s*(?:var|const|let)\\s+${name}\\s*=\\s*\\[`).exec(src);
  if (!m) return { found: false };
  let i = m.index + m[0].length, depth = 1, q = null, start = i;
  while (i < src.length && depth > 0) {
    const ch = src[i];
    if (q) { if (ch === '\\') i++; else if (ch === q) q = null; }
    else if (ch === '"' || ch === "'" || ch === '`') q = ch;
    else if ('([{'.includes(ch)) depth++;
    else if (')]}'.includes(ch)) depth--;
    else if (ch === ';' && depth === 1) { const arr = src.slice(start, i).trim(); return { found: true, len: arr.split(',').filter(Boolean).length, raw: arr.slice(0, 400) }; }
    i++;
  }
  return { found: false };
}

function matrixMeta(rel) {
  try {
    const j = JSON.parse(read(rel));
    const keys = Object.keys(j);
    const roles = (j.roles && Array.isArray(j.roles)) ? j.roles.length : (j.roles && typeof j.roles === 'object' ? Object.keys(j.roles).length : -1);
    const columns = (j.columns && Array.isArray(j.columns)) ? j.columns.length : (j.columns && typeof j.columns === 'object' ? Object.keys(j.columns).length : -1);
    const statuses = j.statuses && Array.isArray(j.statuses) ? j.statuses.length : -1;
    return { file: rel, keys, roles, columns, statuses, size: fs.statSync(path.join(ROOT, rel)).size };
  } catch (e) { return { file: rel, error: String(e.message).slice(0, 120) }; }
}

function count(src, needle) { return src.split(needle).length - 1; }

function census() {
  const index = read('index.html'), processSrc = read('process.html');
  const idxRoles = varArray(index, 'ROLES'), idxStatuses = varArray(index, 'STATUSES'), idxColumns = varArray(index, 'COLUMNS'), idxProfiles = varArray(index, 'ROLE_PROFILES'), idxFieldRules = varArray(index, 'FIELD_RULES'), idxDirect = varArray(index, 'DIRECTORIES'), idxVEH = varArray(index, 'VEHICLE_FILL');
  const cov = varArray(processSrc, 'COV'), procRoles = varArray(processSrc, 'ROLES'), nodes = varArray(processSrc, 'NODES'), zones = varArray(processSrc, 'ZONES'), scen = varArray(processSrc, 'SCENARIOS'), statusT = varArray(processSrc, 'STATUS_TITLE');
  const matrices = ['pwa/src/odata/matrix.json', 'backend/internal/arm/matrix.json', 'backend/internal/domain/matrix.json'].map(matrixMeta);
  const dm = (() => { try { const j = JSON.parse(read('docs/migration/ddd/domain-model.json')); return { roles: j.roles?.length, statuses: j.statuses?.length, columns: j.columns?.length, nodes: j.nodes?.length, zones: j.zones?.length, scenarios: j.scenarios?.length }; } catch { return null; } })();
  const extra = { index_html: count(index, 'extra_flag'), matrix_pwa: count(read('pwa/src/odata/matrix.json'), 'extra_flag'), domain_model: 0, refs_sql: 0 };
  try { extra.domain_model = count(read('docs/migration/ddd/domain-model.json'), 'extra_flag'); } catch {}
  try { extra.refs_sql = count(read('proto/db/seed/templates/refs.sql'), 'extra_flag'); } catch {}
  const supply = { index: count(index, 'supply'), process: count(processSrc, 'supply'), matrix_pwa: count(read('pwa/src/odata/matrix.json'), '"supply"'), domain: 0 };
  try { supply.domain = count(read('docs/migration/ddd/domain-model.json'), 'supply'); } catch {}

  const out = {
    task: '10.16-A-census-readonly', root: ROOT,
    index_html: { roles: idxRoles, statuses: idxStatuses, columns: idxColumns, roleProfiles: idxProfiles, fieldRules: idxFieldRules, directories: idxDirect, vehicleFill: idxVEH, size: index.length },
    process_html: { cov: cov, roles: procRoles, nodes: nodes, zones: zones, scenarios: scen, statusTitle: statusT, size: processSrc.length },
    matrices,
    domainModel10_15: dm,
    extra_flag_occurrences: extra,
    supply_occurrences: supply,
    git: { head: '', baseCandidate: '19b9a6010d9fbb500221ca8a89c1d45dd192ea50', treeClean: false },
  };
  console.log(JSON.stringify(out, null, 2));
}

census();
