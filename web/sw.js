// Keeps the app shell available even with a weak connection. Orders and data always go to the live server.
const CACHE = 'go-shell-v3';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-512-maskable.png',
  './badge-96.png',
  './guest.js',
  './phase1.js',
  './phase2.js',
  './phase3.js',
  './glass.js',
  './landing.js'
];
const ASSETS = [
  '/assets/images/kambata_kitchen_cover_1795984281292.jpg',
  '/assets/images/durame_burger_cover_1795984282196.jpg',
  '/assets/images/green_grocer_cover_1795984282188.jpg',
  '/assets/images/construction_hardware_cover_1796000105425.jpg',
  '/assets/images/buna_cafe_cover_1795987416023.jpg',
  '/assets/images/durame_pizza_cover_1795987416907.jpg',
  '/assets/images/retail_gift_cover_1795987418727.jpg',
  '/assets/images/dish_kitfo_platter_1795984282880.jpg',
  '/assets/images/dish_beef_burger_1795984282971.jpg',
  '/assets/images/dish_pizza_slice_1795987417310.jpg',
  '/assets/images/dish_coffee_pastry_1795987417974.jpg',
  '/assets/images/dish_mango_juice_1795987419330.jpg',
  '/assets/images/dish_shiro_platter_1795987435026.jpg',
  '/assets/images/item_fresh_produce_1795987435449.jpg',
  '/assets/images/item_pantry_staples_1795987435414.jpg',
  '/assets/images/item_construction_tools_1796000105783.jpg',
  '/assets/images/item_electronics_gift_1795987436683.jpg'
];
const canCache = (req, res) => {
  if (!res || !res.ok || res.redirected || res.type === 'opaqueredirect') return false;
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (req.url.endsWith('.js') && ct.includes('text/html')) return false;
  return true;
};
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) =>
      Promise.all(SHELL.map((u) => c.add(u).catch(() => {})))
        .then(() => Promise.all(ASSETS.map((a) => c.add(a).catch(() => {}))))
    ).then(() => self.skipWaiting())
  );
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
const refreshShellCache = () =>
  caches.open(CACHE).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {}))));

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;
  if (u.pathname.startsWith('/download/') || u.pathname.startsWith('/app/') || u.pathname.startsWith('/events') || u.pathname.startsWith('/.well-known/')) return;
  if (u.pathname.startsWith('/assets/')) {
    e.respondWith(
      caches.match(e.request).then((m) => m || fetch(e.request).then((r) => {
        if (canCache(e.request, r)) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
        return r;
      }).catch(() => new Response('', { status: 504 })))
    );
    return;
  }
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request, { cache: 'no-store' })
        .then((r) => {
          if (canCache(e.request, r)) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put('./index.html', copy)); }
          return r;
        })
        .catch(async () => (await caches.match('./index.html')) || (await caches.match('./')) || new Response('<!doctype html><meta charset="utf-8"><title>GO DELIVERY</title><body style="margin:0;font-family:system-ui,sans-serif;background:#080D18;color:#EAF1FC;display:grid;place-items:center;min-height:100vh;text-align:center;padding:24px"><div><h2 style="margin:0 0 8px">You are offline</h2><p style="margin:0;color:#93A6C5">Reconnect to browse shops and track deliveries on GO DELIVERY.</p></div></body>', { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }))
    );
    return;
  }
  e.respondWith(
    fetch(e.request, { cache: 'no-store' })
      .then((r) => {
        if (canCache(e.request, r)) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
        return r;
      })
      .catch(async () => (await caches.match(e.request)) || new Response(JSON.stringify({ error: 'OFFLINE' }), { status: 503, headers: { 'Content-Type': 'application/json' } }))
  );
});

self.addEventListener('sync', (e) => {
  if (e.tag === 'go-shell-sync') {
    e.waitUntil(refreshShellCache());
  }
});

self.addEventListener('periodicsync', (e) => {
  if (e.tag === 'go-shell-refresh') {
    e.waitUntil(refreshShellCache());
  }
});

self.addEventListener('push', (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch (err) {
    try { d = { body: e.data ? e.data.text() : '' }; } catch (e2) {}
  }
  const title = d.title || 'GO DELIVERY';
  const isOffer = d.kind === 'driver.offer';
  const tag = d.tag || (d.orderId ? `go-order-${d.orderId}` : 'go-order');
  const opts = {
    body: d.body || '',
    icon: './icon-192.png',
    badge: './badge-96.png',
    tag,
    renotify: true,
    requireInteraction: isOffer,
    vibrate: isOffer ? [280, 110, 280, 110, 320] : [200, 100, 200],
    timestamp: Date.now(),
    data: { url: d.url || './', orderId: d.orderId || null, kind: d.kind || 'order' }
  };
  if (isOffer) {
    opts.actions = [
      { action: 'open', title: 'Open Request' }
    ];
  }
  e.waitUntil(self.registration.showNotification(title, opts));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const targetUrl = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
      for (const c of cs) {
        if ('focus' in c) {
          c.postMessage({ type: 'go-notif-click', data: e.notification.data || {} });
          return c.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});
