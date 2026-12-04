import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';

// Подготовка базы перед e2e: справочники + все сиды процессов. Всегда идемпотентно.
//
// Почему `bun run db/seed.ts --all` отдельным процессом, а не импортом: e2e
// выполняется транспайлером Playwright (Node), а `db/seed.ts` рассчитан на Bun —
// импорт тащил бы Bun-специфику в Node. Отдельный процесс даёт ту же базу.
//
// Путь к `bun` ищется явно: в PATH лежит `bun.ps1` (npm-обёртка), которую
// `execFileSync` НЕ запускает — падает «spawnSync bun ENOENT». Сам `.exe` рядом.

function bunPath(): string {
  const candidates = [
    process.env.BUN_PATH,
    process.env.APPDATA ? join(process.env.APPDATA, 'npm/node_modules/bun/bin/bun.exe') : undefined,
    'bun',
  ].filter((p): p is string => Boolean(p));
  for (const c of candidates) if (c === 'bun' || existsSync(c)) return c;
  return 'bun';
}

function log(tag: string, data: string): void {
  const dir = join(process.cwd(), 'e2e');
  mkdirSync(dir, { recursive: true });
  appendFileSync(join(dir, '.api-start.log'), `[${tag}] ${new Date().toISOString()} ${data}\n`);
}

/** TASK 10.15-D: e2e-job реально поднимает прото-API (health-gated; сбои пишутся
 * в e2e/.api-start.log), а не прячет сбой старта за увеличенным таймаутом.
 * Стенд должен быть готов за 20s, иначе — исключение с диагностикой. */
function startProtoApi(port: number): void {
  const bin = bunPath();
  const env = {
    ...process.env,
    DATABASE_URL: process.env.DATABASE_URL ?? 'postgres://postgres:postgres@127.0.0.1:5434/vitauto_proto',
    PORT: String(port),
  };
  const server = spawn(bin, ['run', 'src/server.ts'], { cwd: process.cwd(), env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  if (server.stdout) server.stdout.on('data', (d: Buffer) => log('api-out', d.toString().trimEnd()));
  if (server.stderr) server.stderr.on('data', (d: Buffer) => log('api-err', d.toString().trimEnd()));
  log('api-start', `pid=${server.pid ?? 'detached'} port=${port}`);
}

export default async function globalSetup(): Promise<void> {
  execFileSync(bunPath(), ['run', 'db/seed.ts', '--all'], { cwd: process.cwd(), stdio: 'inherit', env: { ...process.env } });

  const port = Number(process.env.PORT ?? process.env.PROTO_PORT ?? 18190);
  startProtoApi(port);

  const deadline = Date.now() + 20_000;
  let last = 'нет ответа';
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/health`);
      if (res.status >= 200 && res.status < 500) { log('api-start', `health ${res.status} OK`); return; }
      last = `health ${res.status}`;
    } catch { last = 'health refused'; }
    await new Promise((r) => setTimeout(r, 250));
  }
  log('api-start', `стенд не поднялся за 20s: ${last}`);
  throw new Error(`прото-API (127.0.0.1:${port}) не готово за 20s — см. proto/e2e/.api-start.log`);
}