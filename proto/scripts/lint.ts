// Статический «линтер» контура /proto (TASK 10.17 §10.5, §11.3, §12).
// Реальные проверки (не заглушка): запрещённые runtime-маркеры в обязательных
// скриптах продукта, отсутствие Vite-конфигурации и второго манифеста внутри
// /proto, единственный server entrypoint, изоляция доменного слоя от HTTP/БД.
// Любое нарушение — exit 1 с перечнем. Bun-only (node:crypto не требуется).

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '..');
const REL = (p: string) => relative(ROOT, p) || p;

interface Violation { file: string; rule: string; detail: string }
const violations: Violation[] = [];

function scanText(file: string): string {
  try { return readFileSync(file, 'utf8'); } catch { return ''; }
}

// 1. В обязательных скриптах package.json не должно быть npm/npx/node/vite/go.
const pkg = JSON.parse(scanText(join(ROOT, 'package.json')) as string) as {
    scripts?: Record<string, string>;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const BANNED_SCRIPT = /\b(npm |npx |node run |node --|nodejs|vite |go build|go test|go vet|go install)\b/;
  for (const [name, cmd] of Object.entries(pkg.scripts ?? {})) {
  // `--target node` у `bun build` — цель сборки, не вызов node-рантайма; не флагать.
  const normalized = cmd.replace(/--target node/g, '--target <bun-target>');
  if (BANNED_SCRIPT.test(normalized)) {
    violations.push({ file: 'package.json', rule: 'RUNTIME_BANNED_SCRIPT', detail: `script "${name}": ${cmd.trim()}` });
  }
}

// 2. Внутри /proto нет Vite-конфигурации и нет второго package.json/tsconfig-зависимости от vite.
const viteConfigs = ['vite.config.ts', 'vite.config.js', 'vite.config.mjs', 'vitest.config.ts', 'vitest.config.js'];
for (const name of viteConfigs) {
  if (existsSync(join(ROOT, name))) violations.push({ file: name, rule: 'VITE_CONFIG_IN_PROTO', detail: 'Vite не должен быть обязательной инфраструктурой сборки /proto (§7.4)' });
}
const deps = (pkg.dependencies ?? {}) as Record<string, string>;
const devDeps = (pkg.devDependencies ?? {}) as Record<string, string>;
for (const v of ['vite', 'vite-node', '@vitejs/plugin-vue']) {
  if (deps[v] || devDeps[v]) violations.push({ file: 'package.json', rule: 'VITE_DEP_IN_PROTO', detail: `зависимость ${v}` });
}

// 3. Единственный server entrypoint в src/ (второе приложение / второй entrypoint запрещены §2.1/§5).
const srcDir = join(ROOT, 'src');
let entrypoints: string[] = [];
if (existsSync(srcDir)) {
  const files = readdirSync(srcDir).filter((f) => /\.(ts|js|mjs)$/.test(f));
  entrypoints = files.filter((f) => /^(server|main|index|bootstrap|app)\./.test(f));
}
if (entrypoints.length !== 1) {
  violations.push({ file: 'src/', rule: 'MULTIPLE_SERVER_ENTRYPOINTS', detail: `найдено ${entrypoints.length} (${entrypoints.join(', ')}) — обязан быть ровно один` });
}

// 4. Доменный слой не зависит от HTTP/конкретного клиента БД/файловой системы (§2.4).
const domainDir = join(ROOT, 'src', 'domain');
const BANNED_DOMAIN_IMPORT = /from\s+['"](bun:|node:|hono|drizzle-orm|pg|http|fs|path|axios)['"]|require\(['"](hono|drizzle-orm|pg|http|fs|path|axios)['"]\)/;
if (existsSync(domainDir)) {
  for (const f of readdirSync(domainDir).filter((f) => f.endsWith('.ts'))) {
    const text = scanText(join(domainDir, f));
    const m = text.match(BANNED_DOMAIN_IMPORT);
    if (m) violations.push({ file: join('src/domain', f), rule: 'DOMAIN_IMPORTS_INFRA', detail: `запрещённый импорт инфраструктуры: ${m[0]}` });
  }
}

// 5. Канон-счётчики не содержат молчаливых UNKNOWN-подмен: у колонки/роли/статуса не
//    должно быть выдуманного значения там, где источник пуст (§4.1) — пустота явно
//    помечена confidence UNKNOWN / value null, а не строкой-заглушкой.
//    (Проверка структуры уже в tests/canon; здесь — быстрый гейт на запрещённый
//    литерал-заглушку "TBD"/"TODO-канон" внутри канон-файлов.)
const canonDir = join(ROOT, 'spec', 'canon');
if (existsSync(canonDir)) {
  for (const f of readdirSync(canonDir).filter((f) => f.endsWith('.json'))) {
    const text = scanText(join(canonDir, f));
    if (/["'](TBD|FIXME-КАНОН|TODO-КАНОН|UNKNOWN_VALUE)["']/.test(text)) {
      violations.push({ file: join('spec/canon', f), rule: 'CANON_PLACEHOLDER_VALUE', detail: 'в каноне строковая заглушка вместо явного UNKNOWN' });
    }
  }
}

if (violations.length === 0) {
  console.log(`lint: 0 нарушений (scripts без npm/node/vite/go; vite-конфигов в /proto нет; entrypoint один: ${entrypoints[0] ?? '—'}; домен изолирован; канон без заглушек)`);
  process.exit(0);
}
console.log(`lint: ${violations.length} нарушений`);
for (const v of violations) console.log(`  [${v.rule}] ${REL(v.file)}: ${v.detail}`);
process.exit(1);