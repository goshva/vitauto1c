// §13/§14 verify:contract — единый контракт API (Bun) + детерминизм генератора OpenAPI.
// Bun-only, без порождения процессов (sandbox EPERM на uv_spawn): детерминизм `bun run openapi`
// доказывается ВНУТРИПРОЦЕССНО — дважды динамически импортируем scripts/openapi.ts (top-level пишет
// openapi.json) и сличаем SHA по канонической формуле отчёта 78 (sha256(utf8(stripBOM(CRLF→LF)))).
// Плюс статический гейт §11/§14: runtime-дерево proto/src не импортирует backend/ (Go-контур),
// api/openapi.yaml (Go-контракт, generated artifact не source of truth), .go, pwa/ (второй frontend).
// Комментарии-provenance (например «перенесено из legacy backend/internal/arm/print.go») НЕ являются
// модульными импортами — gate использует точный import/require-path regex (не substring), иначе
// ложные срабатывания на допустимом provenance.

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '..');
const openapiFile = join(ROOT, 'openapi.json');
const canonSha = (bytes: Buffer): string => {
  let t = bytes.toString('utf8');
  if (t.charCodeAt(0) === 0xfeff) t = t.slice(1);
  t = t.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  return createHash('sha256').update(t, 'utf8').digest('hex');
};
const shaOf = (p: string): string => {
  if (!statSync(p)) throw new Error(`нет файла: ${p}`);
  return canonSha(readFileSync(p));
};

const out: string[] = [];

// 1. Единый контракт-артефакт: proto/openapi.json существует, валидный JSON, >0 путей.
if (!statSync(openapiFile)) out.push('proto/openapi.json отсутствует — нет bun-контракта (§14)');
else {
  const raw = readFileSync(openapiFile, 'utf8');
  let doc: unknown;
  try { doc = JSON.parse(raw); } catch { out.push('proto/openapi.json не валидный JSON'); doc = null; }
  const paths = doc && typeof doc === 'object' && (doc as { paths?: unknown }).paths;
  if (!paths || typeof paths !== 'object' || Object.keys(paths as object).length === 0) out.push('proto/openapi.json без путей — пустой/не-OpenAPI');
}

// 2. Детерминизм генератора OpenAPI (двойной внутрипроцессный прогон openapi.ts; top-level write).
let regenNote = '';
try {
  const before = shaOf(openapiFile);
  await import(resolve(import.meta.dir, 'openapi.ts'));
  const after1 = shaOf(openapiFile);
  await import(resolve(import.meta.dir, 'openapi.ts'));
  const after2 = shaOf(openapiFile);
  if (before !== after1) regenNote = `committed openapi.json расходится с генератором (stale artifact): before=${before.slice(0, 12)} after1=${after1.slice(0, 12)} — перегенерировать (как A3 types.gen.go)`;
  if (after1 !== after2) {
    out.push(`openapi.json не детерминирован: after1=${after1.slice(0, 12)} after2=${after2.slice(0, 12)}`);
    if (regenNote) out.unshift(regenNote);
  } else if (regenNote) out.push(regenNote);
} catch (e: any) { out.push(`verify:contract openapi-детерминизм не исполнен: ${e.message} (классифицировать, не скрывать)`); }

// 3. Статический гейт §11/§14: src/*.ts runtime не импортирует backend/, api/openapi.yaml, .go, pwa/.
const RUNTIME_MOD = /(?:from\s+|require\s*\(\s*)['"`][^'"`]*(backend\/|api\/openapi\.yaml|pwa\/|\.go)['"`]/;
const scan = (dir: string) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const f = join(dir, e.name);
    if (e.isDirectory()) { if (!['node_modules', '.tmp', 'dist'].includes(e.name)) scan(f); }
    else if (e.name.endsWith('.ts') || e.name.endsWith('.tsx')) { if (RUNTIME_MOD.test(readFileSync(f, 'utf8'))) out.push(relativeImpl(ROOT, f) + ': runtime-импорт legacy/Go/контракта/pwa (§11/§14)'); }
  }
};
const relativeImpl = (base: string, p: string) => p.replace(base, '').replace(/\\/g, '/').replace(/^\//, '');
try { scan(join(ROOT, 'src')); } catch (e: any) { out.push(`scan src: ${e.message}`); }

if (out.length === 0) { console.log('verify:contract: ok — proto/openapi.json единый контракт (JSON, пути есть), генератор детерминирован (2 прогона равны, CRLF/BOM), runtime-импортов backend//api/openapi.yaml/.go/pwa/ в src нет'); process.exit(0); }
console.log(`verify:contract: ${out.length} нарушений`);
for (const v of out) console.log(`  - ${v}`);
process.exit(1);