import { readFileSync } from 'node:fs';

const spec = readFileSync('prototype-spec.md', 'utf8');
const intro = JSON.parse(readFileSync('logs/ref-schema.json', 'utf8'));

// Карта 82 столбцов из задания: | N | `col` | **MARK** | ...
const map = [];
for (const m of spec.matchAll(/^\| (\d+) \| `([a-z0-9_]+)` \| (?:\*\*)?(L|F|D|R|V|M|✗)(?:\*\*)? \|/gm)) {
  map.push({ pos: +m[1], name: m[2], mark: m[3] });
}
if (map.length !== 82) throw new Error(`карта неполная: ${map.length}`);

const byName = new Map(intro['arm.line'].map((c) => [c.name, c]));
const groups = { L: [], F: [], M: [], V: [], D: [], R: [], '✗': [] };
for (const m of map) {
  const col = byName.get(m.name);
  if (!col) throw new Error(`столбца ${m.name} нет в arm.line`);
  groups[m.mark].push({ ...m, ...col });
}

console.log('L=' + groups.L.length, 'F=' + groups.F.length, 'M=' + groups.M.length,
  'V=' + groups.V.length, 'D=' + groups.D.length, 'R=' + groups.R.length, '✗=' + groups['✗'].length);

const show = (label, arr) => {
  console.log(`\n=== ${label} (${arr.length}) ===`);
  for (const c of arr) console.log(`  ${c.name.padEnd(26)} ${c.udt.padEnd(12)} ${c.len || c.prec || ''}`);
};
show('L → line', groups.L);
show('F → line_fact', groups.F);
show('M → line_mark', groups.M);
show('V → представление', groups.V);
