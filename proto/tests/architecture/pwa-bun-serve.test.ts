// §7.4/§12: Bun-сервер раздаёт собранный legacy-PWA shell (pwa/dist) под /pwa — единый entrypoint,
// runtime без Vite preview/node/npm для ДОСТАВКИ собранного pwa. НЕ удаляет Vite как инструмент
// сборки pwa (удаление §11.2 только после §7.4 доказательств: pwa shell перенесён в HTMX + pwa
// install + e2e). Честно фиксирует промежуточное состояние «bun раздаёт собранный артефакт; сборка
// pwa всё ещё Vite». Bun-only static read (fs), без БД/сервера.
import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ARCH = resolve(import.meta.dir, '..', '..'); // proto
const REPO = resolve(ARCH, '..');

describe('§7.4/§2.1 Bun раздаёт собранный legacy-PWA shell (single entrypoint; vite не runtime-доставка)', () => {
  test('server.ts монтирует /pwa/* → join(import.meta.dir, "..", "pwa", "dist") (bun serveStatic, не vite preview), session-guard открывает /pwa/ как /static/', () => {
    const src = readFileSync(join(ARCH, 'src', 'server.ts'), 'utf8');
    expect(src.includes('/pwa/*')).toBe(true);
    expect(src.includes("join(import.meta.dir, '..', 'pwa', 'dist')")).toBe(true);
    expect(src.includes('serveStatic(')).toBe(true); // статика hono/bun, не vite
    // /pwa/* публично достижим как /static/* (session-guard isOpen) — bun-раздача собранного
    // pwa/dist не требует сессии и не требует vite-preview в доставке (§7.4/§2.1/§12).
    const guard = readFileSync(join(ARCH, 'src', 'session-guard.ts'), 'utf8');
    expect(guard.includes("path.startsWith('/pwa/')")).toBe(true);
    expect(guard.includes("path.startsWith('/static/')")).toBe(true);
  });

  test('собранный артефакт pwa/dist существует (legacy build, bun-served по /pwa); pwa/vite.config НЕ входит в /proto', () => {
    expect(existsSync(join(REPO, 'pwa', 'dist', 'index.html'))).toBe(true); // собранная оболочка доступна bun
    expect(existsSync(join(ARCH, 'vite.config.ts'))).toBe(false); // внутри /proto Vite-конфига нет (гейт lint §7.4)
    expect(existsSync(join(ARCH, 'vite.config.js'))).toBe(false);
  });

  test('честность: сборка pwa всё ещё Vite (pwa/vite.config существует — legacy контур до §11.2), bun-раздача = не сборка', () => {
    // bun раздаёт уже собранный dist; сборка pwa (vite build) остаётся в pwa/ — не удаляется до §7.4 доказательств.
    expect(existsSync(join(REPO, 'pwa', 'vite.config.js'))).toBe(true); // legacy build tool зафиксирован, не удалён
    expect(existsSync(join(REPO, 'pwa', 'dist', 'manifest.webmanifest'))).toBe(true); // pwa-manifest артефакта доступен под /pwa
  });
});