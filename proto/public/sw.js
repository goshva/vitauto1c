// Offline-shell для целевого Bun-продукта (§7.3 PWA сохранение): кэширует статику оболочки.
// Устанавливается и активируется без гонок (skipWaiting/clients.claim), перехват fetch — кэш-первый
// для предзагруженной оболочки (app.css/htmx + навигация '/'), сеть как fallback. Обновление версии
// кэша — сменой CACHE (инвалидация §7.3 «cache invalidation»).
const CACHE = 'vitauto-arm-shell-v1';
const PRECACHE = ['/static/app.css', '/static/htmx.min.js', '/'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (e) => {
  e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
});