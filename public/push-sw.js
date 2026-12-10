// يُضاف إلى عامل الخدمة (vite.config.ts ← workbox.importScripts): يعرض إشعار الأذان الذي يرسله خادم سكينة
// حتى والتطبيق مغلق، ويفتح التطبيق عند الضغط عليه.
/* eslint-env serviceworker */

self.addEventListener('push', (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {
    d = { body: event.data ? event.data.text() : '' };
  }
  const scope = self.registration.scope;
  event.waitUntil(
    self.registration.showNotification(d.title || 'سكينة', {
      body: d.body || '',
      tag: d.tag || undefined,
      icon: new URL('pwa-192x192.png', scope).href,
      badge: new URL('pwa-64x64.png', scope).href,
      lang: 'ar',
      dir: 'rtl',
      data: { kind: d.kind || null },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) if ('focus' in c) return c.focus();
      return self.clients.openWindow(self.registration.scope);
    }),
  );
});
