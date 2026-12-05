// §6.1/§10.4 WebSocket-хаб реального времени целевого Bun-продукта (заменяет Go `platform/ws/hub.go`,
// частичный /ws в карте 89 §C.4 → bun-реализация; e2e-realtime — стенд §10.4/§16-5, честно отдельно).
// Чистый in-memory слой (+server.ts подключает Bun.serve websocket upgrade на /ws — единый entrypoint §2.1):
// каналы, подписка/отписка, broadcast с одним отправлением на сокет (без «двойного движения» §6.4 — ведомство
// событий шлёт ровно один раз на соединение; unit-верификация tests/architecture/ws-bun.test.ts, без сервера).
export interface WsSocket { send(data: string): void; }

export interface WsMessage { channel: string; data: unknown; }

export interface WsHub {
  /** подписчики по каналу (одна подписка соединения на канал; дубликат не удваивает — Set). */
  subscribers(channel: string): Set<WsSocket>;
  subscribe(channel: string, socket: WsSocket): void;
  unsubscribe(channel: string, socket: WsSocket): void;
  /** ровно ОДНО сообщение на подписчика канала; нет рассылки в другие каналы; нет повторного отправления. */
  broadcast(channel: string, data: unknown): number;
}

/** Создаёт хаб. Канал создаётся лениво при первой подписке; пустой канал → 0 отправлений. */
export function createHub(): WsHub {
  const channels = new Map<string, Set<WsSocket>>();
  const ch = (name: string): Set<WsSocket> => {
    let s = channels.get(name);
    if (!s) { s = new Set(); channels.set(name, s); }
    return s;
  };
  return {
    subscribers: (channel) => ch(channel),
    subscribe: (channel, socket) => { ch(channel).add(socket); },
    unsubscribe: (channel, socket) => { channels.get(channel)?.delete(socket); },
    broadcast: (channel, data) => {
      const sockets = channels.get(channel);
      if (!sockets?.size) return 0;
      const payload = JSON.stringify({ channel, data } satisfies WsMessage);
      let sent = 0;
      for (const s of sockets) { s.send(payload); sent++; }
      return sent; // ровно один send на подписчика; каналов-«соседей» не трогаем
    },
  };
}

/** Единственный глобальный хаб приложения (импортируется server.ts для Bun.serve upgrade /ws). */
export const wsHub = createHub();