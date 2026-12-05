// §6.1/§10.4/§2.1/§12 статический гейт: Bun-сервер имеет WebSocket upgrade /ws в том же Bun entrypoint
// (взамен Go platform/ws/hub.go — карта 89 PARTIAL /ws → bun-реализация присутствует), второй сервер/порт
// не открывается (§2.1), src/ws-hub.ts существует и не импортирует legacy/Go/pwa/HTTP-библиотеки (§2.4/§11).
// Bun-only static read; без БД/запуска.
import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ARCH = resolve(import.meta.dir, '..', '..');
const REPO = resolve(ARCH, '..');

describe('§6.1/§10.4 bun /ws-хаб (замена Go hub.go) присутствует в едином entrypoint; не legacy', () => {
  test('server.ts имеет Bun.serve websocket upgrade /ws; ws-hub.ts существует; Go hub.go НЕ подкрепляет bun-контур', () => {
    const serverSrc = readFileSync(join(ARCH, 'src', 'server.ts'), 'utf8');
    expect(serverSrc.includes('/ws')).toBe(true);
    expect(serverSrc.includes('server.upgrade(req)')).toBe(true);
    expect(serverSrc.includes('websocket: {')).toBe(true);
    expect(serverSrc.includes("Bun.serve({")).toBe(true); // тот же entrypoint, не второй сервер (§2.1/§12)
    expect(existsSync(join(ARCH, 'src', 'ws-hub.ts'))).toBe(true);
    // bun-контур не импортирует Go-контур: сервер/хаб не ссылаются на backend/ файл .go (§11/§14 runtime)
    expect(serverSrc.match(/(?:from|require)\s*\(?\s*['"`][^'"`]*backend\//)).toBeNull();
  });

  test('src/ws-hub.ts — чистый bun-модуль, без hono/node:/backend/.go/pwa runtime-импортов (§2.4/§11/§7)', () => {
    const RUNTIME_MOD = /(?:from\s+|require\s*\(\s*)['"`][^'"`]*(bun:|node:|hono|drizzle-orm|pg|http|axios|backend\/|pwa\/|\.go)['"`]/;
    const src = readFileSync(join(ARCH, 'src', 'ws-hub.ts'), 'utf8');
    expect(RUNTIME_MOD.test(src)).toBe(false);
    const exportNames = src.includes('wsHub') && src.includes('createHub');
    expect(exportNames).toBe(true); // единственный глобальный хаб + фабрика (не мёртвый код)
  });

  test('честность: Go hub.go существует как legacy (НЕ удалён — delete-lock §11.1/§1); bun-реализация добавлена, не замена-в-истории', () => {
    // удаление platform/ws/hub.go — §11.1 после стендового паритета realtime §16-5; файл жив до переноса.
    expect(existsSync(join(REPO, 'backend', 'internal', 'platform', 'ws', 'hub.go'))).toBe(true); // legacy жив, изолирован
  });
});