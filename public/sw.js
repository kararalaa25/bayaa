self.addEventListener('push', e => {
  const n = e.data ? e.data.json() : {};
  e.waitUntil(self.registration.showNotification(n.title || 'بيّاع', { body: n.body, dir: 'rtl', lang: 'ar', icon: '/icon-192.png', badge: '/icon-192.png', tag: n.tag, data: { url: n.url || '/app' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data.url, self.location.origin).href;
  e.waitUntil(clients.matchAll({ type: 'window' }).then(ws => { const w = ws[0]; return w ? w.navigate(url).then(x => x && x.focus()) : clients.openWindow(url); }));
});
