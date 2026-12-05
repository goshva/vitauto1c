// Регистрация SW оболочки целевого Bun-продукта (§7.3). Отложенная регистрация после load,
// scope '/static/' (sw.js отдаётся статическим маршрутом), тихий catch — fallout не ломает вход.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/static/sw.js', { scope: '/static/' }).catch(() => {});
  });
}