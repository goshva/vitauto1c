// Проверки самой модели узлов (Step 5). Стенд не нужен — это чтение JSON.
// Здесь ловятся расхождения ДВУХ файлов модели между собой: node-map.json (рукописный)
// и domain-model.json (сгенерированный из process.html).
import { test, expect } from '@playwright/test';
import {
  allNodes, nodeMap, nodesMissingMeta, metaWithoutNode, rolesWithLanes,
} from './fixtures/nodes';
import { domain } from './fixtures/domain';

test('model has 45 nodes', () => {
  expect(allNodes.length, 'число узлов в domain-model.json').toBe(45);
});

test('node ids agree between node-map.json and domain-model.json', () => {
  // node-map.nodes — объект, domain.nodes — массив. Расхождение = модель разъехалась.
  expect(nodesMissingMeta, 'узлы domain-model без записи в node-map').toEqual([]);
  expect(metaWithoutNode, 'записи node-map без узла в domain-model').toEqual([]);
  expect(Object.keys(nodeMap.nodes).sort()).toEqual(domain.nodes.map(n => n.id).sort());
});

test('every node has role and title', () => {
  const bad = allNodes.filter(n => !n.role || !n.title).map(n => n.id);
  expect(bad, `узлы без role/title: ${bad.join(', ')}`).toEqual([]);
});

test('every node has a coverage value', () => {
  const bad = allNodes.filter(n => !['ok', 'part', 'no'].includes(n.cov)).map(n => n.id);
  expect(bad, `узлы с неизвестным cov: ${bad.join(', ')}`).toEqual([]);
});

test('roles[].lanes cover exactly the in-process nodes', () => {
  const assigned = new Set(rolesWithLanes.flatMap(r => r.lanes));
  // Каждая дорожка должна совпадать с узлами своей роли — на этом основан
  // вывод роли из DOM в process-nodes.spec.ts (C12).
  for (const role of rolesWithLanes) {
    const byRole = allNodes.filter(n => n.role === role.id).map(n => n.id).sort();
    expect([...role.lanes].sort(), `дорожка ${role.id} не совпадает с узлами этой роли`).toEqual(byRole);
  }
  const inProcess = allNodes.filter(n => rolesWithLanes.some(r => r.inProcess && r.lanes.includes(n.id)));
  expect(assigned.size, 'узлы вне дорожек').toBe(inProcess.length);
  expect([...assigned].sort()).toEqual(inProcess.map(n => n.id).sort());
});

test('all 45 nodes are assigned to a lane', () => {
  const assigned = new Set(rolesWithLanes.flatMap(r => r.lanes));
  const orphans = allNodes.map(n => n.id).filter(id => !assigned.has(id));
  expect(orphans, `узлы без дорожки: ${orphans.join(', ')}`).toEqual([]);
});

test('each node links only to nodes that exist (next-links are closed)', () => {
  const ids = new Set(allNodes.map(n => n.id));
  const dangling: string[] = [];
  for (const n of allNodes) {
    for (const link of n.next ?? []) {
      if (!ids.has(link.to)) dangling.push(`${n.id} → ${link.to}`);
    }
  }
  expect(dangling, `ссылки на несуществующие узлы: ${dangling.join(', ')}`).toEqual([]);
});
