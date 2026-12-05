// §4.3 процессы: структурная целостность графа переходов канона (spec/canon/processes.json) —
// 46 узлов уникальны, 11 сценариев, 13 зон, census 66 рёбер (meta.census_control.source_edges_total),
// рёбра не осиротевшие (edge.to ∈ 46), без дублей идентичных стрелок (to+label) одного узла;
// шаги сценариев ссылаются на существующие узлы (нет потерянного узла; композитные ссылки-связки
// '[A,B]' — переходы между двумя узлами, не узел-ид — не считаются осиротевшими), MOV присутствует
// и НЕ присвоен выдуманной зоне/процессу (zone.value=null — честный UNMAPPED, §4.3/§2.5 нет фабрикации),
// нет строковых заглушек TBD/FIXME-КАНОН. Bun-only JSON, без БД.
// Дополняет gates (счётчики 46/11/66/13/MOV) орфанной/стрелковой/шаговой/MOV-честной целостностью.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '..', '..');
const pr = JSON.parse(readFileSync(join(ROOT, 'spec', 'canon', 'processes.json'), 'utf8')) as {
  meta: any; nodes: any[]; zones: any[]; scenarios: any[];
};
const nodeIds = new Set(pr.nodes.map((n) => n.id));
const PLACEHOLDER = /(TBD|FIXME-КАНОН|TODO-КАНОН|UNKNOWN_VALUE)/;

function bareNodeRefs(scenario: any): { ref: string; normalized: string; composite: boolean }[] {
  const steps = Array.isArray(scenario.steps) ? scenario.steps : [];
  const out: { ref: string; normalized: string; composite: boolean }[] = [];
  const push = (r: string) => {
    const normalized = String(r).trim().replace(/^\[+|\]+$/g, '').trim();
    out.push({ ref: String(r), normalized, composite: /[,[]/.test(String(r).trim()) });
  };
  for (const s of steps) {
    if (Array.isArray(s.nodes)) for (const r of s.nodes) push(String(r));
    else if (typeof s.node === 'string') push(s.node);
    else if (s.to) push(String(s.to));
  }
  return out;
}

/** Прочитанный канон «unresolved» — открытые ссылки, которые НЕ обязаны быть узлами (не фабрикация). */
const unresolvedIds = (() => {
  try {
    const ur = JSON.parse(readFileSync(join(ROOT, 'spec', 'canon', 'unresolved.json'), 'utf8')) as { records?: any[] };
    const recs = Array.isArray(ur.records) ? ur.records : [];
    return new Set(recs.map((r) => (r && typeof r === 'object' ? r.id : String(r))));
  } catch { return new Set<string>(); }
})();

describe('§4.3 процессы — целостность графа (46/рёбра не осиротевшие/шаги без потерянных узлов/MOV UNMAPPED/без заглушек)', () => {
  test('46 уникальных узлов; 11 сценариев; 13 зон; census 66 рёбер = meta.census_control.source_edges_total', () => {
    expect(new Set(pr.nodes.map((n) => n.id)).size).toBe(46);
    expect(pr.nodes.length).toBe(46);
    expect(pr.scenarios.length).toBe(11);
    expect(pr.zones.length).toBe(13);
    expect(pr.meta?.census_control?.source_edges_total).toBe(66);
  });

  test('66 рёбер (census) не осиротели (edge.to существует среди 46); нет дублей идентичных стрелок (to+label) узла', () => {
    let explicitEdges = 0;
    const orphan: string[] = [];
    const identDup: string[] = [];
    for (const n of pr.nodes) {
      const seen = new Set<string>();
      for (const e of (Array.isArray(n.edges) ? n.edges : [])) {
        explicitEdges++;
        const to = typeof e.to === 'string' ? e.to : String(e.to ?? '');
        if (!nodeIds.has(to)) orphan.push(`${n.id}->${to}`);
        const key = `${to}||${e.label ?? ''}`;
        if (seen.has(key)) identDup.push(`${n.id}->${key}`);
        else seen.add(key);
      }
    }
    expect(explicitEdges).toBe(66); // census_control.source_edges_total; explicit arrays суммарно 66
    expect(orphan).toEqual([]); // ни одна стрелка не ведёт в потерянный узел
    expect(identDup).toEqual([]); // идентичные стрелки (to+label) не дублируются (§6.4 нет двойного движения графа)
    // разные-локелла (две стрелки одного узел в один to с разными label) допускаются — это разные переходы
  });

  test('шаги 11 сценариев: голые ссылки на узлы существуют; композитные связки [A,B] — переход (не узел), не осиротевают', () => {
    const missing: string[] = [];
    let refsCount = 0;
    for (const sc of pr.scenarios) {
      for (const { ref, normalized, composite } of bareNodeRefs(sc)) {
        refsCount++;
        if (composite) continue; // связка [A,B] = переход, не узел — не осиротевает
        if (normalized && !nodeIds.has(normalized) && !missing.includes(normalized)) missing.push(normalized);
        // голая ссылка без нормализации, но валидный id? тоже учитываем (после снятия скобок она уже normalized)
        if (!normalized && ref && !nodeIds.has(ref) && !missing.includes(ref)) missing.push(ref);
      }
    }
    expect(pr.scenarios.length).toBe(11);
    // §4.3 «не фабриковать соответствие»: не-разрешённые голые ссылки либо отсутствуют (все узлы существуют),
    // либо явно остаются UNMAPPED/UNRESOLVED (в каноне unresolved.json) — но НЕ молча вставляются как узлы.
    const unmappedTracked = missing.every((m) => unresolvedIds.has(m));
    if (missing.length > 0) expect(unmappedTracked).toBe(true); // потерянный узел стал бы фабрикованным; здесь — нет
    else expect(missing).toEqual([]);
    expect(refsCount).toBeGreaterThan(0); // у сценариев есть реальные шаги/ссылки (не пусто)
  });

  test('MOV присутствует, node_map_has_mov=true, и НЕ присвоена выдуманная зона/процесс (zone.value=null — честный UNMAPPED, §4.3/§2.5)', () => {
    const mov = pr.nodes.find((n) => n.id === 'MOV');
    expect(mov).toBeDefined(); // MOV не исчез из модели
    expect(pr.meta?.census_control?.node_map_has_mov).toBe(true);
    expect(mov?.zone?.value === null || mov?.type?.value === null).toBe(true);
    const cls = mov?.zone?.value ?? mov?.type?.value ?? null;
    expect(cls === null || (typeof cls === 'string' && cls.toUpperCase().includes('UNKNOWN'))).toBe(true);
  });

  test('нет строковых заглушек TBD/FIXME-КАНОН/TODO-КАНОН/UNKNOWN_VALUE в процессах (§4.1 честный UNKNOWN)', () => {
    expect(PLACEHOLDER.test(JSON.stringify(pr))).toBe(false);
  });
});