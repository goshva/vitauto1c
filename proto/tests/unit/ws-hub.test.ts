// §6.1/§10.4: Bun WebSocket-хаб (src/ws-hub.ts) — замена Go platform/ws/hub.go, единый Bun entrypoint (server.ts
// /ws upgrade), гарантии §6.4 (ровно один send на подписчика — без «двойного движения»; broadcast не шлёт в
// другие каналы). Bun-only, in-memory, БД/сервер не нужны.
import { describe, expect, test } from 'bun:test';
import { createHub, type WsSocket } from '../../src/ws-hub.ts';

class Rec implements WsSocket { sent: string[] = []; send(data: string): void { this.sent.push(data); } }

describe('§6.1/§10.4 ws-hub (bun) — замена Go hub.go; один send на подписчика, без двойного движения §6.4', () => {
  test('broadcast доставляет ровно одно сообщение на подписчика канала (не дублирует; нет лишних каналов)', () => {
    const hub = createHub();
    const a = new Rec(), b = new Rec();
    hub.subscribe('moves', a); hub.subscribe('moves', b);
    const n = hub.broadcast('moves', { kind: 'reserve', lineId: 'L1' });
    expect(n).toBe(2); // ровно по одному send на подписчика
    expect(a.sent).toEqual([JSON.stringify({ channel: 'moves', data: { kind: 'reserve', lineId: 'L1' } })]);
    expect(b.sent).toEqual(a.sent); // идентичный payload, один раз
    expect(a.sent.length).toBe(1); // НЕ «двойное движение» (не 2 send одному сокету)
    // канал-сосед не получает (нет утечки между каналами — §2.1 единая маршрутизация событий)
    const c = new Rec(); hub.subscribe('audit', c);
    hub.broadcast('moves', { x: 1 });
    expect(c.sent).toEqual([]);
  });

  test('subscribe/unsubscribe; пустой канал → 0 отправлений; повторная подписка не удваивает (Set)', () => {
    const hub = createHub();
    const s = new Rec();
    hub.subscribe('events', s);
    hub.subscribe('events', s); // дубликат подписки — Set, не два сокета
    hub.unsubscribe('events', s);
    expect(hub.broadcast('events', { a: 1 })).toBe(0); // отпишись → 0
    const other = new Rec(); hub.subscribe('events', other);
    expect(hub.broadcast('events', {})).toBe(1);
    // отложенный канал, которого нет → 0 без throw
    expect(hub.broadcast('no-such-channel', {})).toBe(0);
  });
});