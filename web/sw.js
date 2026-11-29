// Keeps the app shell available even with a weak connection. Orders and data always go to the live server.
// Self-updating: the cache name never changes and pages are always fetched fresh when online,
// so you do NOT need to raise a version number when you upload new files.
const CACHE = 'go-shell';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
const ASSETS = [
  '/assets/images/kambata_kitchen_cover_1795984281292.jpg',
  '/assets/images/durame_burger_cover_1795984282196.jpg',
  '/assets/images/green_grocer_cover_1795984282188.jpg',
  '/assets/images/selam_pharmacy_cover_1795984282830.jpg',
  '/assets/images/dish_kitfo_platter_1795984282880.jpg',
  '/assets/images/dish_beef_burger_1795984282971.jpg'
];
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) =>
      c.addAll(SHELL).catch(() => {}).then(() => Promise.all(ASSETS.map((a) => c.add(a).catch(() => {}))))
    ).then(() => self.skipWaiting())
  );
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return; // never touch the API or live updates
  if (u.pathname.startsWith('/assets/')) {
    e.respondWith(
      caches.match(e.request).then((m) => m || fetch(e.request).then((r) => {
        if (r && r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
        return r;
      }))
    );
    return;
  }
  e.respondWith(
    fetch(e.request, { cache: 'no-store' }).then((r) => { if (r && r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; })
      .catch(() => caches.match(e.request).then((m) => m || caches.match('./index.html')))
  );
});

// Notifications: one clean notification that is replaced by the newest status (no stack of old ones),
// with a plain white badge for the phone's status bar.
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data.json() } catch (err) {}
  const title = d.title || 'GO DELIVERY';
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || '',
    icon: 'icon-192.png',
    badge: 'badge-96.png',
    tag: 'go-order',
    renotify: true,
    vibrate: [200, 100, 200],
    timestamp: Date.now(),
    data: { url: './' }
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => { for (const c of cs) { if ('focus' in c) return c.focus() } return self.clients.openWindow('./') }));
});
