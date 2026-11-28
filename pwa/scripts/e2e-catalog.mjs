#!/usr/bin/env node
// Каталог e2e из модели (Step 13a, решение D11).
//
// Генерирует docs/e2e/catalog.md: что именно покрыто тестами, посчитанное по модели,
// а не переписанное руками. Детерминирован: повторный запуск не меняет файл
// (проверяется в CI через git diff --exit-code).
//
//   node pwa/scripts/e2e-catalog.mjs            # в stdout
//   node pwa/scripts/e2e-catalog.mjs > docs/e2e/catalog.md

import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const readJson = rel => JSON.parse(readFileSync(join(ROOT, rel), 'utf8'));

const domain = readJson('docs/migration/ddd/domain-model.json');
const nodeMap = readJson('docs/migration/ddd/node-map.json');

const nodeIds = domain.nodes.map(n => n.id);
const inScenarios = new Set(domain.scenarios.flatMap(s => s.steps.flatMap(st => st.nodes)));
const orphanNodes = nodeIds.filter(id => !inScenarios.has(id));
const stepsTotal = domain.scenarios.reduce((a, s) => a + s.steps.length, 0);
const withMeta = nodeIds.filter(id => id in nodeMap.nodes).length;

const out = [];
const w = s => out.push(s);

w('# Каталог e2e — покрытие по модели');
w('');
w('> Сгенерировано `node pwa/scripts/e2e-catalog.mjs`. Не править руками:');
w('> источник — `docs/migration/ddd/{domain-model,node-map}.json`.');
w('');
w('## Сводка');
w('');
w('| Что | Число | Источник |');
w('|---|---|---|');
w(`| Узлов в модели | ${nodeIds.length} | domain-model.json \`nodes\` |`);
w(`| Узлов с метаданными | ${withMeta} | node-map.json \`nodes\` |`);
w(`| Узлов внутри процессов | ${inScenarios.size} | domain-model.json \`scenarios\` |`);
w(`| Узлов вне процессов | ${orphanNodes.length} | производное |`);
w(`| Процессов (сценариев) | ${domain.scenarios.length} | domain-model.json \`scenarios\` |`);
w(`| Шагов во всех процессах | ${stepsTotal} | производное |`);
w(`| UI-переходов (кнопок) | ${domain.uiTransitions.length} | domain-model.json \`uiTransitions\` |`);
w(`| Серверных переходов FSM | ${domain.transitions.length} | domain-model.json \`transitions\` |`);
w(`| Ролей процесса | ${domain.roles.filter(r => r.inProcess).length} | domain-model.json \`roles\` |`);
w('');
w('## Узлы по дорожкам ролей');
w('');
w('| Роль | Узлов | Узлы |');
w('|---|---|---|');
for (const role of domain.roles.filter(r => r.inProcess)) {
  w(`| \`${role.id}\` (${role.title}) | ${role.lanes.length} | ${role.lanes.join(', ')} |`);
}
w('');
w('Узлы вне процессов (покрываются поузловым спеком, сквозным прогоном — принципиально нет):');
w('');
w(`\`${orphanNodes.join('`, `')}\``);
w('');
w('## Процессы (сценарии)');
w('');
w('| Процесс | Группа | Шагов | Первый узел | Последний узел |');
w('|---|---|---|---|---|');
for (const s of domain.scenarios) {
  const first = s.steps[0]?.nodes?.join(' ') ?? '—';
  const last = s.steps[s.steps.length - 1]?.nodes?.join(' ') ?? '—';
  w(`| \`${s.id}\` ${s.title} | ${s.group} | ${s.steps.length} | ${first} | ${last} |`);
}
w('');
w('## UI-переходы (кнопки интерфейса)');
w('');
w('| Код | Название | Узел | Роли | Виды | Статусы-источники |');
w('|---|---|---|---|---|---|');
for (const t of domain.uiTransitions) {
  const from = t.rules.flatMap(r => r.from).join(', ');
  w(`| \`${t.to}\` | ${t.title} | ${t.node} | ${t.roles.join(', ')} | ${(t.views ?? []).join(', ')} | ${from} |`);
}
w('');
w('## Серверная таблица FSM');
w('');
w('| Код | Статус 1С | Из статусов | Роли |');
w('|---|---|---|---|');
for (const t of domain.transitions) {
  w(`| \`${t.to}\` | ${t.onecStatus} | ${t.from.join(', ')} | ${t.roles.join(', ')} |`);
}
w('');
w('## Спеки');
w('');
w('Список берётся из каталога `pwa/e2e`, а не задан руками: новый спек попадает в каталог');
w('сам. Описание — первая строка комментария в начале файла.');
w('');
w('| Спек | Назначение |');
w('|---|---|');

const specDir = join(ROOT, 'pwa/e2e');
const specs = readdirSync(specDir).filter(f => f.endsWith('.spec.ts')).sort();
if (specs.length === 0) throw new Error('в pwa/e2e не найдено ни одного *.spec.ts');

for (const f of specs) {
  const src = readFileSync(join(specDir, f), 'utf8');
  const purpose = src.split('\n')
    .map(l => l.trim())
    .find(l => l.startsWith('//') && l.length > 4)
    ?.replace(/^\/\/\s?/, '')
    .replace(/\|/g, '/') ?? '';
  w(`| \`e2e/${f}\` | ${purpose} |`);
}
w('');
w(`Всего спеков: ${specs.length}. Модельные (` + '`nodes-model`' + `, ` + '`transitions-model`' + `)`);
w('стенда не требуют — они читают JSON-модель.');
w('');

process.stdout.write(out.join('\n') + '\n');
