// Self-destructing killer Service Worker to replace legacy visatrial-shell-v1.
// Evicts all CacheStorage entries and unregisters itself immediately so users
// never get pinned to stale HTML, icons, or bundles.

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
      .then(() => self.registration.unregister())
      .then(() => self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
      .then((clients) => {
        for (const client of clients) {
          client.postMessage({ type: 'VT_SW_CLEARED' });
        }
      })
      .catch(() => undefined),
  );
});
