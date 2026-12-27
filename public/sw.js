// Offline shell. Only ATLAS's own files are stored: map tiles, photos and API answers are never cached here.
const CACHE = 'atlas-shell-v1'
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim())))
self.addEventListener('message', (e) => { if (e.data?.urls) e.waitUntil(caches.open(CACHE).then((c) => c.addAll(e.data.urls))) })
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return
  const store = (r) => { if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))) } return r }
  // Hashed assets never change; the page itself is always tried from the network first
  e.respondWith(u.pathname.startsWith('/assets/') ? caches.match(e.request).then((hit) => hit ?? fetch(e.request).then(store)) : fetch(e.request).then(store).catch(() => caches.match(e.request).then((hit) => hit ?? caches.match('/'))))
})
